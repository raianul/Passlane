import { describe, expect, it } from 'vitest';
import { MapBuilder, bend, type DrivingSide } from '../../../scripts/roads/builder.ts';
import { parseRegionRules } from '../../../src/core/region';
import { createNavPlan, createNavState, navInstruction } from '../../../src/core/route/navigation';
import { maneuvers } from '../../../src/core/route/planner';
import {
  INITIAL_MOTORWAY_STATE,
  auxiliaryLanes,
  checkMotorway,
  type MotorwayContext,
  type MotorwayState,
  type MotorwayVehicle,
} from '../../../src/core/rules/motorway';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { createDriveContext } from '../../../src/core/sim/drive';
import { buildRoadGraph } from '../../../src/core/world/graph';
import { speedLimitAt } from '../../../src/core/world/speedLimits';
import { parseTiledMap } from '../../../src/core/world/tiled';
import { laneAt } from '../../../src/core/world/queries';
import type { World } from '../../../src/core/world/world';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';

const region = parseRegionRules(euDeRules);
const kmh = (v: number) => v / 3.6;

/**
 * A motorway running east (fwd) along y = 200 with a median, and back west:
 *
 *   ramp-in (from the north) joins the acceleration lane on M1-M2;
 *   the deceleration lane on M3-M4 leads into ramp-out.
 *
 *   W ---- m1 ---- M1 == m2 (accel) == M2 ---- m3 ---- M3 == m4 (decel) == M4 ---- m5 ---- E
 */
function motorway(drivingSide: DrivingSide): World {
  const b = new MapBuilder({ drivingSide, sizeM: 1600, laneWidth: 4 })
    .node('W', 10, 200)
    .node('M1', 300, 200)
    .node('M2', 550, 200)
    .node('M3', 900, 200)
    .node('M4', 1150, 200)
    .node('E', 1590, 200)
    .node('RS', 150, 60)
    .node('RE', 1350, 60);
  const mw = { motorway: true, median: 4 } as const;
  b.road('m1', { from: 'W', to: 'M1', lanes: { fwd: 2, rev: 2 }, ...mw })
    .road('m2', { from: 'M1', to: 'M2', lanes: { fwd: 3, rev: 2 }, ...mw })
    .road('m3', { from: 'M2', to: 'M3', lanes: { fwd: 2, rev: 2 }, ...mw })
    .road('m4', { from: 'M3', to: 'M4', lanes: { fwd: 3, rev: 2 }, ...mw })
    .road('m5', { from: 'M4', to: 'E', lanes: { fwd: 2, rev: 2 }, ...mw });
  const ramp = { lanes: { fwd: 1, rev: 0 }, motorway: true } as const;
  const [jx, jy] = b.laneEnd('m2', 'fwd', 3, 'start');
  b.node('J1', jx, jy).road('ramp-in', { from: 'RS', to: 'J1', via: [[150, jy - 100], ...bend([150, jy - 100], [150, jy], [250, jy], 10)], ...ramp });
  const [ex, ey] = b.laneEnd('m4', 'fwd', 3, 'end');
  b.node('J2', ex, ey).road('ramp-out', { from: 'J2', to: 'RE', via: [...bend([ex, ey], [ex + 100, ey], [ex + 150, ey - 50], 10), [ex + 150, 100]], ...ramp });
  b.area('mw', 'motorway', [[100, 120], [1500, 120], [1500, 300], [100, 300]]);
  b.start('ramp-in', 'fwd', 1, 10).finish('ramp-out', 'fwd', 1, 100);
  return parseTiledMap(b.build());
}

describe('road builder: motorway', () => {
  for (const side of ['right', 'left'] as const) {
    it(`(${side}-hand traffic) keeps the through lanes in place across the acceleration lane, and the ramp meets it`, () => {
      const world = motorway(side);
      const lane = (id: string) => world.lanes.find((l) => l.id === id)!;
      const end = (id: string) => lane(id).points.at(-1)!;
      const start = (id: string) => lane(id).points[0]!;
      for (const i of [1, 2]) expect(Math.hypot(end(`m1-fwd-${i}`).x - start(`m2-fwd-${i}`).x, end(`m1-fwd-${i}`).y - start(`m2-fwd-${i}`).y)).toBeLessThan(0.01);
      expect(Math.hypot(end('ramp-in-fwd-1').x - start('m2-fwd-3').x, end('ramp-in-fwd-1').y - start('m2-fwd-3').y)).toBeLessThan(0.01);
      // The acceleration lane lies on the driving side of the through lanes (east-bound: south for right-hand traffic).
      expect(Math.sign(start('m2-fwd-3').y - start('m2-fwd-2').y)).toBe(side === 'right' ? 1 : -1);
      expect(world.lanes.filter((l) => l.roadId.startsWith('m')).every((l) => l.motorway)).toBe(true);
      // A solid edge line along each side of the median, and no centre line.
      expect(world.markings.filter((m) => m.id.startsWith('m1-') && m.id.includes('median-edge')).map((m) => m.type)).toEqual(['solid', 'solid']);
      expect(world.markings.some((m) => m.id.startsWith('m1-center'))).toBe(false);
    });
  }

  it('sets the acceleration and deceleration lanes off with a broad dashed line', () => {
    const world = motorway('right');
    const width = (id: string) => world.markings.find((m) => m.id === id)!.width;
    expect(width('m2-fwd-divider-2-dashed')).toBeCloseTo(0.3);
    expect(width('m4-fwd-divider-2-dashed')).toBeCloseTo(0.3);
    expect(width('m2-fwd-divider-1-dashed')).toBeLessThan(0.3);
    expect(width('m3-fwd-divider-1-dashed')).toBeLessThan(0.3);
    expect(width('m2-rev-divider-1-dashed')).toBeLessThan(0.3);
  });

  it('puts the motorway signs where the ramps cross the motorway zone', () => {
    const world = motorway('right');
    const types = world.signs.map((s) => s.type);
    expect(types).toContain('motorway');
    expect(types).toContain('motorway-end');
  });
});

describe('road graph: seams', () => {
  const world = motorway('right');
  const graph = buildRoadGraph(world);
  const group = (lane: string) => graph.groupOfLane.get(lane)!;

  it('links groups where lanes meet end to start, keeping the two directions of a road apart', () => {
    expect(group('m2-fwd-1')).toBe(group('m2-fwd-3'));
    expect(group('m2-fwd-1')).not.toBe(group('m2-rev-1'));
    expect(graph.next.get(group('ramp-in-fwd-1').id)).toEqual([group('m2-fwd-1')]);
    expect(graph.next.get(group('m4-fwd-1').id)!.map((g) => g.roadId).sort()).toEqual(['m5', 'ramp-out']);
    expect(group('m1-fwd-1').leadsInto.get('m1-fwd-2')!.id).toBe('m2-fwd-2');
  });

  it('knows acceleration and deceleration lanes', () => {
    const aux = auxiliaryLanes(graph);
    expect([...aux.acceleration]).toEqual(['m2-fwd-3']);
    expect([...aux.deceleration]).toEqual(['m4-fwd-3']);
  });

  it('plans the ramps as a merge and an exit, without junction turns', () => {
    const plan = createNavPlan(graph, world.route, 'right');
    const nav = createNavState(plan, world.spawn.position);
    expect(nav.path.map((g) => g.roadId)).toEqual(['ramp-in', 'm2', 'm3', 'm4', 'ramp-out']);
    const moves = maneuvers(nav.path, 'right');
    expect(moves.map((m) => m.seam)).toEqual(['continue', 'merge', 'continue', 'exit']);
    expect(moves.every((m) => m.turn === 'straight')).toBe(true);
    expect(moves[1]!.lanes!.map((l) => l.id)).toEqual(['m2-fwd-1', 'm2-fwd-2']);
    expect(moves[3]!.lanes!.map((l) => l.id)).toEqual(['m4-fwd-3']);
    // On the ramp: merge to the left; on the motorway: take the exit on the right.
    expect(navInstruction(nav, world.spawn.position, plan, 0)).toMatchObject({ kind: 'merge', side: 'left' });
    // On the acceleration lane still: merge; once over in the through lane, the next instruction (the exit).
    const accel = world.lanes.find((l) => l.id === 'm2-fwd-3')!.points[0]!;
    const through = world.lanes.find((l) => l.id === 'm2-fwd-2')!.points[0]!;
    const onM2 = { ...nav, position: 1 };
    expect(navInstruction(onM2, { x: accel.x + 50, y: accel.y }, plan, 0)).toMatchObject({ kind: 'merge' });
    expect(navInstruction(onM2, { x: through.x + 50, y: through.y }, plan, 0)).toMatchObject({ kind: 'exit' });
    const onMotorway = { ...nav, position: 2 };
    expect(navInstruction(onMotorway, { x: 600, y: 210 }, plan, 0)).toMatchObject({ kind: 'exit', side: 'right' });
  });

  it('counts the merge in the route maximum', () => {
    const ctx = createDriveContext(world, region, parseScoringConfig(euDeScoring));
    expect(ctx.maxScore).toBe(15);
  });

  it('has no general limit on the motorway (Germany), the rural limit off it', () => {
    expect(speedLimitAt(world.zones, region.speedLimits, { x: 700, y: 210 }, 0).limit).toBe(Infinity);
    expect(speedLimitAt(world.zones, region.speedLimits, { x: 700, y: 50 }, 0).limit).toBeCloseTo(kmh(100));
  });
});

describe('checkMotorway', () => {
  const world = motorway('right');
  const graph = buildRoadGraph(world);
  const ctx: MotorwayContext = {
    graph,
    aux: auxiliaryLanes(graph),
    zones: world.zones,
    params: { mergeGapSeconds: 1.5, queueSpeed: kmh(60), queueMargin: kmh(20), minSpeed: kmh(10), keepRightSeconds: 15, keepRightClearAhead: 250 },
    rules: { merge: true, overtakeRight: true, keepRight: true },
  };
  const EAST = 0;
  const laneY = (id: string) => world.lanes.find((l) => l.id === id)!.points[0]!.y;
  const laneOf = (x: number, y: number) => laneAt(world, { x, y }, EAST)?.lane.id ?? null;
  const car = (x: number, y: number, speed: number) => ({ x, y, heading: EAST, speed, length: 4.3 });
  const other = (id: string, x: number, y: number, speed: number, length = 4.3): MotorwayVehicle => ({ id, x, y, heading: EAST, speed, length, laneId: laneOf(x, y) });

  /** Steps the rule along a list of (car, others) frames, 1 s apart. */
  function run(frames: { car: ReturnType<typeof car>; others: MotorwayVehicle[] }[]) {
    let state: MotorwayState = INITIAL_MOTORWAY_STATE;
    const hits: string[] = [];
    frames.forEach((f, t) => {
      const r = checkMotorway(state, f.car, laneOf(f.car.x, f.car.y), f.others, t, ctx);
      state = r.state;
      hits.push(...r.hits.map((h) => h.ruleId));
    });
    return hits;
  }

  const accel = laneY('m2-fwd-3');
  const right = laneY('m2-fwd-2');
  const left = laneY('m2-fwd-1');

  describe('merging (§18 Abs. 3)', () => {
    it('into a free gap earns the reward', () => {
      expect(run([{ car: car(400, accel, 25), others: [] }, { car: car(425, right, 25), others: [other('far', 300, right, 30)] }])).toEqual(['motorway.merged']);
    });

    it('in front of a car close behind in that lane is the fault', () => {
      // 20 m behind at 30 m/s: well under 1.5 s.
      expect(run([{ car: car(400, accel, 25), others: [] }, { car: car(425, right, 25), others: [other('close', 405, right, 30)] }])).toEqual(['motorway.merge-failed']);
    });

    it('next to a car alongside is the fault', () => {
      expect(run([{ car: car(400, accel, 25), others: [] }, { car: car(425, right, 25), others: [other('beside', 427, right, 25)] }])).toEqual(['motorway.merge-failed']);
    });

    it('changing between through lanes is no merge', () => {
      expect(run([{ car: car(400, right, 25), others: [] }, { car: car(425, left, 25), others: [] }])).toEqual([]);
    });
  });

  describe('overtaking on the right (§5 Abs. 1)', () => {
    const passing = (otherSpeed: number, carSpeed: number) =>
      run([0, 1, 2, 3].map((t) => ({ car: car(620 + t * 10, laneY('m3-fwd-2'), carSpeed), others: [other('slow', 635 + t * 2, laneY('m3-fwd-1'), otherSpeed)] })));

    it('passing a vehicle in the left lane from the right lane is the fault', () => {
      expect(passing(kmh(90), kmh(120))).toContain('overtaking.right');
    });

    it('past a slow queue on the left (at most 60 km/h), slightly faster, is allowed (§7 Abs. 2a)', () => {
      expect(passing(kmh(50), kmh(65))).not.toContain('overtaking.right');
    });

    it('passing on the left is fine', () => {
      const hits = run([0, 1, 2, 3].map((t) => ({ car: car(620 + t * 10, laneY('m3-fwd-1'), kmh(120)), others: [other('slow', 635 + t * 2, laneY('m3-fwd-2'), kmh(90))] })));
      expect(hits).not.toContain('overtaking.right');
    });

    it('on the acceleration lane, driving past the through traffic is allowed (§7a Abs. 1)', () => {
      const hits = run([0, 1, 2, 3].map((t) => ({ car: car(320 + t * 10, accel, kmh(100)), others: [other('slow', 335 + t * 2, right, kmh(80))] })));
      expect(hits).not.toContain('overtaking.right');
    });
  });

  describe('keep right (§2 Abs. 2)', () => {
    const frames = (y: number, n: number, others: (t: number) => MotorwayVehicle[] = () => []) =>
      Array.from({ length: n }, (_, t) => ({ car: car(560 + t * 15, y, 30), others: others(t) }));

    it('staying in the left lane while the right one is free is one fault', () => {
      const lane1 = laneY('m3-fwd-1');
      expect(run(frames(lane1, 20)).filter((h) => h === 'lane.keep-right')).toHaveLength(1);
    });

    it('the right lane is fine', () => {
      expect(run(frames(laneY('m3-fwd-2'), 20))).toEqual([]);
    });

    it('overtaking someone in the right lane is not keeping left', () => {
      const hits = run(frames(laneY('m3-fwd-1'), 20, (t) => [other('truck', 600 + t * 15, laneY('m3-fwd-2'), 25)]));
      expect(hits).not.toContain('lane.keep-right');
    });
  });
});
