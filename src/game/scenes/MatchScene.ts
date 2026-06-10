import Phaser from 'phaser';
import { type CourtManifest } from '@/data/court';
import { type GameState, type Facing4, type Side } from '@/data/gameState';
import { makeProjector, type Projector } from '@/game/court/projection';
import { SimRunner } from '@/game/sim/SimRunner';
import { LocalInput } from '@/game/input/LocalInput';
import { AIInput, type Difficulty } from '@/game/input/AIInput';
import { eventBus } from '@/game/eventBus';
import { SWING_COOLDOWN_FRAMES } from '@/data/gameState';
import { applySwingPose, spawnHitBurst } from './SwingFx';
import { SWING_ARM_PARTS, SWOOSH_PARTS, STROKE_SWOOSH } from '@/data/swingParts';
import { HAND_R } from '@/data/rig';
import type { StrokeId } from '@/data/strokes';
import type { PlayerState } from '@/data/gameState';
import { SWING_CLIPS, swingClip, clipFrameIndex } from '@/data/anim';

export type MatchConfig = {
  court: CourtManifest;
  difficulty: Difficulty;
};

// Fixed chibi frame size. Players use baked single-sprite art (no paper-doll
// compositor / dressup) — the sim and overlays are all sized to this 64×80 canvas.
const FRAME_W = 64;
const FRAME_H = 80;

/** Facing4 → horizontal flip. The side art faces left; 'right' mirrors it. */
const FACING_FLIP: Record<Facing4, boolean> = {
  down: false,
  up: false,
  left: false,
  right: true,
};

const PLAYER_BASE_SCALE = 1.7; // 64x80 chibi parts → small Kairo-style chibi on court

// Baked single-sprite chibi: which skin PNG each player uses, and which views
// exist on disk. Files live at /assets/sprites/<skin>_<view>.png. We ship three
// real facings (right/down/up) per skin; 'left' is mirrored from 'right' in
// bakeAllFacings so it's not loaded here.
const PLAYER_SPRITE_SKINS = { p1: 'player_red', p2: 'player_blue' } as const;
const PLAYER_SPRITE_VIEWS = ['right', 'down', 'up'] as const;
const facings4: Facing4[] = ['down', 'up', 'left', 'right'];

/**
 * Renders the deterministic top-down sim onto the trapezoid court. All gameplay
 * math lives in the sim (clean rectangular logic court); this scene only projects
 * logic (x,y,z) onto the screen quad, depth-scales sprites, draws shadows, and
 * forwards HUD events. The projector mirrors scripts/gen_court.py so art + runtime
 * agree on the perspective.
 */
export class MatchScene extends Phaser.Scene {
  private cfg!: MatchConfig;
  private runner!: SimRunner;
  private localInput!: LocalInput;
  private ai!: AIInput;
  private projector!: Projector;

  private p1Sprite!: Phaser.GameObjects.Image;
  private p2Sprite!: Phaser.GameObjects.Image;
  private p1Shadow!: Phaser.GameObjects.Ellipse;
  private p2Shadow!: Phaser.GameObjects.Ellipse;
  private shuttle!: Phaser.GameObjects.Arc;
  private shuttleShadow!: Phaser.GameObjects.Ellipse;

  // Racket-arm overlay + swoosh FX, one pair per player. The arm rotates around
  // the shoulder during a swing; the swoosh flashes the motion arc. Both sit just
  // above the body so the baked paper-doll (with dressup) underneath is untouched.
  private p1Arm!: Phaser.GameObjects.Image;
  private p2Arm!: Phaser.GameObjects.Image;
  private p1Swoosh!: Phaser.GameObjects.Image;
  private p2Swoosh!: Phaser.GameObjects.Image;

  private playerZ = 6;
  private lastScores: [number, number] = [0, 0];
  private lastWinner: number | null = null;
  private torndown = false;

  constructor() {
    super('match');
  }

  init(cfg: MatchConfig) {
    this.cfg = cfg;
  }

  preload() {
    for (const layer of this.cfg.court.layers) {
      this.load.image(`court:${layer.name}`, `/assets/${layer.asset}`);
    }
    // Swing overlay assets: one racket-arm per stroke + two swoosh FX.
    for (const part of Object.values(SWING_ARM_PARTS)) {
      this.load.image(part.key, part.asset);
    }
    for (const sw of Object.values(SWOOSH_PARTS)) {
      this.load.image(sw.key, sw.asset);
    }
    // Baked single-sprite chibi per player + facing (replaces the paper-doll
    // compositor for the in-match look — one solid sprite reads sharper and keeps
    // proportions consistent, matching the Kairo north star). Missing facings fall
    // back to the 'right' sprite (flipped for 'left') until their art is generated.
    for (const who of ['p1', 'p2'] as const) {
      const skin = who === 'p1' ? PLAYER_SPRITE_SKINS.p1 : PLAYER_SPRITE_SKINS.p2;
      for (const view of PLAYER_SPRITE_VIEWS) {
        this.load.image(`sprite:${who}:${view}`, `/assets/sprites/${skin}_${view}.png`);
      }
    }
    // LF2-style per-stroke swing animation rows. Each clip's frames are baked,
    // registered 64×80 PNGs (foot baseline shared). Loaded once per distinct
    // keyBase; the renderer plays them by mapping swing progress → frame index.
    // De-dupe by keyBase so mirrored facings (smash:left reuses smash:right) load once.
    const loadedClips = new Set<string>();
    for (const clip of Object.values(SWING_CLIPS)) {
      if (!clip || loadedClips.has(clip.keyBase)) continue;
      loadedClips.add(clip.keyBase);
      for (let i = 1; i <= clip.frames; i++) {
        this.load.image(`${clip.keyBase}:f${i}`, `${clip.pathBase}_f${i}.png`);
      }
    }
  }

  async create() {
    this.torndown = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.torndown = true;
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.torndown = true;
    });

    const W = this.scale.width;
    const H = this.scale.height;
    this.playerZ = this.cfg.court.playerZ;
    this.projector = makeProjector(this.cfg.court.projection);

    // Court layers below players.
    const sorted = [...this.cfg.court.layers].filter((l) => l.enabled).sort((a, b) => a.z - b.z);
    for (const layer of sorted) {
      if (layer.z >= this.playerZ) continue;
      this.add.image(0, 0, `court:${layer.name}`).setOrigin(0, 0).setDisplaySize(W, H).setDepth(layer.z);
    }

    // Cool stadium-light bloom: a faint cold-blue ADD wash centred on the court so
    // it reads as a floodlit night arena (the Kairo target's mood), NOT a warm sunny
    // tone. Kept low-alpha and cool so the night-blue backdrop and deep-green court
    // stay dark around the edges while players read crisply. Below the player layer.
    this.add
      .rectangle(0, 0, W, H, 0x0c1424, 1)
      .setOrigin(0, 0)
      .setDepth(this.playerZ - 0.8)
      .setBlendMode(Phaser.BlendModes.ADD);

    // Shadows sit just under the player layer so they read as cast on the floor.
    this.p1Shadow = this.add.ellipse(0, 0, 54, 20, 0x000000, 0.28).setDepth(this.playerZ - 0.5);
    this.p2Shadow = this.add.ellipse(0, 0, 54, 20, 0x000000, 0.28).setDepth(this.playerZ - 0.5);
    this.shuttleShadow = this.add.ellipse(0, 0, 14, 7, 0x000000, 0.3).setDepth(this.playerZ - 0.4);

    // Bake each facing from the baked single-sprite chibi (no compositor/dressup).
    this.bakeAllFacings('p1');
    this.bakeAllFacings('p2');

    this.p1Sprite = this.add.image(0, 0, 'p1:down').setDepth(this.playerZ).setOrigin(0.5, 1);
    this.p2Sprite = this.add.image(0, 0, 'p2:up').setDepth(this.playerZ).setOrigin(0.5, 1);

    // Racket-arm overlay + swoosh, just above each body. Hidden until a swing plays.
    this.p1Arm = this.add.image(0, 0, SWING_ARM_PARTS.clear.key).setDepth(this.playerZ + 0.02).setVisible(false);
    this.p2Arm = this.add.image(0, 0, SWING_ARM_PARTS.clear.key).setDepth(this.playerZ + 0.02).setVisible(false);
    this.p1Swoosh = this.add.image(0, 0, SWOOSH_PARTS.hard.key).setDepth(this.playerZ + 0.03).setOrigin(0.5, 0.5).setVisible(false);
    this.p2Swoosh = this.add.image(0, 0, SWOOSH_PARTS.hard.key).setDepth(this.playerZ + 0.03).setOrigin(0.5, 0.5).setVisible(false);

    // Court layers above players (net front edge, posts, umpire, scoreboard frame).
    for (const layer of sorted) {
      if (layer.z < this.playerZ) continue;
      this.add.image(0, 0, `court:${layer.name}`).setOrigin(0, 0).setDisplaySize(W, H).setDepth(layer.z + 100);
    }

    // Shuttle on top of everything in-court.
    this.shuttle = this.add.circle(0, 0, 6, 0xfefefe).setDepth(this.playerZ + 200);
    this.shuttle.setStrokeStyle(2, 0x333344);

    // Inputs + runner.
    this.localInput = new LocalInput(0);
    this.ai = new AIInput(this.cfg.difficulty, 1, 0x1234abcd);
    this.runner = new SimRunner(this.localInput, this.ai);

    eventBus.emit('sim:reset', undefined);
  }

  /**
   * Bake one texture per Facing4 (4 keys: `${who}:down|up|left|right`) from the
   * single baked chibi sprite. The sprite art faces RIGHT; 'left' is a horizontal
   * flip. 'down'/'up' reuse the right-facing sprite (flipped for the far side)
   * until their dedicated art is generated — a deliberate fallback, not a bug.
   * Output stays a 64×80 canvas texture so every downstream consumer (projector,
   * depth scale, swing overlay) is untouched.
   */
  private bakeAllFacings(who: 'p1' | 'p2') {
    const w = FRAME_W;
    const h = FRAME_H;
    // facing → { source view, flip }. right/down/up are real generated sprites;
    // left is right mirrored. Each facing bakes from its own art so the chibi
    // actually shows front/back/side, not a reused side view.
    const plan: Record<Facing4, { view: 'right' | 'down' | 'up'; flip: boolean }> = {
      right: { view: 'right', flip: false },
      left: { view: 'right', flip: true },
      down: { view: 'down', flip: false },
      up: { view: 'up', flip: false },
    };
    for (const f of facings4) {
      const { view, flip } = plan[f];
      const src = this.textures.get(`sprite:${who}:${view}`).getSourceImage() as
        | HTMLImageElement
        | HTMLCanvasElement;
      const key = `${who}:${f}`;
      if (this.textures.exists(key)) this.textures.remove(key);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      if (flip) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(src, 0, 0, w, h);
      this.textures.addCanvas(key, canvas);
    }
  }

  update(_time: number, deltaMs: number) {
    if (this.torndown || !this.runner) return;
    this.runner.update(deltaMs);
    const s = this.runner.current;
    this.render(s);
    this.syncHud(s);
  }

  private render(s: GameState) {
    this.renderPlayer(this.p1Sprite, this.p1Shadow, this.p1Arm, this.p1Swoosh, 'p1', s.p1);
    this.renderPlayer(this.p2Sprite, this.p2Shadow, this.p2Arm, this.p2Swoosh, 'p2', s.p2);

    // Shuttle: floor shadow at (x,y); body lifted by height z.
    const floor = this.projector.toScreen(s.shuttle.pos, 0);
    const body = this.projector.toScreen(s.shuttle.pos, s.shuttle.z);
    const scale = this.projector.depthScale(s.shuttle.pos.x);
    const visible = s.shuttle.inPlay || s.phase === 'serve';

    this.shuttleShadow.setPosition(floor.x, floor.y).setScale(scale).setVisible(visible);
    this.shuttle.setPosition(body.x, body.y).setScale(scale).setVisible(visible);
    // Shadow shrinks/fades as the shuttle climbs (reads as height).
    const lift = Math.min(1, s.shuttle.z / 220);
    this.shuttleShadow.setAlpha(0.3 * (1 - lift * 0.7)).setScale(scale * (1 - lift * 0.4));
  }

  private renderPlayer(
    sprite: Phaser.GameObjects.Image,
    shadow: Phaser.GameObjects.Ellipse,
    arm: Phaser.GameObjects.Image,
    swoosh: Phaser.GameObjects.Image,
    who: 'p1' | 'p2',
    pl: PlayerState,
  ) {
    const { pos, facing, swingCooldown, lastStroke, justHit, diveFrames, diveRecovery, diveDir } = pl;
    const screen = this.projector.toScreen(pos, 0);
    const scale = this.projector.depthScale(pos.x);
    const flip = FACING_FLIP[facing];
    const dir: 1 | -1 = flip ? 1 : -1; // facing right (flipped 'side') vs left

    // Swing progress 0→1 over the cooldown, peaking just after contact then decaying.
    const t = swingCooldown > 0 ? swingCooldown / SWING_COOLDOWN_FRAMES : 0;
    const pose = applySwingPose(lastStroke, t, dir);

    // Diving pose layered on top of the swing juice: a lunge tips the body toward
    // horizontal along the slide direction; the grounded recovery keeps it flat and
    // low (scrambling up). diveDir.x is the logic depth axis (screen vertical),
    // diveDir.y is across the net (screen horizontal) — see LocalInput's mapping.
    const diving = diveFrames > 0;
    const grounded = diveRecovery > 0;
    let diveRot = 0;
    let diveOffX = 0;
    let diveOffY = 0;
    let diveSqX = 1;
    let diveSqY = 1;
    if (diving || grounded) {
      // Screen lean direction: horizontal slide tips the body sideways, into the dive.
      const lean = grounded ? 1.15 : 0.85; // grounded lies flatter
      diveRot = (flip ? 1 : -1) * lean - diveDir.y * 0.35;
      diveOffX = diveDir.y * 14;
      diveOffY = -6 + (grounded ? 8 : 0); // grounded drops to the floor
      diveSqX = 1.12; // stretched along the lunge
      diveSqY = grounded ? 0.78 : 0.9; // squashed (more so when flat on the ground)
    }

    // LF2-style swing animation: when this stroke+facing has a baked frame row and
    // the player is mid-swing (not diving), play the multi-frame clip instead of the
    // static chibi. The frames already contain the racket arm + swoosh, so the
    // procedural arm overlay is suppressed below. Falls back to the static sprite for
    // facings/strokes without a generated clip (up/down, un-baked strokes).
    const clip = !diving && !grounded && swingCooldown > 0 && lastStroke
      ? swingClip(lastStroke, facing)
      : undefined;
    // The baked `${who}:${facing}` texture ALREADY encodes the correct direction
    // (bakeAllFacings mirrors the right-facing art for 'left'), so the static sprite
    // must NOT be flipped again — re-applying FACING_FLIP here double-mirrored both
    // players to the same side. Swing clips carry their own art direction, so they
    // compute their own flip from clip.facesRight vs the player's facing.
    let clipFlip = false;
    if (clip) {
      const fi = clipFrameIndex(clip, t);
      sprite.setTexture(`${clip.keyBase}:f${fi}`);
      // The clip art's own direction (facesRight) is the reference, independent of
      // the static-sprite baking convention. Flip only when the player faces the
      // opposite way from the art: art faces right → flip iff player faces left, and
      // vice-versa. (Side facings are the only ones with clips today.)
      const playerFacesRight = facing === 'right';
      clipFlip = clip.facesRight ? !playerFacesRight : playerFacesRight;
    } else {
      sprite.setTexture(`${who}:${facing}`);
    }
    sprite.setFlipX(clipFlip);
    // When a clip plays, the frames already carry the pose — don't apply the
    // procedural squash/rotation juice on top (it would distort the baked art).
    // Keep the positional lunge so the body still steps into the shot.
    const poseScaleX = clip ? 1 : pose.scaleX;
    const poseScaleY = clip ? 1 : pose.scaleY;
    const poseRot = clip ? 0 : pose.rotation;
    sprite.setPosition(screen.x + pose.lungeX + diveOffX, screen.y + pose.lungeY + diveOffY);
    sprite.setRotation(poseRot + diveRot);
    sprite.setScale(
      PLAYER_BASE_SCALE * scale * poseScaleX * diveSqX,
      PLAYER_BASE_SCALE * scale * poseScaleY * diveSqY,
    );

    // The shadow stretches + dims under a diving body (it's airborne / sprawled).
    const shadowScale = diving ? scale * 1.3 : scale;
    shadow.setPosition(screen.x + diveOffX * 0.5, screen.y + 2).setScale(shadowScale);

    // Hide the racket-arm overlay during a dive/recovery — the desperate lunge isn't
    // a clean stroke, so we don't paste the per-stroke arm; the body pose carries it.
    if (diving || grounded || clip) {
      // Diving has no clean stroke; a clip already bakes the racket arm into its
      // frames — in both cases the procedural overlay would double-draw, so hide it.
      arm.setVisible(false);
      swoosh.setVisible(false);
    } else {
      this.renderSwingOverlay(arm, swoosh, screen, scale, flip, t, lastStroke, pose.lungeX, pose.lungeY);
    }

    // Fire the impact burst on the exact connect tick, at the racket height.
    if (justHit && lastStroke) {
      const contact = this.projector.toScreen(pos, this.playerZ + 30);
      spawnHitBurst(this, contact.x, contact.y, lastStroke, this.playerZ + 250);
    }
  }

  /**
   * Drive the racket-arm overlay + swoosh for one player. The arm's grip anchor is
   * pinned to the body's hand (HAND_R, in the 64×80 frame) and the whole arm
   * rotates about that grip — the natural badminton wrist motion — by the stroke's
   * `armAngle`. The swoosh flashes near the racket head at the contact peak. When
   * not swinging both hide, revealing the baked paper-doll (dressup intact).
   */
  private renderSwingOverlay(
    arm: Phaser.GameObjects.Image,
    swoosh: Phaser.GameObjects.Image,
    screen: { x: number; y: number },
    scale: number,
    flip: boolean,
    t: number,
    stroke: StrokeId | null,
    lungeX: number,
    lungeY: number,
  ) {
    if (!stroke || t <= 0) {
      arm.setVisible(false);
      swoosh.setVisible(false);
      return;
    }
    const S = PLAYER_BASE_SCALE * scale;
    const part = SWING_ARM_PARTS[stroke];
    const pose = applySwingPose(stroke, t, flip ? 1 : -1);

    // Map the body-frame hand point (HAND_R) to screen. Body origin is (0.5,1):
    // frame x=32 is the horizontal centre, frame bottom (frameH) is at the feet.
    const handFx = HAND_R.x;
    const handFy = HAND_R.y;
    const sx = (fx: number) => screen.x + lungeX + (flip ? -(fx - FRAME_W / 2) : fx - FRAME_W / 2) * S;
    const sy = (fy: number) => screen.y + lungeY + (fy - FRAME_H) * S;
    const handX = sx(handFx);
    const handY = sy(handFy);

    // Origin = grip anchor (normalised), so the grip pins to the hand and the arm
    // rotates about it. Flip mirrors the art for a right-facing player.
    arm.setTexture(part.key);
    arm.setOrigin(part.anchor[0] / part.size[0], part.anchor[1] / part.size[1]);
    arm.setFlipX(flip);
    arm.setScale(S);
    arm.setPosition(handX, handY);
    arm.setRotation(pose.armAngle);
    arm.setVisible(true);

    // Swoosh: a quick flash that peaks with the swing, placed out past the hand in
    // the swing direction (a short reach beyond the racket grip).
    const ease = Math.sin(Math.min(1, t) * Math.PI);
    const swKind = STROKE_SWOOSH[stroke];
    swoosh.setTexture(SWOOSH_PARTS[swKind].key);
    swoosh.setFlipX(flip);
    swoosh.setScale(S * (0.7 + 0.3 * ease));
    swoosh.setAlpha(Math.min(1, ease * 1.4));
    const reach = (flip ? 1 : -1) * 12 * S;
    swoosh.setPosition(handX + reach, handY - 8 * S);
    swoosh.setRotation(pose.armAngle * 0.6);
    swoosh.setVisible(ease > 0.15);
  }

  private syncHud(s: GameState) {
    if (s.scores[0] !== this.lastScores[0] || s.scores[1] !== this.lastScores[1]) {
      this.lastScores = [...s.scores];
      eventBus.emit('score:changed', { scores: [...s.scores] });
    }
    eventBus.emit('stamina:changed', { p1: s.p1.stamina, p2: s.p2.stamina });
    if (s.winner !== null && s.winner !== this.lastWinner) {
      this.lastWinner = s.winner;
      eventBus.emit('match:over', { winner: s.winner as Side, scores: [...s.scores] });
    }
  }

  restart() {
    this.lastScores = [0, 0];
    this.lastWinner = null;
    this.runner.reset();
    // Re-emit so the HUD clears the win modal + score (same seam as create()).
    eventBus.emit('sim:reset', undefined);
  }

  setDifficulty(d: Difficulty) {
    this.ai.setDifficulty(d);
  }

  /** Debug: current sim state snapshot. */
  debugState() {
    return this.runner?.current;
  }

  /** Test seam: snapshot of the live swing-overlay sprites (visibility/rotation/
   * texture) so e2e can prove the racket-arm actually shows + rotates per stroke. */
  debugOverlay() {
    const snap = (img: Phaser.GameObjects.Image | undefined) =>
      img
        ? { visible: img.visible, rotation: img.rotation, texture: img.texture?.key ?? null }
        : null;
    return {
      p1Arm: snap(this.p1Arm),
      p2Arm: snap(this.p2Arm),
      p1Swoosh: snap(this.p1Swoosh),
      p2Swoosh: snap(this.p2Swoosh),
    };
  }
}
