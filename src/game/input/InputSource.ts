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
   * to the ideal contact moment) decides the quality. Holding the key does nothing
   * after the first tick — you must time each swing.
   */
  swing: boolean;
  /** Which stroke to play if `swing` connects this tick. Defaults to clear. */
  stroke: StrokeId;
  /**
   * Desired return placement, as a screen-space-ish direction the player held at the
   * moment of the swing. The sim turns this into a landing quadrant in the
   * opponent's half. {0,0} = no aim → safe deep center (new-player fallback).
   * aimX: -1 left / +1 right across the court. aimY: -1 toward net / +1 deep.
   */
  aimX: -1 | 0 | 1;
  aimY: -1 | 0 | 1;
  /**
   * Diving save intent. When set, the player lunges along their current move
   * direction (or toward the shuttle if standing still) for a few frames with an
   * extended reach, then crashes to the floor. Ignored if already diving/recovering
   * or too low on stamina.
   */
  dive: boolean;
  /**
   * Charge HELD this tick (distinct from `swing`, the release edge). While true and
   * the player is ready, a charge meter builds 0→1 over CHARGE_FULL ticks; on the
   * connecting swing it adds bonus launch power (still gated by timing). Releasing
   * the key (charge false) resets the meter. The AI never sets this — it edge-swings.
   */
  charge: boolean;
};

export const NO_INPUT: InputFrame = { moveX: 0, moveY: 0, swing: false, stroke: DEFAULT_STROKE, aimX: 0, aimY: 0, dive: false, charge: false };

export interface InputSource {
  /** Which side this source controls. */
  readonly side: Side;
  /** Sample intent for the upcoming tick. May read current state (AI does). */
  sample(state: GameState): InputFrame;
  /** Reset any internal timers (called on serve/point). */
  reset?(): void;
}
