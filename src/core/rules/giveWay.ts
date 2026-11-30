import { dist, pointInPolygon, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { Junction, Lane, Sign } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Giving way (StVO §8 Abs. 2; Zeichen 205 "Vorfahrt gewähren" and Zeichen
 * 206 "Halt. Vorfahrt gewähren"): coming from a road with one of these
 * signs, let the traffic on the priority road go first, and drive on only
 * when you won't hinder it.
 *
 * Game check: when the car enters the junction from such an approach, a
 * vehicle with priority that is already in the junction, or would reach it
 * within `gapSeconds` at its current speed, has been cut off: one fault per
 * junction pass. Vehicles that must give way themselves (they come from a
 * give-way or stop approach too) don't count.
 *
 * TODO(rules): gapSeconds is a game setting, confirm with a driving
 * instructor. Simplification: every priority vehicle counts, even one whose
 * path the car would not cross (e.g. turning right in front of traffic that
 * is going straight on the far side).
 */

export interface GiveWayParams {
  gapSeconds: number;
}

/** A lane that ends at a junction behind a give-way or stop sign. */
export interface YieldApproach {
  laneId: string;
  junctionId: string;
}

/** A give-way or stop sign this close to a lane's end applies to it, m. */
const SIGN_REACH = 10;
/** ...if it faces the lane's traffic within this angle, rad. */
const FACING_TOLERANCE = Math.PI / 4;
/** How far past a lane's end its junction is looked for, m. */
const JUNCTION_REACH = 1.5;

/** Lanes whose traffic must give way at the junction at their end. */
export function yieldApproaches(lanes: readonly Lane[], signs: readonly Sign[], junctions: readonly Junction[]): YieldApproach[] {
  const yieldSigns = signs.filter((s) => s.type === 'give-way' || s.type === 'stop');
  const out: YieldApproach[] = [];
  for (const lane of lanes) {
    const last = lane.points[lane.points.length - 1] as Vec2;
    const before = lane.points[lane.points.length - 2] as Vec2;
    const heading = Math.atan2(last.y - before.y, last.x - before.x);
    const probe = { x: last.x + Math.cos(heading) * JUNCTION_REACH, y: last.y + Math.sin(heading) * JUNCTION_REACH };
    const junction = junctions.find((j) => pointInPolygon(probe, j.polygon));
    if (!junction) continue;
    const signed = yieldSigns.some(
      (s) => dist(s.position, last) <= SIGN_REACH && Math.abs(angleDiff(s.facing + Math.PI, heading)) < FACING_TOLERANCE,
    );
    if (signed) out.push({ laneId: lane.id, junctionId: junction.id });
  }
  return out;
}

/** Another road user near a junction, as the check sees it. */
export interface PriorityTraffic {
  /** Seconds until it enters the junction: 0 when inside, null when it isn't heading there (or has left). */
  secondsToJunction: number | null;
  /** It must give way itself at this junction. */
  yields: boolean;
}

export interface GiveWayState {
  /** Junction the car is in, or null. */
  junctionId: string | null;
  /** Last lane the car was in outside a junction. */
  lastLaneId: string | null;
}

export const INITIAL_GIVE_WAY_STATE: GiveWayState = { junctionId: null, lastLaneId: null };

export function checkGiveWay(
  state: GiveWayState,
  car: Vec2,
  laneId: string | null,
  junctionId: string | null,
  approaches: readonly YieldApproach[],
  trafficAt: (junctionId: string) => readonly PriorityTraffic[],
  params: GiveWayParams,
): { state: GiveWayState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const entering = junctionId !== null && junctionId !== state.junctionId;
  if (entering && state.lastLaneId !== null) {
    const mustYield = approaches.some((a) => a.laneId === state.lastLaneId && a.junctionId === junctionId);
    const cutOff = mustYield && trafficAt(junctionId).some((t) => !t.yields && t.secondsToJunction !== null && t.secondsToJunction < params.gapSeconds);
    if (cutOff) hits.push({ ruleId: RULE_IDS.giveWayFailed, position: { x: car.x, y: car.y } });
  }
  return {
    state: { junctionId, lastLaneId: junctionId === null && laneId !== null ? laneId : state.lastLaneId },
    hits,
  };
}
