import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { RULE_IDS } from '../../../src/core/rules/types';
import { INITIAL_WARNING_LAMP_STATE, atRoadSide, checkWarningLamp, type WarningLampInput, type WarningLampState } from '../../../src/core/rules/warningLamp';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { buildRoadGraph } from '../../../src/core/world/graph';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { WarningLampSpec } from '../../../src/core/world/world';
import { careful, region, scoringConfig } from '../../helpers/routeDrive';

const PARAMS = { maxSeconds: 40, engineOffSeconds: 15 };
const RULES = { stopped: true, ignored: true, engineOff: true, engineRunning: true };
const LAMP: WarningLampSpec = { id: 'oil', kind: 'oil-pressure', position: { x: 100, y: 0 }, triggerDistance: 5 };

/** Feeds the checker one input per second; returns the hits and the last state. */
function run(inputs: Partial<WarningLampInput>[]) {
  let state: WarningLampState = INITIAL_WARNING_LAMP_STATE;
  const ids: string[] = [];
  inputs.forEach((inp, i) => {
    const r = checkWarningLamp(state, [LAMP], { time: i, position: { x: 100, y: 0 }, stopped: false, engineOn: true, atSide: false, ...inp }, PARAMS, RULES);
    state = r.state;
    ids.push(...r.hits.map((h) => h.ruleId));
  });
  return { ids, state };
}

describe('red warning lamp', () => {
  it('comes on near its point; stopping at the side, then the engine off: both rewards, and done', () => {
    const { ids, state } = run([{ position: { x: 0, y: 0 } }, {}, {}, { stopped: true, atSide: true }, { stopped: true, atSide: true }, { stopped: true, engineOn: false }]);
    expect(ids).toEqual([RULE_IDS.warningStopped, RULE_IDS.warningEngineOff]);
    expect(state.phase).toBe('done');
  });

  it('stays off until the car is near', () => {
    expect(run([{ position: { x: 0, y: 0 } }, { position: { x: 50, y: 0 } }]).state.phase).toBe('off');
  });

  it('stopping in the lane does not count; driving on past the time is a serious fault, once', () => {
    const inputs = [{}, ...Array.from({ length: 60 }, (_, i) => (i === 10 ? { stopped: true } : {}))];
    expect(run(inputs).ids).toEqual([RULE_IDS.warningIgnored]);
  });

  it('stopped at the side with the engine left running: a fault after the time', () => {
    const inputs = [{}, { stopped: true, atSide: true }, ...Array.from({ length: 20 }, () => ({ stopped: true, atSide: true }))];
    expect(run(inputs).ids).toEqual([RULE_IDS.warningStopped, RULE_IDS.warningEngineRunning]);
  });

  it('driving off and stopping again earns the stop only once', () => {
    const at = { stopped: true, atSide: true };
    const { ids } = run([{}, at, { stopped: false }, at, { ...at, engineOn: false }]);
    expect(ids).toEqual([RULE_IDS.warningStopped, RULE_IDS.warningEngineOff]);
  });
});

describe('at the side of the road', () => {
  // East-west road at y = 50 with parking strips; right-hand traffic: eastbound keeps to the south (y > 50).
  const world = parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 220, laneWidth: 4 }).node('W', 0, 50).node('E', 200, 50).road('r', { from: 'W', to: 'E', parking: true }).start('r', 'fwd', 1, 10).build(),
  );
  const graph = buildRoadGraph(world);
  const side = (y: number) => atRoadSide(world, graph, 'right', { x: 100, y }, false);

  it('in the parking strip, or at the kerb side of the lane: yes; mid-lane or towards the centre line: no', () => {
    expect(side(50 + 4 + 1.1)).toBe(true); // parking strip
    expect(side(50 + 2 + 1)).toBe(true); // lane, 1 m towards the kerb
    expect(side(50 + 2)).toBe(false); // lane centre
    expect(side(50 + 1)).toBe(false); // towards the centre line
    expect(atRoadSide(world, graph, 'right', { x: 100, y: 55.1 }, true)).toBe(false); // in a junction
  });
});

describe('a drive with the oil pressure lamp (L6-R1)', () => {
  it('the careful driver pulls over and switches off: both rewards, the maximum, and the drive ends', () => {
    const { ctx, state, events } = careful('l6-r1');
    expect(ctx.maxScore).toBe(scoringConfig.get(RULE_IDS.warningStopped)!.points + scoringConfig.get(RULE_IDS.warningEngineOff)!.points);
    expect(events).toEqual([RULE_IDS.warningStopped, RULE_IDS.warningEngineOff]);
    expect(state.ended).toBe('arrived');
  });

  it('driving on regardless: a serious fault', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 600, laneWidth: 4 }).node('W', 0, 50).node('E', 590, 50).road('r', { from: 'W', to: 'E' }).warningLamp('oil', 'r', 'fwd', 30, 5).start('r', 'fwd', 1, 10).build(),
    );
    const ctx = createDriveContext(world, region, scoringConfig);
    let state = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 60 && !state.ended; i++) {
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: state.car.speed < 5 ? 0.4 : 0 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, 1 / 60);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    expect(ids).toContain(RULE_IDS.warningIgnored);
  });
});
