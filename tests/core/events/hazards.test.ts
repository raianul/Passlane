import { describe, expect, it } from 'vitest';
import { DEFAULT_HAZARD_TIMING, createHazards, dangerPoint, hazardActors, stepHazards, type HazardContext, type HazardState } from '../../../src/core/events/hazards';
import type { HazardSpec } from '../../../src/core/world/world';

const EAST = 0;
// A child runs from the pavement (y = 60) into the lane up to (100, 53), with a ball rolling on.
const ball: HazardSpec = { id: 'b', type: 'ball', triggerDistance: 40, childPath: [{ x: 100, y: 60 }, { x: 100, y: 53 }], ballRoll: 8, vehicleId: null, side: null };
const ctx: HazardContext = { specs: [ball], parked: new Map(), timing: DEFAULT_HAZARD_TIMING };
const params = { safeSpeed: 15 / 3.6 };

/** The car drives east along y = 52 from x = 40, at `speed(x)`; returns the hits. */
function drive(speed: (x: number) => number) {
  let states: HazardState[] = createHazards([ball]);
  const hits: string[] = [];
  let x = 40;
  for (let t = 0; t < 30 && x < 140; t += 0.05) {
    const v = speed(x);
    x += v * 0.05;
    const r = stepHazards(states, ctx, { x, y: 52, heading: EAST, speed: v }, t, params);
    states = r.states;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return { hits, states };
}

describe('hazards', () => {
  it('start when the car is within their trigger distance', () => {
    const r = stepHazards(createHazards([ball]), ctx, { x: 50, y: 52, heading: EAST, speed: 10 }, 0, params);
    expect(r.states[0]!.phase).toBe('waiting');
    const r2 = stepHazards(r.states, ctx, { x: 65, y: 52, heading: EAST, speed: 10 }, 1, params);
    expect(r2.states[0]!.phase).toBe('active');
  });

  it('slowing right down before the danger point earns the reward', () => {
    expect(drive((x) => (x > 70 ? 3 : 10)).hits).toEqual(['hazard.reacted']);
  });

  it('driving on at speed is the fault', () => {
    expect(drive(() => 10).hits).toEqual(['hazard.no-reaction']);
  });

  it('the ball rolls out first, the child follows, stands in the lane, and goes back', () => {
    const active: HazardState[] = [{ id: 'b', phase: 'active', since: 0, minSpeed: Infinity }];
    expect(hazardActors(active, ctx, 0.5).balls).toHaveLength(1);
    expect(hazardActors(active, ctx, 0.5).children).toHaveLength(0);
    // Out (7 m at 2.5 m/s after 0.8 s), then standing at the danger point.
    const standing = hazardActors(active, ctx, 4.5).children[0]!;
    expect(standing.position).toEqual(dangerPoint(ball, ctx));
    // Back on the pavement and gone once the hold is over and they have walked back.
    expect(hazardActors(active, ctx, 20).children).toHaveLength(0);
  });

  it('a door opens from the road side of its parked car', () => {
    const door: HazardSpec = { id: 'd', type: 'door', triggerDistance: 30, childPath: [], ballRoll: 0, vehicleId: 'car', side: 'left' };
    // Parked facing east at the kerb (y = 56): its left side faces the road (north, smaller y).
    const dctx: HazardContext = { specs: [door], parked: new Map([['car', { x: 100, y: 56, heading: EAST, length: 4.3, width: 1.8 }]]), timing: DEFAULT_HAZARD_TIMING };
    const open = hazardActors([{ id: 'd', phase: 'active', since: 0, minSpeed: Infinity }], dctx, 2).doors[0]!.polygon;
    expect(Math.min(...open.map((p) => p.y))).toBeLessThan(56 - 0.9 - 0.5);
    expect(dangerPoint(door, dctx).y).toBeLessThan(55);
  });
});
