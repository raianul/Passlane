import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT, type CarInput } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveContext, type DriveState } from '../../../src/core/sim/drive';
import { approachTo } from '../../../src/core/world/crossing';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { zebraRoadMap } from '../../helpers/tiled';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);

/** A driver policy: car input from the current state. Steering stays straight (the road is straight). */
type Driver = (state: DriveState, ctx: DriveContext) => CarInput;

function drive(driver: Driver, withPedestrian = true, triggerDistance = 40, seconds = 60) {
  const ctx = createDriveContext(parseTiledMap(zebraRoadMap(withPedestrian, triggerDistance)), region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const events: string[] = [];
  for (let i = 0; i < seconds / DT && state.car.y > 20; i++) {
    const r = stepDrive(state, { car: driver(state, ctx), indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { events, state };
}

const cruise = (speed: number, state: DriveState): CarInput => ({
  ...NO_INPUT,
  throttle: state.car.speed < speed ? 0.6 : 0,
  brake: state.car.speed > speed + 0.5 ? 0.3 : 0,
});

/** Distance from the car front to the zebra's band, m (null once past). */
function gap(state: DriveState, ctx: DriveContext): number | null {
  return approachTo(ctx.zebras[0]!, state.car, ctx.carParams.length / 2)?.distance ?? null;
}

const pedActive = (state: DriveState) => state.pedestrians.some((p) => p.phase === 'waiting' || p.phase === 'crossing');

/** Stops about `margin` m before the stripes while `mustWait` holds, otherwise cruises at `speed` m/s. */
const stopFor =
  (mustWait: (state: DriveState) => boolean, margin = 2, speed = 6): Driver =>
  (state, ctx) => {
    const d = gap(state, ctx);
    if (d !== null && d > 0 && mustWait(state)) {
      // Brake to stop at the margin: v² = 2 a s.
      const room = Math.max(0.01, d - margin);
      const need = (state.car.speed * state.car.speed) / (2 * room);
      if (need > 1 || d - margin < 3) return { ...NO_INPUT, brake: Math.min(1, need / ctx.carParams.brakeDecel + 0.2) };
    }
    return cruise(speed, state);
  };

describe('driving through a zebra crossing (full drive step)', () => {
  it('waiting for the pedestrian and driving on earns the yield reward', () => {
    const { events, state } = drive(stopFor(pedActive));
    expect(events).toEqual(['zebra.yield']);
    expect(state.pedestrians[0]!.phase).toBe('done');
  });

  it('coming in at 50 km/h without slowing: the pedestrian keeps waiting, and passing them is a fault', () => {
    const { events, state } = drive((s) => cruise(14, s));
    expect(events).toEqual(['zebra.passed-waiting']);
    // They are still at the kerb as the car passes, and cross afterwards.
    expect(state.pedestrians[0]!.phase).not.toBe('hidden');
  });

  it('driving on while the pedestrian is crossing is critical', () => {
    // Stops 2 m before the stripes. The pedestrian only appears then (5 m trigger) and steps
    // out in front of the standing car; the driver pulls off as soon as they have stepped out.
    let go = false;
    const stopAtZebra = stopFor(() => true);
    const { events, state: end } = drive(
      (state, ctx) => {
        if (state.car.speed === 0 && state.pedestrians[0]!.phase === 'crossing') go = true;
        return go ? cruise(6, state) : stopAtZebra(state, ctx);
      },
      true,
      5,
    );
    // A critical fault ends the run at once: nothing else happens afterwards.
    expect(events).toEqual(['zebra.passed-crossing']);
    expect(end.ended).toBe('critical');
    expect(end.score.counts.critical).toBe(1);
  });

  it('stopping with the front wheels on the stripes is a minor fault', () => {
    // No pedestrian; the driver brakes hard once the front is 1 m onto the stripes, then drives on.
    let stoppedOnce = false;
    const driver: Driver = (state, ctx) => {
      if (state.car.speed === 0 && (gap(state, ctx) ?? 1) < 0) stoppedOnce = true;
      if (!stoppedOnce && (gap(state, ctx) ?? 1) < -1) return { ...NO_INPUT, brake: 1 };
      return cruise(stoppedOnce ? 6 : 4, state);
    };
    const { events } = drive(driver, false);
    expect(events).toEqual(['zebra.stopped-on-crossing']);
  });
});
