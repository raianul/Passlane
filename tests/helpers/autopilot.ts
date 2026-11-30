import { distanceAlong, headingOf, pointAtDistance, projectOnPolyline, type Vec2 } from '../../src/core/geometry';
import { angleDiff, clamp } from '../../src/core/math';
import { NO_INPUT, type CarInput, type CarState } from '../../src/core/sim/car';
import type { Lane } from '../../src/core/world/world';

/**
 * A simple "pure pursuit" driver for tests: steers towards a point a few
 * meters ahead on a path and holds a target speed.
 */
export function followPath(car: CarState, points: readonly Vec2[], targetSpeed: number, lookAhead = 6): CarInput {
  const proj = projectOnPolyline(car, points);
  if (!proj) return NO_INPUT;
  const target = pointAtDistance(points, distanceAlong(points, proj) + lookAhead);
  const error = angleDiff(car.heading, headingOf(car, target));
  return {
    ...NO_INPUT,
    steer: clamp(error * 3, -1, 1),
    throttle: car.speed < targetSpeed ? 0.6 : 0,
    brake: car.speed > targetSpeed + 1 ? 0.3 : 0,
  };
}

export function followLane(car: CarState, lane: Lane, targetSpeed: number, lookAhead = 6): CarInput {
  return followPath(car, lane.points, targetSpeed, lookAhead);
}
