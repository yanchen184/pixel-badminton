import type { InputSource, InputFrame } from './InputSource';
import type { Side } from '@/data/gameState';
import { getTouchIntent } from './touchControls';
import type { StrokeId } from '@/data/strokes';

/**
 * Keyboard controller for the human player (P1, left side).
 * WASD / arrow keys to MOVE, Space / J to swing — TWO hands, two axes, no third.
 *
 * The whole control model is built so a phone player (left thumb = joystick, right
 * thumb = swing/dive) never needs a third finger:
 *
 *   DEPTH (前後/網前↔後場) = the MOVE DIRECTION you're holding AT THE MOMENT you swing.
 *     Pushing toward the net (screen-up for P1) = a short ball near the net; pulling
 *     toward your baseline (screen-down) = a deep ball; neutral = mid-court.
 *
 *   LEFT/RIGHT (左右落點) = your SWING TIMING (resolved in the sim, not here): swing a
 *     touch EARLY → the ball goes LEFT; swing LATE → it goes RIGHT; dead-on → center.
 *
 *   STROKE TYPE (殺/吊/抽/高遠) emerges from depth × ball height — the player never
 *     selects it. So we send `autoStroke:true` and let the sim choose the shot.
 *
 * Swing is a press EDGE (tap to hit, time it against the shuttle). No charge/hold.
 *
 * Listens on window; the held-key set is sampled each tick so input is
 * frame-synchronous with the fixed-60Hz sim.
 */
export class LocalInput implements InputSource {
  readonly side: Side;
  private held = new Set<string>();
  /** Swing-key held state on the PREVIOUS sample, for press-edge detection. */
  private swingHeldLast = false;
  private onDown = (e: KeyboardEvent) => {
    this.held.add(e.code);
    if (SWING_KEYS.has(e.code) || MOVE_KEYS.has(e.code)) e.preventDefault();
  };
  private onUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  constructor(side: Side = 0) {
    this.side = side;
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
  }

  sample(): InputFrame {
    // Touch joystick (on-screen Kairo control) merges with the keyboard: either
    // source past the deadzone counts as that direction.
    const touch = getTouchIntent();
    const DZ = 0.35;
    const left = this.held.has('KeyA') || this.held.has('ArrowLeft') || touch.horiz < -DZ;
    const right = this.held.has('KeyD') || this.held.has('ArrowRight') || touch.horiz > DZ;
    const up = this.held.has('KeyW') || this.held.has('ArrowUp') || touch.vert < -DZ;
    const down = this.held.has('KeyS') || this.held.has('ArrowDown') || touch.vert > DZ;
    // Swing is a PRESS edge (just-pressed this tick). Tap to hit; the sim times the
    // contact against the shuttle. No charge, no hold — one clean tap per swing.
    const swingHeld = this.held.has('Space') || this.held.has('KeyJ') || touch.swing;
    const swing = swingHeld && !this.swingHeldLast; // rising edge = press
    this.swingHeldLast = swingHeld;
    // Dive (魚躍救球): K / Shift, or the on-screen dive button.
    const dive =
      this.held.has('KeyK') ||
      this.held.has('ShiftLeft') ||
      this.held.has('ShiftRight') ||
      touch.dive;

    // Stroke is chosen by the sim from depth × ball height, never selected here, so we
    // send autoStroke and `stroke` is just a harmless placeholder.
    const stroke: StrokeId = 'clear';

    // L↔R court: the screen's up/down axis is logic X; the screen's left/right
    // axis (toward/away from the vertical net) is logic Y. Map the keys to what
    // they LOOK like on screen, not to the raw logic axis names.
    //   ↑/↓ (screen vertical) → moveX   |   ←/→ (screen horizontal) → moveY
    const moveX: -1 | 0 | 1 = down && !up ? 1 : up && !down ? -1 : 0;
    const moveY: -1 | 0 | 1 = right && !left ? 1 : left && !right ? -1 : 0;

    // DEPTH (aimY): the move direction at this contact. For P1 (near side), pushing
    // toward the net is screen-UP = moveX −1, which should aim a SHALLOW (net) ball;
    // pulling toward the baseline (screen-DOWN, moveX +1) aims DEEP. So depth = moveX:
    // −1 → net (aimY −1), +1 → deep (aimY +1), 0 → mid. The sim only reads aimY on the
    // tick a swing connects, so this naturally means "the dir you held when you hit".
    // LEFT/RIGHT (aimX) is left at 0 — the sim derives it from swing timing.
    const aimY = moveX;
    return { moveX, moveY, swing, stroke, autoStroke: true, dive, aimX: 0, aimY };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    this.held.clear();
  }
}

const SWING_KEYS = new Set(['Space', 'KeyJ', 'KeyK', 'ShiftLeft', 'ShiftRight']);
const MOVE_KEYS = new Set([
  'KeyA', 'KeyD', 'KeyW', 'KeyS',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);
