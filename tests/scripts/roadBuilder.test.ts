import { describe, expect, it } from 'vitest';
import { MapBuilder, bend, type DrivingSide } from '../../scripts/roads/builder.ts';
import { parseRegionRules } from '../../src/core/region';
import { createNavPlan, createNavState } from '../../src/core/route/navigation';
import { maneuvers } from '../../src/core/route/planner';
import { parseScoringConfig } from '../../src/core/scoring/config';
import { createDriveContext } from '../../src/core/sim/drive';
import { buildRoadGraph } from '../../src/core/world/graph';
import { speedLimitAt } from '../../src/core/world/speedLimits';
import { parseTiledMap } from '../../src/core/world/tiled';
import { laneAt } from '../../src/core/world/queries';
import euDeRules from '../../src/regions/eu-de/rules.json';
import euDeScoring from '../../src/regions/eu-de/scoring.json';

const region = parseRegionRules(euDeRules);
const kmh = (v: number) => v / 3.6;

/**
 * A small town:
 *
 *      W ---- main ---- C ---- main2 ---- E
 *                       |
 *                      side
 *                       |
 *                       S
 *
 * main/main2 run west-east (y = 100), side runs south from C (x = 150).
 * C has a stop sign for `side`. A Zone 30 covers the east part; a 70 limit
 * stretch sits on `main`; a zebra on `main2`; a car drives main -> main2.
 */
function town(drivingSide: DrivingSide) {
  return new MapBuilder({ drivingSide, sizeM: 300 })
    .node('W', 20, 100)
    .node('C', 150, 100)
    .node('E', 280, 100)
    .node('S', 150, 280)
    .road('main', { from: 'W', to: 'C' })
    .road('main2', { from: 'C', to: 'E' })
    .road('side', { from: 'C', to: 'S', lanes: { fwd: 1, rev: 1 } })
    .junction('C', { type: 'stop', roads: ['side'] })
    .area('town', 'built-up', [[0, 0], [300, 0], [300, 300], [0, 300]], { townName: 'Musterstadt' })
    .area('z30', 'speed-zone', [[200, 50], [300, 50], [300, 150], [200, 150]], { limit: 30 })
    .limit('l70', 'main', 'both', 30, 90, 70, 50)
    .zebra('zebra', 'main2', 60)
    .pedestrian('ped', 'zebra', 'right', 40)
    .vehicle('car', { path: [['main', 'fwd', 1], ['main2', 'fwd', 1]], at: 10, speed: 40 })
    .start('side', 'rev', 1, 20)
    .waypoint('main2', 'fwd', 1, 30)
    .finish('main2', 'fwd', 1, 100);
}

describe('MapBuilder (right-hand traffic)', () => {
  const raw = town('right').build();
  const world = parseTiledMap(raw);

  it('produces a map the game reads: lanes in both directions, a junction, the route', () => {
    expect(world.lanes.map((l) => l.id).sort()).toEqual([
      'main-fwd-1',
      'main-rev-1',
      'main2-fwd-1',
      'main2-rev-1',
      'side-fwd-1',
      'side-rev-1',
    ]);
    expect(world.junctions.map((j) => [j.id, j.priority])).toEqual([['C', 'priority-road']]);
  });

  it('puts each direction on the right side of the road', () => {
    // main runs east; eastbound (fwd) must be south of the centre line (y > 100) in right-hand traffic.
    const fwd = world.lanes.find((l) => l.id === 'main-fwd-1')!;
    expect(fwd.points[0]!.y).toBeCloseTo(101.75);
    expect(laneAt(world, { x: 80, y: 101.75 }, 0)?.lane.id).toBe('main-fwd-1');
  });

  it('connects the roads through the junction so routes can be planned', () => {
    const graph = buildRoadGraph(world);
    const nav = createNavPlan(graph, world.route, 'right');
    const path = createNavState(nav, world.spawn.position).path;
    // Start going north on `side`, turn right onto main2 (east).
    expect(path.map((g) => g.roadId)).toEqual(['side', 'main2']);
    expect(maneuvers(path, 'right').map((m) => m.turn)).toEqual(['right']);
  });

  it('places a stop line and a stop sign on the right kerb of the approach', () => {
    const sign = world.signs.find((s) => s.type === 'stop')!;
    const line = world.markings.find((m) => m.id === sign.stopLineId)!;
    expect(line.type).toBe('stop-line');
    // Northbound traffic on `side` keeps right (east of x = 150); its sign is beyond that kerb, facing south.
    expect(sign.position.x).toBeGreaterThan(153.5);
    expect(sign.facing).toBeCloseTo(Math.PI / 2); // faces south, towards northbound traffic
    // The stop line spans only the northbound lane.
    const xs = line.points.map((p) => p.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(150);
    expect(xs[1]).toBeCloseTo(153.5);
  });

  it('signs every road where it enters and leaves a zone', () => {
    // The Zone 30 edge at x = 200 crosses main2: a start sign for eastbound, an end sign for westbound.
    const zoneSigns = world.signs.filter((s) => s.type === 'speed-zone' || s.type === 'speed-zone-end');
    expect(zoneSigns.map((s) => s.type).sort()).toEqual(['speed-zone', 'speed-zone-end']);
    expect(zoneSigns.every((s) => s.value === 30)).toBe(true);
    expect(speedLimitAt(world.zones, region.speedLimits, { x: 250, y: 101.75 }, 0)).toEqual({ limit: kmh(30), source: 'speed-zone' });
    // The town covers the whole map, so no road crosses its edge.
    expect(world.signs.some((s) => s.type === 'town')).toBe(false);
  });

  it('builds a signed limit with signs at both ends', () => {
    expect(speedLimitAt(world.zones, region.speedLimits, { x: 80, y: 101.75 }, 0).limit).toBeCloseTo(kmh(70));
    const limitSigns = world.signs.filter((s) => s.id.startsWith('l70-'));
    // Start (70) and end (50) for each direction.
    expect(limitSigns.map((s) => s.value).sort()).toEqual([50, 50, 70, 70]);
  });

  it('adds the zebra across the whole road, its pedestrian, and the traffic', () => {
    const z = world.crossings[0]!;
    expect(Math.abs(z.points[0].y - z.points[1].y)).toBeCloseTo(7);
    expect(world.pedestrians[0]).toMatchObject({ crossingId: 'zebra', startEnd: 1 });
    // The whole map drives: context creation builds the vehicle path through the junction.
    const ctx = createDriveContext(world, region, parseScoringConfig(euDeScoring));
    expect(ctx.vehiclePlans[0]!.path.spans.some((sp) => sp.junctionId === 'C')).toBe(true);
    expect(ctx.maxScore).toBeGreaterThan(0);
  });
});

describe('MapBuilder (left-hand traffic)', () => {
  const world = parseTiledMap(town('left').build());

  it('mirrors every side-dependent thing', () => {
    // Eastbound now keeps left: north of the centre line.
    expect(world.lanes.find((l) => l.id === 'main-fwd-1')!.points[0]!.y).toBeCloseTo(98.25);
    // The stop sign for northbound traffic on `side` stands on the west kerb.
    expect(world.signs.find((s) => s.type === 'stop')!.position.x).toBeLessThan(146.5);
    // Routing still works, now with the turn onto main2 crossing traffic.
    const nav = createNavPlan(buildRoadGraph(world), world.route, 'left');
    expect(createNavState(nav, world.spawn.position).path.map((g) => g.roadId)).toEqual(['side', 'main2']);
  });
});

describe('MapBuilder options', () => {
  it('one-way roads have lanes in one direction only', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 200 })
        .node('A', 10, 50)
        .node('B', 190, 50)
        .road('oneway', { from: 'A', to: 'B', lanes: { fwd: 2, rev: 0 } })
        .start('oneway', 'fwd', 2, 10)
        .build(),
    );
    expect(world.lanes.map((l) => [l.id, l.index])).toEqual([
      ['oneway-fwd-1', 1],
      ['oneway-fwd-2', 2],
    ]);
    // Lane 2 (outermost) is on the right kerb.
    expect(world.lanes[1]!.points[0]!.y).toBeGreaterThan(world.lanes[0]!.points[0]!.y);
    expect(world.markings.some((m) => m.id.includes('center'))).toBe(false);
  });

  it('a one-way road between junctions gets the one-way sign at its entry and no entry at its exit', () => {
    // A -- J1 == oneway (eastbound) == J2 -- B, with side roads so J1 and J2 are junctions.
    const b = new MapBuilder({ drivingSide: 'right', sizeM: 300 })
      .node('A', 10, 100)
      .node('J1', 100, 100)
      .node('J2', 200, 100)
      .node('B', 290, 100)
      .node('N1', 100, 10)
      .node('N2', 200, 10)
      .road('a', { from: 'A', to: 'J1' })
      .road('oneway', { from: 'J1', to: 'J2', lanes: { fwd: 1, rev: 0 } })
      .road('b', { from: 'J2', to: 'B' })
      .road('n1', { from: 'J1', to: 'N1' })
      .road('n2', { from: 'J2', to: 'N2' })
      .start('a', 'fwd', 1, 10);
    const world = parseTiledMap(b.build());
    const oneWaySign = world.signs.find((s) => s.type === 'one-way')!;
    const noEntry = world.signs.find((s) => s.type === 'no-entry')!;
    // The one-way sign faces eastbound traffic (it faces west) near J1; no entry faces westbound traffic near J2.
    expect(oneWaySign.position.x).toBeLessThan(150);
    expect(Math.cos(oneWaySign.facing)).toBeCloseTo(-1);
    expect(noEntry.position.x).toBeGreaterThan(150);
    expect(Math.cos(noEntry.facing)).toBeCloseTo(1);
    // Both stand on the right-hand kerb of the traffic they face (south for eastbound, north for westbound).
    expect(oneWaySign.position.y).toBeGreaterThan(100);
    expect(noEntry.position.y).toBeLessThan(100);
  });

  it('a pedestrian crossing at a junction lies where the pavement continues across the side road', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 200 })
        .node('W', 10, 100)
        .node('J', 100, 100)
        .node('E', 190, 100)
        .node('N', 100, 10)
        .road('w', { from: 'W', to: 'J' })
        .road('e', { from: 'J', to: 'E' })
        .road('n', { from: 'J', to: 'N' })
        .pedestrianCrossing('x', 'n', 'J')
        .pedestrian('p', 'x', 'right', 30)
        .start('w', 'fwd', 1, 10)
        .build(),
    );
    const c = world.crossings[0]!;
    expect(c).toMatchObject({ id: 'x', type: 'junction', junctionId: 'J', width: 3 });
    // Across the side road (x 96.5..103.5), a few meters north of the junction's edge.
    expect(c.points.map((p) => Math.round(p.x)).sort((a, b) => a - b)).toEqual([97, 104]);
    // The main road's north pavement (2.5 m wide beyond its 3.5 m edge) continues across: its middle is at y = 95.25.
    expect(c.points[0]!.y).toBeCloseTo(100 - 3.5 - 1.25);
    expect(world.pedestrians[0]).toMatchObject({ crossingId: 'x' });
  });

  it('the priority approaches of a give-way junction get a priority sign (Zeichen 301 by default)', () => {
    const tee = (prioritySign?: 'priority-junction' | 'priority-road' | 'none') =>
      parseTiledMap(
        new MapBuilder({ drivingSide: 'right', sizeM: 200 })
          .node('W', 10, 100)
          .node('J', 100, 100)
          .node('E', 190, 100)
          .node('S', 100, 190)
          .road('w', { from: 'W', to: 'J' })
          .road('e', { from: 'J', to: 'E' })
          .road('s', { from: 'S', to: 'J' })
          .junction('J', { type: 'give-way', roads: ['s'], ...(prioritySign ? { prioritySign } : {}) })
          .start('w', 'fwd', 1, 10)
          .build(),
      );
    const signs = tee().signs;
    expect(signs.filter((x) => x.type === 'give-way')).toHaveLength(1);
    const priority = signs.filter((x) => x.type === 'priority-junction');
    // One for each direction on the main road, facing that traffic, about 20 m before the junction.
    expect(priority.map((x) => Math.round(Math.cos(x.facing))).sort()).toEqual([-1, 1]);
    for (const x of priority) expect(Math.abs(x.position.x - 100)).toBeGreaterThan(20);
    expect(tee('priority-road').signs.filter((x) => x.type === 'priority-road')).toHaveLength(2);
    expect(tee('none').signs.map((x) => x.type)).toEqual(['give-way']);
  });

  it('a no-overtaking stretch is a zone with start and end signs, per direction', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 300 })
        .node('A', 10, 100)
        .node('B', 290, 100)
        .road('r', { from: 'A', to: 'B' })
        .noOvertaking('no-ot', 'r', 'fwd', 50, 200)
        .start('r', 'fwd', 1, 10)
        .build(),
    );
    expect(world.zones).toHaveLength(1);
    expect(world.zones[0]).toMatchObject({ id: 'no-ot', type: 'no-overtaking', limit: null });
    expect(world.zones[0]!.direction).toBeCloseTo(0);
    expect(world.signs.map((s) => [s.type, Math.round(s.position.x)])).toEqual([
      ['no-overtaking', 60],
      ['no-overtaking-end', 210],
    ]);
  });

  it('a signals junction gets a light and stop line per approach', () => {
    const world = parseTiledMap(
      new MapBuilder({ drivingSide: 'right', sizeM: 200 })
        .node('W', 10, 100)
        .node('C', 100, 100)
        .node('E', 190, 100)
        .node('N', 100, 10)
        .road('a', { from: 'W', to: 'C' })
        .road('b', { from: 'C', to: 'E' })
        .road('c', { from: 'N', to: 'C' })
        .junction('C', { type: 'signals', greenSeconds: 10, groups: { a: 'A', b: 'A', c: 'B' } })
        .start('a', 'fwd', 1, 10)
        .build(),
    );
    expect(world.signals.map((s) => s.group).sort()).toEqual(['A', 'A', 'B']);
    expect(world.markings.filter((m) => m.type === 'stop-line')).toHaveLength(3);
  });

  it('refuses unknown nodes, roads and missing signal groups', () => {
    const b = () => new MapBuilder({ drivingSide: 'right', sizeM: 100 }).node('A', 0, 0).node('B', 50, 0);
    expect(() => b().road('r', { from: 'A', to: 'Z' })).toThrow(/unknown node/);
    expect(() => b().road('r', { from: 'A', to: 'B' }).sign('x', 'fwd', 1, 'stop').start('r', 'fwd', 1, 1).build()).toThrow(
      /unknown road "x"/,
    );
  });
});

describe('bend', () => {
  it('runs from just after the start to the end, without kinks', () => {
    const pts = bend([0, 0], [10, 0], [10, 10], 8);
    expect(pts).toHaveLength(8);
    expect(pts.at(-1)).toEqual([10, 10]);
    // Leaves along start -> control, arrives along control -> end; turns a little at every point.
    const headings = [[0, 0] as const, ...pts].slice(1).map((p, i, a) => (i === 0 ? Math.atan2(p[1], p[0]) : Math.atan2(p[1] - a[i - 1]![1], p[0] - a[i - 1]![0])));
    for (let i = 1; i < headings.length; i++) {
      expect(headings[i]! - headings[i - 1]!).toBeGreaterThan(0);
      expect(headings[i]! - headings[i - 1]!).toBeLessThan(Math.PI / 12);
    }
  });
});

describe('the town (Lindenau)', () => {
  it('has no kinks: every lane turns at most 12° between pieces (bends are smooth curves)', async () => {
    const { lindenau } = await import('../../scripts/towns/eu-de.ts');
    const world = parseTiledMap(lindenau().start('l1100-w', 'fwd', 1, 20).build());
    const kinks: string[] = [];
    for (const lane of world.lanes) {
      for (let i = 1; i + 1 < lane.points.length; i++) {
        const [a, b, c] = [lane.points[i - 1]!, lane.points[i]!, lane.points[i + 1]!];
        const h1 = Math.atan2(b.y - a.y, b.x - a.x);
        const h2 = Math.atan2(c.y - b.y, c.x - b.x);
        const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
        if (turn > (12 * Math.PI) / 180) kinks.push(`${lane.id} at (${b.x.toFixed(0)}, ${b.y.toFixed(0)}): ${((turn * 180) / Math.PI).toFixed(0)}°`);
      }
    }
    expect(kinks).toEqual([]);
  });
});

describe('people in the town', () => {
  it("level routes' pedestrians walk up to their crossing along a pavement, not through the grass", async () => {
    const { onRoad } = await import('../../src/core/rules/offRoad');
    const defs = import.meta.glob<{ default: () => Record<string, unknown> }>('../../scripts/maps/l*.ts', { eager: true });
    for (const [file, mod] of Object.entries(defs)) {
      const world = parseTiledMap(mod.default());
      for (const ped of world.pedestrians.filter((p) => p.crossingId !== null && p.walkIn.length > 1)) {
        for (const p of ped.walkIn.slice(0, -1)) {
          expect(onRoad(world, p), `${file} ${ped.id} on the road`).toBe(false);
          const near = [0, 1, 2, 3].some((k) => onRoad(world, { x: p.x + 2 * Math.cos((k * Math.PI) / 2), y: p.y + 2 * Math.sin((k * Math.PI) / 2) }));
          expect(near, `${file} ${ped.id} off the pavement`).toBe(true);
        }
      }
    }
  });

  it('strollers walk the pavements: never on the road, never far from it', async () => {
    const { lindenau } = await import('../../scripts/towns/eu-de.ts');
    const { onRoad } = await import('../../src/core/rules/offRoad');
    const world = parseTiledMap(lindenau().start('l1100-w', 'fwd', 1, 20).build());
    const strollers = world.pedestrians.filter((p) => p.crossingId === null);
    expect(strollers.length).toBeGreaterThanOrEqual(10);
    for (const st of strollers) {
      for (const p of st.walkIn) {
        expect(onRoad(world, p), `${st.id} on the road`).toBe(false);
        // Within 2 m sideways of the road: a point 2 m towards the road is on it.
        const near = [0, 1, 2, 3].some((k) => onRoad(world, { x: p.x + 2 * Math.cos((k * Math.PI) / 2), y: p.y + 2 * Math.sin((k * Math.PI) / 2) }));
        expect(near, `${st.id} off the pavement`).toBe(true);
      }
    }
  });
});

describe('map definitions in scripts/maps', () => {
  const defs = import.meta.glob<{ default: () => Record<string, unknown> }>('../../scripts/maps/*.ts', { eager: true });

  it('there is at least one', () => {
    expect(Object.keys(defs).length).toBeGreaterThan(0);
  });

  for (const [file, mod] of Object.entries(defs)) {
    it(`${file} builds, parses and can be driven`, () => {
      const world = parseTiledMap(mod.default());
      const ctx = createDriveContext(world, region, parseScoringConfig(euDeScoring));
      expect(ctx.nav.vias.length).toBeGreaterThan(0);
    });
  }
});
