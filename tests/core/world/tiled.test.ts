import { describe, expect, it } from 'vitest';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import { tiledMap } from '../../helpers/tiled';

describe('parseTiledMap', () => {
  it('reads lanes, markings, junctions and the start point', () => {
    const world = parseTiledMap(
      tiledMap({
        lanes: [{ name: 'L1', roadId: 'R', width: 3, points: [[10, 50], [90, 50]] }],
        markings: [{ name: 'M1', type: 'dashed', points: [[10, 48], [90, 48]] }],
        junctions: [{ name: 'J1', priority: 'signals', polygon: [[0, 0], [5, 0], [5, 5]] }],
        start: { x: 20, y: 50, headingDeg: 90 },
      }),
    );
    expect(world.width).toBe(100);
    expect(world.lanes[0]).toEqual({ id: 'L1', roadId: 'R', width: 3, index: 1, points: [{ x: 10, y: 50 }, { x: 90, y: 50 }] });
    expect(world.markings[0]?.type).toBe('dashed');
    expect(world.markings[0]?.width).toBeCloseTo(0.12);
    expect(world.junctions[0]?.priority).toBe('signals');
    expect(world.spawn.position).toEqual({ x: 20, y: 50 });
    // Compass 90° (east) is heading 0.
    expect(world.spawn.heading).toBeCloseTo(0);
  });

  it('converts pixels to meters with pixelsPerMeter', () => {
    const raw = tiledMap({ lanes: [{ name: 'L', points: [[0, 0], [40, 0]] }] });
    (raw.properties as { value: number }[])[0]!.value = 4;
    const world = parseTiledMap(raw);
    expect(world.lanes[0]?.points[1]).toEqual({ x: 10, y: 0 });
    expect(world.width).toBe(25);
  });

  it('rejects an unknown marking type', () => {
    const raw = tiledMap({ markings: [{ name: 'M', type: 'zigzag', points: [[0, 0], [1, 0]] }] });
    expect(() => parseTiledMap(raw)).toThrow(/zigzag/);
  });

  it('rejects a lane without roadId', () => {
    const raw = tiledMap({ lanes: [{ name: 'L', points: [[0, 0], [1, 0]] }] });
    const lanes = (raw.layers as { objects: { properties: unknown[] }[] }[])[0]!;
    lanes.objects[0]!.properties = [{ name: 'width', type: 'float', value: 3 }];
    expect(() => parseTiledMap(raw)).toThrow(/roadId/);
  });

  it('rejects a map without a start point', () => {
    const raw = tiledMap({});
    (raw.layers as { name: string; objects: unknown[] }[])[3]!.objects = [];
    expect(() => parseTiledMap(raw)).toThrow(/start/);
  });

  it('loads the test-loop map', () => {
    const world = parseTiledMap(JSON.parse(testLoop));
    // Loop: 1 lane each way on R1 and R2; cross street R3: 2 lanes each way.
    expect(world.lanes).toHaveLength(8);
    expect(world.junctions).toHaveLength(2);
    expect(world.markings.some((m) => m.type === 'solid')).toBe(true);
    expect(world.markings.some((m) => m.type === 'dashed')).toBe(true);
  });
});
