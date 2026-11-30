import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import type { RuleEvent } from '../../../src/core/rules/types';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT, type CarInput } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import type { IndicatorSide } from '../../../src/core/sim/indicator';
import { NORTH } from '../../../src/core/view/camera';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { straightRoadMap } from '../../helpers/tiled';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);

interface Phase {
  input?: Partial<CarInput>;
  seconds: number;
  /** Indicator tap at the start of this phase. */
  tap?: IndicatorSide;
}

function drive(mapJson: unknown, phases: Phase[]) {
  const ctx = createDriveContext(parseTiledMap(mapJson), region, scoring);
  let state: DriveState = createDriveState(ctx, 'car-up');
  const events: RuleEvent[] = [];
  for (const { input, seconds, tap } of phases) {
    const car: CarInput = { ...NO_INPUT, ...input };
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const indicatorTap = i === 0 && tap ? tap : null;
      const r = stepDrive(state, { car, indicatorTap, cameraMode: 'car-up' }, ctx, DT);
      state = r.state;
      events.push(...r.events);
    }
  }
  return { state, events };
}

/** Accelerate up the straight road, then change into the left lane (center ends at x ≈ 48.5) and straighten. */
const driftLeft = (tapLeft: boolean, waitBeforeSteer: number): Phase[] => [
  { input: { throttle: 1 }, seconds: 1.5, ...(tapLeft ? { tap: 'left' as const } : {}) },
  { input: { throttle: 0.3 }, seconds: waitBeforeSteer },
  { input: { throttle: 0.3, steer: -0.3 }, seconds: 1.6 },
  { input: { throttle: 0.3, steer: 0.3 }, seconds: 1.6 },
  { input: { throttle: 0.3 }, seconds: 1 },
];

describe('stepDrive', () => {
  it('driving straight in lane on the test loop causes no events', () => {
    const { state, events } = drive(JSON.parse(testLoop), [{ input: { throttle: 0.5 }, seconds: 4 }]);
    expect(events).toEqual([]);
    expect(state.car.y).toBeLessThan(160);
    expect(state.camera.upHeading).toBeCloseTo(NORTH);
  });

  it('drifting across a solid center line is a serious fault, reported once', () => {
    const { events } = drive(straightRoadMap('solid'), driftLeft(true, 3));
    // (The drift goes on to the far kerb too; that has its own rule.)
    expect(events.map((e) => e.ruleId).filter((id) => id.startsWith('lane.'))).toEqual(['lane.solid-line']);
    expect(events[0]).toMatchObject({ severity: 'serious', points: -30 });
  });

  it('a lane change over a dashed line without indicating is a minor fault', () => {
    const { events } = drive(straightRoadMap('dashed'), driftLeft(false, 0.5));
    expect(events.map((e) => e.ruleId)).toEqual(['lane.change-no-indicator']);
    expect(events[0]).toMatchObject({ severity: 'minor', points: -10 });
  });

  it('indicating in good time makes the lane change clean', () => {
    const { events } = drive(straightRoadMap('dashed'), driftLeft(true, 1));
    expect(events).toEqual([]);
  });

  it('indicating just before the lane change is late', () => {
    const { events } = drive(straightRoadMap('dashed'), [
      { input: { throttle: 1 }, seconds: 1.5 },
      { input: { throttle: 0.3 }, seconds: 0.3, tap: 'left' },
      { input: { throttle: 0.3, steer: -0.3 }, seconds: 1.6 },
      { input: { throttle: 0.3, steer: 0.3 }, seconds: 1.6 },
      { input: { throttle: 0.3 }, seconds: 1 },
    ]);
    expect(events.map((e) => e.ruleId)).toEqual(['lane.change-indicator-late']);
  });

  it('indicating the wrong way counts as not indicating', () => {
    const { events } = drive(straightRoadMap('dashed'), [
      { input: { throttle: 1 }, seconds: 1.5, tap: 'right' },
      { input: { throttle: 0.3 }, seconds: 1 },
      { input: { throttle: 0.3, steer: -0.3 }, seconds: 1.6 },
      { input: { throttle: 0.3, steer: 0.3 }, seconds: 1.6 },
      { input: { throttle: 0.3 }, seconds: 1 },
    ]);
    expect(events.map((e) => e.ruleId)).toEqual(['lane.change-no-indicator']);
  });

  it('refuses a region whose enabled rule has no scoring entry', () => {
    expect(() => createDriveContext(parseTiledMap(straightRoadMap()), region, new Map())).toThrow(/lane\./);
  });
});
