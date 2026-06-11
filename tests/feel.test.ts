import { describe, it, expect } from 'vitest';
import { step } from '@/game/sim/simulate';
import { NO_INPUT, type InputFrame } from '@/game/input/InputSource';
import {
  createInitialState,
  COURT,
  NET_Y,
  STRIKE_Z,
  HITSTOP_PERFECT,
  type GameState,
  type ShuttleState,
} from '@/data/gameState';

/**
 * "Feel" mechanics: timing window, hit-stop, and the two-axis swing model (depth from
 * the move dir at contact → stroke type; timing → left/right placement). These pillars
 * live in the pure sim, so we can assert them deterministically here.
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

// A human swing: autoStroke on (the sim picks the shot from depth × height), no aim.
const swing: InputFrame = { ...NO_INPUT, swing: true, autoStroke: true };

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

describe('stroke type from depth × ball height', () => {
  // Depth comes from the move dir held AT CONTACT (aimY/moveX): for P1 (near side),
  // pushing toward the net (moveX −1 = screen-up) → shallow; pulling to the baseline
  // (moveX +1) → deep. Stroke TYPE then emerges from depth × ball height.
  const deepSwing: InputFrame = { ...swing, moveX: 1, aimY: 1 };
  const netSwing: InputFrame = { ...swing, moveX: -1, aimY: -1 };

  it('a HIGH ball aimed DEEP becomes a smash', () => {
    // High ball (above the smash gate z≥70), pulled deep → kill it.
    const next = step(rally({ z: 90, vz: 0 }), deepSwing, NO_INPUT);
    expect(next.p1.lastStroke).toBe('smash');
  });

  it('a LOW ball aimed deep auto-downgrades to a clear (no whiff)', () => {
    // Same deep intent but the ball is too low to smash → falls back to clear, and the
    // swing still CONNECTS (it is not a misfire/whiff).
    const next = step(rally({ z: STRIKE_Z, vz: 0 }), deepSwing, NO_INPUT);
    expect(next.p1.lastStroke).toBe('clear');
    expect(next.p1.lastQuality).not.toBe('miss');
    expect(next.shuttle.lastHitBy).toBe(0);
  });

  it('a ball aimed at the NET from near the net becomes a drop', () => {
    // Place P1 close to the net so drop's max-net-dist gate passes.
    const state = rally({ pos: { x: COURT.width / 2, y: NET_Y + 80 }, z: STRIKE_Z, vz: 0 });
    const near = { ...state, p1: { ...state.p1, pos: { x: COURT.width / 2, y: NET_Y + 80 } } };
    const next = step(near, netSwing, NO_INPUT);
    expect(next.p1.lastStroke).toBe('drop');
  });

  it('neutral depth plays a safe clear', () => {
    const next = step(rally(), swing, NO_INPUT); // aimY 0
    expect(next.p1.lastStroke).toBe('clear');
  });
});

describe('left/right placement from swing timing', () => {
  // Early swing (ball still above the sweet spot) → ball goes LEFT; late swing (ball
  // dropped past the spot) → RIGHT; dead-on → center. We assert the landing X side.
  const centerX = COURT.width / 2;

  it('an EARLY swing places the ball LEFT of center', () => {
    // Ball still high & rising-ish above STRIKE_Z → positive dt (early).
    const next = step(rally({ z: STRIKE_Z + 40, vz: 0 }), swing, NO_INPUT);
    expect(next.shuttle.lastHitBy).toBe(0);
    expect(next.shuttle.vel.x).toBeLessThan(0); // heading left
  });

  it('a LATE swing places the ball RIGHT of center', () => {
    // Ball already dropped below STRIKE_Z, still descending → negative dt (late).
    const next = step(rally({ z: STRIKE_Z - 30, vz: -3 }), swing, NO_INPUT);
    expect(next.shuttle.lastHitBy).toBe(0);
    expect(next.shuttle.vel.x).toBeGreaterThan(0); // heading right
  });

  it('a dead-on swing places the ball roughly center', () => {
    const next = step(rally({ z: STRIKE_Z, vz: 0 }), swing, NO_INPUT);
    expect(next.shuttle.lastHitBy).toBe(0);
    // landing X near center (within a quarter-court of the middle).
    const landX = next.shuttle.landing?.x ?? centerX;
    expect(Math.abs(landX - centerX)).toBeLessThan(COURT.width * 0.25);
  });
});
