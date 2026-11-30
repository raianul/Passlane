import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import type { Vec2 } from '../../../src/core/geometry';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveState } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { World } from '../../../src/core/world/world';
import l2r2 from '../../../src/maps/l2-r2.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followPath } from '../../helpers/autopilot';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);
const kmh = (v: number) => v / 3.6;

/** Drives `seconds` along `path` at `speed` from a given pose; returns the rule IDs that fired. */
function drive(world: World, from: { position: Vec2; heading: number }, path: Vec2[], speed: number, seconds: number) {
  const ctx = createDriveContext({ ...world, spawn: from }, region, scoring);
  let state: DriveState = createDriveState(ctx, 'car-up');
  const events: string[] = [];
  for (let i = 0; i < seconds / DT && !state.ended; i++) {
    const r = stepDrive(state, { car: followPath(state.car, path, speed), indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { events, state };
}

describe('one-way streets in a drive (the Kirchgasse in L2-R2)', () => {
  const world = parseTiledMap(JSON.parse(l2r2));
  const mill = world.lanes.find((l) => l.id === 'kirchgasse-fwd-1')!; // one-way northbound, ends at the ring (KN)
  const end = mill.points.at(-1)!;
  const start = mill.points[0]!;

  it('driving into the one-way street past the no-entry sign is the wrong way, once', () => {
    const from = { position: { x: end.x, y: end.y + 2 }, heading: Math.PI / 2 };
    const { events } = drive(world, from, [end, start], 8, 15);
    expect(events.filter((e) => e === 'sign.wrong-way')).toHaveLength(1);
  });

  it('driving it the right way is fine', () => {
    const from = { position: { x: start.x, y: start.y - 2 }, heading: -Math.PI / 2 };
    const { events } = drive(world, from, [start, end], 8, 15);
    expect(events).not.toContain('sign.wrong-way');
  });
});

/**
 * A T-junction: the main road runs west-east at y = 100, a side road comes up
 * from the south at x = 100 and gives way. A car drives east on the main road.
 */
function tJunction(carStartSeconds: number) {
  return parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 220 })
      .node('W', 0, 100)
      .node('J', 100, 100)
      .node('E', 210, 100)
      .node('S', 100, 210)
      .road('main-w', { from: 'W', to: 'J' })
      .road('main-e', { from: 'J', to: 'E' })
      .road('side', { from: 'S', to: 'J' })
      .junction('J', { type: 'give-way', roads: ['side'] })
      .area('town', 'built-up', [[-10, -10], [230, -10], [230, 230], [-10, 230]])
      .vehicle('car', { path: [['main-w', 'fwd', 1], ['main-e', 'fwd', 1]], at: 25, speed: 45, startSeconds: carStartSeconds })
      .start('side', 'fwd', 1, 60)
      .build(),
  );
}

describe('giving way in a drive', () => {
  // Straight on across the junction from the side road, northbound.
  const run = (carStartSeconds: number) => {
    const world = tJunction(carStartSeconds);
    return drive(world, world.spawn, [world.spawn.position, { x: world.spawn.position.x, y: 0 }], kmh(30), 12);
  };

  it('pulling out in front of the car with priority is a critical fault and ends the run', () => {
    // The car reaches the junction about when the player does.
    const { events, state } = run(0);
    expect(events).toContain('priority.give-way-failed');
    expect(state.ended).toBe('critical');
  });

  it('when the car is long past, there is nothing to give way to', () => {
    const world = tJunction(0);
    const ctx = createDriveContext(world, region, scoring);
    // Wait 15 s at the line first, then go.
    let state = createDriveState(ctx, 'car-up');
    const events: string[] = [];
    const path = [world.spawn.position, { x: world.spawn.position.x, y: 0 }];
    for (let i = 0; i < 30 / DT && !state.ended; i++) {
      const input = state.time < 15 ? { ...NO_INPUT, brake: 1 } : followPath(state.car, path, kmh(30));
      const r = stepDrive(state, { car: input, indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
      state = r.state;
      events.push(...r.events.map((e) => e.ruleId));
    }
    expect(events).not.toContain('priority.give-way-failed');
  });
});

describe('no overtaking in a drive', () => {
  /** A straight road west-east at y = 50 with a slow car ahead; the ban covers x 20..180 eastbound if `banned`. */
  function road(banned: boolean) {
    const b = new MapBuilder({ drivingSide: 'right', sizeM: 260 })
      .node('W', 0, 50)
      .node('E', 250, 50)
      .road('r', { from: 'W', to: 'E' })
      .vehicle('slow', { path: [['r', 'fwd', 1]], at: 40, speed: 20 })
      .start('r', 'fwd', 1, 10);
    if (banned) b.noOvertaking('ban', 'r', 'fwd', 20, 180);
    return parseTiledMap(b.build());
  }
  // Out into the oncoming lane (y = 48.25), past the slow car, and back.
  const overtake: Vec2[] = [{ x: 10, y: 51.75 }, { x: 30, y: 51.75 }, { x: 45, y: 48.25 }, { x: 110, y: 48.25 }, { x: 125, y: 51.75 }, { x: 250, y: 51.75 }];

  it('overtaking a moving car inside the ban is a fault', () => {
    const world = road(true);
    expect(drive(world, world.spawn, overtake, kmh(50), 12).events).toContain('sign.no-overtaking');
  });

  it('without the ban the same overtake is no overtaking fault', () => {
    const world = road(false);
    expect(drive(world, world.spawn, overtake, kmh(50), 12).events).not.toContain('sign.no-overtaking');
  });
});

describe('pedestrians when turning, in a drive', () => {
  /** Main road west-east at y = 100; the player turns right (south) into "side", where someone crosses at its mouth. */
  function world() {
    return parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 220 })
        .node('W', 0, 100)
        .node('J', 100, 100)
        .node('E', 210, 100)
        .node('S', 100, 210)
        .road('main-w', { from: 'W', to: 'J' })
        .road('main-e', { from: 'J', to: 'E' })
        .road('side', { from: 'J', to: 'S' })
        .junction('J', { type: 'give-way', roads: ['side'] })
        .area('town', 'built-up', [[-10, -10], [230, -10], [230, 230], [-10, 230]])
        .pedestrianCrossing('x', 'side', 'J')
        .pedestrian('p', 'x', 'left', 30)
        .start('main-w', 'fwd', 1, 70)
        .build(),
    );
  }
  // Along the main road, then a right turn into the side road.
  const path: Vec2[] = [{ x: 0, y: 101.75 }, { x: 94, y: 101.75 }, { x: 98.25, y: 106 }, { x: 98.25, y: 210 }];

  it('driving on into the side road while the pedestrian crosses is a critical fault', () => {
    const w = world();
    const { events, state } = drive(w, w.spawn, path, kmh(20), 20);
    expect(events).toContain('turn.pedestrian-failed');
    expect(state.ended).toBe('critical');
  });

  it('waiting until they are across is fine', () => {
    const w = world();
    const ctx = createDriveContext(w, region, scoring);
    let state = createDriveState(ctx, 'car-up');
    const events: string[] = [];
    for (let i = 0; i < 30 / DT && !state.ended; i++) {
      // Stop just before the turn while anyone is waiting or crossing.
      const busy = state.pedestrians.some((p) => p.phase === 'waiting' || p.phase === 'crossing');
      const input = busy && state.car.x > 88 ? { ...NO_INPUT, brake: 1 } : followPath(state.car, path, kmh(12));
      const r = stepDrive(state, { car: input, indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
      state = r.state;
      events.push(...r.events.map((e) => e.ruleId));
    }
    expect(state.pedestrians[0]!.phase).toBe('done');
    expect(events).not.toContain('turn.pedestrian-failed');
  });
});
