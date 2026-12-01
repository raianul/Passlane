import { pointInPolygon, projectOnPolyline, type Vec2 } from '../geometry';
import type { World } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Staying on the road (StVO §2 Abs. 1 Satz 1: vehicles must use the
 * roadway). The roadway is every lane and every junction area. A wheel off
 * it (onto the kerb or pavement) is one fault per time off; the car's centre
 * off it (driving on the pavement or the verge) is a fault that ends the run.
 */

/** A wheel this far beyond a lane's edge is still on the road (paint, gutter), m. */
const EDGE_TOLERANCE = 0.3;
/** A point this far past a lane's end still counts as on it, m (covers rounding where lane and junction meet). */
const END_TOLERANCE = 0.1;

/** Whether a point lies on the roadway: in a junction area or within a lane. */
export function onRoad(world: Pick<World, 'lanes' | 'junctions'>, p: Vec2): boolean {
  if (world.junctions.some((j) => pointInPolygon(p, j.polygon))) return true;
  return world.lanes.some((lane) => {
    const proj = projectOnPolyline(p, lane.points);
    if (!proj || proj.distance > lane.width / 2 + EDGE_TOLERANCE) return false;
    // Not past either end of the lane (beyond it is the junction, checked above, or the map's edge),
    // except by a hair: where a lane meets a junction their edges only touch, so rounding leaves slivers.
    const first = proj.segment === 0 && proj.t <= 0;
    const last = proj.segment === lane.points.length - 2 && proj.t >= 1;
    if (!first && !last) return true;
    const [a, b] = first ? [lane.points[1] as Vec2, lane.points[0] as Vec2] : [lane.points[lane.points.length - 2] as Vec2, lane.points[lane.points.length - 1] as Vec2];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const along = ((p.x - b.x) * (b.x - a.x) + (p.y - b.y) * (b.y - a.y)) / len;
    const across = Math.abs((p.x - b.x) * (b.y - a.y) - (p.y - b.y) * (b.x - a.x)) / len;
    return along <= END_TOLERANCE && across <= lane.width / 2 + EDGE_TOLERANCE;
  });
}

export interface OffRoadState {
  /** A wheel was off the road in the previous step. */
  wheelOff: boolean;
  /** The car's centre was off the road in the previous step. */
  carOff: boolean;
}

export const INITIAL_OFF_ROAD_STATE: OffRoadState = { wheelOff: false, carOff: false };

export function checkOffRoad(
  state: OffRoadState,
  world: Pick<World, 'lanes' | 'junctions'>,
  car: Vec2,
  wheels: readonly Vec2[],
): { state: OffRoadState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: car.x, y: car.y };
  const carOff = !onRoad(world, car);
  const wheelOff = carOff || wheels.some((w) => !onRoad(world, w));
  if (carOff && !state.carOff) hits.push({ ruleId: RULE_IDS.offRoad, position });
  else if (wheelOff && !state.wheelOff) hits.push({ ruleId: RULE_IDS.kerb, position });
  return { state: { wheelOff, carOff }, hits };
}
