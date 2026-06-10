import { describe, it, expect } from 'vitest';
import { step } from '@/game/sim/simulate';
import { NO_INPUT, type InputFrame } from '@/game/input/InputSource';
import {
  createInitialState,
  COURT,
  NET_Y,
  type GameState,
  type ShuttleState,
} from '@/data/gameState';
import { STROKES, type StrokeId } from '@/data/strokes';

/**
 * Build a live rally state where P1 (near side) stands right next to a reachable
 * shuttle, so a single `step` with a swing input resolves a hit. Lets us assert
 * each stroke shapes the shuttle differently and that fault gates misfire.
 */
function rallyWithReachableShuttle(over: Partial<ShuttleState> = {}): GameState {
  const base = createInitialState();
  const shuttle: ShuttleState = {
    pos: { x: COURT.width / 2, y: NET_Y + 100 }, // near (P1) half
    z: 100,
    vel: { x: 0, y: 0 },
    vz: 0,
    lastHitBy: 1,
    inPlay: true,
    ...over,
  };
  return {
    ...base,
    phase: 'rally',
    phaseTimer: 0,
    p1: { ...base.p1, pos: { ...shuttle.pos }, swingCooldown: 0 },
    shuttle,
  };
}

function swingWith(stroke: StrokeId): InputFrame {
  return { ...NO_INPUT, swing: true, stroke };
}

describe('stroke differentiation', () => {
  it('each stroke launches the shuttle with a distinct vertical velocity (apex)', () => {
    const vzByStroke = new Map<StrokeId, number>();
    for (const id of ['clear', 'smash', 'drop', 'drive'] as StrokeId[]) {
      const s = rallyWithReachableShuttle();
      const next = step(s, swingWith(id), NO_INPUT);
      vzByStroke.set(id, next.shuttle.vz);
      expect(next.shuttle.lastHitBy).toBe(0); // P1 connected
    }
    // Clear floats highest (largest up-velocity); smash is the flattest of the lot.
    expect(vzByStroke.get('clear')!).toBeGreaterThan(vzByStroke.get('smash')!);
    expect(vzByStroke.get('clear')!).toBeGreaterThan(vzByStroke.get('drive')!);
  });

  it('smash sends the shuttle faster across the floor than a clear', () => {
    const speed = (id: StrokeId): number => {
      const next = step(rallyWithReachableShuttle(), swingWith(id), NO_INPUT);
      const { x, y } = next.shuttle.vel;
      return Math.hypot(x, y);
    };
    expect(speed('smash')).toBeGreaterThan(speed('clear'));
  });

  it('smash misfires on a low ball (fault gate min-contact-z)', () => {
    const smashFault = STROKES.smash.fault;
    const lowZ = smashFault?.kind === 'min-contact-z' ? smashFault.z - 20 : 0;
    const s = rallyWithReachableShuttle({ z: lowZ });
    const next = step(s, swingWith('smash'), NO_INPUT);
    // Misfire: shuttle dribbles down on the hitter's own side (negative vz, no drive).
    expect(next.shuttle.vz).toBeLessThan(0);
    expect(Math.hypot(next.shuttle.vel.x, next.shuttle.vel.y)).toBe(0);
  });

  it('drop misfires when played from deep court (fault gate max-net-dist)', () => {
    const dropFault = STROKES.drop.fault!;
    const farY = dropFault.kind === 'max-net-dist'
      ? NET_Y + dropFault.dist + 60 // deeper than the drop's allowed net distance
      : COURT.depth - 30;
    const s = rallyWithReachableShuttle({ pos: { x: COURT.width / 2, y: farY }, z: 100 });
    const stateWithDeepPlayer: GameState = {
      ...s,
      p1: { ...s.p1, pos: { x: COURT.width / 2, y: farY } },
    };
    const next = step(stateWithDeepPlayer, swingWith('drop'), NO_INPUT);
    expect(next.shuttle.vz).toBeLessThan(0); // misfired into the tape
  });

  it('a plain clear (default stroke) still produces a valid returnable arc', () => {
    const next = step(rallyWithReachableShuttle(), swingWith('clear'), NO_INPUT);
    expect(next.shuttle.vz).toBeGreaterThan(0); // launched upward
    expect(next.shuttle.inPlay).toBe(true);
  });
});
