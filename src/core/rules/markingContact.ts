import { pointInPolygon, projectOnSegment, segmentIntersection, type Vec2 } from '../geometry';
import type { Marking } from '../world/world';

/** Half the width of a tyre's contact patch, m. A wheel touches a line within this distance of its paint. */
const TYRE_HALF_WIDTH = 0.1;

/**
 * Finds every marking the car is in contact with this step. Contact means:
 * - a wheel is within paint + tyre distance of the line, or
 * - a wheel's path since the last step crossed it (fast cars can't skip a thin line), or
 * - the line runs between the wheels (the car is straddling it).
 * The last case keeps one crossing as one continuous contact while the front
 * wheels have passed the line and the rear wheels haven't reached it yet.
 *
 * Wheels are ordered front-left, front-right, rear-left, rear-right.
 * Returns marking ID -> a contact point.
 */
export function detectMarkingContacts(
  prevWheels: readonly Vec2[],
  wheels: readonly Vec2[],
  markings: readonly Marking[],
): Map<string, Vec2> {
  const contacts = new Map<string, Vec2>();
  const footprint = footprintOf(wheels);
  for (const marking of markings) {
    const point = contactPoint(marking, prevWheels, wheels, footprint);
    if (point) contacts.set(marking.id, point);
  }
  return contacts;
}

/** Wheel quadrilateral in drawing order: FL, FR, RR, RL. Empty unless there are 4 wheels. */
function footprintOf(wheels: readonly Vec2[]): Vec2[] {
  const [fl, fr, rl, rr] = wheels;
  return fl && fr && rl && rr ? [fl, fr, rr, rl] : [];
}

function contactPoint(
  marking: Marking,
  prevWheels: readonly Vec2[],
  wheels: readonly Vec2[],
  footprint: readonly Vec2[],
): Vec2 | null {
  const reach = marking.width / 2 + TYRE_HALF_WIDTH;
  const pts = marking.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i] as Vec2;
    const b = pts[i + 1] as Vec2;

    for (let w = 0; w < wheels.length; w++) {
      const now = wheels[w] as Vec2;
      const near = projectOnSegment(now, a, b);
      if (near.distance <= reach) return near.point;
      const crossed = segmentIntersection(prevWheels[w] ?? now, now, a, b);
      if (crossed) return crossed;
    }

    for (let e = 0; e < footprint.length; e++) {
      const p = footprint[e] as Vec2;
      const q = footprint[(e + 1) % footprint.length] as Vec2;
      const hit = segmentIntersection(p, q, a, b);
      if (hit) return hit;
    }
    if (footprint.length > 0 && pointInPolygon(a, footprint)) return a;
  }
  return null;
}
