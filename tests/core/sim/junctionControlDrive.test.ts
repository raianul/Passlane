import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT, type CarInput } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveContext, type DriveState } from '../../../src/core/sim/drive';
import { carFront, distanceToStopLine } from '../../../src/core/world/stopLine';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { junctionRoadMap } from '../../helpers/tiled';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);
const NORTH = -Math.PI / 2;
const STOP_LINE = [{ x: 50, y: 50 }, { x: 53.5, y: 50 }];

/** A driver policy. The road is straight, so it only works the pedals. */
type Driver = (state: DriveState, ctx: DriveContext) => CarInput;

function drive(control: 'signals' | 'stop', driver: Driver, seconds = 120) {
  const ctx = createDriveContext(parseTiledMap(junctionRoadMap(control)), region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const events: string[] = [];
  for (let i = 0; i < seconds / DT && state.car.y > 20; i++) {
    const r = stepDrive(state, { car: driver(state, ctx), indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return events;
}

const cruise = (speed: number, state: DriveState): CarInput => ({
  ...NO_INPUT,
  throttle: state.car.speed < speed ? 0.6 : 0,
  brake: state.car.speed > speed + 0.5 ? 0.3 : 0,
});

/** Front's distance to the northbound stop line, m. */
const gap = (state: DriveState, ctx: DriveContext) =>
  distanceToStopLine(STOP_LINE, NORTH, carFront(state.car, ctx.carParams.length), state.car.heading) ?? -Infinity;

/** Drives at 6 m/s and stops with the front ~1 m before the line. */
const approachAndStop: Driver = (state, ctx) => {
  const d = gap(state, ctx);
  if (d > 0 && d < 1 + (state.car.speed * state.car.speed) / (2 * 3)) return { ...NO_INPUT, brake: 0.6 };
  return cruise(6, state);
};

const lightN = (state: DriveState) => state.signalAspects.get('sig-n');

describe('traffic lights (full drive step)', () => {
  it('stopping at red and going on green earns the reward', () => {
    let sawRed = false;
    let go = false;
    const events = drive('signals', (state, ctx) => {
      if (state.car.speed === 0 && lightN(state) === 'red') sawRed = true;
      if (sawRed && lightN(state) === 'green') go = true;
      return go ? cruise(6, state) : approachAndStop(state, ctx);
    });
    expect(events).toEqual(['signal.stopped-at-red']);
  });

  it('pulling off from the line while the light is red is a red light run', () => {
    let go = false;
    const events = drive('signals', (state, ctx) => {
      if (state.car.speed === 0 && lightN(state) === 'red') go = true;
      return go ? cruise(6, state) : approachAndStop(state, ctx);
    });
    expect(events).toEqual(['signal.red-run']);
  });
});

describe('stop sign (full drive step)', () => {
  it('rolling through is a fault', () => {
    expect(drive('stop', (s) => cruise(6, s))).toEqual(['sign.stop-no-stop']);
  });

  it('a full stop at the line earns the reward', () => {
    let stopped = false;
    const events = drive('stop', (state, ctx) => {
      if (state.car.speed === 0 && gap(state, ctx) < 3) stopped = true;
      return stopped ? cruise(6, state) : approachAndStop(state, ctx);
    });
    expect(events).toEqual(['sign.stop-correct']);
  });
});
