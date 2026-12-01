import { describe, expect, it } from 'vitest';
import { INITIAL_CYCLIST_PASSING_STATE, checkCyclistPassing, type Cyclist, type CyclistPassingState } from '../../../src/core/rules/cyclistPassing';

const EAST = 0;
const car = { length: 4.3, width: 1.8 };
const params = { minTown: 1.5, minRural: 2 };

/**
 * The car overtakes a cyclist riding east at 5 m/s along y = 0; the car runs
 * along y = `carY` at 12 m/s from 20 m behind. Returns the faults.
 */
function overtake(carY: number, town: boolean, extra: Partial<Cyclist> = {}) {
  let state: CyclistPassingState = INITIAL_CYCLIST_PASSING_STATE;
  const hits: string[] = [];
  for (let t = 0; t < 8; t += 0.1) {
    const cyclist: Cyclist = { id: 'c', x: 5 * t, y: 0, heading: EAST, speed: 5, length: 1.8, width: 0.6, onCycleLane: false, ...extra };
    const r = checkCyclistPassing(state, { x: -20 + 12 * t, y: carY, heading: EAST, speed: 12 }, car, [cyclist], () => town, params);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

// Side clearance = lateral offset - 0.9 (half the car) - 0.3 (half the bike).
describe('checkCyclistPassing', () => {
  it('in town 1.5 m is enough, less is a fault once the car is past', () => {
    expect(overtake(-2.8, true)).toEqual([]); // 1.6 m
    expect(overtake(-2.4, true)).toEqual(['overtaking.cyclist-distance']); // 1.2 m
  });

  it('outside town it takes 2 m', () => {
    expect(overtake(-2.8, false)).toEqual(['overtaking.cyclist-distance']); // 1.6 m
    expect(overtake(-3.3, false)).toEqual([]); // 2.1 m
  });

  it('a standing cyclist, or one on a Radfahrstreifen, is not judged', () => {
    expect(overtake(-2.4, true, { speed: 0 })).toEqual([]);
    expect(overtake(-2.4, true, { onCycleLane: true })).toEqual([]);
  });
});
