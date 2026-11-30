import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import type { RuleEvent } from '../../../src/core/rules/types';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT, type CarInput } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import { NORTH } from '../../../src/core/view/camera';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { straightRoadMap } from '../../helpers/tiled';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);

function drive(mapJson: unknown, inputs: { input: Partial<CarInput>; seconds: number }[]) {
  const ctx = createDriveContext(parseTiledMap(mapJson), region, scoring);
  let state: DriveState = createDriveState(ctx, 'car-up');
  const events: RuleEvent[] = [];
  for (const { input, seconds } of inputs) {
    const full: CarInput = { ...NO_INPUT, ...input };
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const r = stepDrive(state, full, 'car-up', ctx, DT);
      state = r.state;
      events.push(...r.events);
    }
  }
  return { state, events };
}

describe('stepDrive', () => {
  it('driving straight in lane on the test loop causes no events', () => {
    const { state, events } = drive(JSON.parse(testLoop), [{ input: { throttle: 0.5 }, seconds: 4 }]);
    expect(events).toEqual([]);
    expect(state.car.y).toBeLessThan(160);
    expect(state.camera.upHeading).toBeCloseTo(NORTH);
  });

  it('drifting across a solid center line is a serious fault, reported once', () => {
    const { events } = drive(straightRoadMap('solid'), [
      { input: { throttle: 1 }, seconds: 1.5 },
      { input: { throttle: 0.3, steer: -0.3 }, seconds: 1.2 },
      { input: { throttle: 0.3 }, seconds: 1 },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ ruleId: 'lane.solid-line', severity: 'serious', points: -30 });
  });

  it('crossing a dashed center line is not a solid-line fault', () => {
    const { events } = drive(straightRoadMap('dashed'), [
      { input: { throttle: 1 }, seconds: 1.5 },
      { input: { throttle: 0.3, steer: -0.3 }, seconds: 1.2 },
      { input: { throttle: 0.3 }, seconds: 1 },
    ]);
    expect(events).toEqual([]);
  });

  it('refuses a region whose enabled rule has no scoring entry', () => {
    expect(() => createDriveContext(parseTiledMap(straightRoadMap()), region, new Map())).toThrow(/lane\.solid-line/);
  });
});
