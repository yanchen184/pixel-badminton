import { useRef, useState, useCallback } from 'react';
import { setTouchMove, setTouchSwing, setTouchDive, resetTouchIntent } from '@/game/input/touchControls';

/**
 * On-screen Kairo-style controls overlaid on the match: a solid analog joystick
 * (bottom-left) and a swing button wrapped in a rainbow skill ring (bottom-right).
 * Pointer events drive the shared touchControls singleton, which LocalInput
 * merges with the keyboard — so mouse/touch and keys both work.
 *
 * Pure presentational + pointer wiring; reads no game state.
 */
export function Controls() {
  return (
    <>
      <Joystick />
      <DiveButton />
      <SwingButton />
    </>
  );
}

/**
 * Capture the pointer so a drag/hold that leaves the element still reports
 * move/up to it. Some browsers throw NotFoundError if the pointer is already
 * gone — swallow it; capture is a nicety, never a gate on registering input.
 */
function capturePointer(e: React.PointerEvent): void {
  try {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  } catch {
    /* capture unavailable — input still registered by the caller */
  }
}

const STICK_R = 58; // outer ring radius (px)
const KNOB_R = 26; // knob radius (px)
const MAX = STICK_R - KNOB_R; // knob travel

function Joystick() {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activeId = useRef<number | null>(null);

  const move = useCallback((clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX) {
      dx = (dx / dist) * MAX;
      dy = (dy / dist) * MAX;
    }
    setKnob({ x: dx, y: dy });
    setTouchMove(dy / MAX, dx / MAX); // vert, horiz in [-1,1]
  }, []);

  const onDown = (e: React.PointerEvent) => {
    activeId.current = e.pointerId;
    capturePointer(e);
    move(e.clientX, e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId) return;
    move(e.clientX, e.clientY);
  };
  const onUp = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    setTouchMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      style={styles.stickBase}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {/* 4 direction notches */}
      <span style={{ ...styles.notch, top: 8, left: '50%', transform: 'translateX(-50%)' }}>▲</span>
      <span style={{ ...styles.notch, bottom: 8, left: '50%', transform: 'translateX(-50%)' }}>▼</span>
      <span style={{ ...styles.notch, left: 8, top: '50%', transform: 'translateY(-50%)' }}>◀</span>
      <span style={{ ...styles.notch, right: 8, top: '50%', transform: 'translateY(-50%)' }}>▶</span>
      <div style={{ ...styles.knob, transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

function SwingButton() {
  const [pressed, setPressed] = useState(false);
  const down = (e: React.PointerEvent) => {
    // Set intent FIRST: a flaky setPointerCapture must never swallow the swing.
    setPressed(true);
    setTouchSwing(true);
    capturePointer(e);
  };
  const up = () => {
    setPressed(false);
    setTouchSwing(false);
  };
  return (
    <div style={styles.swingWrap}>
      {/* rainbow skill ring */}
      <div style={styles.rainbowRing} />
      <button
        style={{ ...styles.swingBtn, transform: pressed ? 'scale(0.9)' : 'scale(1)' }}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
        aria-label="揮拍"
      >
        🏸
      </button>
    </div>
  );
}

/** Diving-save button (魚躍救球): a quick lunge with extended reach. Sits just
 * left of the swing button so a thumb can reach both. */
function DiveButton() {
  const [pressed, setPressed] = useState(false);
  const down = (e: React.PointerEvent) => {
    setPressed(true);
    setTouchDive(true);
    capturePointer(e);
  };
  const up = () => {
    setPressed(false);
    setTouchDive(false);
  };
  return (
    <button
      style={{ ...styles.diveBtn, transform: pressed ? 'scale(0.9)' : 'scale(1)' }}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      aria-label="飛撲"
    >
      🤸
    </button>
  );
}

// Cleanup on unmount so a held key/touch doesn't leak into the next match.
export function disposeControls() {
  resetTouchIntent();
}

const styles: Record<string, React.CSSProperties> = {
  stickBase: {
    position: 'absolute',
    left: 36,
    bottom: 40,
    width: STICK_R * 2,
    height: STICK_R * 2,
    borderRadius: '50%',
    background: 'radial-gradient(circle at 50% 38%, #5a6480 0%, #3a4258 70%, #2a3046 100%)',
    border: '3px solid #1c2236',
    boxShadow: '0 6px 16px rgba(0,0,0,0.5), inset 0 2px 6px rgba(255,255,255,0.15)',
    pointerEvents: 'auto',
    touchAction: 'none',
    cursor: 'grab',
  },
  knob: {
    position: 'absolute',
    left: STICK_R - KNOB_R,
    top: STICK_R - KNOB_R,
    width: KNOB_R * 2,
    height: KNOB_R * 2,
    borderRadius: '50%',
    background: 'radial-gradient(circle at 50% 35%, #e8edf7 0%, #aab4cc 60%, #7a85a3 100%)',
    border: '2px solid #2a3046',
    boxShadow: '0 3px 8px rgba(0,0,0,0.5)',
    pointerEvents: 'none',
  },
  notch: { position: 'absolute', color: 'rgba(220,228,245,0.55)', fontSize: 12, pointerEvents: 'none' },
  swingWrap: {
    position: 'absolute',
    right: 44,
    bottom: 46,
    width: 104,
    height: 104,
    pointerEvents: 'auto',
    touchAction: 'none',
  },
  rainbowRing: {
    position: 'absolute',
    inset: 0,
    borderRadius: '50%',
    background:
      'conic-gradient(#ff4d4d, #ff9a3d, #ffe24d, #4dff77, #4dd6ff, #7a4dff, #ff4dd2, #ff4d4d)',
    padding: 7,
    boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
    WebkitMask: 'radial-gradient(circle, transparent 38px, #000 39px)',
    mask: 'radial-gradient(circle, transparent 38px, #000 39px)',
  },
  swingBtn: {
    position: 'absolute',
    left: 14,
    top: 14,
    width: 76,
    height: 76,
    borderRadius: '50%',
    border: '3px solid #1c2236',
    background: 'radial-gradient(circle at 50% 35%, #fff0f4 0%, #f6c7d6 55%, #e08aa6 100%)',
    fontSize: 34,
    cursor: 'pointer',
    transition: 'transform 0.06s',
    touchAction: 'none',
  },
  diveBtn: {
    position: 'absolute',
    right: 156,
    bottom: 56,
    width: 62,
    height: 62,
    borderRadius: '50%',
    border: '3px solid #1c2236',
    background: 'radial-gradient(circle at 50% 35%, #eaf6ff 0%, #a9d8f6 55%, #5aa6e0 100%)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
    fontSize: 28,
    cursor: 'pointer',
    transition: 'transform 0.06s',
    pointerEvents: 'auto',
    touchAction: 'none',
  },
};
