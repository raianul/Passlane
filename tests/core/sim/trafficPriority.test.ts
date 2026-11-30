import { describe, expect, it } from 'vitest';
import { MapBuilder, type JunctionControl, type VehicleOptions } from '../../../scripts/roads/builder.ts';
import { pointInPolygon, type Vec2 } from '../../../src/core/geometry';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followPath } from '../../helpers/autopilot';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);

/**
 * A crossroads at C (150, 150) with arms W, E, N, S, 140 m each. The player
 * parks far away on the west arm unless `playerPath` is given.
 */
function crossroads(control: JunctionControl | null, vehicles: Record<string, VehicleOptions>, playerAt = 5) {
  const b = new MapBuilder({ drivingSide: 'right', sizeM: 300 })
    .node('W', 10, 150)
    .node('E', 290, 150)
    .node('N', 150, 10)
    .node('S', 150, 290)
    .node('C', 150, 150)
    .road('w', { from: 'W', to: 'C' })
    .road('e', { from: 'C', to: 'E' })
    .road('n', { from: 'C', to: 'N' })
    .road('s', { from: 'C', to: 'S' })
    .area('town', 'built-up', [[-10, -10], [310, -10], [310, 310], [-10, 310]])
    .start('w', 'fwd', 1, playerAt);
  if (control) b.junction('C', control);
  for (const [id, v] of Object.entries(vehicles)) b.vehicle(id, v);
  return parseTiledMap(b.build());
}

/** Runs the drive; returns when each vehicle first entered the junction, and the run's events. */
function run(world: ReturnType<typeof crossroads>, seconds: number, playerPath?: Vec2[], playerSpeed = 0) {
  const ctx = createDriveContext(world, region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const junction = world.junctions[0]!.polygon;
  const entered = new Map<string, number>();
  const events: string[] = [];
  for (let i = 0; i < seconds / DT && !state.ended; i++) {
    const car = playerPath ? followPath(state.car, playerPath, playerSpeed) : { ...NO_INPUT, brake: 1 };
    const r = stepDrive(state, { car, indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
    for (const v of state.vehicles) if (v.phase === 'driving' && pointInPolygon(v, junction) && !entered.has(v.id)) entered.set(v.id, state.time);
    if (pointInPolygon(state.car, junction) && !entered.has('player')) entered.set('player', state.time);
  }
  return { entered, events };
}

// Vehicles arriving at C about the same time (each starts 100 m out at 36 km/h).
const fromSouth: VehicleOptions = { path: [['s', 'rev', 1], ['n', 'fwd', 1]], at: 30, speed: 36 };
const fromEast: VehicleOptions = { path: [['e', 'rev', 1], ['w', 'rev', 1]], at: 30, speed: 36 };
const fromNorth: VehicleOptions = { path: [['n', 'rev', 1], ['s', 'fwd', 1]], at: 30, speed: 36 };
const fromSouthTurningLeft: VehicleOptions = { path: [['s', 'rev', 1], ['w', 'rev', 1]], at: 30, speed: 36 };

describe('traffic gives way at junctions', () => {
  it('at a give-way sign it waits for traffic on the priority road', () => {
    const world = crossroads({ type: 'give-way', roads: ['s', 'n'] }, { minor: fromSouth, major: fromEast });
    const { entered, events } = run(world, 30);
    expect(entered.get('major')!).toBeLessThan(entered.get('minor')!);
    expect(events).not.toContain('collision.vehicle');
  });

  it('without signs it gives way to traffic from the right', () => {
    // Northbound from the south: the car from the east comes from its right and goes first.
    const world = crossroads(null, { fromSouth, fromEast });
    const { entered } = run(world, 30);
    expect(entered.get('fromEast')!).toBeLessThan(entered.get('fromSouth')!);
  });

  it('turning left it lets oncoming traffic through first', () => {
    // Both from the priority road: one turns left across the other.
    const world = crossroads({ type: 'give-way', roads: ['w', 'e'] }, { left: fromSouthTurningLeft, oncoming: fromNorth });
    const { entered } = run(world, 30);
    expect(entered.get('oncoming')!).toBeLessThan(entered.get('left')!);
  });

  it('it waits for the player when the player has priority', () => {
    // The player drives east along the priority road w -> e, 80 m out; a car comes up from the give-way road s, 110 m out.
    const world = crossroads({ type: 'give-way', roads: ['s', 'n'] }, { minor: fromSouth }, 60);
    const { entered, events } = run(world, 30, [{ x: 10, y: 151.75 }, { x: 290, y: 151.75 }], 36 / 3.6);
    expect(entered.get('player')!).toBeLessThan(entered.get('minor')!);
    expect(events).not.toContain('collision.vehicle');
    expect(events).not.toContain('priority.give-way-failed');
  });
});
