import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import { INITIAL_SPEEDING_STATE, checkSpeeding, type SpeedingState } from '../../../src/core/rules/speeding';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { speedFromDisplay } from '../../../src/core/units';
import { speedLimitAt } from '../../../src/core/world/speedLimits';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { Zone } from '../../../src/core/world/world';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';

const kmh = (v: number) => speedFromDisplay(v, 'kmh');
const region = parseRegionRules(euDeRules);

describe('default limits (eu-de rules.json)', () => {
  it('are 50 in town, 100 outside, and walking pace in a play street', () => {
    expect(region.speedLimits.builtUp).toBeCloseTo(kmh(50));
    expect(region.speedLimits.rural).toBeCloseTo(kmh(100));
    expect(region.speedLimits.playStreet).toBeLessThan(kmh(10));
  });

  it('need a value and a source each', () => {
    const raw = structuredClone(euDeRules) as { speedLimits: Record<string, unknown> };
    raw.speedLimits['rural'] = { value: 100 };
    expect(() => parseRegionRules(raw)).toThrow(/speedLimits\.rural: "source"/);
  });
});

describe('speedLimitAt', () => {
  const square = (x0: number, x1: number) => [{ x: x0, y: 0 }, { x: x1, y: 0 }, { x: x1, y: 100 }, { x: x0, y: 100 }];
  const zone = (type: Zone['type'], x0: number, x1: number, limit: number | null = null, direction: number | null = null): Zone => ({
    id: type,
    type,
    polygon: square(x0, x1),
    limit,
    direction,
  });
  // Town from x 0..100; a Zone 30 at 10..40; a 70 limit at 50..60; a play street at 20..30 (inside the zone).
  const zones = [zone('built-up', 0, 100), zone('speed-zone', 10, 40, kmh(30)), zone('speed-limit', 50, 60, kmh(70)), zone('play-street', 20, 30)];
  const at = (x: number, heading = 0) => speedLimitAt(zones, region.speedLimits, { x, y: 50 }, heading);

  it('uses the rural limit outside every zone', () => {
    expect(at(150)).toEqual({ limit: region.speedLimits.rural, source: 'rural' });
  });

  it('uses the most specific zone where they overlap', () => {
    expect(at(5).source).toBe('built-up');
    expect(at(15)).toEqual({ limit: kmh(30), source: 'speed-zone' });
    expect(at(25).source).toBe('play-street');
  });

  it('a signed limit wins over the town limit even when higher', () => {
    expect(at(55)).toEqual({ limit: kmh(70), source: 'speed-limit' });
  });

  it('a one-way limit only applies to traffic going its way', () => {
    const east = [zone('speed-limit', 0, 100, kmh(30), 0)];
    expect(speedLimitAt(east, region.speedLimits, { x: 50, y: 50 }, 0).source).toBe('speed-limit');
    expect(speedLimitAt(east, region.speedLimits, { x: 50, y: 50 }, Math.PI).source).toBe('rural');
  });
});

describe('checkSpeeding', () => {
  const params = { minorOver: kmh(5), seriousOver: kmh(15), minSeconds: 1 };
  const rules = { minor: true, serious: true };
  const limit = kmh(50);

  /** Speeds in km/h, one per 0.25 s step. */
  function run(speedsKmh: number[]) {
    let state: SpeedingState = INITIAL_SPEEDING_STATE;
    const hits: string[] = [];
    speedsKmh.forEach((v, i) => {
      const r = checkSpeeding(state, kmh(v), limit, { x: 0, y: 0 }, i * 0.25, params, rules);
      state = r.state;
      hits.push(...r.hits.map((h) => h.ruleId));
    });
    return hits;
  }

  it('a little over the limit is tolerated', () => {
    expect(run(Array(20).fill(54))).toEqual([]);
  });

  it('a short spike over the margin does not count', () => {
    expect(run([50, 58, 58, 50, 50])).toEqual([]);
  });

  it('staying over the margin is reported once per episode', () => {
    expect(run([...Array(10).fill(58), 50, ...Array(10).fill(58)])).toEqual(['speed.over-minor', 'speed.over-minor']);
  });

  it('dipping back inside the margin but still over the limit is the same episode', () => {
    expect(run([...Array(6).fill(58), 53, 53, ...Array(6).fill(58)])).toEqual(['speed.over-minor']);
  });

  it('a clear overrun adds a serious fault, once', () => {
    expect(run([...Array(6).fill(58), ...Array(10).fill(70)])).toEqual(['speed.over-minor', 'speed.over-serious']);
  });
});

describe('Zone 30 on the test-loop map (full drive step)', () => {
  const world = parseTiledMap(JSON.parse(testLoop));
  const scoring = parseScoringConfig(euDeScoring);

  it('the map is built-up, with a Zone 30 on the cross street', () => {
    const ctx = createDriveContext(world, region, scoring);
    const state = createDriveState(ctx, 'car-up');
    expect(state.speedLimit.source).toBe('built-up');
    expect(speedLimitAt(world.zones, region.speedLimits, { x: 128, y: 130 }, Math.PI / 2)).toEqual({
      limit: kmh(30),
      source: 'speed-zone',
    });
  });

  it('the route starts at 50, is 30 through the north-west bend (its own direction only), then 50 again', () => {
    const NORTH = -Math.PI / 2;
    const EAST = 0;
    const at = (x: number, y: number, heading: number) => speedLimitAt(world.zones, region.speedLimits, { x, y }, heading);
    expect(at(41.75, 165, NORTH).limit).toBeCloseTo(kmh(50)); // after the start sign
    expect(at(41.75, 75, NORTH)).toEqual({ limit: kmh(30), source: 'speed-limit' }); // past the 30 sign, before the bend
    expect(at(70, 41.75, EAST).source).toBe('speed-limit'); // after the bend, before the 50 sign
    expect(at(85, 41.75, EAST).limit).toBeCloseTo(kmh(50)); // past the 50 sign
    // Traffic the other way round the bend has no 30 sign, so the 30 doesn't apply to it.
    expect(at(38.25, 75, Math.PI / 2).source).toBe('built-up');
    // The signs stand on the driving side of the route.
    const signs = world.signs.filter((sg) => sg.type === 'speed-limit').map((sg) => [sg.id, sg.value]);
    expect(signs).toEqual([
      ['limit-50-start', 50],
      ['limit-30-bend', 30],
      ['limit-50-after-bend', 50],
    ]);
  });

  it('driving through the Zone 30 at 50 km/h is a serious speeding fault', () => {
    // Place the car on the southbound cross-street lane, at 50 km/h, before the zone starts.
    const ctx = createDriveContext({ ...world, pedestrians: [], signals: [], signs: [], vehicles: [] }, region, scoring);
    let state = createDriveState(ctx, 'car-up');
    state = { ...state, car: { ...state.car, x: 124.75, y: 44, heading: Math.PI / 2, speed: kmh(50) } };
    const events: string[] = [];
    for (let i = 0; i < 60 * 6; i++) {
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: state.car.speed < kmh(50) ? 0.5 : 0 }, indicatorTap: null, cameraMode: 'car-up' }, ctx, 1 / 60);
      state = r.state;
      events.push(...r.events.map((e) => e.ruleId));
    }
    expect(state.speedLimit.source).toBe('speed-zone');
    expect(events).toEqual(['speed.over-minor', 'speed.over-serious']);
  });
});
