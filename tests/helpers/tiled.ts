/** Builds small Tiled JSON maps for tests. Coordinates are given in meters at 1 px per meter. */

type Pt = [number, number];

export interface TestMapSpec {
  lanes?: { name: string; roadId?: string; width?: number; points: Pt[] }[];
  markings?: { name: string; type: string; points: Pt[] }[];
  junctions?: { name: string; priority?: string; polygon: Pt[] }[];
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
