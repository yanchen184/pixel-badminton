import type { InputSource, InputFrame } from './InputSource';
import type { Side } from '@/data/gameState';
import { getTouchIntent } from './touchControls';
import type { StrokeId } from '@/data/strokes';

/**
 * Keyboard controller for the human player (P1, left side).
 * WASD / arrow keys to move, Space / J to swing.
 *
 * Stroke selection — the direction held WHEN you swing picks the shot:
 *   up + swing    → smash (attack a high ball)
 *   down + swing  → drop  (feather it over the net; play from the front)
 *   left/right    → drive (flat body-line push)
 *   no direction  → clear (safe deep lob; the default)
 *
 * Listens on window; the held-key set is sampled each tick so input is
 * frame-synchronous with the fixed-60Hz sim.
 */
export class LocalInput implements InputSource {
  readonly side: Side;
  private held = new Set<string>();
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
    const swing = this.held.has('Space') || this.held.has('KeyJ') || touch.swing;
    // Dive (魚躍救球): K / Shift, or the on-screen dive button.
    const dive =
      this.held.has('KeyK') ||
      this.held.has('ShiftLeft') ||
      this.held.has('ShiftRight') ||
      touch.dive;

    // Stroke from the direction held at swing time (screen-space directions).
    // up = attack/smash, down = drop, sideways = drive, none = safe clear.
    const stroke: StrokeId = up
      ? 'smash'
      : down
        ? 'drop'
        : left || right
          ? 'drive'
          : 'clear';

    // L↔R court: the screen's up/down axis is logic X; the screen's left/right
    // axis (toward/away from the vertical net) is logic Y. Map the keys to what
    // they LOOK like on screen, not to the raw logic axis names.
    //   ↑/↓ (screen vertical) → moveX   |   ←/→ (screen horizontal) → moveY
    return {
      moveX: down && !up ? 1 : up && !down ? -1 : 0,
      moveY: right && !left ? 1 : left && !right ? -1 : 0,
      swing,
      stroke,
      dive,
    };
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
