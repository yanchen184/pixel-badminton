import type { GameState, Side } from '@/data/gameState';
import { DEFAULT_STROKE, type StrokeId } from '@/data/strokes';

/**
 * Per-tick intent from a controller. -1/0/1 movement axes + a swing flag, plus the
 * stroke the player wants on this swing (chosen by modifier keys; see LocalInput).
 *
 * Phase-2 seam: AIInput and LocalInput both implement this. Online play swaps in
 * a NetworkedInputSource with the same shape — the sim never knows the difference.
 */
export type InputFrame = {
  moveX: -1 | 0 | 1;
  moveY: -1 | 0 | 1;
  swing: boolean;
  /** Which stroke to play if `swing` connects this tick. Defaults to clear. */
  stroke: StrokeId;
  /**
   * Diving save intent. When set, the player lunges along their current move
   * direction (or toward the shuttle if standing still) for a few frames with an
   * extended reach, then crashes to the floor. Ignored if already diving/recovering
   * or too low on stamina.
   */
  dive: boolean;
};

export const NO_INPUT: InputFrame = { moveX: 0, moveY: 0, swing: false, stroke: DEFAULT_STROKE, dive: false };

export interface InputSource {
  /** Which side this source controls. */
  readonly side: Side;
  /** Sample intent for the upcoming tick. May read current state (AI does). */
  sample(state: GameState): InputFrame;
  /** Reset any internal timers (called on serve/point). */
  reset?(): void;
}
