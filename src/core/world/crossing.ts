import { dist, type Vec2 } from '../geometry';
import type { Crossing } from './world';

/**
 * Geometry of a pedestrian crossing. The crossing's walking line runs kerb
 * to kerb ("across"); the striped band extends `width / 2` either side of it
 * along the road.
 */

export interface CrossingFrame {
  crossing: Crossing;
  center: Vec2;
  /** Unit vector from points[0] to points[1] (across the road). */
  across: Vec2;
  /** Unit vector along the road, perpendicular to `across`. */
  along: Vec2;
  /** Kerb-to-kerb length, m. */
  length: number;
  /** The striped area as a 4-point polygon. */
  band: Vec2[];
}

export function crossingFrame(crossing: Crossing): CrossingFrame {
  const [a, b] = crossing.points;
  const length = dist(a, b);
  const across = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const along = { x: -across.y, y: across.x };
  const h = crossing.width / 2;
  const band = [
    { x: a.x - along.x * h, y: a.y - along.y * h },
    { x: b.x - along.x * h, y: b.y - along.y * h },
    { x: b.x + along.x * h, y: b.y + along.y * h },
    { x: a.x + along.x * h, y: a.y + along.y * h },
  ];
  return { crossing, center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, across, along, length, band };
}

/** Position of p in the crossing's frame: `across` from points[0] (0..length on the road), `along` from the walking line. */
export function crossingCoords(frame: CrossingFrame, p: Vec2): { across: number; along: number } {
  const [a] = frame.crossing.points;
  const dx = p.x - a.x;
  const dy = p.y - a.y;
  return { across: dx * frame.across.x + dy * frame.across.y, along: dx * frame.along.x + dy * frame.along.y };
}

export interface Approach {
  /** Distance from the car's front to the near edge of the striped band, m (0 or less once on it). */
  distance: number;
  /** Speed towards the crossing, m/s (negative when moving away). */
  closingSpeed: number;
}

/**
 * How a car stands towards a crossing, or null when it isn't on the road the
 * crossing spans (beside it, or past its ends) or is already past it.
 * `frontOffset` is the distance from the car's reference point to its front, m.
 */
export function approachTo(
  frame: CrossingFrame,
  car: { x: number; y: number; heading: number; speed: number },
  frontOffset: number,
): Approach | null {
  const c = crossingCoords(frame, car);
  if (c.across < 0 || c.across > frame.length) return null;
  const hx = Math.cos(car.heading);
  const hy = Math.sin(car.heading);
  // Which way along the road the car faces; +1 means towards +along.
  const facing = hx * frame.along.x + hy * frame.along.y;
  const towards = c.along < 0 ? 1 : -1;
  // The car's rear is past the walking line on the side it is heading to: already through.
  if (Math.sign(facing) !== towards) return null;
  const distance = Math.abs(c.along) - frame.crossing.width / 2 - frontOffset * Math.abs(facing);
  return { distance, closingSpeed: car.speed * facing * towards };
}
