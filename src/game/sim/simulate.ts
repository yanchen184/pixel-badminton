import {
  type GameState,
  type PlayerState,
  type ShuttleState,
  type Side,
  type Vec2,
  type Facing4,
  COURT,
  NET_Y,
  NET_HEIGHT,
  POINTS_TO_WIN,
  STAMINA_MAX,
  SWING_COOLDOWN_FRAMES,
  SWING_REACH,
  SWING_REACH_Z,
  PLAYER_SPEED,
  PLAYER_MARGIN,
  DIVE_FRAMES,
  DIVE_SPEED,
  DIVE_REACH_BONUS,
  DIVE_RECOVERY_FRAMES,
  DIVE_STAMINA_COST,
  DIVE_MIN_STAMINA,
  resetForServe,
} from '@/data/gameState';
import type { InputFrame } from '@/game/input/InputSource';
import {
  STROKES,
  aimTargetForStroke,
  distToNet,
  type StrokeId,
  type StrokeProfile,
} from '@/data/strokes';

/**
 * Pure, deterministic step for the TOP-DOWN game. Given a state + both players'
 * inputs, returns the NEXT state. No mutation, no Math.random, no Date — replays
 * identically (Phase-2 netcode foundation).
 *
 * The shuttle has a floor position (x,y) and a height z. Gravity pulls z down; a
 * hit launches it in an arc toward the opponent's half that clears NET_HEIGHT at
 * the net. A point ends when the shuttle's height reaches the floor (z<=0).
 */

export const GRAVITY = 0.45; // height px / tick^2 (keep in sync with AIInput)
const SWING_COST = 8;
const STAMINA_REGEN = 0.5;

export function step(state: GameState, inA: InputFrame, inB: InputFrame): GameState {
  if (state.winner !== null) return state;

  const frame = state.frame + 1;

  if (state.phase === 'serve' || state.phase === 'point') {
    const timer = state.phaseTimer - 1;
    if (timer > 0) return { ...state, frame, phaseTimer: timer };
    if (state.phase === 'point') return { ...resetForServe(state, state.server), frame };
    return launchServe({ ...state, frame });
  }

  // ---- Rally tick ----
  let p1 = movePlayer(state.p1, inA, 0, state.shuttle);
  let p2 = movePlayer(state.p2, inB, 1, state.shuttle);

  let shuttle = stepShuttle(state.shuttle);

  const r1 = resolveSwing(p1, inA.swing, inA.stroke, shuttle, 0, p2);
  p1 = r1.player;
  shuttle = r1.shuttle;
  const r2 = resolveSwing(p2, inB.swing, inB.stroke, shuttle, 1, p1);
  p2 = r2.player;
  shuttle = r2.shuttle;

  shuttle = applyNet(shuttle, state.shuttle);

  // Scoring: shuttle hit the floor.
  if (shuttle.inPlay && shuttle.z <= 0) {
    return scorePoint({ ...state, frame, p1, p2, shuttle: { ...shuttle, z: 0 } });
  }

  return { ...state, frame, p1, p2, shuttle };
}

function movePlayer(pl: PlayerState, input: InputFrame, side: Side, shuttle: ShuttleState): PlayerState {
  const facing: Facing4 = side === 0 ? 'left' : 'right';
  const swingCooldown = Math.max(0, pl.swingCooldown - 1);
  const baseFields = { ...pl, swingCooldown, facing, justHit: false };

  // --- Grounded after a dive: pinned, no move/swing, stamina recovers slowly. ---
  if (pl.diveRecovery > 0) {
    return {
      ...baseFields,
      vel: { x: 0, y: 0 },
      stamina: Math.min(STAMINA_MAX, pl.stamina + STAMINA_REGEN),
      diveFrames: 0,
      diveRecovery: pl.diveRecovery - 1,
    };
  }

  // --- Mid-lunge: slide along the dive direction, ignore move input. ---
  if (pl.diveFrames > 0) {
    const nx = clampX(pl.pos.x + pl.diveDir.x * DIVE_SPEED);
    const ny = clampY(pl.pos.y + pl.diveDir.y * DIVE_SPEED, side);
    const remaining = pl.diveFrames - 1;
    return {
      ...baseFields,
      pos: { x: Math.round(nx), y: Math.round(ny) },
      vel: { x: pl.diveDir.x * DIVE_SPEED, y: pl.diveDir.y * DIVE_SPEED },
      stamina: pl.stamina,
      diveFrames: remaining,
      // When the lunge ends, crash to the floor and pin the player.
      diveRecovery: remaining <= 0 ? DIVE_RECOVERY_FRAMES : 0,
    };
  }

  // --- Fresh dive trigger: lunge toward the move dir (or the shuttle if idle). ---
  if (input.dive && pl.stamina >= DIVE_MIN_STAMINA) {
    const dir = diveDirection(input, pl, shuttle);
    return {
      ...baseFields,
      vel: { x: dir.x * DIVE_SPEED, y: dir.y * DIVE_SPEED },
      stamina: Math.max(0, pl.stamina - DIVE_STAMINA_COST),
      diveFrames: DIVE_FRAMES,
      diveDir: dir,
      diveRecovery: 0,
    };
  }

  // --- Normal grounded movement. ---
  const speedFactor = pl.stamina > 0 ? 1 : 0.5;
  const speed = PLAYER_SPEED * speedFactor;
  const x = clampX(pl.pos.x + input.moveX * speed);
  const y = clampY(pl.pos.y + input.moveY * speed, side);

  return {
    ...baseFields,
    pos: { x: Math.round(x), y: Math.round(y) },
    vel: { x: input.moveX * speed, y: input.moveY * speed },
    stamina: Math.min(STAMINA_MAX, pl.stamina + STAMINA_REGEN),
  };
}

/** Pick the dive slide direction: the held move dir if any, else toward the shuttle. */
function diveDirection(input: InputFrame, pl: PlayerState, shuttle: ShuttleState): Vec2 {
  if (input.moveX !== 0 || input.moveY !== 0) {
    return normalize(input.moveX, input.moveY);
  }
  // Idle dive: lunge toward where the shuttle is (a reflex save).
  return normalize(shuttle.pos.x - pl.pos.x, shuttle.pos.y - pl.pos.y);
}

function normalize(x: number, y: number): Vec2 {
  const m = Math.sqrt(x * x + y * y);
  if (m < 1e-3) return { x: 0, y: 0 };
  return { x: x / m, y: y / m };
}

/** Constrain X to the playable court width. */
function clampX(x: number): number {
  return clamp(x, PLAYER_MARGIN, COURT.width - PLAYER_MARGIN);
}

/** Constrain Y to the player's own half (a dive may reach the net but not cross it). */
function clampY(y: number, side: Side): number {
  return side === 0
    ? clamp(y, NET_Y + PLAYER_MARGIN, COURT.depth - PLAYER_MARGIN)
    : clamp(y, PLAYER_MARGIN, NET_Y - PLAYER_MARGIN);
}

function stepShuttle(s: ShuttleState): ShuttleState {
  if (!s.inPlay) return s;
  const vz = s.vz - GRAVITY;
  return {
    ...s,
    pos: { x: s.pos.x + s.vel.x, y: s.pos.y + s.vel.y },
    z: s.z + vz,
    vz,
  };
}

function resolveSwing(
  pl: PlayerState,
  swinging: boolean,
  strokeId: StrokeId,
  shuttle: ShuttleState,
  side: Side,
  opponent: PlayerState,
): { player: PlayerState; shuttle: ShuttleState } {
  // Grounded after a dive: can't swing at all (scrambling up).
  if (pl.diveRecovery > 0) return { player: pl, shuttle };

  const diving = pl.diveFrames > 0;
  // A dive auto-swings every lunge frame so it connects the instant the shuttle
  // enters the (extended) reach — the lunge IS the save attempt. Outside a dive,
  // the explicit swing flag + cooldown gate apply as normal.
  if (!diving && (!swinging || pl.swingCooldown > 0)) {
    return { player: pl, shuttle };
  }
  if (!shuttle.inPlay) return { player: pl, shuttle };

  const dx = shuttle.pos.x - pl.pos.x;
  const dy = shuttle.pos.y - pl.pos.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  // Diving extends both the floor reach and the height ceiling — that's the point.
  const reach = diving ? SWING_REACH + DIVE_REACH_BONUS : SWING_REACH;
  const reachZ = diving ? SWING_REACH_Z + DIVE_REACH_BONUS : SWING_REACH_Z;
  const reachable = dist <= reach && shuttle.z <= reachZ;

  // A dive return is always a scrappy flat "drive" save, regardless of the held
  // stroke — you're lunging, not setting up a smash.
  const effectiveStroke: StrokeId = diving ? 'drive' : strokeId;

  if (!reachable) {
    // Mid-dive and the ball isn't in extended reach yet: keep lunging, no whiff —
    // the lunge itself is the commitment, it connects on a later frame if it can.
    if (diving) return { player: pl, shuttle };
    // A normal swing that misses still costs cooldown + stamina (commitment).
    const committed: PlayerState = {
      ...pl,
      swingCooldown: SWING_COOLDOWN_FRAMES,
      stamina: Math.max(0, pl.stamina - SWING_COST),
      facing: side === 0 ? 'left' : 'right',
      lastStroke: strokeId,
    };
    return { player: committed, shuttle };
  }

  const committed: PlayerState = {
    ...pl,
    swingCooldown: SWING_COOLDOWN_FRAMES,
    // The dive already paid its (heavy) stamina up front; don't double-charge.
    stamina: diving ? pl.stamina : Math.max(0, pl.stamina - SWING_COST),
    facing: side === 0 ? 'left' : 'right',
    lastStroke: effectiveStroke,
    // Connecting on a dive ends the lunge immediately and starts the floor pin.
    diveFrames: diving ? 0 : pl.diveFrames,
    diveRecovery: diving ? DIVE_RECOVERY_FRAMES : pl.diveRecovery,
  };

  // Pick the stroke. A dive save bypasses fault gates (you just get it back); a
  // normal stroke can misfire if its fault condition isn't met (e.g. smashing a low
  // ball) — the risk that makes stroke *selection* matter, not just spamming swing.
  const stroke = STROKES[effectiveStroke] ?? STROKES.clear;
  if (!diving && faultMisfire(stroke, pl, shuttle)) {
    // Misfire: shuttle dribbles down on the hitter's own side -> they lose the rally.
    return {
      player: { ...committed, justHit: true },
      shuttle: { ...shuttle, vel: { x: 0, y: 0 }, vz: -2, lastHitBy: side },
    };
  }

  const target = aimTargetForStroke(stroke.aim, side, opponent);
  const launch = solveArc(shuttle.pos, shuttle.z, target, stroke);

  return {
    player: { ...committed, justHit: true },
    shuttle: { ...shuttle, vel: { x: launch.vx, y: launch.vy }, vz: launch.vz, lastHitBy: side },
  };
}

/** True if the stroke's contact condition fails -> the shot misfires. */
function faultMisfire(stroke: StrokeProfile, pl: PlayerState, shuttle: ShuttleState): boolean {
  const f = stroke.fault;
  if (!f) return false;
  if (f.kind === 'min-contact-z') return shuttle.z < f.z; // ball too low to attack
  if (f.kind === 'max-net-dist') return distToNet(pl.pos) > f.dist; // too far from net to feather
  return false;
}

/**
 * Solve a launch from (pos,z0) to floor `target` using a stroke's apex + tof clamp.
 * We FIX the apex height per stroke (a clear floats high, a smash stays flat),
 * derive the up velocity and time-of-flight from that apex, then split the
 * horizontal displacement across the flight clamped to the stroke's speed band.
 */
function solveArc(
  pos: Vec2,
  z0: number,
  target: Vec2,
  stroke: StrokeProfile,
): { vx: number; vy: number; vz: number } {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;

  // Vertical: rise from z0 to apex, then fall to 0. Apex is at least a touch above
  // the launch height so there is always an upward phase.
  const apex = Math.max(stroke.apex, z0 + 12);
  const vz = Math.sqrt(2 * GRAVITY * (apex - z0)); // up-speed to reach apex
  // Time of flight = rise time (vz/g) + fall time from apex to floor (sqrt(2*apex/g)).
  const tRise = vz / GRAVITY;
  const tFall = Math.sqrt((2 * apex) / GRAVITY);
  const tof = clamp(tRise + tFall, stroke.tof[0], stroke.tof[1]);

  return { vx: dx / tof, vy: dy / tof, vz };
}

/** Block the shuttle if it crosses the net plane below net height. */
function applyNet(s: ShuttleState, prev: ShuttleState): ShuttleState {
  if (!s.inPlay) return s;
  const crossed = (prev.pos.y - NET_Y) * (s.pos.y - NET_Y) < 0; // changed sides this tick
  if (crossed && s.z < NET_HEIGHT) {
    // Hit the tape: drop it on the hitter's side, kill cross-court momentum.
    return {
      ...s,
      pos: { x: s.pos.x, y: prev.pos.y < NET_Y ? NET_Y - 6 : NET_Y + 6 },
      vel: { x: 0, y: 0 },
      vz: -Math.abs(s.vz) * 0.3,
    };
  }
  return s;
}

function launchServe(state: GameState): GameState {
  const serverPlayer = state.server === 0 ? state.p1 : state.p2;
  const pos: Vec2 = { x: serverPlayer.pos.x, y: serverPlayer.pos.y };
  // A serve is always a clean deep push to the MIDDLE of the receiver's half —
  // never a drop shot. Aiming deep guarantees it clears the net and gives the
  // receiver a fair, reachable ball (drop shots only happen mid-rally).
  const target = serveTarget(state.server);
  const launch = solveArc(pos, 90, target, STROKES.serve);
  const shuttle: ShuttleState = {
    pos,
    z: 90,
    vel: { x: launch.vx, y: launch.vy },
    vz: launch.vz,
    lastHitBy: state.server,
    inPlay: true,
  };
  return { ...state, phase: 'rally', shuttle };
}

/** Deep-center landing spot in the receiver's half for a serve. */
function serveTarget(server: Side): Vec2 {
  const y = server === 0 ? COURT.depth * 0.28 : COURT.depth * 0.72;
  return { x: COURT.width * 0.5, y };
}

function scorePoint(state: GameState): GameState {
  // The side whose half the shuttle landed in LOSES the rally.
  const landedSide: Side = state.shuttle.pos.y > NET_Y ? 0 : 1; // near half = side 0
  const scoringSide: Side = landedSide === 0 ? 1 : 0;

  const scores: [number, number] = [...state.scores];
  scores[scoringSide] += 1;

  const winner: Side | null = scores[scoringSide] >= POINTS_TO_WIN ? scoringSide : null;

  return {
    ...state,
    scores,
    phase: 'point',
    phaseTimer: 60,
    server: scoringSide,
    winner,
    shuttle: { ...state.shuttle, inPlay: false },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
