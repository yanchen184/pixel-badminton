import { describe, it, expect } from 'vitest';
import { step } from '@/game/sim/simulate';
import { NO_INPUT, type InputFrame } from '@/game/input/InputSource';
import {
  createInitialState,
  COURT,
  NET_Y,
  STRIKE_Z,
  CHARGE_FULL,
  HITSTOP_PERFECT,
  type GameState,
  type ShuttleState,
} from '@/data/gameState';

/**
 * "Feel" mechanics: timing window, hit-stop, and charge. These are the three
 * structural pillars added to fix the flat, randomy old game — they live in the
 * pure sim, so we can assert them deterministically here before any renderer exists.
 *
 * The setup places P1 (near side) exactly on a reachable shuttle so a single swing
 * resolves a hit, and lets us pin the shuttle's height/velocity to land in a chosen
 * timing bucket.
 */
function rally(shuttleOver: Partial<ShuttleState> = {}): GameState {
  const base = createInitialState();
  const shuttle: ShuttleState = {
    pos: { x: COURT.width / 2, y: NET_Y + 100 },
    z: STRIKE_Z, // sitting at the sweet-spot height
    vel: { x: 0, y: 0 },
    vz: 0, // flat at the strike height → a swing now is perfectly timed
    lastHitBy: 1,
    inPlay: true,
    landing: null,
    landingEta: 0,
    ...shuttleOver,
  };
  return {
    ...base,
    phase: 'rally',
    phaseTimer: 0,
    p1: { ...base.p1, pos: { ...shuttle.pos }, swingCooldown: 0 },
    shuttle,
  };
}

const swing: InputFrame = { ...NO_INPUT, swing: true, stroke: 'clear' };
const hold: InputFrame = { ...NO_INPUT, charge: true, stroke: 'clear' };

/**
 * Drive the held-charge meter up by `frames` ticks without firing a swing. We re-pin
 * the shuttle to the sweet spot after each tick so gravity doesn't drift it out of
 * the perfect window — we're isolating the charge meter, not the flight.
 */
function chargeFor(state: GameState, frames: number): GameState {
  let s = state;
  const pin = state.shuttle;
  for (let i = 0; i < frames; i++) {
    s = step(s, hold, NO_INPUT);
    s = { ...s, shuttle: { ...s.shuttle, z: pin.z, vz: pin.vz, pos: { ...pin.pos } } };
  }
  return s;
}

describe('timing window', () => {
  it('a swing at the sweet-spot height connects as "perfect"', () => {
    const next = step(rally(), swing, NO_INPUT);
    expect(next.p1.lastQuality).toBe('perfect');
    expect(next.shuttle.lastHitBy).toBe(0);
  });

  it('a swing on a still-rising ball connects weaker than perfect', () => {
    // Far below the strike height and rising fast → early, off-timed contact.
    const next = step(rally({ z: 20, vz: 6 }), swing, NO_INPUT);
    expect(next.p1.lastQuality).not.toBe('perfect');
  });
});

describe('hit-stop', () => {
  it('a clean (perfect) connect freezes the sim for HITSTOP_PERFECT frames', () => {
    const next = step(rally(), swing, NO_INPUT);
    expect(next.hitstop).toBe(HITSTOP_PERFECT);
  });

  it('while hit-stop is active the sim is frozen (only the frame counter ticks)', () => {
    const hit = step(rally(), swing, NO_INPUT);
    expect(hit.hitstop).toBeGreaterThan(0);
    const frozen = step(hit, NO_INPUT, NO_INPUT);
    // Frame advances, hitstop counts down, but the shuttle does NOT move.
    expect(frozen.frame).toBe(hit.frame + 1);
    expect(frozen.hitstop).toBe(hit.hitstop - 1);
    expect(frozen.shuttle.pos).toEqual(hit.shuttle.pos);
    expect(frozen.shuttle.z).toBe(hit.shuttle.z);
  });
});

describe('charge', () => {
  it('holding the swing key builds the charge meter, capped at CHARGE_FULL', () => {
    const half = chargeFor(rally(), 10);
    expect(half.p1.chargeFrames).toBe(10);
    const over = chargeFor(rally(), CHARGE_FULL + 20);
    expect(over.p1.chargeFrames).toBe(CHARGE_FULL);
  });

  it('a fully-charged swing launches the shuttle faster than an uncharged one', () => {
    const speedOf = (s: GameState): number =>
      Math.hypot(s.shuttle.vel.x, s.shuttle.vel.y);

    // Uncharged: swing immediately (perfect timing, no charge).
    const uncharged = step(rally(), swing, NO_INPUT);

    // Charged: hold to full, then release-fire on a freshly-perfect ball so the
    // timing quality matches but the charge bonus is added on top.
    const loaded = chargeFor(rally(), CHARGE_FULL);
    expect(loaded.p1.chargeFrames).toBe(CHARGE_FULL);
    const charged = step(loaded, swing, NO_INPUT);

    expect(charged.p1.lastQuality).toBe('perfect');
    expect(speedOf(charged)).toBeGreaterThan(speedOf(uncharged));
    // The connect spends the charge.
    expect(charged.p1.chargeFrames).toBe(0);
  });

  it('the AI never charges (edge-swings with charge=0)', () => {
    // A held-charge tick on its own should not move a fresh charge onto the meter
    // for a player given NO_INPUT (the AI's shape): charge stays 0.
    const next = step(rally(), NO_INPUT, NO_INPUT);
    expect(next.p1.chargeFrames).toBe(0);
  });
});
