import Phaser from 'phaser';
import { STROKES, type StrokeId } from '@/data/strokes';
import { swingArmAngle } from '@/data/rig';

/**
 * Procedural swing juice for the match. Until hand-drawn per-stroke sprite frames
 * land, each stroke gets a distinct *motion* (a smash chops down, a drop taps
 * lightly, a drive sweeps flat, a clear scoops up) plus an impact pop — so shots
 * read differently and the game feels alive. When real animation frames arrive
 * this module's `applySwingPose` is the seam to swap them in.
 */

export interface SwingPose {
  /** Extra rotation (radians) layered on the sprite during the swing. */
  rotation: number;
  /** Vertical scale multiplier (a chop squashes, a scoop stretches). */
  scaleY: number;
  /** Horizontal scale multiplier (a flat drive widens the swing). */
  scaleX: number;
  /** Screen-space lunge offset in px, in the player's facing direction. */
  lungeX: number;
  lungeY: number;
  /**
   * Racket-arm overlay rotation (radians, screen space) for the current stroke at
   * progress `t`. 0 when not swinging. The body keeps its own (subtle) rotation/
   * scale juice above; this drives the SEPARATE drawn racket-arm sprite that
   * rotates around the shoulder — so the swing reads as a real arm motion while
   * the paper-doll body underneath is untouched.
   */
  armAngle: number;
}

const NEUTRAL: SwingPose = { rotation: 0, scaleX: 1, scaleY: 1, lungeX: 0, lungeY: 0, armAngle: 0 };

/**
 * Per-stroke pose at the peak of the swing. `t` is swing progress 0→1 (1 = fully
 * wound up at contact, decaying back to 0 as the cooldown ends). `dir` is +1 when
 * the player faces right, -1 facing left, so lunges go the right way.
 */
export function applySwingPose(stroke: StrokeId | null, t: number, dir: 1 | -1): SwingPose {
  if (!stroke || t <= 0) return NEUTRAL;
  const ease = Math.sin(Math.min(1, t) * Math.PI); // 0→1→0 arc over the swing
  // The drawn racket-arm's rotation, flipped for facing. The body keeps a much
  // subtler juice (below) so it reacts without fighting the arm overlay.
  const armAngle = dir * swingArmAngle(stroke, t);
  switch (stroke) {
    case 'smash':
      // Big overhead chop: small body dip + lunge in (arm does the big motion).
      return { rotation: dir * 0.12 * ease, scaleX: 1 + 0.04 * ease, scaleY: 1 - 0.08 * ease, lungeX: dir * 6 * ease, lungeY: 2 * ease, armAngle };
    case 'drop':
      // Soft tap: gentle reach to the net.
      return { rotation: dir * 0.05 * ease, scaleX: 1, scaleY: 1 - 0.02 * ease, lungeX: dir * 3 * ease, lungeY: -3 * ease, armAngle };
    case 'drive':
      // Flat sweep: slight body-line lean, quick.
      return { rotation: dir * 0.08 * ease, scaleX: 1 + 0.05 * ease, scaleY: 1 - 0.03 * ease, lungeX: dir * 5 * ease, lungeY: 0, armAngle };
    case 'clear':
    case 'serve':
      // Underhand scoop: slight back-lean, lift.
      return { rotation: -dir * 0.07 * ease, scaleX: 1 - 0.02 * ease, scaleY: 1 + 0.05 * ease, lungeX: 0, lungeY: -4 * ease, armAngle };
    default:
      return NEUTRAL;
  }
}

/** Stroke → impact accent colour for the hit flash + label. */
const STROKE_COLOR: Record<StrokeId, number> = {
  smash: 0xff5a4d, // hot red — aggressive
  drop: 0x66d6a0, // mint — finesse
  drive: 0xffc24d, // amber — quick
  clear: 0x7cc4ff, // sky — safe
  serve: 0xffffff, // white — neutral
};

/**
 * Spawn a one-shot hit burst at (x,y): a quick ring flash + a few flying ticks +
 * the stroke's name popping upward. Self-destructs; safe to fire-and-forget.
 */
export function spawnHitBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  stroke: StrokeId,
  depth: number,
): void {
  const color = STROKE_COLOR[stroke] ?? 0xffffff;

  // Expanding ring flash.
  const ring = scene.add.circle(x, y, 6, color, 0.9).setDepth(depth);
  scene.tweens.add({
    targets: ring,
    radius: 26,
    alpha: 0,
    duration: 220,
    ease: 'Quad.easeOut',
    onComplete: () => ring.destroy(),
  });

  // A handful of motion ticks shooting outward.
  const n = stroke === 'smash' ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const ang = (Math.PI * 2 * i) / n + (stroke === 'smash' ? 0.4 : 0);
    const reach = stroke === 'smash' ? 30 : 18;
    const tick = scene.add.rectangle(x, y, 4, 2, color, 1).setDepth(depth).setRotation(ang);
    scene.tweens.add({
      targets: tick,
      x: x + Math.cos(ang) * reach,
      y: y + Math.sin(ang) * reach,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.easeOut',
      onComplete: () => tick.destroy(),
    });
  }

  // Floating stroke label (e.g. 殺球!) for unmistakable feedback.
  const label = STROKES[stroke]?.label ?? '';
  if (label) {
    const txt = scene.add
      .text(x, y - 14, stroke === 'smash' ? `${label}!` : label, {
        fontFamily: 'monospace',
        fontSize: stroke === 'smash' ? '15px' : '12px',
        color: `#${color.toString(16).padStart(6, '0')}`,
        stroke: '#1a1a2a',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(depth + 1);
    scene.tweens.add({
      targets: txt,
      y: y - 34,
      alpha: 0,
      duration: 600,
      ease: 'Quad.easeOut',
      onComplete: () => txt.destroy(),
    });
  }
}
