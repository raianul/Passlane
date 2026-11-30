// Generates src/maps/test-loop.tmj, the Milestone 2 test map, as a normal
// Tiled JSON map. Run: npm run maps:gen
//
// Layout (meters, y pointing south): a loop road with rounded corners
// (x 40..220, y 40..220) and a straight cross street at x = 130, which meets
// the loop at two T-junctions. Two-way roads, one lane per direction.
// Center lines: dashed on straights, solid on curves and near the cross
// street's junctions.
//
// The map is data, so it may say which side traffic drives on. Everything
// else in the game reads lanes from the map instead of assuming a side.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PIXELS_PER_METER = 4;
const TILE = 16;
const MAP_SIZE_M = 260;
const LANE_WIDTH = 3.5;
const DRIVING_SIDE = 'right';
const ROAD_HALF = LANE_WIDTH; // two lanes: road is 2 * LANE_WIDTH wide

const P = (x, y) => ({ x, y });

/** Points on a circle; angles in degrees, 0 = east, 90 = south (clockwise on screen). */
function arc(cx, cy, r, fromDeg, toDeg, stepDeg = 5) {
  const pts = [];
  const steps = Math.max(1, Math.round(Math.abs(toDeg - fromDeg) / stepDeg));
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    pts.push(P(cx + r * Math.cos(a), cy + r * Math.sin(a)));
  }
  return pts;
}

/** Joins polylines that share end and start points. */
function join_(...pieces) {
  const out = [];
  for (const piece of pieces) out.push(...(out.length ? piece.slice(1) : piece));
  return out;
}

/** Offsets a polyline; positive d goes to the right of the travel direction. */
function offset(points, d) {
  const normals = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const h = Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x);
    normals.push(P(-Math.sin(h), Math.cos(h)));
  }
  return points.map((p, i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(normals.length - 1, i)];
    let mx = a.x + b.x;
    let my = a.y + b.y;
    const len = Math.hypot(mx, my);
    mx /= len;
    my /= len;
    const scale = 1 / (mx * b.x + my * b.y);
    return P(p.x + mx * d * scale, p.y + my * d * scale);
  });
}

// --- Roads: centerline pieces, each with its center-line marking type -------

const J = ROAD_HALF; // junction squares reach J meters from the crossing point
const roads = {
  // East half of the loop, clockwise from the top junction to the bottom one.
  R1: [
    ['dashed', [P(130 + J, 40), P(195, 40)]],
    ['solid', arc(195, 65, 25, -90, 0)],
    ['dashed', [P(220, 65), P(220, 195)]],
    ['solid', arc(195, 195, 25, 0, 90)],
    ['dashed', [P(195, 220), P(130 + J, 220)]],
  ],
  // West half of the loop, clockwise from the bottom junction to the top one.
  R2: [
    ['dashed', [P(130 - J, 220), P(65, 220)]],
    ['solid', arc(65, 195, 25, 90, 180)],
    ['dashed', [P(40, 195), P(40, 65)]],
    ['solid', arc(65, 65, 25, 180, 270)],
    ['dashed', [P(65, 40), P(130 - J, 40)]],
  ],
  // Cross street, north to south.
  R3: [
    ['solid', [P(130, 40 + J), P(130, 65 + J)]],
    ['dashed', [P(130, 65 + J), P(130, 195 - J)]],
    ['solid', [P(130, 195 - J), P(130, 220 - J)]],
  ],
};

const junctions = [
  { name: 'J-top', cx: 130, cy: 40 },
  { name: 'J-bottom', cx: 130, cy: 220 },
];

// --- Tiled output ------------------------------------------------------------

let nextId = 1;
const px = (m) => Math.round(m * PIXELS_PER_METER * 100) / 100;
const prop = (name, type, value) => ({ name, type, value });

function polyObject(name, type, points, properties, kind = 'polyline') {
  const origin = points[0];
  return {
    id: nextId++,
    name,
    type,
    x: px(origin.x),
    y: px(origin.y),
    width: 0,
    height: 0,
    rotation: 0,
    visible: true,
    [kind]: points.map((p) => ({ x: px(p.x - origin.x), y: px(p.y - origin.y) })),
    ...(properties.length ? { properties } : {}),
  };
}

const laneObjects = [];
const markingObjects = [];
const side = DRIVING_SIDE === 'right' ? 1 : -1;

for (const [roadId, pieces] of Object.entries(roads)) {
  const center = join_(...pieces.map(([, pts]) => pts));
  const laneProps = [prop('roadId', 'string', roadId), prop('width', 'float', LANE_WIDTH)];
  // Traffic in polyline direction keeps to the driving side; the other lane runs the opposite way.
  laneObjects.push(polyObject(`${roadId}-fwd`, '', offset(center, (side * LANE_WIDTH) / 2), laneProps));
  laneObjects.push(polyObject(`${roadId}-rev`, '', offset(center, (-side * LANE_WIDTH) / 2).reverse(), laneProps));
  pieces.forEach(([type, pts], i) => markingObjects.push(polyObject(`${roadId}-center-${i + 1}`, type, pts, [])));
}

const junctionObjects = junctions.map(({ name, cx, cy }) =>
  polyObject(
    name,
    '',
    [P(cx - J, cy - J), P(cx + J, cy - J), P(cx + J, cy + J), P(cx - J, cy + J)],
    [prop('priority', 'string', 'give-way-right')],
    'polygon',
  ),
);

// Start on the west side of the loop, in the northbound lane.
const startObject = {
  id: nextId++,
  name: 'start',
  type: '',
  point: true,
  x: px(40 + side * (LANE_WIDTH / 2)),
  y: px(170),
  width: 0,
  height: 0,
  rotation: 0,
  visible: true,
  properties: [prop('headingDeg', 'float', 0)],
};

const layer = (id, name, objects) => ({
  id,
  name,
  type: 'objectgroup',
  draworder: 'topdown',
  opacity: 1,
  visible: true,
  x: 0,
  y: 0,
  objects,
});

const tiles = (MAP_SIZE_M * PIXELS_PER_METER) / TILE;
const map = {
  compressionlevel: -1,
  type: 'map',
  version: '1.10',
  tiledversion: '1.11.2',
  orientation: 'orthogonal',
  renderorder: 'right-down',
  infinite: false,
  width: tiles,
  height: tiles,
  tilewidth: TILE,
  tileheight: TILE,
  nextlayerid: 5,
  nextobjectid: nextId,
  properties: [prop('pixelsPerMeter', 'float', PIXELS_PER_METER)],
  tilesets: [],
  layers: [
    layer(1, 'lanes', laneObjects),
    layer(2, 'markings', markingObjects),
    layer(3, 'junctions', junctionObjects),
    layer(4, 'route', [startObject]),
  ],
};

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'maps', 'test-loop.tmj');
writeFileSync(out, JSON.stringify(map, null, 1) + '\n');
console.log(`Wrote ${out}`);
