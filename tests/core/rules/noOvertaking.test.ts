import { describe, expect, it } from 'vitest';
import {
  INITIAL_NO_OVERTAKING_STATE,
  checkNoOvertaking,
  inNoOvertakingZone,
  type NoOvertakingState,
  type OtherVehicle,
} from '../../../src/core/rules/noOvertaking';
import type { Zone } from '../../../src/core/world/world';

const EAST = 0;
// No overtaking eastbound for x 0..200 (a band around y = 0).
const zone: Zone = {
  id: 'NO',
  type: 'no-overtaking',
  polygon: [{ x: 0, y: -5 }, { x: 200, y: -5 }, { x: 200, y: 5 }, { x: 0, y: 5 }],
  limit: null,
  direction: EAST,
};
const params = { minSpeed: 5 / 3.6 };

/** The car moves along y = -1.75 (overtaking in the other lane) past a vehicle at y = 1.75. */
function pass(carXs: number[], other: (i: number) => OtherVehicle) {
  let state: NoOvertakingState = INITIAL_NO_OVERTAKING_STATE;
  const hits: string[] = [];
  carXs.forEach((x, i) => {
    const r = checkNoOvertaking(state, { x, y: -1.75, heading: EAST }, [other(i)], [zone], params);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  });
  return hits;
}

const slowCar = (x0: number) => (i: number): OtherVehicle => ({ id: 'slow', x: x0 + i, y: 1.75, heading: EAST, speed: 8 });

describe('checkNoOvertaking', () => {
  it('passing a moving vehicle inside the zone is a fault, once', () => {
    expect(pass([80, 90, 100, 110, 120], slowCar(100))).toEqual(['sign.no-overtaking']);
  });

  it('outside the zone, or past its end, overtaking is allowed', () => {
    expect(pass([280, 290, 300, 310], slowCar(300))).toEqual([]);
  });

  it('passing a standing vehicle is not overtaking', () => {
    expect(pass([80, 95, 110], () => ({ id: 'parked', x: 100, y: 1.75, heading: EAST, speed: 0 }))).toEqual([]);
  });

  it('oncoming vehicles are not overtaken', () => {
    expect(pass([80, 95, 110], (i) => ({ id: 'oncoming', x: 120 - i * 10, y: 1.75, heading: Math.PI, speed: 10 }))).toEqual([]);
  });

  it('the zone applies only in its direction', () => {
    expect(inNoOvertakingZone([zone], { x: 50, y: 0 }, EAST)).toBe(true);
    expect(inNoOvertakingZone([zone], { x: 50, y: 0 }, Math.PI)).toBe(false);
  });
});
