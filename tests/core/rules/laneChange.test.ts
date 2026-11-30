import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../src/core/geometry';
import {
  INITIAL_LANE_CHANGE_STATE,
  checkLaneChanges,
  type CarPose,
  type LaneChangeState,
} from '../../../src/core/rules/laneChange';
import { INDICATOR_OFF, type IndicatorState } from '../../../src/core/sim/indicator';
import type { Marking } from '../../../src/core/world/world';

// A dashed line running north along x = 0. The car drives north (heading -PI/2).
const line: Marking = { id: 'D', type: 'dashed', width: 0.12, points: [{ x: 0, y: 100 }, { x: 0, y: 0 }], bikeEdge: false };
const byId = new Map([[line.id, line]]);
const NORTH = -Math.PI / 2;
const params = { minLeadSeconds: 2, maxStraddleSeconds: 3 };
const allRules = { noIndicator: true, late: true, straddling: true };
const touching = new Map<string, Vec2>([['D', { x: 0, y: 50 }]]);
const none = new Map<string, Vec2>();

function run(steps: { car: CarPose; contact: boolean; time: number }[], indicator: IndicatorState) {
  let state: LaneChangeState = INITIAL_LANE_CHANGE_STATE;
  const hits: string[] = [];
  for (const s of steps) {
    const r = checkLaneChanges(state, s.contact ? touching : none, byId, s.car, indicator, s.time, params, allRules);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

/** Car starts right of the line (x = 1.5) and ends left of it (x = -1.5): a lane change to the LEFT. */
const crossLeft = (start = 10) => [
  { car: { x: 1.5, y: 50, heading: NORTH }, contact: false, time: start },
  { car: { x: 0.8, y: 49, heading: NORTH }, contact: true, time: start + 0.5 },
  { car: { x: -0.8, y: 48, heading: NORTH }, contact: true, time: start + 1 },
  { car: { x: -1.5, y: 47, heading: NORTH }, contact: false, time: start + 1.5 },
];

describe('checkLaneChanges', () => {
  it('flags a lane change without an indicator', () => {
    expect(run(crossLeft(), INDICATOR_OFF)).toEqual(['lane.change-no-indicator']);
  });

  it('accepts a lane change indicated in good time', () => {
    expect(run(crossLeft(), { side: 'left', since: 5, startHeading: 0, peakYaw: 0 })).toEqual([]);
  });

  it('flags an indicator switched on too shortly before', () => {
    expect(run(crossLeft(), { side: 'left', since: 9.8, startHeading: 0, peakYaw: 0 })).toEqual(['lane.change-indicator-late']);
  });

  it('treats the wrong indicator as none', () => {
    expect(run(crossLeft(), { side: 'right', since: 0, startHeading: 0, peakYaw: 0 })).toEqual(['lane.change-no-indicator']);
  });

  it('does not count touching the line and coming back', () => {
    const steps = [
      { car: { x: 1.5, y: 50, heading: NORTH }, contact: false, time: 10 },
      { car: { x: 0.8, y: 49, heading: NORTH }, contact: true, time: 10.5 },
      { car: { x: 1.5, y: 48, heading: NORTH }, contact: false, time: 11 },
    ];
    expect(run(steps, INDICATOR_OFF)).toEqual([]);
  });

  it('flags straddling a line too long, once', () => {
    const steps = [0, 1, 2, 3, 4, 5].map((t) => ({ car: { x: 0.3, y: 50 - t, heading: NORTH }, contact: true, time: 10 + t }));
    expect(run(steps, { side: 'left', since: 0, startHeading: 0, peakYaw: 0 })).toEqual(['lane.straddling']);
  });

  it('respects disabled rules', () => {
    const r = checkLaneChanges(
      INITIAL_LANE_CHANGE_STATE,
      touching,
      byId,
      { x: 0.8, y: 49, heading: NORTH },
      INDICATOR_OFF,
      10,
      params,
      { noIndicator: false, late: false, straddling: false },
    );
    const done = checkLaneChanges(r.state, none, byId, { x: -1.5, y: 47, heading: NORTH }, INDICATOR_OFF, 11, params, {
      noIndicator: false,
      late: false,
      straddling: false,
    });
    expect(done.hits).toEqual([]);
  });
});
