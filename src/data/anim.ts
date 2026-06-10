import type { StrokeId } from './strokes';
import type { Facing4 } from './gameState';

/**
 * LF2-style per-action multi-frame animation clips — single source of truth.
 *
 * Each baked stroke swing is a short horizontal "row" of frames (anticipation →
 * strike → follow-through), sliced by scripts/slice_anim_row.py into registered
 * 64×80 PNGs that share one foot baseline (no jitter). The renderer plays a clip
 * by mapping the sim's swing progress to a frame index — the dynamic "動感" comes
 * from exaggerated pose contrast between wind-up and strike frames plus a short
 * hold on the strike frame.
 *
 * Data-only: layout/timing live here, not in the renderer. Adding a new action =
 * generate a row + add an entry; no render-code change. v1 ships side-facing smash
 * only; everything else falls back to the static baked sprite + procedural juice.
 */

export interface AnimClip {
  /** Texture-key prefix; frames are `${keyBase}:f${1..frames}`. */
  readonly keyBase: string;
  /** Asset path prefix; files are `${pathBase}_f${1..frames}.png`. */
  readonly pathBase: string;
  /** Frame count in the row. */
  readonly frames: number;
  /**
   * The frame index (1-based) that holds longest = the strike/contact frame.
   * Used to bias playback so contact lands crisply (slow wind-up, snap strike).
   */
  readonly strikeFrame: number;
  /** Whether this clip's art faces RIGHT (so 'left' = flipX). */
  readonly facesRight: boolean;
}

/**
 * Registered clips, keyed `${strokeId}:${facing}`. Only generated rows appear;
 * absent keys → renderer fans back to the static sprite. Side facings share one
 * right-facing row (left mirrors via flipX).
 */
interface ClipSpec {
  readonly frames: number;
  readonly strikeFrame: number;
}

// Per-stroke row specs (right-facing art). Each stroke is registered for both
// side facings — 'left' reuses the same right-facing row and the renderer mirrors
// it via flipX (facesRight stays true; flip is derived from the player's facing).
const STROKE_ROWS: Record<string, ClipSpec> = {
  smash: { frames: 6, strikeFrame: 3 },
  clear: { frames: 4, strikeFrame: 2 },
  drop: { frames: 5, strikeFrame: 2 },
  drive: { frames: 4, strikeFrame: 2 },
  serve: { frames: 6, strikeFrame: 3 },
};

function buildClips(): Partial<Record<string, AnimClip>> {
  const out: Partial<Record<string, AnimClip>> = {};
  for (const [stroke, spec] of Object.entries(STROKE_ROWS)) {
    const clip: AnimClip = {
      keyBase: `anim:${stroke}:right`,
      pathBase: `/assets/anim/${stroke}_right/${stroke}_right`,
      frames: spec.frames,
      strikeFrame: spec.strikeFrame,
      facesRight: true,
    };
    out[`${stroke}:right`] = clip;
    out[`${stroke}:left`] = clip; // mirrored via flipX in the renderer
  }
  return out;
}

export const SWING_CLIPS: Partial<Record<string, AnimClip>> = buildClips();

/** Look up a swing clip for a stroke + facing, or undefined if not generated yet. */
export function swingClip(stroke: StrokeId, facing: Facing4): AnimClip | undefined {
  return SWING_CLIPS[`${stroke}:${facing}`];
}

/**
 * Map swing progress `t` (1 at swing start → 0 at end, as MatchScene computes
 * from swingCooldown/SWING_COOLDOWN_FRAMES) to a 1-based frame index in a clip.
 *
 * We invert to forward progress p = 1 - t (0 → start, 1 → end), then warp time so
 * the strike frame holds: the front half (anticipation) plays slightly slow, the
 * strike frame gets an extended dwell, and the follow-through eases out. This is
 * what gives the "慢拉 → 一瞬掃 → 緩收" LF2 snap without changing the sim clock.
 */
export function clipFrameIndex(clip: AnimClip, t: number): number {
  const p = Math.min(1, Math.max(0, 1 - t)); // forward 0→1
  const n = clip.frames;
  // Piecewise time-warp: spend ~55% of the clock reaching the strike frame
  // (slow wind-up), then the remaining frames quicker (snap + ease-out).
  const strikeP = (clip.strikeFrame - 1) / (n - 1); // strike position in frame-space
  let idx: number;
  if (p <= 0.55) {
    const local = p / 0.55; // 0→1 across wind-up
    idx = 1 + local * (clip.strikeFrame - 1);
  } else {
    const local = (p - 0.55) / 0.45; // 0→1 across follow-through
    idx = clip.strikeFrame + local * (n - clip.strikeFrame);
  }
  void strikeP;
  return Math.min(n, Math.max(1, Math.round(idx)));
}
