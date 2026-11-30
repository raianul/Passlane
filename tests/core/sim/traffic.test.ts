import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT, type CarInput } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import { speedFromDisplay } from '../../../src/core/units';
import { buildVehiclePath } from '../../../src/core/world/vehiclePath';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import { junctionRoadMap, tiledMap, zebraRoadMap } from '../../helpers/tiled';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);
const kmh = (v: number) => speedFromDisplay(v, 'kmh');

/** Runs a drive; `player` gives the player's input each step (default: stand still). */
function run(mapJson: unknown, seconds: number, player: (s: DriveState) => CarInput = () => NO_INPUT, watch?: (s: DriveState) => void) {
  const ctx = createDriveContext(parseTiledMap(mapJson), region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const events: string[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    const r = stepDrive(state, { car: player(state), indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
    watch?.(state);
  }
  return { state, events };
}

/** One vehicle northbound on the junction map, starting at y = 150; the player stands far behind it at y = 190. */
const northbound = (control: 'signals' | 'stop', speed = 30) =>
  junctionRoadMap(control, {
    vehicles: [{ name: 'V', x: 51.75, y: 150, lanes: 'north-in,north-out', speed }],
    start: { x: 51.75, y: 195, headingDeg: 0 },
  });

describe('vehicle paths', () => {
  const world = parseTiledMap(JSON.parse(testLoop));
  const lane = (id: string) => world.lanes.find((l) => l.id === id)!;

  it('join lanes with a curve through the junction, and know which way it turns', () => {
    const path = buildVehiclePath([lane('R2-fwd'), lane('R3-fwd-2')], world.junctions, 'test');
    const curve = path.spans.find((sp) => sp.laneId === null)!;
    expect(curve.junctionId).toBe('J-top');
    expect(curve.turn).toBe('right');
    expect(path.length).toBeGreaterThan(300);
  });

  it('refuse lanes that do not meet', () => {
    // R2-fwd ends at the top junction; R3-rev-1 starts at the bottom one.
    expect(() => buildVehiclePath([lane('R2-fwd'), lane('R3-rev-1')], world.junctions, 'test')).toThrow(/don't meet/);
  });
});

describe('traffic (full drive step)', () => {
  it('drives at its own speed, never over the limit', () => {
    // A long straight rural road (no zones): limit 100.
    const road = (speed: number) =>
      tiledMap(
        {
          lanes: [{ name: 'north', points: [[51.75, 2000], [51.75, 0]] }],
          vehicles: [{ name: 'V', x: 51.75, y: 1950, lanes: 'north', speed }],
          start: { x: 51.75, y: 1990, headingDeg: 0 },
        },
        2000,
      );
    let maxSpeed = 0;
    const { state } = run(road(50), 25, undefined, (s) => (maxSpeed = Math.max(maxSpeed, s.vehicles[0]!.speed)));
    expect(state.vehicles[0]!.speed).toBeCloseTo(kmh(50), 0);
    expect(maxSpeed).toBeLessThanOrEqual(kmh(50) + 0.01);
    // It wants 120, but the rural limit is 100.
    maxSpeed = 0;
    run(road(120), 30, undefined, (s) => (maxSpeed = Math.max(maxSpeed, s.vehicles[0]!.speed)));
    expect(maxSpeed).toBeLessThanOrEqual(kmh(100) + 0.01);
    expect(maxSpeed).toBeGreaterThan(kmh(90));
  });

  it('stops before the line at red and goes on at green', () => {
    let stoppedAt: number | null = null;
    let wentOn = false;
    run(northbound('signals'), 60, undefined, (s) => {
      const v = s.vehicles[0]!;
      const aspect = s.signalAspects.get('sig-n');
      if (v.phase === 'driving' && v.speed < 0.05 && aspect !== 'green') stoppedAt ??= v.y - 2.15;
      if (stoppedAt !== null && v.y < 45) wentOn = true;
      // It never crosses the stop line (y = 50) while the light shows red.
      if (aspect === 'red' && v.y - 2.15 < 50 && v.y > 45) throw new Error('vehicle ran the red light');
    });
    expect(stoppedAt).not.toBeNull();
    expect(stoppedAt!).toBeGreaterThan(50); // front stopped before the line
    expect(wentOn).toBe(true);
  });

  it('stands at a stop sign before going on', () => {
    let standing = 0;
    let passed = false;
    run(northbound('stop'), 40, undefined, (s) => {
      const v = s.vehicles[0]!;
      if (v.speed < 0.05 && v.y < 60) standing += DT;
      if (v.y < 40) passed = true;
    });
    expect(standing).toBeGreaterThanOrEqual(1);
    expect(passed).toBe(true);
  });

  it('waits for a pedestrian at a zebra', () => {
    // Pedestrian appears when the player (standing at y = 195) is ... never close: trigger 200 m makes them appear at once.
    const map = zebraRoadMap(true, 200, {
      vehicles: [{ name: 'V', x: 51.75, y: 120, lanes: 'north', speed: 40 }],
      start: { x: 51.75, y: 195, headingDeg: 0 },
    });
    let minGapWhileBusy = Infinity;
    run(map, 30, undefined, (s) => {
      const p = s.pedestrians[0]!;
      const front = s.vehicles[0]!.y - 2.15;
      if (p.phase === 'crossing') minGapWhileBusy = Math.min(minGapWhileBusy, front - 52);
    });
    expect(minGapWhileBusy).toBeGreaterThan(0); // never on the stripes while someone crosses
  });

  it('stops behind a standing car instead of driving into it', () => {
    // The player stands at y = 100; the vehicle comes up behind... in front: player is ahead of it.
    const map = tiledMap({
      lanes: [{ name: 'north', points: [[51.75, 200], [51.75, 0]] }],
      vehicles: [{ name: 'V', x: 51.75, y: 190, lanes: 'north', speed: 50 }],
      start: { x: 51.75, y: 100, headingDeg: 0 },
    });
    const { state, events } = run(map, 30);
    expect(events).toEqual([]);
    const gap = state.vehicles[0]!.y - state.car.y - 4.3;
    expect(gap).toBeGreaterThan(1);
    expect(state.vehicles[0]!.speed).toBeLessThan(0.1);
  });
});

describe('player rules with traffic', () => {
  /** A vehicle at 50 km/h ahead of the player on a long straight road. */
  const leadMap = tiledMap(
    {
      lanes: [{ name: 'north', points: [[51.75, 1000], [51.75, 0]] }],
      vehicles: [{ name: 'V', x: 51.75, y: 960, lanes: 'north', speed: 50 }],
      start: { x: 51.75, y: 990, headingDeg: 0 },
    },
    1000,
  );

  /** Player input that holds a bumper-to-bumper gap of `target` m behind the vehicle. */
  const hold =
    (target: number) =>
    (st: DriveState): CarInput => {
      const lead = st.vehicles[0]!;
      const gap = st.car.y - lead.y - 4.3;
      const want = lead.speed + 0.5 * (gap - target);
      return { ...NO_INPUT, throttle: st.car.speed < want ? 0.8 : 0, brake: st.car.speed > want + 0.5 ? 0.4 : 0 };
    };

  it('following too closely is a minor fault, once', () => {
    // ~8 m behind at 50 km/h is about 0.6 s.
    const { events } = run(leadMap, 25, hold(8));
    expect(events, JSON.stringify(events)).toEqual(['following.too-close']);
  });

  it('keeping a good distance is fine', () => {
    // ~35 m behind at 50 km/h is about 2.5 s.
    const { events } = run(leadMap, 25, hold(35));
    expect(events, JSON.stringify(events)).toEqual([]);
  });

  it('driving into a vehicle is critical and ends the run', () => {
    const map = tiledMap({
      lanes: [{ name: 'north', points: [[51.75, 200], [51.75, 0]] }],
      // The vehicle starts 30 s in: it waits (unseen) until then, standing where the player will hit it... so use a slow one instead.
      vehicles: [{ name: 'V', x: 51.75, y: 120, lanes: 'north', speed: 5 }],
      start: { x: 51.75, y: 190, headingDeg: 0 },
    });
    const { state, events } = run(map, 30, () => ({ ...NO_INPUT, throttle: 1 }));
    expect(events).toContain('collision.vehicle');
    expect(state.ended).toBe('critical');
  });
});

describe('traffic on the test-loop map', () => {
  it('two minutes with the player standing at the start: traffic never touches anyone', async () => {
    const { polygonsOverlap } = await import('../../../src/core/rules/collision');
    const { bodyCorners, DEFAULT_CAR_PARAMS } = await import('../../../src/core/sim/car');
    const seen = new Set<string>();
    const { events } = run(JSON.parse(testLoop), 120, undefined, (s) => {
      const driving = s.vehicles.filter((v) => v.phase === 'driving');
      for (const v of driving) seen.add(v.id);
      const bodies = driving.map((v) => bodyCorners(v, DEFAULT_CAR_PARAMS));
      for (let a = 0; a < bodies.length; a++) {
        for (let b = a + 1; b < bodies.length; b++) {
          if (polygonsOverlap(bodies[a]!, bodies[b]!)) throw new Error(`${driving[a]!.id} and ${driving[b]!.id} collided`);
        }
        // The zebra (y 98..102 on the west side) is never driven onto while someone crosses.
        const v = driving[a]!;
        const crossing = s.pedestrians.some((p) => p.phase === 'crossing');
        if (crossing && v.x < 44 && Math.abs(v.y - 100) < 2) throw new Error(`${v.id} drove onto the zebra`);
      }
    });
    // The standing player is never hit, so nothing is scored at all.
    expect(events).toEqual([]);
    expect([...seen].sort()).toEqual(['lead', 'oncoming']);
  });
});
