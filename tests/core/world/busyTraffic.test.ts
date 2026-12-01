import { describe, expect, it } from 'vitest';
import { dist, projectOnPolyline, type Vec2 } from '../../../src/core/geometry';
import { withTraffic } from '../../../src/core/world/busyTraffic';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { Lane, World } from '../../../src/core/world/world';
import { mapText, region } from '../../helpers/routeDrive';

const opts = { drivingSide: region.drivingSide, speedLimits: region.speedLimits };
const load = (map: string): World => parseTiledMap(JSON.parse(mapText(map)));

describe('traffic density', () => {
  it('low leaves the route as authored', () => {
    const world = load('l3-r2');
    expect(withTraffic(world, 'low', opts)).toBe(world);
  });

  it('high adds cars, buses, cyclists and people, the same every time', () => {
    const world = load('exam-1');
    const a = withTraffic(world, 'high', opts);
    const b = withTraffic(world, 'high', opts);
    expect(a).toEqual(b);
    const extra = a.vehicles.slice(world.vehicles.length);
    expect(extra.filter((v) => v.kind === 'car').length).toBeGreaterThan(5);
    expect(extra.some((v) => v.kind === 'bus')).toBe(true);
    expect(a.pedestrians.length).toBeGreaterThan(world.pedestrians.length + 5);
    expect(a.crossings.length).toBeGreaterThan(world.crossings.length);
  });

  it('every extra vehicle starts on its first lane and drives lanes that join up', () => {
    const world = withTraffic(load('exam-2'), 'high', opts);
    const lane = (id: string) => world.lanes.find((l) => l.id === id) as Lane;
    for (const v of world.vehicles.filter((x) => x.id.startsWith('busy-'))) {
      const first = lane(v.laneIds[0] as string);
      expect(projectOnPolyline(v.start, first.points)!.distance, v.id).toBeLessThan(0.5);
      for (let k = 0; k + 1 < v.laneIds.length; k++) {
        const end = lane(v.laneIds[k] as string).points.at(-1) as Vec2;
        const next = lane(v.laneIds[k + 1] as string).points[0] as Vec2;
        // Consecutive lanes meet across a junction (or end to start).
        expect(dist(end, next), v.id).toBeLessThan(60);
      }
    }
  });

  it('people cross the side road the player turns into, never at lights or a roundabout', () => {
    const world = withTraffic(load('exam-1'), 'high', opts);
    const added = world.crossings.filter((c) => c.id.startsWith('busy-'));
    expect(added.length).toBeGreaterThan(0);
    for (const c of added) {
      const j = world.junctions.find((x) => x.id === c.junctionId)!;
      expect(j.priority).not.toBe('signals');
      expect(j.roundaboutId).toBeNull();
      expect(world.pedestrians.some((p) => p.crossingId === c.id)).toBe(true);
    }
  });
});
