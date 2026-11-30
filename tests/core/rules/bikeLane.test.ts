import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { INITIAL_BIKE_LANE_STATE, bikeLaneAt, checkBikeLane, type BikeLaneState } from '../../../src/core/rules/bikeLane';
import { buildRoadGraph } from '../../../src/core/world/graph';
import { laneAt } from '../../../src/core/world/queries';
import { parseTiledMap } from '../../../src/core/world/tiled';

/** A straight road west-east at y = 50, two-way, with bike lanes of the given kind. */
const road = (bike: 'cycle-lane' | 'protective-strip') =>
  parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 200 })
      .node('W', 0, 50)
      .node('E', 200, 50)
      .road('r', { from: 'W', to: 'E', bike })
      .start('r', 'fwd', 1, 10)
      .build(),
  );

describe('bike lanes in the map', () => {
  const world = road('cycle-lane');

  it('lie on the kerb side of each direction, outside the car lanes', () => {
    const bikes = world.lanes.filter((l) => l.kind !== 'car');
    expect(bikes.map((l) => [l.id, l.kind])).toEqual([
      ['r-fwd-bike', 'cycle-lane'],
      ['r-rev-bike', 'cycle-lane'],
    ]);
    // Eastbound traffic keeps right (south, larger y): car lane at 51.75, bike lane beyond it.
    expect(bikes[0]!.points[0]!.y).toBeCloseTo(50 + 3.5 + 1.85 / 2);
    expect(bikes[1]!.points[0]!.y).toBeCloseTo(50 - 3.5 - 1.85 / 2);
  });

  it('a Radfahrstreifen has a solid broad edge line and Zeichen 237; a Schutzstreifen a dashed one and no sign', () => {
    expect(world.markings.filter((m) => m.bikeEdge).map((m) => [m.type, m.width])).toEqual([
      ['solid', 0.25],
      ['solid', 0.25],
    ]);
    expect(world.signs.filter((s) => s.type === 'bike-path')).toHaveLength(2);
    const strip = road('protective-strip');
    expect(strip.markings.filter((m) => m.bikeEdge).every((m) => m.type === 'dashed')).toBe(true);
    expect(strip.signs.filter((s) => s.type === 'bike-path')).toHaveLength(0);
  });

  it('are not car lanes: routing and lane matching ignore them', () => {
    const graph = buildRoadGraph(world);
    expect(graph.groups.flatMap((g) => g.lanes.map((l) => l.kind))).toEqual(['car', 'car']);
    expect(laneAt(world, { x: 100, y: 50 + 3.5 + 0.9 }, 0)).toBeNull();
    expect(bikeLaneAt(world.lanes, { x: 100, y: 50 + 3.5 + 0.9 })?.id).toBe('r-fwd-bike');
  });
});

describe('checkBikeLane', () => {
  const lanes = road('protective-strip').lanes;
  const inBike = { x: 100, y: 50 + 3.5 + 0.75 };
  const inCar = { x: 100, y: 51.75 };

  function run(steps: { p: { x: number; y: number }; t: number }[]) {
    let state: BikeLaneState = INITIAL_BIKE_LANE_STATE;
    const hits: string[] = [];
    for (const { p, t } of steps) {
      const r = checkBikeLane(state, lanes, p, t, { maxSeconds: 2 });
      state = r.state;
      hits.push(...r.hits.map((h) => h.ruleId));
    }
    return hits;
  }

  it('briefly over the strip (when needed) is fine', () => {
    expect(run([{ p: inCar, t: 0 }, { p: inBike, t: 1 }, { p: inBike, t: 2.5 }, { p: inCar, t: 3 }])).toEqual([]);
  });

  it('driving in it longer is one fault per time in it', () => {
    expect(
      run([
        { p: inBike, t: 0 },
        { p: inBike, t: 2.5 },
        { p: inBike, t: 5 },
        { p: inCar, t: 6 },
        { p: inBike, t: 7 },
        { p: inBike, t: 9.5 },
      ]),
    ).toEqual(['lane.bike-lane', 'lane.bike-lane']);
  });
});

describe('in a drive', () => {
  it('moving over onto a Schutzstreifen briefly is no lane change; staying on it is the bike-lane fault', async () => {
    const { parseRegionRules } = await import('../../../src/core/region');
    const { parseScoringConfig } = await import('../../../src/core/scoring/config');
    const { createDriveContext, createDriveState, stepDrive } = await import('../../../src/core/sim/drive');
    const { followPath } = await import('../../helpers/autopilot');
    const rules = (await import('../../../src/regions/eu-de/rules.json')).default;
    const scoring = (await import('../../../src/regions/eu-de/scoring.json')).default;
    const ctx = createDriveContext(road('protective-strip'), parseRegionRules(rules), parseScoringConfig(scoring));
    const run = (path: { x: number; y: number }[]) => {
      let state = createDriveState(ctx, 'car-up');
      const events: string[] = [];
      for (let i = 0; i < 12 * 60; i++) {
        const r = stepDrive(state, { car: followPath(state.car, path, 8), indicatorTap: null, cameraMode: 'car-up' }, ctx, 1 / 60);
        state = r.state;
        events.push(...r.events.map((e) => e.ruleId));
      }
      return events;
    };
    const strip = 50 + 3.5 + 0.75;
    // Over onto the strip for about a second, then back.
    expect(run([{ x: 0, y: 51.75 }, { x: 40, y: 51.75 }, { x: 46, y: strip }, { x: 50, y: strip }, { x: 56, y: 51.75 }, { x: 200, y: 51.75 }])).toEqual([]);
    // Along the strip.
    expect(run([{ x: 0, y: 51.75 }, { x: 40, y: 51.75 }, { x: 48, y: strip }, { x: 200, y: strip }])).toEqual(['lane.bike-lane']);
  });
});
