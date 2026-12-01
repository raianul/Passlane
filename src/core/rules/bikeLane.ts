import { projectOnPolyline, type Vec2 } from '../geometry';
import { isBikeLane, type Lane } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Bike lanes are not for cars. A Radfahrstreifen (Zeichen 237 with a solid
 * line) must not be used by other traffic; a Schutzstreifen (dashed line,
 * Zeichen 340) may be crossed only when needed, without endangering cyclists.
 * Game check: the car's centre in a bike lane for longer than `maxSeconds`
 * is one fault per time in it. (Crossing the solid line of a Radfahrstreifen
 * is also the solid-line fault.)
 *
 * TODO(rules): maxSeconds is a game setting for "only when needed".
 */

export interface BikeLaneParams {
  maxSeconds: number;
}

export interface BikeLaneState {
  /** Since when the car's centre has been in a bike lane, or null. */
  since: number | null;
  reported: boolean;
}

export const INITIAL_BIKE_LANE_STATE: BikeLaneState = { since: null, reported: false };

/** The bike lane a point lies in, or null. */
export function bikeLaneAt(lanes: readonly Lane[], p: Vec2): Lane | null {
  for (const lane of lanes) {
    if (!isBikeLane(lane)) continue;
    const proj = projectOnPolyline(p, lane.points);
    if (!proj || proj.distance > lane.width / 2) continue;
    const beforeStart = proj.segment === 0 && proj.t <= 0;
    const pastEnd = proj.segment === lane.points.length - 2 && proj.t >= 1;
    if (!beforeStart && !pastEnd) return lane;
  }
  return null;
}

export function checkBikeLane(
  state: BikeLaneState,
  lanes: readonly Lane[],
  car: Vec2,
  time: number,
  params: BikeLaneParams,
): { state: BikeLaneState; hits: RuleHit[] } {
  if (!bikeLaneAt(lanes, car)) return { state: INITIAL_BIKE_LANE_STATE, hits: [] };
  const since = state.since ?? time;
  if (!state.reported && time - since >= params.maxSeconds) {
    return { state: { since, reported: true }, hits: [{ ruleId: RULE_IDS.bikeLane, position: { x: car.x, y: car.y } }] };
  }
  return { state: { since, reported: state.reported }, hits: [] };
}
