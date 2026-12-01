import { describe, expect, it } from 'vitest';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import { junctionRoadMap, tiledMap, zebraRoadMap } from '../../helpers/tiled';

describe('parseTiledMap', () => {
  it('reads lanes, markings, junctions and the start point', () => {
    const world = parseTiledMap(
      tiledMap({
        lanes: [{ name: 'L1', roadId: 'R', width: 3, points: [[10, 50], [90, 50]] }],
        markings: [{ name: 'M1', type: 'dashed', points: [[10, 48], [90, 48]] }],
        junctions: [{ name: 'J1', priority: 'signals', greenSeconds: 10, polygon: [[0, 0], [5, 0], [5, 5]] }],
        start: { x: 20, y: 50, headingDeg: 90 },
      }),
    );
    expect(world.width).toBe(100);
    expect(world.lanes[0]).toEqual({ id: 'L1', roadId: 'R', kind: 'car', width: 3, index: 1, motorway: false, points: [{ x: 10, y: 50 }, { x: 90, y: 50 }] });
    expect(world.markings[0]?.type).toBe('dashed');
    expect(world.markings[0]?.width).toBeCloseTo(0.12);
    expect(world.markings[0]?.bikeEdge).toBe(false);
    expect(world.junctions[0]?.priority).toBe('signals');
    expect(world.junctions[0]?.signalPlan).toEqual({ greenSeconds: 10, amberSeconds: 3, redAmberSeconds: 1, allRedSeconds: 2 });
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
    (raw.layers as { name: string; objects: unknown[] }[]).find((l) => l.name === 'route')!.objects = [];
    expect(() => parseTiledMap(raw)).toThrow(/start/);
  });

  it('loads the test-loop map', () => {
    const world = parseTiledMap(JSON.parse(testLoop));
    // Loop: 1 lane each way on R1 and R2; cross street R3: 2 lanes each way.
    expect(world.lanes).toHaveLength(8);
    expect(world.junctions).toHaveLength(2);
    expect(world.markings.some((m) => m.type === 'solid')).toBe(true);
    expect(world.markings.some((m) => m.type === 'dashed')).toBe(true);
    expect(world.crossings.map((c) => c.type)).toEqual(['zebra']);
    expect(world.pedestrians).toHaveLength(1);
  });

  it('reads crossings and pedestrians', () => {
    const world = parseTiledMap(zebraRoadMap());
    expect(world.crossings[0]).toEqual({
      id: 'Z',
      type: 'zebra',
      width: 4,
      points: [{ x: 46.5, y: 50 }, { x: 53.5, y: 50 }],
      junctionId: null,
    });
    // The pedestrian point is beside the east kerb, so they start from points[1].
    expect(world.pedestrians[0]).toEqual({ id: 'P', crossingId: 'Z', startEnd: 1, triggerDistance: 40, walkIn: [], walkOut: [] });
  });

  it('treats crossings and pedestrians as optional layers', () => {
    const world = parseTiledMap(tiledMap({}));
    expect(world.crossings).toEqual([]);
    expect(world.pedestrians).toEqual([]);
  });

  it('rejects a bad crossing type, a bent crossing, and a pedestrian for an unknown crossing', () => {
    expect(() => parseTiledMap(tiledMap({ crossings: [{ name: 'Z', type: 'pelican', points: [[0, 0], [7, 0]] }] }))).toThrow(
      /zebra, signal/,
    );
    expect(() => parseTiledMap(tiledMap({ crossings: [{ name: 'Z', points: [[0, 0], [3, 0], [7, 1]] }] }))).toThrow(
      /exactly 2 points/,
    );
    expect(() =>
      parseTiledMap(tiledMap({ pedestrians: [{ name: 'P', x: 0, y: 0, crossing: 'nope', triggerDistance: 10 }] })),
    ).toThrow(/no crossing named "nope"/);
  });

  it('reads signals and signs, with facing as a heading', () => {
    const lights = parseTiledMap(junctionRoadMap('signals'));
    expect(lights.signals.map((g) => [g.id, g.group, g.stopLineId, g.junctionId])).toEqual([
      ['sig-n', 'A', 'stop-n', 'J'],
      ['sig-s', 'B', 'stop-s', 'J'],
    ]);
    expect(lights.signals[0]!.facing).toBeCloseTo(Math.PI / 2); // facing south
    const stop = parseTiledMap(junctionRoadMap('stop'));
    expect(stop.signs[0]).toMatchObject({ id: 'stop', type: 'stop', stopLineId: 'stop-n' });
  });

  it('rejects a signal at a junction without lights, a bad stop line, and a stop sign without one', () => {
    const base = { markings: [{ name: 'L', type: 'stop-line', points: [[0, 0], [3, 0]] as [number, number][] }] };
    const j = (priority: string) => [
      { name: 'J', priority, greenSeconds: 10, polygon: [[0, 0], [5, 0], [5, 5]] as [number, number][] },
    ];
    const sig = (stopLine: string) => [{ name: 'S', x: 1, y: 1, junction: 'J', group: 'A', stopLine, facingDeg: 0 }];
    expect(() => parseTiledMap(tiledMap({ ...base, junctions: j('priority-road'), signals: sig('L') }))).toThrow(
      /not a signals junction/,
    );
    expect(() => parseTiledMap(tiledMap({ ...base, junctions: j('signals'), signals: sig('nope') }))).toThrow(
      /no stop-line marking named "nope"/,
    );
    expect(() => parseTiledMap(tiledMap({ signs: [{ name: 'X', type: 'stop', x: 1, y: 1, facingDeg: 0 }] }))).toThrow(
      /needs a "stopLine"/,
    );
    expect(() => parseTiledMap(tiledMap({ signs: [{ name: 'X', type: 'yield', x: 1, y: 1, facingDeg: 0 }] }))).toThrow(
      /stop, give-way, priority-junction, priority-road, priority-road-end, route-number, bike-path/,
    );
  });

  it('reads zones with limits in the map speed unit, and speed signs with their number', () => {
    const raw = tiledMap({
      signs: [{ name: 'S', type: 'speed-limit', x: 1, y: 1, facingDeg: 0 }],
    }) as { properties: unknown[]; layers: { name: string; objects: { properties?: unknown[] }[] }[] };
    // Without a value the speed sign is rejected.
    expect(() => parseTiledMap(raw)).toThrow(/"value"/);
    raw.layers.find((l) => l.name === 'signs')!.objects[0]!.properties!.push({ name: 'value', type: 'int', value: 70 });
    raw.layers.push({
      name: 'zones',
      type: 'objectgroup',
      objects: [
        {
          id: 900,
          name: 'Z30',
          type: 'speed-zone',
          x: 0,
          y: 0,
          polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
          properties: [{ name: 'limit', type: 'int', value: 30 }],
        },
      ],
    } as never);
    // A limit needs to know its unit.
    expect(() => parseTiledMap(raw)).toThrow(/speedUnit/);
    raw.properties.push({ name: 'speedUnit', type: 'string', value: 'kmh' });
    const world = parseTiledMap(raw);
    expect(world.signs[0]).toMatchObject({ type: 'speed-limit', value: 70 });
    expect(world.zones[0]).toMatchObject({ id: 'Z30', type: 'speed-zone', direction: null });
    expect(world.zones[0]!.limit).toBeCloseTo(30 / 3.6);
  });
});
