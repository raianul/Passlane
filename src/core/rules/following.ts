import type { Vec2 } from '../geometry';
import { angleDiff } from '../math';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Following distance (StVO §4 Abs. 1 Satz 1: the gap to the vehicle ahead
 * must normally be big enough to stop behind it if it brakes suddenly).
 * The StVO gives no number; the time gap `minSeconds` is a game setting.
 * Following closer than that for `holdSeconds`, above `minSpeed`, is one
 * fault per episode; an episode ends once the gap is big enough again.
 */

export interface FollowingParams {
  minSeconds: number;
  holdSeconds: number;
  /** Below this speed (m/s) the gap is not judged (queues, pulling away). */
  minSpeed: number;
  carLength: number;
}

export interface FollowingState {
  closeSince: number | null;
  reported: boolean;
}

export const INITIAL_FOLLOWING_STATE: FollowingState = { closeSince: null, reported: false };

/** Vehicles straight ahead in the car's lane count as "ahead": within this sideways offset, m... */
const MAX_LATERAL = 1.5;
/** ...and heading within this angle of the car, rad. */
const MAX_HEADING_DIFF = Math.PI / 6;
/** Only vehicles this close are considered, m. */
const MAX_DISTANCE = 80;

export interface Pose {
  x: number;
  y: number;
  heading: number;
}

/** Bumper-to-bumper gap to the nearest vehicle ahead in the same direction, m, or null. */
export function gapAhead(car: Pose, others: readonly Pose[], carLength: number): number | null {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let best: number | null = null;
  for (const o of others) {
    if (Math.abs(angleDiff(car.heading, o.heading)) > MAX_HEADING_DIFF) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const along = dx * fx + dy * fy;
    const lateral = Math.abs(-dx * fy + dy * fx);
    if (along <= 0 || along > MAX_DISTANCE || lateral > MAX_LATERAL) continue;
    const gap = along - carLength;
    if (best === null || gap < best) best = gap;
  }
  return best;
}

export function checkFollowing(
  state: FollowingState,
  car: Pose & { speed: number },
  others: readonly Pose[],
  time: number,
  params: FollowingParams,
  enabled: boolean,
): { state: FollowingState; hits: RuleHit[] } {
  const gap = gapAhead(car, others, params.carLength);
  const tooClose = gap !== null && car.speed > params.minSpeed && gap / car.speed < params.minSeconds;
  if (!tooClose) return { state: INITIAL_FOLLOWING_STATE, hits: [] };
  const closeSince = state.closeSince ?? time;
  const hits: RuleHit[] = [];
  let reported = state.reported;
  if (!reported && time - closeSince >= params.holdSeconds) {
    reported = true;
    if (enabled) hits.push({ ruleId: RULE_IDS.followingTooClose, position: { x: car.x, y: car.y } as Vec2 });
  }
  return { state: { closeSince, reported }, hits };
}
