import { describe, expect, it } from 'vitest';
import { INITIAL_OFF_ROAD_STATE, checkOffRoad, onRoad, type OffRoadState } from '../../../src/core/rules/offRoad';
import type { Junction, Lane } from '../../../src/core/world/world';

// A road west-east along y = 50 (two lanes, y 46.5..53.5) into a junction at x 100..114.
const lanes: Lane[] = [
  { id: 'e', roadId: 'r', kind: 'car', points: [{ x: 0, y: 51.75 }, { x: 100, y: 51.75 }], width: 3.5, index: 1, motorway: false },
  { id: 'w', roadId: 'r', kind: 'car', points: [{ x: 100, y: 48.25 }, { x: 0, y: 48.25 }], width: 3.5, index: 1, motorway: false },
];
const junctions: Junction[] = [
  { id: 'J', polygon: [{ x: 100, y: 43 }, { x: 114, y: 43 }, { x: 114, y: 57 }, { x: 100, y: 57 }], priority: 'give-way-right', signalPlan: null, roundaboutId: null },
];
const world = { lanes, junctions };

/** Four wheels around a car centre at (x, y), heading east. */
const wheels = (x: number, y: number) => [
  { x: x + 1.3, y: y - 0.8 },
  { x: x + 1.3, y: y + 0.8 },
  { x: x - 1.3, y: y - 0.8 },
  { x: x - 1.3, y: y + 0.8 },
];

function drive(ys: number[], x = 50) {
  let state: OffRoadState = INITIAL_OFF_ROAD_STATE;
  const hits: string[] = [];
  for (const y of ys) {
    const r = checkOffRoad(state, world, { x, y }, wheels(x, y));
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('onRoad', () => {
  it('lanes and junction areas are road; beside them is not', () => {
    expect(onRoad(world, { x: 50, y: 51 })).toBe(true);
    expect(onRoad(world, { x: 50, y: 53.7 })).toBe(true); // painted edge
    expect(onRoad(world, { x: 50, y: 55 })).toBe(false); // pavement
    expect(onRoad(world, { x: 107, y: 44 })).toBe(true); // junction
    expect(onRoad(world, { x: -5, y: 50 })).toBe(false); // beyond the lane's start
  });
});

describe('checkOffRoad', () => {
  it('staying in the lane is fine', () => {
    expect(drive([51.75, 51.75, 51])).toEqual([]);
  });

  it('a wheel on the kerb is one minor fault per time', () => {
    expect(drive([51.75, 53.2, 53.2, 51.75, 53.2])).toEqual(['road.kerb', 'road.kerb']);
  });

  it('the car itself off the road is the off-road fault (not also the kerb)', () => {
    expect(drive([51.75, 55, 56])).toEqual(['road.off-road']);
  });

  it('onto the kerb first, then off the road: both, once each', () => {
    expect(drive([51.75, 53.2, 55])).toEqual(['road.kerb', 'road.off-road']);
  });
});
