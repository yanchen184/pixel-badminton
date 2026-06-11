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
  /** Swing-key held state on the PREVIOUS sample, for release-edge detection. */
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
    // The swing key doubles as the charge key: HOLD to load the meter, RELEASE to
    // fire. `charge` is the held state (drives the meter in the sim); `swing` is the
    // release edge (the actual hit, timed against the shuttle at the release tick).
    // A quick tap = release next frame = a precise, minimally-charged swing.
    const swingHeld = this.held.has('Space') || this.held.has('KeyJ') || touch.swing;
    const swing = this.swingHeldLast && !swingHeld; // falling edge = release
    this.swingHeldLast = swingHeld;
    const charge = swingHeld;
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
    const moveX: -1 | 0 | 1 = down && !up ? 1 : up && !down ? -1 : 0;
    const moveY: -1 | 0 | 1 = right && !left ? 1 : left && !right ? -1 : 0;

    // Placement aim reuses the held direction at swing time. The shot lands where
    // you're pushing: ←/→ (screen horizontal) picks the court side, ↑/↓ (screen
    // vertical) picks net-vs-deep. aimX is across-court, aimY is net(-1)→deep(+1).
    // No direction held → {0,0} = safe auto-placement. The human is on the near
    // half: pressing toward the net (screen-up, moveX=-1) aims SHALLOW (aimY=-1);
    // pressing toward your own baseline (screen-down, moveX=+1) aims DEEP (aimY=+1).
    const aimX: -1 | 0 | 1 = moveY;
    const aimY: -1 | 0 | 1 = moveX; // moveX -1 (toward net) → shallow; +1 → deep
    return { moveX, moveY, swing, stroke, dive, aimX, aimY, charge };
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
