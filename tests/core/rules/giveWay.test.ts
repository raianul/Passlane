import { describe, expect, it } from 'vitest';
import {
  INITIAL_GIVE_WAY_STATE,
  checkGiveWay,
  junctionApproaches,
  type GiveWayState,
  type OtherAtJunction,
} from '../../../src/core/rules/giveWay';
import type { PriorityRules } from '../../../src/core/rules/priority';
import type { Junction, JunctionPriority, Lane, Sign } from '../../../src/core/world/world';

const N = -Math.PI / 2;
const E = 0;
const S = Math.PI / 2;
const W = Math.PI;
const lane = (id: string, points: { x: number; y: number }[]): Lane => ({ id, roadId: id, kind: 'car', points, width: 3.5, index: 1, motorway: false });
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
const polygon = [{ x: 43, y: 43 }, { x: 57, y: 43 }, { x: 57, y: 57 }, { x: 43, y: 57 }];
const J = (priority: JunctionPriority): Junction => ({ id: 'J', polygon, priority, signalPlan: null, roundaboutId: null });
const side = lane('side', [{ x: 51.75, y: 100 }, { x: 51.75, y: 57 }]);
const main = lane('main', [{ x: 0, y: 51.75 }, { x: 43, y: 51.75 }]);
// A give-way sign beside "side", facing its (northbound) traffic, i.e. facing south.
const giveWay = sign('give-way', 54.5, 59, S);
const de: PriorityRules = { drivingSide: 'right', fromSide: 'right' };
const params = { signGapSeconds: 4, sideGapSeconds: 4, oncomingGapSeconds: 4, bikeGapSeconds: 3 };

describe('junctionApproaches', () => {
  it('finds lanes ending at a junction, with their direction and whether a give-way or stop sign faces them', () => {
    const found = junctionApproaches([side, main], [giveWay], [J('priority-road')]);
    expect(found.map((a) => [a.laneId, a.junctionId, a.signed])).toEqual([
      ['side', 'J', true],
      ['main', 'J', false],
    ]);
    expect(found[0]!.heading).toBeCloseTo(N);
    expect(junctionApproaches([side], [sign('stop', 54.5, 59, S)], [J('priority-road')])[0]!.signed).toBe(true);
  });

  it('ignores signs facing other traffic, far away, or of another type', () => {
    for (const s of [sign('give-way', 54.5, 59, N), sign('give-way', 54.5, 80, S), sign('priority-road', 54.5, 59, S)]) {
      expect(junctionApproaches([side], [s], [J('priority-road')])[0]!.signed).toBe(false);
    }
  });
});

const other = (entryHeading: number, secondsToJunction: number | null, turn: 'left' | 'right' | 'straight' = 'straight', signed = false): OtherAtJunction => ({
  move: { entryHeading, turn, signed },
  secondsToJunction,
});

/**
 * Drives up "side" (northbound) into J with `traffic` there, then swings left
 * (west) inside it if `turnLeft`. Returns the rule IDs that fired.
 */
function drive(priority: JunctionPriority, signs: Sign[], traffic: OtherAtJunction[], turnLeft = false) {
  const approaches = junctionApproaches([side, main], signs, [J(priority)]);
  let state: GiveWayState = INITIAL_GIVE_WAY_STATE;
  const hits: string[] = [];
  const steps: [string | null, boolean, number][] = [
    ['side', false, N],
    ['side', false, N],
    [null, true, N],
    [null, true, turnLeft ? N - 0.3 : N],
    [null, true, turnLeft ? N - 0.8 : N],
  ];
  for (const [laneId, inside, heading] of steps) {
    const r = checkGiveWay(state, { x: 51, y: 55, heading, speed: 4 }, laneId, inside ? J(priority) : null, approaches, () => traffic, params, de);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('checkGiveWay', () => {
  it('at a give-way sign: pulling out in front of priority traffic due within the gap is a fault, once', () => {
    expect(drive('priority-road', [giveWay], [other(E, 2)])).toEqual(['priority.give-way-failed']);
    expect(drive('priority-road', [giveWay], [other(W, 0)])).toEqual(['priority.give-way-failed']);
  });

  it('a big enough gap, traffic heading away, or traffic that must yield itself is fine', () => {
    expect(drive('priority-road', [giveWay], [other(E, 6)])).toEqual([]);
    expect(drive('priority-road', [giveWay], [other(E, null)])).toEqual([]);
    expect(drive('priority-road', [giveWay], [other(E, 1, 'straight', true)])).toEqual([]);
  });

  it('give way to the right at an unsigned junction; traffic from the left must wait for you', () => {
    expect(drive('give-way-right', [], [other(W, 2)])).toEqual(['priority.give-way-right-failed']);
    expect(drive('give-way-right', [], [other(E, 2)])).toEqual([]);
  });

  it('turning left in front of oncoming traffic is a fault once swinging across; going straight is not', () => {
    expect(drive('signals', [], [other(S, 2)], true)).toEqual(['turn.oncoming-failed']);
    expect(drive('signals', [], [other(S, 2)], false)).toEqual([]);
    expect(drive('signals', [], [other(S, 8)], true)).toEqual([]);
  });
});
