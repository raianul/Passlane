import { angleDiff } from '../math';
import type { Vec2 } from '../geometry';

/**
 * Where a car's front stands relative to a stop line, for traffic in one
 * direction (the way the light or sign controls). Stop lines are straight;
 * only their first and last points are used.
 */

/** Margin beyond the ends of the line within which the car still counts as on this approach, m. */
const END_MARGIN = 0.5;
/** The car must point within this angle of the controlled direction, rad. */
const MAX_HEADING_DIFF = Math.PI / 3;

/**
 * Distance from `front` to the stop line, measured along `travelHeading`:
 * positive before the line, zero on it, negative past it. Null when the
 * front is beside the line's ends or the car points another way.
 */
export function distanceToStopLine(
  line: readonly Vec2[],
  travelHeading: number,
  front: Vec2,
  carHeading: number,
): number | null {
  if (Math.abs(angleDiff(carHeading, travelHeading)) > MAX_HEADING_DIFF) return null;
  const a = line[0] as Vec2;
  const b = line[line.length - 1] as Vec2;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const lateral = (front.x - a.x) * ux + (front.y - a.y) * uy;
  if (lateral < -END_MARGIN || lateral > len + END_MARGIN) return null;
  // Normal of the line, and how directly the travel direction crosses it.
  const nx = -uy;
  const ny = ux;
  const tx = Math.cos(travelHeading);
  const ty = Math.sin(travelHeading);
  const nt = nx * tx + ny * ty;
  if (Math.abs(nt) < 1e-6) return null;
  return ((a.x - front.x) * nx + (a.y - front.y) * ny) / nt;
}

/** The car's front-center point. */
export function carFront(car: { x: number; y: number; heading: number }, length: number): Vec2 {
  return { x: car.x + (Math.cos(car.heading) * length) / 2, y: car.y + (Math.sin(car.heading) * length) / 2 };
}
