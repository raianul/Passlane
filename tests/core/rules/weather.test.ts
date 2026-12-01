import { describe, expect, it } from 'vitest';
import { checkSpeeding, INITIAL_SPEEDING_STATE } from '../../../src/core/rules/speeding';
import { RULE_IDS } from '../../../src/core/rules/types';
import { checkLowBeam, INITIAL_LOW_BEAM_STATE, lowBeamRequired, weatherSpeedCap, type LowBeamState } from '../../../src/core/rules/weather';
import { DEFAULT_CAR_PARAMS, NO_INPUT, createCar, stepCar, wetCarParams } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import { speedLimitAt } from '../../../src/core/world/speedLimits';
import { parseTiledMap } from '../../../src/core/world/tiled';
import { CLEAR_WEATHER, type Weather } from '../../../src/core/world/world';
import { region, scoringConfig } from '../../helpers/routeDrive';
import { tiledMap } from '../../helpers/tiled';

const KMH = 1 / 3.6;
const FOG: Weather = { kind: 'fog', visibility: 40 };
const RAIN: Weather = { kind: 'rain', visibility: 100 };
const P = { x: 0, y: 0 };

describe('weather speed cap (StVO §3 Abs. 1)', () => {
  it('caps at 50 km/h under 50 m visibility, in fog, snow or rain alike', () => {
    expect(weatherSpeedCap(FOG, 50, 50 * KMH)).toBeCloseTo(50 * KMH);
    expect(weatherSpeedCap({ kind: 'rain', visibility: 30 }, 50, 50 * KMH)).toBeCloseTo(50 * KMH);
    expect(weatherSpeedCap(RAIN, 50, 50 * KMH)).toBe(Infinity);
    expect(weatherSpeedCap(CLEAR_WEATHER, 50, 50 * KMH)).toBe(Infinity);
  });

  it('is the limit where it is lower than the signed one, with source "weather"', () => {
    const rural = speedLimitAt([], region.speedLimits, P, 0, 50 * KMH);
    expect(rural.source).toBe('weather');
    expect(rural.limit).toBeCloseTo(50 * KMH);
    expect(speedLimitAt([], region.speedLimits, P, 0).source).toBe('rural');
  });

  it('reports speeding over it under its own rule IDs', () => {
    const params = { minorOver: 5 * KMH, seriousOver: 15 * KMH, minSeconds: 0 };
    const r = checkSpeeding(INITIAL_SPEEDING_STATE, 70 * KMH, 50 * KMH, P, 0, params, { minor: true, serious: true }, {
      minor: RULE_IDS.fogSpeedMinor,
      serious: RULE_IDS.fogSpeedSerious,
    });
    expect(r.hits.map((h) => h.ruleId)).toEqual([RULE_IDS.fogSpeedMinor, RULE_IDS.fogSpeedSerious]);
  });
});

describe('low beam (StVO §17 Abs. 3)', () => {
  const params = { lowBeamVisibility: 150, minSpeed: 1 };
  const rules = { reward: true, missing: true };
  const run = (steps: [lightsOn: boolean, speed: number][]) => {
    let state: LowBeamState = INITIAL_LOW_BEAM_STATE;
    const ids: string[] = [];
    for (const [on, v] of steps) {
      const r = checkLowBeam(state, true, on, v, P, params, rules);
      state = r.state;
      ids.push(...r.hits.map((h) => h.ruleId));
    }
    return ids;
  };

  it('is required in fog and heavy rain, not in clear weather', () => {
    expect(lowBeamRequired(FOG, 150)).toBe(true);
    expect(lowBeamRequired(RAIN, 150)).toBe(true);
    expect(lowBeamRequired(CLEAR_WEATHER, 150)).toBe(false);
  });

  it('rewards it on when pulling away, once', () => {
    expect(run([[true, 0], [true, 2], [true, 10]])).toEqual([RULE_IDS.lowBeamOn]);
  });

  it('faults pulling away without it, once, even if switched on later', () => {
    expect(run([[false, 0], [false, 2], [false, 5], [true, 8], [false, 8]])).toEqual([RULE_IDS.lowBeamMissing]);
  });

  it('faults switching it off while driving, once', () => {
    expect(run([[true, 2], [false, 8], [false, 8], [true, 8], [false, 8]])).toEqual([RULE_IDS.lowBeamOn, RULE_IDS.lowBeamMissing]);
  });

  it('judges nothing when the weather does not call for it', () => {
    expect(checkLowBeam(INITIAL_LOW_BEAM_STATE, false, false, 10, P, params, rules).hits).toEqual([]);
  });
});

describe('wet road', () => {
  it('takes longer to stop', () => {
    const stopDistance = (params: typeof DEFAULT_CAR_PARAMS) => {
      let car = { ...createCar(0, 0, 0), speed: 50 * KMH };
      while (car.speed > 0) car = stepCar(car, { ...NO_INPUT, brake: 1 }, params, 1 / 60);
      return car.x;
    };
    expect(stopDistance(wetCarParams(DEFAULT_CAR_PARAMS))).toBeGreaterThan(stopDistance(DEFAULT_CAR_PARAMS) * 1.3);
  });
});

describe('a drive in fog', () => {
  const foggyRoad = (weather: { kind: string; visibility: number } | null) => {
    const raw = tiledMap({ lanes: [{ name: 'L', roadId: 'R', width: 3.5, points: [[0, 50], [2000, 50]] }], start: { x: 5, y: 50, headingDeg: 90 } }, 2000);
    if (weather) {
      (raw.properties as unknown[]).push({ name: 'weather', type: 'string', value: weather.kind }, { name: 'visibility', type: 'float', value: weather.visibility });
    }
    return parseTiledMap(raw);
  };

  it('reads weather from the map, clear by default', () => {
    expect(foggyRoad(null).weather).toEqual(CLEAR_WEATHER);
    expect(foggyRoad({ kind: 'fog', visibility: 40 }).weather).toEqual(FOG);
    expect(() => foggyRoad({ kind: 'hail', visibility: 40 })).toThrow(/weather/);
  });

  it('counts the low beam reward in the maximum score only when the weather calls for it', () => {
    const points = scoringConfig.get(RULE_IDS.lowBeamOn)!.points;
    expect(createDriveContext(foggyRoad({ kind: 'fog', visibility: 40 }), region, scoringConfig).maxScore).toBe(points);
    expect(createDriveContext(foggyRoad(null), region, scoringConfig).maxScore).toBe(0);
  });

  it('flat out on a rural road in fog without lights: no low beam, then too fast for the visibility', () => {
    const ctx = createDriveContext(foggyRoad({ kind: 'fog', visibility: 40 }), region, scoringConfig);
    let state: DriveState = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 20 && !state.ended; i++) {
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: 1 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, 1 / 60);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    expect(state.speedLimit.source).toBe('weather');
    expect(ids).toEqual([RULE_IDS.lowBeamMissing, RULE_IDS.fogSpeedMinor, RULE_IDS.fogSpeedSerious]);
  });

  it('with low beam on and at 50 km/h: only the reward', () => {
    const ctx = createDriveContext(foggyRoad({ kind: 'fog', visibility: 40 }), region, scoringConfig);
    let state: DriveState = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 20 && !state.ended; i++) {
      const throttle = state.car.speed < 45 * KMH ? 1 : 0;
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle }, indicatorTap: null, lightsTap: i === 0, cameraMode: 'north-up' }, ctx, 1 / 60);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    expect(state.lights).toBe(true);
    expect(ids).toEqual([RULE_IDS.lowBeamOn]);
  });
});
