import type { StrokeId } from './strokes';

/**
 * Swing overlay part manifest — the racket-arm sprites that play over the baked
 * paper-doll body during a swing (one per stroke), plus the motion-swoosh FX.
 *
 * These are Codex-generated, then processed by scripts/process_part.py --mode arm
 * (magenta chroma-key → quantize → grip-anchor detect). The `anchor` here mirrors
 * each part's sidecar JSON: the pixel in the part that is the fist/grip, which we
 * pin to the body's HAND_R so the racket sits in the hand as the arm rotates.
 *
 * Keep anchors in sync with public/assets/parts/swing/arm_<stroke>.json. They are
 * inlined (not fetched) so the renderer stays synchronous.
 */

export interface SwingPart {
  /** Texture key + public asset path (loaded in MatchScene.preload). */
  readonly key: string;
  readonly asset: string;
  /** Part dimensions in px (post-process output). */
  readonly size: readonly [number, number];
  /** Grip/fist pixel within the part — pinned to the body hand. */
  readonly anchor: readonly [number, number];
}

/** Per-stroke racket-arm overlay. Values mirror the processed sidecar JSONs. */
export const SWING_ARM_PARTS: Record<StrokeId, SwingPart> = {
  smash: { key: 'arm:smash', asset: '/assets/parts/swing/arm_smash.png', size: [22, 44], anchor: [7, 31] },
  clear: { key: 'arm:clear', asset: '/assets/parts/swing/arm_clear.png', size: [44, 44], anchor: [14, 38] },
  drop: { key: 'arm:drop', asset: '/assets/parts/swing/arm_drop.png', size: [44, 32], anchor: [26, 27] },
  drive: { key: 'arm:drive', asset: '/assets/parts/swing/arm_drive.png', size: [44, 12], anchor: [10, 6] },
  serve: { key: 'arm:serve', asset: '/assets/parts/swing/arm_serve.png', size: [40, 44], anchor: [31, 12] },
};

/** Motion swoosh FX — hard (fast shots) vs soft (lifts). */
export const SWOOSH_PARTS = {
  hard: { key: 'swoosh:hard', asset: '/assets/parts/swing/swoosh_hard.png' },
  soft: { key: 'swoosh:soft', asset: '/assets/parts/swing/swoosh_soft.png' },
} as const;

/** Which swoosh each stroke uses. */
export const STROKE_SWOOSH: Record<StrokeId, 'hard' | 'soft'> = {
  smash: 'hard',
  drive: 'hard',
  drop: 'soft',
  clear: 'soft',
  serve: 'soft',
};
