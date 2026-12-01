import { describe, expect, it } from 'vitest';
import { INITIAL_COLLISION_STATE, checkPedestrianCollisions, circleTouchesPolygon } from '../../../src/core/rules/collision';
import { DEFAULT_CAR_PARAMS, bodyCorners, createCar } from '../../../src/core/sim/car';
import type { PedestrianPhase, PedestrianState } from '../../../src/core/sim/pedestrian';

const square = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
const ped = (x: number, y: number, phase: PedestrianPhase = 'crossing'): PedestrianState => ({
  id: 'P',
  crossingId: 'Z',
  phase,
  position: { x, y },
  heading: 0,
  since: 0,
  route: [],
  s: 0,
  cross: null,
});

describe('circleTouchesPolygon', () => {
  it('detects inside, touching and clear', () => {
    expect(circleTouchesPolygon({ x: 1, y: 1 }, 0.3, square)).toBe(true);
    expect(circleTouchesPolygon({ x: 2.2, y: 1 }, 0.3, square)).toBe(true);
    expect(circleTouchesPolygon({ x: 2.4, y: 1 }, 0.3, square)).toBe(false);
  });
});

describe('checkPedestrianCollisions', () => {
  // Car pointing east at (10, 10): front bumper at x = 12.15.
  const body = bodyCorners(createCar(10, 10, 0), DEFAULT_CAR_PARAMS);

  it('reports a pedestrian touching the car body once', () => {
    let r = checkPedestrianCollisions(INITIAL_COLLISION_STATE, body, [ped(12.3, 10)], 0.3);
    expect(r.hits.map((h) => h.ruleId)).toEqual(['collision.pedestrian']);
    r = checkPedestrianCollisions(r.state, body, [ped(12.3, 10)], 0.3);
    expect(r.hits).toEqual([]);
  });

  it('ignores pedestrians who are clear, hidden or done', () => {
    expect(checkPedestrianCollisions(INITIAL_COLLISION_STATE, body, [ped(13, 10)], 0.3).hits).toEqual([]);
    expect(checkPedestrianCollisions(INITIAL_COLLISION_STATE, body, [ped(10, 10, 'hidden')], 0.3).hits).toEqual([]);
    expect(checkPedestrianCollisions(INITIAL_COLLISION_STATE, body, [ped(10, 10, 'done')], 0.3).hits).toEqual([]);
  });
});
