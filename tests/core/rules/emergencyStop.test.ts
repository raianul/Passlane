import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { checkEmergencyStop, initialEmergencyStop, obstacleCorners, type EmergencyStopInput } from '../../../src/core/rules/emergencyStop';
import { RULE_IDS } from '../../../src/core/rules/types';
import { NO_INPUT, bodyCorners, DEFAULT_CAR_PARAMS } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { ObstacleSpec } from '../../../src/core/world/world';
import { region, scoringConfig } from '../../helpers/routeDrive';

const PARAMS = { stopWithin: 25, hazardSeconds: 10 };
const RULES = { stopped: true, collision: true, hazardLights: true, hazardLightsMissing: true };
// A tree across a lane at x = 100, y = 50 (the lane runs east-west).
const TREE: ObstacleSpec = { id: 't', position: { x: 100, y: 50 }, heading: Math.PI / 2, length: 4, width: 1.6, triggerDistance: 40 };

/** One input per second at the given x along y = 50, heading east. */
function run(steps: { x: number; stopped?: boolean; hazards?: boolean }[]) {
  let state = initialEmergencyStop([TREE]);
  const ids: string[] = [];
  steps.forEach((st, i) => {
    const car = { x: st.x, y: 50, heading: 0 };
    const input: EmergencyStopInput = { time: i, position: car, body: bodyCorners(car, DEFAULT_CAR_PARAMS), stopped: st.stopped ?? false, hazardLightsOn: st.hazards ?? false };
    const r = checkEmergencyStop(state, [TREE], input, PARAMS, RULES);
    state = r.state;
    ids.push(...r.hits.map((h) => h.ruleId));
  });
  return { ids, state };
}

describe('emergency stop', () => {
  it('the obstacle is there only once the car is near', () => {
    expect(run([{ x: 0 }, { x: 50 }]).state.phases).toEqual(['hidden']);
    expect(run([{ x: 70 }]).state.phases).toEqual(['blocking']);
  });

  it('stopping before it, then hazard lights: both rewards, done', () => {
    const { ids, state } = run([{ x: 70 }, { x: 90, stopped: true }, { x: 90, stopped: true, hazards: true }]);
    expect(ids).toEqual([RULE_IDS.emergencyStopped, RULE_IDS.emergencyHazardLights]);
    expect(state.phases).toEqual(['done']);
  });

  it('no hazard lights after stopping: a fault after the time', () => {
    const steps = [{ x: 70 }, ...Array.from({ length: 15 }, () => ({ x: 90, stopped: true }))];
    expect(run(steps).ids).toEqual([RULE_IDS.emergencyStopped, RULE_IDS.emergencyHazardLightsMissing]);
  });

  it('driving into it: the collision', () => {
    expect(run([{ x: 70 }, { x: 98 }]).ids).toEqual([RULE_IDS.obstacleCollision]);
  });

  it('its outline is a rectangle round the centre, long side along its heading', () => {
    const xs = obstacleCorners(TREE).map((p) => p.x);
    const ys = obstacleCorners(TREE).map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1.6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(4);
  });
});

describe('a drive with a falling tree, at dusk', () => {
  const world = parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 420, laneWidth: 4 })
      .node('W', 0, 50)
      .node('E', 400, 50)
      .road('r', { from: 'W', to: 'E' })
      .obstacle('tree', 'r', 'fwd', 250, 40)
      .start('r', 'fwd', 1, 10)
      .finish('r', 'fwd', 1, 390)
      .dusk()
      .build(),
  );

  it('dusk calls for low beam; the stop and the hazard lights are in the maximum', () => {
    const ctx = createDriveContext(world, region, scoringConfig);
    expect(world.daylight).toBe('dusk');
    expect(ctx.lowBeamRequired).toBe(true);
    const points = (id: string) => scoringConfig.get(id)!.points;
    expect(ctx.maxScore).toBe(points(RULE_IDS.lowBeamOn) + points(RULE_IDS.emergencyStopped) + points(RULE_IDS.emergencyHazardLights));
  });

  it('too fast to stop: the car hits the tree and the run ends', () => {
    const ctx = createDriveContext(world, region, scoringConfig);
    let state = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 60 && !state.ended; i++) {
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: state.car.speed < 20 ? 1 : 0 }, indicatorTap: null, lightsTap: i === 0, cameraMode: 'north-up' }, ctx, 1 / 60);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    expect(ids).toContain(RULE_IDS.obstacleCollision);
    expect(state.ended).toBe('critical');
  });
});
