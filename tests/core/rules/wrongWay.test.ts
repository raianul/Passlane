import { describe, expect, it } from 'vitest';
import { INITIAL_WRONG_WAY_STATE, checkWrongWay, oneWayLanes, type WrongWayCar, type WrongWayState } from '../../../src/core/rules/wrongWay';
import type { Lane } from '../../../src/core/world/world';

const EAST = 0;
const WEST = Math.PI;
const lane = (id: string, roadId: string, points: { x: number; y: number }[]): Lane => ({ id, roadId, kind: 'car', points, width: 3.5, index: 1, motorway: false });

// One-way road "ow" eastbound at y = 0 (x 0..100); two-way road "tw" at y = 50.
const lanes = [
  lane('ow-fwd-1', 'ow', [{ x: 0, y: 0 }, { x: 100, y: 0 }]),
  lane('tw-fwd-1', 'tw', [{ x: 0, y: 51.75 }, { x: 100, y: 51.75 }]),
  lane('tw-rev-1', 'tw', [{ x: 100, y: 48.25 }, { x: 0, y: 48.25 }]),
];
const oneWay = oneWayLanes(lanes);

function run(steps: Partial<WrongWayCar>[]) {
  let state: WrongWayState = INITIAL_WRONG_WAY_STATE;
  const hits: string[] = [];
  for (const step of steps) {
    const r = checkWrongWay(state, { x: 50, y: 0, heading: EAST, speed: 10, gear: 'D', ...step }, oneWay);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('oneWayLanes', () => {
  it('keeps only roads whose lanes all run the same way', () => {
    expect(oneWay.map((l) => l.id)).toEqual(['ow-fwd-1']);
  });
});

describe('checkWrongWay', () => {
  it('driving with the arrow is fine', () => {
    expect(run([{ x: 10 }, { x: 50 }, { x: 90 }])).toEqual([]);
  });

  it('driving against it is one fault per entry', () => {
    expect(run([{ x: 90, heading: WEST }, { x: 70, heading: WEST }, { x: 40, heading: WEST }])).toEqual(['sign.wrong-way']);
  });

  it('stopping on the wrong road does not count again; leaving and coming back does', () => {
    expect(
      run([
        { x: 90, heading: WEST },
        { x: 85, heading: WEST, speed: 0 },
        { x: 80, heading: WEST },
        { x: 50, y: 20, heading: WEST },
        { x: 40, heading: WEST },
      ]),
    ).toEqual(['sign.wrong-way', 'sign.wrong-way']);
  });

  it('two-way roads are not judged (either direction has its lane)', () => {
    expect(run([{ y: 48.25, heading: WEST }, { y: 51.75, heading: WEST }])).toEqual([]);
  });

  it('past the end of the lane (in the junction beyond) is not on the road', () => {
    expect(run([{ x: 103, heading: WEST }, { x: -3, heading: WEST }])).toEqual([]);
  });

  it('reversing is not judged', () => {
    expect(run([{ x: 60, heading: WEST, gear: 'R', speed: 2 }])).toEqual([]);
  });
});
