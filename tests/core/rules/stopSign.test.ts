import { describe, expect, it } from 'vitest';
import { INITIAL_STOP_SIGN_STATE, checkStopSigns, type StopSignState } from '../../../src/core/rules/stopSign';

// Northbound approach with its stop line at y = 50 (x 50 .. 53.5).
const NORTH = -Math.PI / 2;
const approach = { signId: 'STOP', stopLine: [{ x: 50, y: 50 }, { x: 53.5, y: 50 }], travelHeading: NORTH };
const params = { stopZoneMeters: 3, passMeters: 1 };
const allRules = { noStop: true, correctStop: true };

/** One step per entry: the car front's y and whether the car stands still. */
function run(steps: { y: number; stopped?: boolean }[], heading = NORTH) {
  let state: StopSignState = INITIAL_STOP_SIGN_STATE;
  const hits: string[] = [];
  for (const { y, stopped = false } of steps) {
    const r = checkStopSigns(state, [approach], { heading, stopped, front: { x: 51.75, y } }, params, allRules);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('checkStopSigns', () => {
  it('rolling through without stopping is a fault', () => {
    expect(run([{ y: 60 }, { y: 52 }, { y: 50.5 }, { y: 49.5 }, { y: 48 }])).toEqual(['sign.stop-no-stop']);
  });

  it('a full stop at the line earns the reward', () => {
    expect(run([{ y: 60 }, { y: 51 }, { y: 51, stopped: true }, { y: 49.5 }, { y: 48 }])).toEqual(['sign.stop-correct']);
  });

  it('a stop with the front just over the line still counts', () => {
    expect(run([{ y: 60 }, { y: 49.6, stopped: true }, { y: 48 }])).toEqual(['sign.stop-correct']);
  });

  it('stopping too far back does not count', () => {
    expect(run([{ y: 60 }, { y: 58, stopped: true }, { y: 52 }, { y: 48 }])).toEqual(['sign.stop-no-stop']);
  });

  it('traffic the sign does not face is not checked', () => {
    // Southbound car over the same line.
    expect(run([{ y: 40 }, { y: 49 }, { y: 52 }], Math.PI / 2)).toEqual([]);
  });
});
