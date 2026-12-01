import { describe, expect, it } from 'vitest';
import { createNavPlan, createNavState, navInstruction } from '../../../src/core/route/navigation';
import { maneuvers, planPath, locate } from '../../../src/core/route/planner';
import { buildRoadGraph, classifyTurn, laneSide, requiredLanes } from '../../../src/core/world/graph';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';

const world = parseTiledMap(JSON.parse(testLoop));
const graph = buildRoadGraph(world);
const group = (laneId: string) => graph.groupOfLane.get(laneId)!;

describe('buildRoadGraph', () => {
  it('groups lanes by road, direction and junctions', () => {
    // R1 and R2 each way, R3 each way with 2 lanes.
    expect(graph.groups).toHaveLength(6);
    expect(group('R3-fwd-1').lanes.map((l) => l.id)).toEqual(['R3-fwd-1', 'R3-fwd-2']);
    expect(group('R2-fwd')).toMatchObject({ from: 'J-bottom', to: 'J-top' });
  });

  it('connects groups through junctions, without U-turns', () => {
    const next = graph.next.get(group('R2-fwd').id)!.map((g) => g.lanes[0]!.id).sort();
    expect(next).toEqual(['R1-fwd', 'R3-fwd-1']);
  });
});

describe('turns and lanes', () => {
  it('classifies turns by the change of direction', () => {
    const east = 0;
    expect(classifyTurn(east, Math.PI / 2)).toBe('right');
    expect(classifyTurn(east, -Math.PI / 2)).toBe('left');
    expect(classifyTurn(east, 0.2)).toBe('straight');
  });

  it('requires the outer lane to turn towards the driving side and the inner lane to turn away', () => {
    const r3 = group('R3-fwd-1');
    expect(requiredLanes(r3, 'right', 'right')?.map((l) => l.id)).toEqual(['R3-fwd-2']);
    expect(requiredLanes(r3, 'left', 'right')?.map((l) => l.id)).toEqual(['R3-fwd-1']);
    // Left-hand traffic mirrors it.
    expect(requiredLanes(r3, 'left', 'left')?.map((l) => l.id)).toEqual(['R3-fwd-2']);
    expect(requiredLanes(r3, 'straight', 'right')).toBeNull();
    expect(requiredLanes(group('R2-fwd'), 'right', 'right')).toBeNull();
  });

  it('names the inner lane "left" in right-hand traffic', () => {
    const r3 = group('R3-fwd-1');
    expect(laneSide(r3, r3.lanes[0]!, 'right')).toBe('left');
    expect(laneSide(r3, r3.lanes[1]!, 'right')).toBe('right');
  });
});

describe('route planning on the test loop', () => {
  const plan = createNavPlan(graph, world.route, 'right');

  it('plans start -> right into the cross street -> left at the bottom -> finish', () => {
    const path = planPath(graph, locate(graph, world.spawn.position)!.group, plan.vias.map((v) => v.group))!;
    expect(path.map((g) => g.lanes[0]!.id)).toEqual(['R2-fwd', 'R3-fwd-1', 'R1-rev']);
    const moves = maneuvers(path, 'right');
    expect(moves.map((m) => m.turn)).toEqual(['right', 'left']);
    expect(moves[1]!.lanes?.map((l) => l.id)).toEqual(['R3-fwd-1']);
  });

  it('first instruction: turn right, at the distance to the junction', () => {
    const nav = createNavState(plan, world.spawn.position);
    const instr = navInstruction(nav, world.spawn.position, plan, 0);
    expect(instr).toMatchObject({ kind: 'turn', turn: 'right', laneHint: null, rerouted: false });
    // Start at y = 170 on the west side; to J-top: 105 m up, the 90° bend (~36.5 m on the inner lane), ~58 m east.
    if (instr.kind !== 'turn') throw new Error('expected a turn');
    expect(instr.distance).toBeGreaterThan(180);
    expect(instr.distance).toBeLessThan(210);
  });

  it('refuses a route point that is not in a lane', () => {
    expect(() => createNavPlan(graph, { waypoints: [{ x: 100, y: 100 }], finish: null, avoidJunctions: [] }, 'right')).toThrow(/not inside a lane/);
  });
});

describe('avoided junctions (one town: Lindenau)', async () => {
  const { parseTiledMap } = await import('../../../src/core/world/tiled');
  const { buildRoadGraph } = await import('../../../src/core/world/graph');
  const { createNavPlan, createNavState, stepNav } = await import('../../../src/core/route/navigation');
  const maps = import.meta.glob<string>('../../../src/maps/*.tmj', { query: '?raw', import: 'default', eager: true });
  const westviertel = ['G1', 'G2', 'G3', 'G4'];
  const world = parseTiledMap(JSON.parse(maps['../../../src/maps/l1-r1.tmj'] as string));
  const graph = buildRoadGraph(world);
  const plan = createNavPlan(graph, world.route, 'right');
  const through = (path: { to: string | null }[]) => path.filter((g) => g.to !== null && westviertel.includes(g.to)).length;

  it('a level 1 route keeps out of the Westviertel', () => {
    expect(world.route.avoidJunctions).toEqual(westviertel);
    expect(through(createNavState(plan, world.spawn.position).path)).toBe(0);
  });

  it('after a wrong turn into it, the new route takes the shortest way out (as few of its junctions as possible)', () => {
    // The car has turned into the Westviertel from the ring at WV2 and drives east towards G3.
    const lane = world.lanes.find((l) => l.id === 'wv-w2-fwd-1')!;
    const nav = createNavState(plan, world.spawn.position);
    const after = stepNav(nav, { car: lane.points[0]!, lane, pass: null, time: 10 }, plan).nav;
    expect(after.reroutedAt).toBe(10);
    // G3, then one more (no U-turns) and out onto the ring again.
    expect(through(after.path)).toBe(2);
  });
});
