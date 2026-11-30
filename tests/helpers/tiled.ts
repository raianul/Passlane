/** Builds small Tiled JSON maps for tests. Coordinates are given in meters at 1 px per meter. */

type Pt = [number, number];

export interface TestMapSpec {
  lanes?: { name: string; roadId?: string; width?: number; points: Pt[] }[];
  markings?: { name: string; type: string; points: Pt[] }[];
  junctions?: { name: string; priority?: string; greenSeconds?: number; polygon: Pt[] }[];
  crossings?: { name: string; type?: string; width?: number; points: Pt[] }[];
  pedestrians?: { name: string; x: number; y: number; crossing: string; triggerDistance: number }[];
  signals?: { name: string; x: number; y: number; junction: string; group: string; stopLine: string; facingDeg: number }[];
  signs?: { name: string; type: string; x: number; y: number; facingDeg: number; stopLine?: string }[];
  vehicles?: { name: string; x: number; y: number; lanes: string; speed: number; startSeconds?: number; triggerDistance?: number }[];
  /** Map property `speedUnit`; set automatically when there are vehicles. */
  speedUnit?: string;
  start?: { x: number; y: number; headingDeg: number };
}

let id = 1;

function poly(points: Pt[], key: 'polyline' | 'polygon') {
  const [ox, oy] = points[0] ?? [0, 0];
  return { x: ox, y: oy, [key]: points.map(([x, y]) => ({ x: x - ox, y: y - oy })) };
}

export function tiledMap(spec: TestMapSpec, sizeM = 100): Record<string, unknown> {
  const start = spec.start ?? { x: 0, y: 0, headingDeg: 0 };
  return {
    type: 'map',
    orientation: 'orthogonal',
    width: sizeM,
    height: sizeM,
    tilewidth: 1,
    tileheight: 1,
    properties: [
      { name: 'pixelsPerMeter', type: 'float', value: 1 },
      ...(spec.speedUnit || spec.vehicles?.length ? [{ name: 'speedUnit', type: 'string', value: spec.speedUnit ?? 'kmh' }] : []),
    ],
    layers: [
      {
        name: 'lanes',
        type: 'objectgroup',
        objects: (spec.lanes ?? []).map((l) => ({
          id: id++,
          name: l.name,
          ...poly(l.points, 'polyline'),
          properties: [
            { name: 'roadId', type: 'string', value: l.roadId ?? 'road' },
            { name: 'width', type: 'float', value: l.width ?? 3.5 },
          ],
        })),
      },
      {
        name: 'markings',
        type: 'objectgroup',
        objects: (spec.markings ?? []).map((m) => ({ id: id++, name: m.name, type: m.type, ...poly(m.points, 'polyline') })),
      },
      {
        name: 'junctions',
        type: 'objectgroup',
        objects: (spec.junctions ?? []).map((j) => ({
          id: id++,
          name: j.name,
          ...poly(j.polygon, 'polygon'),
          properties: [
            { name: 'priority', type: 'string', value: j.priority ?? 'give-way-right' },
            ...(j.greenSeconds === undefined ? [] : [{ name: 'greenSeconds', type: 'float', value: j.greenSeconds }]),
          ],
        })),
      },
      {
        name: 'crossings',
        type: 'objectgroup',
        objects: (spec.crossings ?? []).map((c) => ({
          id: id++,
          name: c.name,
          type: c.type ?? 'zebra',
          ...poly(c.points, 'polyline'),
          properties: c.width === undefined ? [] : [{ name: 'width', type: 'float', value: c.width }],
        })),
      },
      {
        name: 'pedestrians',
        type: 'objectgroup',
        objects: (spec.pedestrians ?? []).map((p) => ({
          id: id++,
          name: p.name,
          point: true,
          x: p.x,
          y: p.y,
          properties: [
            { name: 'crossing', type: 'string', value: p.crossing },
            { name: 'triggerDistance', type: 'float', value: p.triggerDistance },
          ],
        })),
      },
      {
        name: 'signals',
        type: 'objectgroup',
        objects: (spec.signals ?? []).map((g) => ({
          id: id++,
          name: g.name,
          point: true,
          x: g.x,
          y: g.y,
          properties: [
            { name: 'junction', type: 'string', value: g.junction },
            { name: 'group', type: 'string', value: g.group },
            { name: 'stopLine', type: 'string', value: g.stopLine },
            { name: 'facingDeg', type: 'float', value: g.facingDeg },
          ],
        })),
      },
      {
        name: 'signs',
        type: 'objectgroup',
        objects: (spec.signs ?? []).map((g) => ({
          id: id++,
          name: g.name,
          type: g.type,
          point: true,
          x: g.x,
          y: g.y,
          properties: [
            { name: 'facingDeg', type: 'float', value: g.facingDeg },
            ...(g.stopLine === undefined ? [] : [{ name: 'stopLine', type: 'string', value: g.stopLine }]),
          ],
        })),
      },
      {
        name: 'vehicles',
        type: 'objectgroup',
        objects: (spec.vehicles ?? []).map((v) => ({
          id: id++,
          name: v.name,
          point: true,
          x: v.x,
          y: v.y,
          properties: [
            { name: 'lanes', type: 'string', value: v.lanes },
            { name: 'speed', type: 'float', value: v.speed },
            ...(v.startSeconds === undefined ? [] : [{ name: 'startSeconds', type: 'float', value: v.startSeconds }]),
            ...(v.triggerDistance === undefined ? [] : [{ name: 'triggerDistance', type: 'float', value: v.triggerDistance }]),
          ],
        })),
      },
      {
        name: 'route',
        type: 'objectgroup',
        objects: [
          {
            id: id++,
            name: 'start',
            point: true,
            x: start.x,
            y: start.y,
            properties: [{ name: 'headingDeg', type: 'float', value: start.headingDeg }],
          },
        ],
      },
    ],
  };
}

/**
 * A straight two-way road running north-south at x = 50, with a solid
 * center line from y = 20 to y = 80. The northbound lane is at x = 51.75.
 */
export function straightRoadMap(centerType = 'solid'): Record<string, unknown> {
  return tiledMap({
    lanes: [
      { name: 'north', points: [[51.75, 100], [51.75, 0]] },
      { name: 'south', points: [[48.25, 0], [48.25, 100]] },
    ],
    markings: [{ name: 'center', type: centerType, points: [[50, 20], [50, 80]] }],
    start: { x: 51.75, y: 90, headingDeg: 0 },
  });
}

/**
 * A straight two-way road (x = 50, y 0 .. 200) with a zebra crossing at
 * y = 50, kerb to kerb from x = 46.5 to 53.5, 4 m deep, and a pedestrian on
 * the east kerb who appears when the car is `triggerDistance` m away. The car starts
 * northbound at y = 180, far enough to reach 50 km/h before the crossing.
 */
export function zebraRoadMap(withPedestrian = true, triggerDistance = 40, extra: Partial<TestMapSpec> = {}): Record<string, unknown> {
  return tiledMap(
    {
      ...extra,
      lanes: [
        { name: 'north', points: [[51.75, 200], [51.75, 0]] },
        { name: 'south', points: [[48.25, 0], [48.25, 200]] },
      ],
      crossings: [{ name: 'Z', type: 'zebra', width: 4, points: [[46.5, 50], [53.5, 50]] }],
      pedestrians: withPedestrian ? [{ name: 'P', x: 54.5, y: 50, crossing: 'Z', triggerDistance }] : [],
      start: extra.start ?? { x: 51.75, y: 180, headingDeg: 0 },
    },
    200,
  );
}

/**
 * A north-south road (x = 50) through a junction box at y 41 .. 48. The
 * northbound lane (x = 51.75) has a stop line at y = 50; the southbound
 * lane (x = 48.25) has one at y = 39. With `control` 'signals' both get a
 * light (northbound group A, southbound group B, green 10 s); with 'stop'
 * the northbound approach has a stop sign. The car starts northbound at y = 180.
 */
export function junctionRoadMap(control: 'signals' | 'stop', extra: Partial<TestMapSpec> = {}): Record<string, unknown> {
  return tiledMap(
    {
      ...extra,
      lanes: [
        { name: 'north-in', points: [[51.75, 200], [51.75, 48]] },
        { name: 'north-out', points: [[51.75, 41], [51.75, 0]] },
        { name: 'south-in', points: [[48.25, 0], [48.25, 41]] },
        { name: 'south-out', points: [[48.25, 48], [48.25, 200]] },
      ],
      markings: [
        { name: 'stop-n', type: 'stop-line', points: [[50, 50], [53.5, 50]] },
        { name: 'stop-s', type: 'stop-line', points: [[50, 39], [46.5, 39]] },
      ],
      junctions: [
        {
          name: 'J',
          priority: control === 'signals' ? 'signals' : 'priority-road',
          ...(control === 'signals' ? { greenSeconds: 10 } : {}),
          polygon: [[46.5, 41], [53.5, 41], [53.5, 48], [46.5, 48]],
        },
      ],
      signals:
        control === 'signals'
          ? [
              { name: 'sig-n', x: 54.5, y: 50, junction: 'J', group: 'A', stopLine: 'stop-n', facingDeg: 180 },
              { name: 'sig-s', x: 45.5, y: 39, junction: 'J', group: 'B', stopLine: 'stop-s', facingDeg: 0 },
            ]
          : [],
      signs: control === 'stop' ? [{ name: 'stop', type: 'stop', x: 54.5, y: 50, facingDeg: 180, stopLine: 'stop-n' }] : [],
      start: extra.start ?? { x: 51.75, y: 180, headingDeg: 0 },
    },
    200,
  );
}
