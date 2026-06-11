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
  /**
   * Swing intent for THIS tick. This is an EDGE (just-pressed), not a held flag:
   * the player commits a swing on one tick and its timing (how close the shuttle is
   * to the ideal contact moment) decides the quality AND the left/right placement.
   * Holding the key does nothing after the first tick — you must time each swing.
   */
  swing: boolean;
  /** Which stroke to play if `swing` connects this tick. Defaults to clear. */
  stroke: StrokeId;
  /**
   * When true, IGNORE `stroke` and let the sim PICK the shot from the contact context
   * instead — depth (the move direction held at contact) × ball height: a high ball
   * pushed deep becomes a smash, a low ball nudged toward the net becomes a drop, the
   * rest a safe clear. This is how the human controller works: two hands, two axes,
   * no third-finger stroke menu (mobile-friendly). The AI leaves this false and names
   * its stroke explicitly in `stroke`.
   */
  autoStroke: boolean;
  /**
   * Desired return placement in the opponent's half.
   *   aimX: continuous left↔right, −1 (full left) … 0 (center) … +1 (full right).
   *     For the human this is DERIVED FROM SWING TIMING (early = left, late = right);
   *     for the AI it stays 0 (the stroke auto-places away from the opponent).
   *   aimY: continuous depth, −1 (net) … 0 (mid) … +1 (deep baseline). For the human
   *     this is the move direction held at contact (toward net = shallow, toward
   *     baseline = deep). {0,0} = safe deep center (new-player fallback).
   */
  aimX: number;
  aimY: number;
  /**
   * Diving save intent. When set, the player lunges along their current move
   * direction (or toward the shuttle if standing still) for a few frames with an
   * extended reach, then crashes to the floor. Ignored if already diving/recovering
   * or too low on stamina.
   */
  dive: boolean;
};

export const NO_INPUT: InputFrame = { moveX: 0, moveY: 0, swing: false, stroke: DEFAULT_STROKE, autoStroke: false, aimX: 0, aimY: 0, dive: false };

export interface InputSource {
  /** Which side this source controls. */
  readonly side: Side;
  /** Sample intent for the upcoming tick. May read current state (AI does). */
  sample(state: GameState): InputFrame;
  /** Reset any internal timers (called on serve/point). */
  reset?(): void;
}
