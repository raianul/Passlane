import { describe, expect, it } from 'vitest';
import { NORTH } from '../../../src/core/view/camera';
import { junctionAt, laneAt } from '../../../src/core/world/queries';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';

const world = parseTiledMap(JSON.parse(testLoop));
const SOUTH = Math.PI / 2;
const EAST = 0;

describe('laneAt (test-loop map)', () => {
  it('puts the spawn point in a lane pointing the spawn direction', () => {
    const match = laneAt(world, world.spawn.position, world.spawn.heading);
    expect(match?.lane.id).toBe('R2-fwd');
    expect(match?.heading).toBeCloseTo(NORTH);
    expect(match?.offset).toBeLessThan(0.01);
  });

  it('picks the lane that matches the car direction on a two-way road', () => {
    // Same spot, car facing south: right-hand traffic means the other lane (west of center)
    // is the southbound one, so on the northbound lane facing south there is no match...
    expect(laneAt(world, world.spawn.position, SOUTH)).toBeNull();
    // ...while the southbound lane itself, at x = 38.25, matches.
    expect(laneAt(world, { x: 38.25, y: 170 }, SOUTH)?.heading).toBeCloseTo(SOUTH);
  });

  it('returns null inside a junction', () => {
    expect(junctionAt(world, { x: 130, y: 40 })?.id).toBe('J-top');
    expect(laneAt(world, { x: 130, y: 41.75 }, EAST)).toBeNull();
  });

  it('does not count a point past the end of a lane as in the lane', () => {
    // R2-fwd (eastbound along the top) ends at the junction edge, (123, 41.75). Just after
    // leaving J-top through its south edge while turning right, the car is still near that
    // end point but already past it: it must not match R2-fwd (the turn would read as straight).
    const p = { x: 123.9, y: 43.6 };
    expect(junctionAt(world, p)).toBeNull();
    expect(laneAt(world, p, (40 * Math.PI) / 180)?.lane.id).not.toBe('R2-fwd');
    // Just before the end it still matches.
    expect(laneAt(world, { x: 122.5, y: 41.75 }, EAST)?.lane.id).toBe('R2-fwd');
  });

  it('returns null off the road', () => {
    expect(laneAt(world, { x: 100, y: 100 }, NORTH)).toBeNull();
  });

  it('follows the curve direction', () => {
    // Middle of the NW corner (center 65,65, radius 25 + 1.75 inner side for clockwise travel).
    const r = 25 - 1.75;
    const a = (225 * Math.PI) / 180;
    const p = { x: 65 + r * Math.cos(a), y: 65 + r * Math.sin(a) };
    const match = laneAt(world, p, -Math.PI / 4);
    expect(match).not.toBeNull();
    expect(match!.heading).toBeCloseTo(-Math.PI / 4, 1);
  });
});
