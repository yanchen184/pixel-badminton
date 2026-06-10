import { NET_HEIGHT, COURT, NET_Y, type Side, type Vec2 } from './gameState';

/**
 * Stroke system — single source of truth for the five playable badminton shots.
 *
 * Each stroke is a distinct *feel*: a clear floats safe and deep, a smash is a
 * fast flat kill, a drop dies just over the net, a drive is a quick body-line
 * push, and the serve opens the rally. The sim reads a stroke's profile to shape
 * the shuttle arc + landing + fault risk; the renderer reads `frames` to pick the
 * matching swing animation; input maps key combos to a StrokeId.
 *
 * Determinism: every number here is fixed data. No Math.random — fault checks are
 * threshold tests on the shuttle's own state (height, distance), so replays match.
 */

export type StrokeId = 'clear' | 'smash' | 'drop' | 'drive' | 'serve';

/** A landing-target resolver: where in the opponent half this stroke aims. */
export type AimKind = 'deep' | 'frontcourt' | 'net' | 'bodyline';

export interface StrokeProfile {
  readonly id: StrokeId;
  /** Display name (zh-TW) for UI / feedback. */
  readonly label: string;
  /** Arc apex height in z. Higher = floatier & slower to land; lower = flat & fast. */
  readonly apex: number;
  /** Time-of-flight clamp [min,max] ticks. Smaller = faster shuttle. */
  readonly tof: readonly [number, number];
  /** Where the shuttle is aimed in the opponent's half. */
  readonly aim: AimKind;
  /**
   * Fault gate. The stroke only succeeds if the contact condition holds; otherwise
   * it whiffs into the net (commitment penalty). null = always safe.
   *   - smash needs the shuttle HIGH enough to hit down on it.
   *   - drop needs the player CLOSE enough to the net to feather it.
   */
  readonly fault: StrokeFault | null;
  /** Swing animation frame count (drives the sprite-sheet slicer + player). */
  readonly frames: number;
}

export type StrokeFault =
  | { kind: 'min-contact-z'; z: number } // shuttle height must be >= z to succeed
  | { kind: 'max-net-dist'; dist: number }; // player floor-distance to net must be <= dist

/**
 * The five profiles. Tuned against the existing arc math (GRAVITY=0.45,
 * NET_HEIGHT=70). `clear` deliberately mirrors the old single-arc behaviour so the
 * default stroke keeps the proven safe rally feel and existing tests pass.
 */
export const STROKES: Record<StrokeId, StrokeProfile> = {
  clear: {
    id: 'clear',
    label: '高遠球',
    apex: NET_HEIGHT + 50, // 120 — matches legacy ARC_APEX
    tof: [20, 60],
    aim: 'deep',
    fault: null,
    frames: 4,
  },
  smash: {
    id: 'smash',
    label: '殺球',
    apex: NET_HEIGHT + 20, // 90 — flat, just clears the tape
    tof: [16, 24], // very fast
    aim: 'frontcourt',
    // Can only smash a ball that's still high; a low ball forces a clear instead.
    fault: { kind: 'min-contact-z', z: 70 },
    frames: 5,
  },
  drop: {
    id: 'drop',
    label: '切球',
    apex: NET_HEIGHT + 40, // 110 — lobs just over then dies
    tof: [40, 70], // slow, floaty descent near the net
    aim: 'net',
    // Needs to be played from near the net; from deep court it tumbles into the tape.
    fault: { kind: 'max-net-dist', dist: 200 },
    frames: 5,
  },
  drive: {
    id: 'drive',
    label: '平抽',
    apex: NET_HEIGHT + 30, // 100 — flat & quick
    tof: [22, 34],
    aim: 'bodyline',
    fault: null,
    frames: 4,
  },
  serve: {
    id: 'serve',
    label: '發球',
    apex: NET_HEIGHT + 50, // 120 — safe deep push, like legacy serve
    tof: [20, 60],
    aim: 'deep',
    fault: null,
    frames: 6,
  },
};

/** Default stroke when no modifier key is held — the safe floaty clear. */
export const DEFAULT_STROKE: StrokeId = 'clear';

/**
 * Resolve a floor landing target for a stroke in the opponent's open court.
 * `side` is the HITTER's side. Mirrors the old aimTarget but branches by AimKind.
 */
export function aimTargetForStroke(
  aim: AimKind,
  side: Side,
  opponent: { pos: Vec2 },
): Vec2 {
  // x: hit away from the opponent across the court, with margin.
  const xAway = opponent.pos.x < COURT.width / 2 ? COURT.width * 0.78 : COURT.width * 0.22;
  const xBody = opponent.pos.x; // bodyline: aim AT the opponent (quick, hard to set up)

  const deepY = side === 0 ? COURT.depth * 0.12 : COURT.depth * 0.88;
  const frontY = side === 0 ? NET_Y - 80 : NET_Y + 80;
  const netY = side === 0 ? NET_Y - 30 : NET_Y + 30; // just over the tape

  switch (aim) {
    case 'deep':
      return { x: xAway, y: deepY };
    case 'frontcourt':
      return { x: xAway, y: frontY };
    case 'net':
      return { x: xAway, y: netY };
    case 'bodyline':
      return { x: xBody, y: deepY };
  }
}

/** Distance from a player to the net plane (used by drop's fault gate). */
export function distToNet(pos: Vec2): number {
  return Math.abs(pos.y - NET_Y);
}
