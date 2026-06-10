/**
 * Shared touch-control state for the on-screen joystick + swing button (the
 * Kairo-style mobile UI). The HUD writes intent here; LocalInput merges it with
 * the keyboard each tick. A module-level singleton keeps the React overlay and
 * the Phaser-driven sim decoupled — neither imports the other.
 *
 * Axis convention matches LocalInput's SCREEN mapping (see LocalInput.sample):
 *   screen vertical (joystick up/down)   → moveX   (logic depth axis)
 *   screen horizontal (joystick left/right) → moveY (toward/away from the net)
 */
export type TouchIntent = {
  /** screen vertical, -1 up … 1 down (maps to logic moveX). */
  vert: number;
  /** screen horizontal, -1 left … 1 right (maps to logic moveY). */
  horiz: number;
  swing: boolean;
  /** Diving save button (魚躍救球). */
  dive: boolean;
};

const state: TouchIntent = { vert: 0, horiz: 0, swing: false, dive: false };

export function setTouchMove(vert: number, horiz: number): void {
  state.vert = clamp(vert);
  state.horiz = clamp(horiz);
}

export function setTouchSwing(swing: boolean): void {
  state.swing = swing;
}

export function setTouchDive(dive: boolean): void {
  state.dive = dive;
}

export function getTouchIntent(): Readonly<TouchIntent> {
  return state;
}

export function resetTouchIntent(): void {
  state.vert = 0;
  state.horiz = 0;
  state.swing = false;
  state.dive = false;
}

function clamp(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}
