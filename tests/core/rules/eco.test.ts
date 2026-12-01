import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { INITIAL_ECO_STATE, checkEco, type EcoInput, type EcoState } from '../../../src/core/rules/eco';
import { RULE_IDS } from '../../../src/core/rules/types';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import { DEFAULT_FUEL_PARAMS, INITIAL_FUEL, averageConsumption, fuelRate, instantConsumption, stepFuel } from '../../../src/core/sim/fuel';
import { parseTiledMap } from '../../../src/core/world/tiled';
import { region, scoringConfig } from '../../helpers/routeDrive';
import { tiledMap } from '../../helpers/tiled';

const DT = 1 / 60;
const PARAMS = { maxAccel: 2.5, harshSeconds: 1, warmupSeconds: 10, minCoastMeters: 40 };
const RULES = { harsh: true, warmup: true, coasted: true };
const BASE: Omit<EcoInput, 'time'> = { dt: DT, engineOn: true, driveAccel: 0, throttle: 0, speed: 0, position: { x: 0, y: 0 }, stoppedAtRed: false };

/** Runs the checker over `seconds` with the input `at(t)` gives; returns the rule IDs that fired. */
function run(seconds: number, at: (t: number) => Partial<EcoInput>, from: EcoState = INITIAL_ECO_STATE) {
  let state = from;
  const ids: string[] = [];
  for (let i = 1; i <= Math.round(seconds / DT); i++) {
    const time = i * DT;
    const r = checkEco(state, { ...BASE, time, ...at(time) }, PARAMS, RULES);
    state = r.state;
    ids.push(...r.hits.map((h) => h.ruleId));
  }
  return { ids, state };
}

describe('warming up at a standstill (StVO §30 Abs. 1)', () => {
  it('engine running for more than the limit before pulling away: once', () => {
    expect(run(30, () => ({})).ids).toEqual([RULE_IDS.ecoWarmup]);
  });

  it('pulling away soon after starting the engine is fine, and standing later is not judged', () => {
    expect(run(60, (t) => ({ speed: t > 3 && t < 10 ? 8 : 0 })).ids).toEqual([]);
  });

  it('with the engine off, the time does not count', () => {
    expect(run(30, (t) => ({ engineOn: t > 25 })).ids).toEqual([]);
  });
});

describe('harsh acceleration', () => {
  it('pushing harder than the limit for longer than the time: once per episode', () => {
    expect(run(3, (t) => ({ driveAccel: t < 1.5 || t > 2 ? 3 : 1, speed: 5 })).ids).toEqual([RULE_IDS.ecoHarshAcceleration]);
    expect(run(5, (t) => ({ driveAccel: t < 1.5 || t > 2 ? 3 : 1, speed: 5 })).ids).toEqual([RULE_IDS.ecoHarshAcceleration, RULE_IDS.ecoHarshAcceleration]);
  });

  it('a short push or gentle acceleration is fine', () => {
    expect(run(5, (t) => ({ driveAccel: t < 0.8 ? 3.5 : 2, speed: 5 })).ids).toEqual([]);
  });
});

describe('coasting up to a red light', () => {
  /** Throttle until `liftAt` s, then rolling at 10 m/s, stopping at red at 10 s. */
  const approach = (liftAt: number) => run(10, (t) => ({ speed: 10, throttle: t < liftAt ? 0.3 : 0, stoppedAtRed: Math.abs(t - 10) < DT / 2 }));

  it('rolling up off the throttle for long enough earns the bonus', () => {
    expect(approach(5).ids).toEqual([RULE_IDS.ecoCoasted]);
  });

  it('on the throttle until close to the light: nothing', () => {
    expect(approach(8).ids).toEqual([]);
  });
});

describe('fuel model', () => {
  const P = DEFAULT_FUEL_PARAMS;

  it('burns the idle amount standing with the engine on, and nothing with it off', () => {
    expect(fuelRate(true, 0, 0, 0, P) * 3600).toBeCloseTo(P.idleLitersPerHour);
    expect(fuelRate(false, 3, 10, 1, P)).toBe(0);
  });

  it('gaining the same speed costs more at full throttle than gently', () => {
    const toSpeed = (throttle: number, accel: number) => {
      let fuel = INITIAL_FUEL;
      let v = 0;
      while (v < 14) {
        fuel = stepFuel(fuel, fuelRate(true, accel, v, throttle, P), v, DT);
        v += accel * DT;
      }
      return fuel.liters;
    };
    // Even though the gentle run idles longer on the way.
    expect(toSpeed(1, 3.5)).toBeGreaterThan(toSpeed(0.4, 1.4) * 1.1);
  });

  it('averages only over a meaningful distance; per distance only while moving', () => {
    expect(averageConsumption({ liters: 0.01, meters: 50, rate: 0 })).toBeNull();
    expect(averageConsumption({ liters: 0.08, meters: 1000, rate: 0 })).toBeCloseTo(8);
    expect(instantConsumption(0.001, 0.2)).toBeNull();
    expect(instantConsumption(0.001, 12.5)).toBeCloseTo(8);
  });
});

describe('an eco route', () => {
  /** A straight road east, 400 m, finish at 300 m. */
  const road = (eco: boolean, fuelTarget: number | null) => {
    const b = new MapBuilder({ drivingSide: 'right', sizeM: 420 }).node('W', 0, 50).node('E', 400, 50).road('r', { from: 'W', to: 'E' }).start('r', 'fwd', 1, 10).finish('r', 'fwd', 1, 300);
    if (eco) b.eco(fuelTarget);
    return parseTiledMap(b.build());
  };
  const drive = (world: ReturnType<typeof road>, throttle: number, engineAt = 0) => {
    const ctx = createDriveContext(world, region, scoringConfig);
    let state: DriveState = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 90 && !state.ended; i++) {
      const go = state.engineOn && state.car.speed < 12;
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: go ? throttle : 0 }, indicatorTap: null, engineTap: i === engineAt, cameraMode: 'north-up' }, ctx, DT);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    return { ctx, state, ids };
  };

  it('reads eco and the fuel target from the map; a target needs eco', () => {
    expect(road(false, null).eco).toBeNull();
    expect(road(true, 9).eco).toEqual({ fuelTarget: 9 });
    const raw = tiledMap({ lanes: [{ name: 'L', roadId: 'R', width: 3.5, points: [[0, 50], [100, 50]] }], start: { x: 5, y: 50, headingDeg: 90 } }, 200);
    (raw.properties as unknown[]).push({ name: 'fuelTarget', type: 'float', value: 8 });
    expect(() => parseTiledMap(raw)).toThrow(/fuelTarget/);
  });

  it('starts with the engine off: no drive until it is started, and only at a standstill', () => {
    const ctx = createDriveContext(road(true, null), region, scoringConfig);
    let state = createDriveState(ctx, 'north-up');
    expect(state.engineOn).toBe(false);
    for (let i = 0; i < 60; i++) state = stepDrive(state, { car: { ...NO_INPUT, throttle: 1 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, DT).state;
    expect(state.car.speed).toBe(0);
    state = stepDrive(state, { car: NO_INPUT, indicatorTap: null, engineTap: true, cameraMode: 'north-up' }, ctx, DT).state;
    expect(state.engineOn).toBe(true);
    for (let i = 0; i < 60; i++) state = stepDrive(state, { car: { ...NO_INPUT, throttle: 0.5 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, DT).state;
    state = stepDrive(state, { car: NO_INPUT, indicatorTap: null, engineTap: true, cameraMode: 'north-up' }, ctx, DT).state;
    expect(state.car.speed).toBeGreaterThan(1);
    expect(state.engineOn).toBe(true);
  });

  it('other routes start with the engine running and judge no eco rules', () => {
    const { ctx, state, ids } = drive(road(false, null), 1, -1);
    expect(state.engineOn).toBe(true);
    expect(ctx.maxScore).toBe(0);
    expect(ids).toEqual([]);
  });

  it('gentle and under the target: the economical reward, which is in the maximum', () => {
    const { ctx, state, ids } = drive(road(true, 12), 0.5);
    expect(ctx.maxScore).toBe(scoringConfig.get(RULE_IDS.ecoEconomical)!.points);
    expect(state.ended).toBe('arrived');
    expect(ids).toEqual([RULE_IDS.ecoEconomical]);
  });

  it('flat out: harsh acceleration, and over a tight target', () => {
    const { state, ids } = drive(road(true, 4), 1);
    expect(state.ended).toBe('arrived');
    expect(ids).toEqual([RULE_IDS.ecoHarshAcceleration]);
  });

  it('starting the engine and waiting: warming up', () => {
    const { ids } = drive(road(true, null), 0.5, 0);
    expect(ids).toEqual([]);
    const ctx = createDriveContext(road(true, null), region, scoringConfig);
    let state = createDriveState(ctx, 'north-up');
    const fired: string[] = [];
    for (let i = 0; i < 60 * 15; i++) {
      const r = stepDrive(state, { car: NO_INPUT, indicatorTap: null, engineTap: i === 0, cameraMode: 'north-up' }, ctx, DT);
      state = r.state;
      fired.push(...r.events.map((e) => e.ruleId));
    }
    expect(fired).toEqual([RULE_IDS.ecoWarmup]);
  });
});
