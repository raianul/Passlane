import { describe, expect, it } from 'vitest';
import { MapBuilder, type DrivingSide } from '../../../scripts/roads/builder.ts';
import { angleDiff } from '../../../src/core/math';
import { createNavPlan, createNavState, navInstruction } from '../../../src/core/route/navigation';
import { maneuvers } from '../../../src/core/route/planner';
import { RULE_IDS } from '../../../src/core/rules/types';
import { createDriveContext, createDriveState, stepDrive, type DriveInput, type DriveState } from '../../../src/core/sim/drive';
import { buildRoadGraph } from '../../../src/core/world/graph';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { World } from '../../../src/core/world/world';
import { carefulDriver } from '../../helpers/carefulDriver';
import { region, scoringConfig } from '../../helpers/routeDrive';

/**
 * Roundabouts (StVO §9a): a four-arm roundabout round (150, 150) with arms
 * from the north, east, south and west edges. Each arm road runs from the
 * edge (fwd) to the circle.
 */

const DT = 1 / 60;
const ARMS = { north: [150, 10], east: [290, 150], south: [150, 290], west: [10, 150] } as const;
type Arm = keyof typeof ARMS;

function roundaboutMap(side: DrivingSide, from: Arm, to: Arm, traffic: (b: MapBuilder) => void = () => {}): World {
  const b = new MapBuilder({ drivingSide: side, sizeM: 300, laneWidth: 4 });
  b.roundabout('K', [150, 150], 18, { 'K-north': 0, 'K-east': 90, 'K-south': 180, 'K-west': 270 });
  for (const [arm, [x, y]] of Object.entries(ARMS)) b.node(`${arm}-edge`, x, y).road(arm, { from: `${arm}-edge`, to: `K-${arm}` });
  traffic(b);
  b.start(from, 'fwd', 1, 20).finish(to, 'rev', 1, 60);
  return parseTiledMap(b.build());
}

const regionFor = (side: DrivingSide) => ({ ...region, drivingSide: side });

function exitNumber(side: DrivingSide, from: Arm, to: Arm): number {
  const world = roundaboutMap(side, from, to);
  const plan = createNavPlan(buildRoadGraph(world), world.route, side);
  const nav = createNavState(plan, world.spawn.position);
  const instr = navInstruction(nav, world.spawn.position, plan, 0);
  if (instr.kind !== 'roundabout') throw new Error(`expected a roundabout instruction, got ${instr.kind}`);
  return instr.exit;
}

/** Drives the map with the careful driver; `tweak` may change its input each step. */
function drive(world: World, tweak: (input: DriveInput, state: DriveState) => DriveInput = (i) => i) {
  const ctx = createDriveContext(world, region, scoringConfig);
  let state = createDriveState(ctx, 'car-up');
  const driver = carefulDriver(ctx, state);
  const events: string[] = [];
  const ringUp: number[] = [];
  for (let i = 0; i < 60 * 120 && !state.ended; i++) {
    const r = stepDrive(state, tweak(driver.step(state), state), ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
    const lane = world.lanes.find((l) => l.roadId.startsWith('K-ring') && l.points.some((p) => Math.hypot(p.x - state.car.x, p.y - state.car.y) < 2));
    if (lane) ringUp.push(state.camera.targetHeading);
  }
  return { ctx, state, events, ringUp };
}

describe('roundabout map (builder)', () => {
  it.each(['right', 'left'] as const)('%s-hand traffic: the circle goes the way traffic keeps to', (side) => {
    const world = roundaboutMap(side, 'south', 'north');
    const ring = world.lanes.filter((l) => l.roadId.startsWith('K-ring'));
    expect(ring.length).toBe(4);
    // Travel direction seen from the centre: anticlockwise on the map (north up) has a negative cross product (y down).
    for (const lane of ring) {
      const [a, b] = [lane.points[0]!, lane.points[1]!];
      const cross = (a.x - 150) * (b.y - a.y) - (a.y - 150) * (b.x - a.x);
      expect(Math.sign(cross)).toBe(side === 'right' ? -1 : 1);
    }
  });

  it('signs each arm with give way and the roundabout sign, and the circle with neither one-way nor no entry', () => {
    const world = roundaboutMap('right', 'south', 'north');
    expect(world.signs.filter((s) => s.type === 'give-way')).toHaveLength(4);
    expect(world.signs.filter((s) => s.type === 'roundabout')).toHaveLength(4);
    expect(world.signs.filter((s) => s.type === 'one-way' || s.type === 'no-entry')).toHaveLength(0);
    expect(world.junctions.every((j) => j.roundaboutId === 'K')).toBe(true);
    expect(world.roundabouts).toEqual([{ id: 'K', center: { x: 150, y: 150 }, islandRadius: 15 }]);
  });
});

describe('roundabout routing', () => {
  it('enters, passes arms going straight on, and exits', () => {
    const world = roundaboutMap('right', 'south', 'north');
    const graph = buildRoadGraph(world);
    expect(graph.groups.filter((g) => g.ring === 'K')).toHaveLength(4);
    const path = createNavState(createNavPlan(graph, world.route, 'right'), world.spawn.position).path;
    const moves = maneuvers(path, 'right').map((m) => [m.roundabout, m.turn]);
    expect(moves).toEqual([
      ['enter', 'right'],
      ['pass', 'straight'],
      ['exit', 'right'],
    ]);
  });

  it('counts exits the way traffic goes round', () => {
    // Right-hand traffic goes round anticlockwise: from the south, east is the 1st exit.
    expect(exitNumber('right', 'south', 'east')).toBe(1);
    expect(exitNumber('right', 'south', 'north')).toBe(2);
    expect(exitNumber('right', 'south', 'west')).toBe(3);
    // Left-hand traffic goes round clockwise: west comes first.
    expect(exitNumber('left', 'south', 'west')).toBe(1);
    expect(exitNumber('left', 'south', 'east')).toBe(3);
  });

  it('counts only the reward for leaving it in the maximum score (none for going in)', () => {
    const ctx = createDriveContext(roundaboutMap('right', 'south', 'west'), region, scoringConfig);
    expect(ctx.maxScore).toBe(scoringConfig.get(RULE_IDS.turnClean)!.points);
    // The left-hand map plans the same way: its exits are left turns.
    const left = createDriveContext(roundaboutMap('left', 'south', 'east'), regionFor('left'), scoringConfig);
    expect(left.maxScore).toBe(scoringConfig.get(RULE_IDS.turnClean)!.points);
  });
});

describe('a drive through a roundabout (StVO §9a)', () => {
  it('giving way, no indicator going in, indicating before the exit: only the clean exit', () => {
    const { state, events } = drive(roundaboutMap('right', 'south', 'west'));
    expect(events).toEqual([RULE_IDS.turnClean]);
    expect(state.ended).toBe('arrived');
  });

  it('indicating going in is a fault', () => {
    // Indicator on from the start (right, as if turning in).
    const { events } = drive(roundaboutMap('right', 'south', 'west'), (input, state) => (state.time === 0 ? { ...input, indicatorTap: 'right' } : input));
    expect(events).toContain(RULE_IDS.roundaboutEntryIndicator);
  });

  it('leaving without indicating is a turn without indicator', () => {
    const { events } = drive(roundaboutMap('right', 'south', 'west'), (input) => ({ ...input, indicatorTap: null }));
    expect(events).toContain(RULE_IDS.turnNoIndicator);
    expect(events).not.toContain(RULE_IDS.roundaboutEntryIndicator);
    expect(events).not.toContain(RULE_IDS.turnClean);
  });

  it('the view holds still on the circle and turns to the exit road after it', () => {
    const { state, ringUp } = drive(roundaboutMap('right', 'south', 'west'));
    expect(ringUp.length).toBeGreaterThan(30);
    // On the circle the target never changes...
    expect(new Set(ringUp.map((h) => h.toFixed(6))).size).toBe(1);
    // ...and after the exit the view points west, along the exit road.
    expect(Math.abs(angleDiff(state.camera.upHeading, Math.PI))).toBeLessThan(0.05);
  });

  // Right-hand traffic: the circle's pieces run west-south, south-east, east-north, north-west.
  it.each([0, 3, 6, 9, 12, 15])('with a car coming round past the entry (it starts at %i s): gives way, no faults', (startSeconds) => {
    const world = roundaboutMap('right', 'south', 'west', (b) =>
      b.vehicle('round', { path: [['west', 'fwd', 1], ['K-ring-1', 'fwd', 1], ['K-ring-2', 'fwd', 1], ['east', 'rev', 1]], at: 10, speed: 40, startSeconds }),
    );
    const { state, events } = drive(world);
    expect(events).toEqual([RULE_IDS.turnClean]);
    expect(state.ended).toBe('arrived');
  });
});
