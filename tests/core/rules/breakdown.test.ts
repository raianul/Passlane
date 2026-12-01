import { describe, expect, it } from 'vitest';
import { INITIAL_BREAKDOWN_STATE, checkBreakdown, engineDead, type BreakdownInput, type BreakdownState } from '../../../src/core/rules/breakdown';
import { RULE_IDS } from '../../../src/core/rules/types';
import { projectOnPolyline } from '../../../src/core/geometry';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { BreakdownSpec } from '../../../src/core/world/world';
import { careful, region, scoringConfig } from '../../helpers/routeDrive';

const PARAMS = { hazardSeconds: 5, triangleSeconds: 20 };
const RULES = { hazardLights: true, hazardLightsLate: true, stoppedAtSide: true, stoppedInLane: true, triangle: true, triangleMissing: true };
const SPEC: BreakdownSpec = { id: 'b', position: { x: 0, y: 0 }, triggerDistance: 5 };
const SPOT = { x: -100, y: 0 };

/** One input per second (the first one triggers the breakdown). */
function run(steps: Partial<BreakdownInput>[]) {
  let state: BreakdownState = INITIAL_BREAKDOWN_STATE;
  const ids: string[] = [];
  steps.forEach((st, i) => {
    const r = checkBreakdown(state, [SPEC], { time: i, position: { x: 0, y: 0 }, stopped: false, atSide: false, hazardLightsOn: false, triangleTap: false, triangleSpot: SPOT, ...st }, PARAMS, RULES);
    state = r.state;
    ids.push(...r.hits.map((h) => h.ruleId));
  });
  return { ids, state };
}

describe('breakdown (StVO §15)', () => {
  it('done right: hazard lights at once, stopped at the side, triangle out: three rewards, and over', () => {
    const { ids, state } = run([{}, { hazardLightsOn: true }, { hazardLightsOn: true }, { hazardLightsOn: true, stopped: true, atSide: true }, { hazardLightsOn: true, stopped: true, triangleTap: true }]);
    expect(ids).toEqual([RULE_IDS.breakdownHazardLights, RULE_IDS.breakdownStoppedAtSide, RULE_IDS.breakdownTriangle]);
    expect(state.phase).toBe('done');
    expect(state.triangle).toEqual(SPOT);
  });

  it('kills the engine for good', () => {
    expect(engineDead(INITIAL_BREAKDOWN_STATE)).toBe(false);
    expect(engineDead(run([{}]).state)).toBe(true);
  });

  it('hazard lights too late, stopped in the lane, no triangle: the faults', () => {
    const steps: Partial<BreakdownInput>[] = [{}, {}, {}, {}, {}, {}, {}, { stopped: true }, ...Array.from({ length: 22 }, () => ({ stopped: true }))];
    expect(run(steps).ids).toEqual([RULE_IDS.breakdownHazardLightsLate, RULE_IDS.breakdownStoppedInLane, RULE_IDS.breakdownTriangleMissing]);
  });

  it('the triangle only once stopped', () => {
    const { ids, state } = run([{}, { hazardLightsOn: true, triangleTap: true }]);
    expect(ids).toEqual([RULE_IDS.breakdownHazardLights]);
    expect(state.triangle).toBeNull();
  });
});

describe('a breakdown in a drive', () => {
  it('the engine stops and the car rolls; it cannot be restarted', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 420, laneWidth: 4 }).node('W', 0, 50).node('E', 400, 50).road('r', { from: 'W', to: 'E' }).breakdown('b', 'r', 'fwd', 100, 5).start('r', 'fwd', 1, 10).build(),
    );
    const ctx = createDriveContext(world, region, scoringConfig);
    let state = createDriveState(ctx, 'north-up');
    for (let i = 0; i < 60 * 20 && state.breakdown.phase === 'driving'; i++) {
      state = stepDrive(state, { car: { ...NO_INPUT, throttle: 0.5 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, 1 / 60).state;
    }
    expect(state.breakdown.phase).toBe('failed');
    const speed = state.car.speed;
    state = stepDrive(state, { car: { ...NO_INPUT, throttle: 1 }, indicatorTap: null, engineTap: true, cameraMode: 'north-up' }, ctx, 1 / 60).state;
    expect(state.engineOn).toBe(false);
    expect(state.car.speed).toBeLessThan(speed);
  });

  it('L7-R1: the careful driver does it by the book; the triangle stands about 100 m back', () => {
    const { ctx, state, events } = careful('l7-r1');
    expect(events).toEqual([RULE_IDS.breakdownHazardLights, RULE_IDS.breakdownStoppedAtSide, RULE_IDS.breakdownTriangle]);
    expect(ctx.maxScore).toBe(40);
    expect(state.ended).toBe('arrived');
    const t = state.breakdown.triangle!;
    expect(Math.hypot(t.x - state.car.x, t.y - state.car.y)).toBeGreaterThan(95);
  });

  it('L7-R2: on the A 71, onto the hard shoulder; the triangle goes about 200 m back', () => {
    const { ctx, state, events } = careful('l7-r2');
    expect(events).toEqual([RULE_IDS.motorwayMerged, RULE_IDS.breakdownHazardLights, RULE_IDS.breakdownStoppedAtSide, RULE_IDS.breakdownTriangle]);
    expect(state.ended).toBe('arrived');
    expect(ctx.world.lanes.some((l) => l.kind === 'shoulder' && l.motorway)).toBe(true);
    // Standing on the hard shoulder itself, not half in the lane.
    const onShoulder = ctx.world.lanes.some((l) => l.kind === 'shoulder' && projectOnPolyline(state.car, l.points)!.distance < l.width / 2);
    expect(onShoulder).toBe(true);
    const t = state.breakdown.triangle!;
    expect(Math.hypot(t.x - state.car.x, t.y - state.car.y)).toBeGreaterThan(180);
  });
});
