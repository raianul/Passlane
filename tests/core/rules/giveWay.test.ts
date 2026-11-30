import { describe, expect, it } from 'vitest';
import { INITIAL_GIVE_WAY_STATE, checkGiveWay, yieldApproaches, type GiveWayState, type PriorityTraffic } from '../../../src/core/rules/giveWay';
import type { Junction, Lane, Sign } from '../../../src/core/world/world';

const lane = (id: string, points: { x: number; y: number }[]): Lane => ({ id, roadId: id, points, width: 3.5, index: 1 });
const sign = (type: Sign['type'], x: number, y: number, facing: number): Sign => ({
  id: `${type}-${x}-${y}`,
  type,
  position: { x, y },
  facing,
  stopLineId: null,
  value: null,
  text: null,
});

// Junction J around (50, 50). "side" comes up from the south (northbound) and ends at y = 57.
const J: Junction = { id: 'J', polygon: [{ x: 43, y: 43 }, { x: 57, y: 43 }, { x: 57, y: 57 }, { x: 43, y: 57 }], priority: 'priority-road', signalPlan: null };
const side = lane('side', [{ x: 51.75, y: 100 }, { x: 51.75, y: 57 }]);
const main = lane('main', [{ x: 0, y: 51.75 }, { x: 43, y: 51.75 }]);
const SOUTH = Math.PI / 2;
// A give-way sign beside "side", facing its (northbound) traffic, i.e. facing south.
const giveWay = sign('give-way', 54.5, 59, SOUTH);

describe('yieldApproaches', () => {
  it('finds lanes ending at a junction behind a give-way or stop sign facing them', () => {
    expect(yieldApproaches([side, main], [giveWay], [J])).toEqual([{ laneId: 'side', junctionId: 'J' }]);
    expect(yieldApproaches([side], [sign('stop', 54.5, 59, SOUTH)], [J])).toEqual([{ laneId: 'side', junctionId: 'J' }]);
  });

  it('ignores signs facing other traffic, far away, or of another type', () => {
    expect(yieldApproaches([side, main], [sign('give-way', 54.5, 59, -SOUTH)], [J])).toEqual([]);
    expect(yieldApproaches([side], [sign('give-way', 54.5, 80, SOUTH)], [J])).toEqual([]);
    expect(yieldApproaches([side], [sign('priority-road', 54.5, 59, SOUTH)], [J])).toEqual([]);
  });
});

const approaches = yieldApproaches([side, main], [giveWay], [J]);
const params = { gapSeconds: 4 };

/** Drives in from `fromLane` and enters J, with `traffic` at J when it does. */
function enter(fromLane: string, traffic: PriorityTraffic[]) {
  let state: GiveWayState = INITIAL_GIVE_WAY_STATE;
  const hits: string[] = [];
  for (const [laneId, junctionId] of [[fromLane, null], [fromLane, null], [null, 'J'], [null, 'J']] as const) {
    const r = checkGiveWay(state, { x: 51, y: 55 }, laneId, junctionId, approaches, () => traffic, params);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('checkGiveWay', () => {
  it('pulling out in front of priority traffic due within the gap is a fault, once', () => {
    expect(enter('side', [{ secondsToJunction: 2, yields: false }])).toEqual(['priority.give-way-failed']);
    expect(enter('side', [{ secondsToJunction: 0, yields: false }])).toEqual(['priority.give-way-failed']);
  });

  it('a big enough gap, traffic heading away, or traffic that must yield itself is fine', () => {
    expect(enter('side', [{ secondsToJunction: 6, yields: false }])).toEqual([]);
    expect(enter('side', [{ secondsToJunction: null, yields: false }])).toEqual([]);
    expect(enter('side', [{ secondsToJunction: 1, yields: true }])).toEqual([]);
  });

  it('coming from the priority road there is nothing to give way to', () => {
    expect(enter('main', [{ secondsToJunction: 1, yields: false }])).toEqual([]);
  });
});
