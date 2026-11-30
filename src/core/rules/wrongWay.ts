import { projectOnPolyline, smoothHeadingAt, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import { isCarLane, type Lane } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Wrong way in a one-way street (StVO Anlage 2, Zeichen 220 Einbahnstraße:
 * drive only in the direction of the arrow; Zeichen 267 Verbot der
 * Einfahrt at its exit end). A road is one-way when all its lanes run the
 * same way. Driving forwards on one of its lanes against that way is one
 * fault per road: it is reported on entering and again only after the car
 * has left it.
 *
 * Only forward driving is judged. TODO(rules): reversing in a one-way
 * street (e.g. into a parking space) is not judged; check what is allowed.
 */

/** A point within this margin beyond a lane's edge is on it, m. */
const LANE_MARGIN = 0.5;
/** Against the lane: heading more than this far from its direction, rad. */
const AGAINST = (3 * Math.PI) / 4;
/** Moving at all, m/s: a car turning round on the spot isn't driving the wrong way yet. */
const MIN_SPEED = 0.5;
/** Direction of the road around a point, averaged over this length, m. */
const HEADING_WINDOW = 6;

const startHeading = (lane: Lane): number => {
  const a = lane.points[0] as Vec2;
  const b = lane.points[1] as Vec2;
  return Math.atan2(b.y - a.y, b.x - a.x);
};

/** Lanes of one-way roads: roads whose lanes all start in the same direction. */
export function oneWayLanes(lanes: readonly Lane[]): Lane[] {
  const byRoad = new Map<string, Lane[]>();
  for (const lane of lanes.filter(isCarLane)) byRoad.set(lane.roadId, [...(byRoad.get(lane.roadId) ?? []), lane]);
  return [...byRoad.values()]
    .filter((road) => road.every((l) => Math.abs(angleDiff(startHeading(road[0] as Lane), startHeading(l))) < Math.PI / 2))
    .flat();
}

export interface WrongWayState {
  /** Road the car is driving the wrong way on, or null. */
  roadId: string | null;
}

export const INITIAL_WRONG_WAY_STATE: WrongWayState = { roadId: null };

export interface WrongWayCar {
  x: number;
  y: number;
  heading: number;
  speed: number;
  gear: 'D' | 'R';
}

/** The one-way road the car is driving against, or null. */
export function wrongWayRoad(car: WrongWayCar, oneWay: readonly Lane[]): string | null {
  if (car.gear !== 'D' || car.speed < MIN_SPEED) return null;
  for (const lane of oneWay) {
    const proj = projectOnPolyline(car, lane.points);
    if (!proj || proj.distance > lane.width / 2 + LANE_MARGIN) continue;
    // Off either end of the lane (in the junction beyond it) doesn't count.
    if ((proj.segment === 0 && proj.t <= 0) || (proj.segment === lane.points.length - 2 && proj.t >= 1)) continue;
    const heading = smoothHeadingAt(lane.points, proj, HEADING_WINDOW);
    if (Math.abs(angleDiff(car.heading, heading)) > AGAINST) return lane.roadId;
  }
  return null;
}

export function checkWrongWay(
  state: WrongWayState,
  car: WrongWayCar,
  oneWay: readonly Lane[],
): { state: WrongWayState; hits: RuleHit[] } {
  const roadId = wrongWayRoad(car, oneWay);
  // Standing still on the wrong road keeps the episode open; it ends only on leaving the road or turning round.
  const stillThere = roadId === null && state.roadId !== null && car.speed < MIN_SPEED;
  if (stillThere) return { state, hits: [] };
  const hits: RuleHit[] = roadId !== null && roadId !== state.roadId ? [{ ruleId: RULE_IDS.wrongWay, position: { x: car.x, y: car.y } }] : [];
  return { state: { roadId }, hits };
}
