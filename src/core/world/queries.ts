import { angleDiff } from '../math';
import { pointInPolygon, projectOnPolyline, smoothHeadingAt, type Vec2 } from '../geometry';
import { isCarLane, type Junction, type Lane, type World } from './world';

/** Extra margin beyond the lane edge that still counts as "on the lane", m. */
const LANE_MARGIN = 0.5;
/** Road direction is averaged over this length, so curves made of short pieces turn smoothly, m. */
const HEADING_WINDOW = 6;
/** A lane only counts if the car points within this angle of its direction. */
const MAX_HEADING_DIFF = Math.PI / 4;

export function junctionAt(world: World, p: Vec2): Junction | null {
  return world.junctions.find((j) => pointInPolygon(p, j.polygon)) ?? null;
}

export interface LaneMatch {
  lane: Lane;
  /** Lane direction around the closest point, smoothed over a few meters. */
  heading: number;
  /** Distance from the lane centerline, m. */
  offset: number;
}

/**
 * The lane the car is driving in: the car must be within the lane (plus a
 * small margin), outside any junction, and pointing roughly the lane's way.
 * On a two-way road this picks the lane matching the car's direction.
 * A point before a lane's start or past its end is not in the lane, even if
 * it is close to the end point: lanes end at junction edges, and a car that
 * has driven past the end is in the junction or on the next lane.
 */
export function laneAt(world: World, p: Vec2, carHeading: number): LaneMatch | null {
  if (junctionAt(world, p)) return null;
  let best: LaneMatch | null = null;
  let bestDiff = Infinity;
  for (const lane of world.lanes) {
    if (!isCarLane(lane)) continue;
    const proj = projectOnPolyline(p, lane.points);
    if (!proj || proj.distance > lane.width / 2 + LANE_MARGIN || beyondEnds(p, lane.points)) continue;
    const heading = smoothHeadingAt(lane.points, proj, HEADING_WINDOW);
    const diff = Math.abs(angleDiff(carHeading, heading));
    if (diff > MAX_HEADING_DIFF || diff >= bestDiff) continue;
    best = { lane, heading, offset: proj.distance };
    bestDiff = diff;
  }
  return best;
}

/** Whether p lies before the first point or past the last point of a polyline, along its end directions. */
function beyondEnds(p: Vec2, points: readonly Vec2[]): boolean {
  const first = points[0] as Vec2;
  const second = points[1] as Vec2;
  const beforeLast = points[points.length - 2] as Vec2;
  const last = points[points.length - 1] as Vec2;
  const beforeStart = (p.x - first.x) * (second.x - first.x) + (p.y - first.y) * (second.y - first.y) < 0;
  const pastEnd = (p.x - last.x) * (last.x - beforeLast.x) + (p.y - last.y) * (last.y - beforeLast.y) > 0;
  return beforeStart || pastEnd;
}
