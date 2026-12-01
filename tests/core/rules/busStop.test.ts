import { describe, expect, it } from 'vitest';
import { INITIAL_BUS_STOP_STATE, checkBusStops, type BusStopState } from '../../../src/core/rules/busStop';

const bus = { id: 'bus', x: 100, y: 56, heading: 0, length: 12, width: 2.55 };
const walking = 10 / 3.6;

function pass(speed: number, y = 52, dir = 1) {
  let state: BusStopState = INITIAL_BUS_STOP_STATE;
  const hits: string[] = [];
  for (let x = dir > 0 ? 60 : 140; dir > 0 ? x < 140 : x > 60; x += dir * 0.5) {
    const r = checkBusStops(state, { x, y, speed, length: 4.3 }, [bus], { maxSpeed: walking });
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('checkBusStops', () => {
  it('passing at walking pace earns the reward; faster is the fault', () => {
    expect(pass(1.5)).toEqual(['bus.passed-carefully']);
    expect(pass(8)).toEqual(['bus.passed-too-fast']);
  });

  it('applies to oncoming traffic on the same carriageway too', () => {
    expect(pass(8, 48.5, -1)).toEqual(['bus.passed-too-fast']);
  });

  it('a road further away is not judged', () => {
    expect(pass(8, 30)).toEqual([]);
  });
});
