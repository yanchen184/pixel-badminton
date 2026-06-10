import type { StrokeId } from './strokes';

/**
 * Swing rig — the data that drives the racket-arm overlay.
 *
 * The character body is a baked single-sprite chibi texture. The swinging
 * arm+racket is a SEPARATE overlay sprite that rotates around the shoulder. This
 * module is the single source of truth for (a) where that pivot sits in the 64×80
 * body frame and (b) how far the arm rotates for each stroke as the swing plays out.
 *
 * Mirrors scripts/skeleton.py: SHOULDER_R=(40,35), HAND_R=(48,49). Keep in sync.
 *
 * Angle convention: radians, applied to the overlay's rotation while facing
 * RIGHT (the `dir` in MatchScene flips it for left). 0 ≈ the arm at the drawn
 * rest pose; positive sweeps the racket head down-and-forward (a chop), negative
 * sweeps it up-and-back (a scoop). The arm eases start→peak→back to neutral over
 * the swing so contact lands at the peak.
 */

/** Shoulder pivot in the 64×80 body frame (right-facing; mirror x for left). */
export const SHOULDER_R: { x: number; y: number } = { x: 40, y: 35 };

/** Hand/grip target in the 64×80 body frame — where the overlay's grip anchor pins. */
export const HAND_R: { x: number; y: number } = { x: 48, y: 49 };

export interface SwingArc {
  /** Arm rotation (radians) at the windup start of the swing. */
  readonly windup: number;
  /** Arm rotation (radians) at contact — the visual peak of the motion. */
  readonly contact: number;
}

/**
 * Per-stroke swing arcs. Each shot reads differently:
 *   - smash: big overhead chop, racket drives down hard and forward.
 *   - drive: flat quick sweep across the body line.
 *   - drop:  soft short tap, minimal travel.
 *   - clear/serve: underhand scoop, racket lifts up-and-through.
 * Tuned to echo the procedural feel in SwingFx so motion stays familiar while the
 * real drawn racket-arm takes over the silhouette.
 */
export const SWING_ARCS: Record<StrokeId, SwingArc> = {
  smash: { windup: -1.75, contact: 0.55 }, // wound up high behind → chop down/forward
  drive: { windup: -0.5, contact: 0.4 }, // flat fast sweep
  drop: { windup: -0.35, contact: 0.18 }, // gentle short tap
  clear: { windup: 0.5, contact: -0.35 }, // underhand scoop up
  serve: { windup: 0.6, contact: -0.3 }, // underhand serve lift
};

/**
 * Resolve the arm rotation for a stroke at swing progress `t` (1 = contact moment,
 * decaying to 0 as the cooldown ends — matches MatchScene's `t`). The arm rests at
 * `windup` when the swing begins, snaps through `contact` at the peak, then settles
 * back toward neutral. Uses the same sin-arc ease as the procedural juice so the
 * overlay and body move in lockstep.
 */
export function swingArmAngle(stroke: StrokeId | null, t: number): number {
  if (!stroke || t <= 0) return 0;
  const arc = SWING_ARCS[stroke];
  if (!arc) return 0;
  // ease: 0→1→0 across the swing, peaking at the contact frame.
  const ease = Math.sin(Math.min(1, t) * Math.PI);
  // Blend windup→contact by the swing phase. Early swing sits near windup; the
  // peak drives to contact. Linear in `t` for the wind direction, scaled by ease
  // so it returns to neutral on the follow-through.
  return arc.windup * (1 - ease) + arc.contact * ease;
}
