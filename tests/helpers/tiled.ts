/** Builds small Tiled JSON maps for tests. Coordinates are given in meters at 1 px per meter. */

type Pt = [number, number];

export interface TestMapSpec {
  lanes?: { name: string; roadId?: string; width?: number; points: Pt[] }[];
  markings?: { name: string; type: string; points: Pt[] }[];
  junctions?: { name: string; priority?: string; polygon: Pt[] }[];
  crossings?: { name: string; type?: string; width?: number; points: Pt[] }[];
  pedestrians?: { name: string; x: number; y: number; crossing: string; triggerDistance: number }[];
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
    properties: [{ name: 'pixelsPerMeter', type: 'float', value: 1 }],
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
          properties: [{ name: 'priority', type: 'string', value: j.priority ?? 'give-way-right' }],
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
export function zebraRoadMap(withPedestrian = true, triggerDistance = 40): Record<string, unknown> {
  return tiledMap(
    {
      lanes: [
        { name: 'north', points: [[51.75, 200], [51.75, 0]] },
        { name: 'south', points: [[48.25, 0], [48.25, 200]] },
      ],
      crossings: [{ name: 'Z', type: 'zebra', width: 4, points: [[46.5, 50], [53.5, 50]] }],
      pedestrians: withPedestrian ? [{ name: 'P', x: 54.5, y: 50, crossing: 'Z', triggerDistance }] : [],
      start: { x: 51.75, y: 180, headingDeg: 0 },
    },
    200,
  );
}
