import { angleDiff } from '../math';
import { pointInPolygon, projectOnPolyline, smoothHeadingAt, type Vec2 } from '../geometry';
import type { Junction, Lane, World } from './world';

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
 */
export function laneAt(world: World, p: Vec2, carHeading: number): LaneMatch | null {
  if (junctionAt(world, p)) return null;
  let best: LaneMatch | null = null;
  let bestDiff = Infinity;
  for (const lane of world.lanes) {
    const proj = projectOnPolyline(p, lane.points);
    if (!proj || proj.distance > lane.width / 2 + LANE_MARGIN) continue;
    const heading = smoothHeadingAt(lane.points, proj, HEADING_WINDOW);
    const diff = Math.abs(angleDiff(carHeading, heading));
    if (diff > MAX_HEADING_DIFF || diff >= bestDiff) continue;
    best = { lane, heading, offset: proj.distance };
    bestDiff = diff;
  }
  return best;
}
