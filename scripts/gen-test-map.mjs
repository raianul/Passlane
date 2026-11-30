// Generates src/maps/test-loop.tmj, the Milestone 2 test map, as a normal
// Tiled JSON map. Run: npm run maps:gen
//
// Layout (meters, y pointing south): a loop road with rounded corners
// (x 40..220, y 40..220), one lane each way, and a straight cross street at
// x = 130 with two lanes each way, which meets the loop at two T-junctions.
// Loop center line: dashed on straights, solid on curves. Cross street:
// solid center line; dashed lane dividers, solid on the approach to a junction.
//
// The whole map is a built-up area (50 km/h); the cross street is a Zone 30.
//
// The top junction has traffic lights (loop and cross street take turns);
// at the bottom junction the cross street has a stop sign.
//
// A zebra crossing spans the west side of the loop at y = ZEBRA_Y, on the
// route north from the start, with a pedestrian waiting on the east kerb.
// (German guidance puts zebras only on roads with one lane each way.)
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
/** +1: traffic keeps right of the center line (relative to polyline direction); -1: left. */
const side = DRIVING_SIDE === 'right' ? 1 : -1;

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

const LOOP_HALF = LANE_WIDTH; // loop: one lane each way
const CROSS_LANES = 2; // cross street: two lanes each way, for lane changes
const CROSS_HALF = CROSS_LANES * LANE_WIDTH;
const CROSS_X = 130;
const CROSS_TOP = 40 + LOOP_HALF;
const CROSS_BOTTOM = 220 - LOOP_HALF;
const SIGNAL_GREEN_SECONDS = 10;
const ZEBRA_Y = 100;
const ZEBRA_WIDTH = 4;
/** The pedestrian appears when the car is this far from the zebra, m. */
const ZEBRA_TRIGGER = 45;
/** Lane dividers are solid this far before each junction (no lane changes there). */
const NO_CHANGE_ZONE = 15;

const roads = {
  // East half of the loop, clockwise from the top junction to the bottom one.
  R1: {
    lanes: 1,
    pieces: [
      ['dashed', [P(CROSS_X + CROSS_HALF, 40), P(195, 40)]],
      ['solid', arc(195, 65, 25, -90, 0)],
      ['dashed', [P(220, 65), P(220, 195)]],
      ['solid', arc(195, 195, 25, 0, 90)],
      ['dashed', [P(195, 220), P(CROSS_X + CROSS_HALF, 220)]],
    ],
  },
  // West half of the loop, clockwise from the bottom junction to the top one.
  R2: {
    lanes: 1,
    pieces: [
      ['dashed', [P(CROSS_X - CROSS_HALF, 220), P(65, 220)]],
      ['solid', arc(65, 195, 25, 90, 180)],
      // Center line breaks at the zebra crossing.
      ['dashed', [P(40, 195), P(40, ZEBRA_Y + ZEBRA_WIDTH / 2)]],
      ['dashed', [P(40, ZEBRA_Y - ZEBRA_WIDTH / 2), P(40, 65)]],
      ['solid', arc(65, 65, 25, 180, 270)],
      ['dashed', [P(65, 40), P(CROSS_X - CROSS_HALF, 40)]],
    ],
  },
  // Cross street, north to south: solid center line, two lanes each way.
  R3: {
    lanes: CROSS_LANES,
    pieces: [['solid', [P(CROSS_X, CROSS_TOP), P(CROSS_X, CROSS_BOTTOM)]]],
  },
};

// Lane dividers on the cross street: dashed, and solid only on the APPROACH
// to a junction (no lane changes there). The exit side stays dashed so cars
// can settle into a lane after turning in.
const dividers = [];
for (const dx of [-LANE_WIDTH, LANE_WIDTH]) {
  const x = CROSS_X + dx;
  // Lanes on the driving side of the center line run in the street's polyline direction (southbound here).
  const southbound = Math.sign(dx) === -side;
  const solidFrom = southbound ? CROSS_BOTTOM - NO_CHANGE_ZONE : CROSS_TOP;
  const solidTo = southbound ? CROSS_BOTTOM : CROSS_TOP + NO_CHANGE_ZONE;
  const dashedFrom = southbound ? CROSS_TOP : CROSS_TOP + NO_CHANGE_ZONE;
  const dashedTo = southbound ? CROSS_BOTTOM - NO_CHANGE_ZONE : CROSS_BOTTOM;
  dividers.push(['dashed', [P(x, dashedFrom), P(x, dashedTo)]], ['solid', [P(x, solidFrom), P(x, solidTo)]]);
}

// Junction rectangles: as wide as the cross street, as deep as the loop road.
const junctions = [
  { name: 'J-top', cx: CROSS_X, cy: 40 },
  { name: 'J-bottom', cx: CROSS_X, cy: 220 },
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
/** Lane centerlines in meters, kept for placing stop lines and signals. */
const laneData = [];

for (const [roadId, { lanes, pieces }] of Object.entries(roads)) {
  const center = join_(...pieces.map(([, pts]) => pts));
  // Traffic in polyline direction keeps to the driving side; the other lanes run the opposite way.
  // Lane 1 is next to the center line.
  for (let i = 0; i < lanes; i++) {
    const laneProps = [
      prop('roadId', 'string', roadId),
      prop('width', 'float', LANE_WIDTH),
      prop('index', 'int', i + 1),
    ];
    const suffix = lanes === 1 ? '' : `-${i + 1}`;
    const d = (i + 0.5) * LANE_WIDTH;
    const fwd = offset(center, side * d);
    const rev = offset(center, -side * d).reverse();
    laneObjects.push(polyObject(`${roadId}-fwd${suffix}`, '', fwd, laneProps));
    laneObjects.push(polyObject(`${roadId}-rev${suffix}`, '', rev, laneProps));
    laneData.push({ roadId, pts: fwd }, { roadId, pts: rev });
  }
  pieces.forEach(([type, pts], i) => markingObjects.push(polyObject(`${roadId}-center-${i + 1}`, type, pts, [])));
}
dividers.forEach(([type, pts], i) => markingObjects.push(polyObject(`R3-divider-${i + 1}`, type, pts, [])));

// --- Junction control: lights at the top, a stop sign at the bottom ----------

/** Stop lines sit this far before the junction edge, m. */
const STOP_LINE_SETBACK = 2;
/** Signals and signs stand this far outside the road edge, m. */
const POST_OFFSET = 1;
const compass = (heading) => ((((heading * 180) / Math.PI + 90) % 360) + 360) % 360;

/**
 * Approaches to a junction: per road, the lanes whose end lies at the
 * junction edge. Returns the stop line across those lanes and the post
 * position beside the road on the driving side.
 */
function approachesTo(j) {
  const byRoad = new Map();
  for (const lane of laneData) {
    const end = lane.pts[lane.pts.length - 1];
    if (Math.abs(end.x - j.cx) > CROSS_HALF + 0.5 || Math.abs(end.y - j.cy) > LOOP_HALF + 0.5) continue;
    if (!byRoad.has(lane.roadId)) byRoad.set(lane.roadId, []);
    byRoad.get(lane.roadId).push(lane);
  }
  return [...byRoad].map(([roadId, lanes]) => {
    const pts = lanes[0].pts;
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const h = Math.atan2(b.y - a.y, b.x - a.x);
    const t = P(Math.cos(h), Math.sin(h));
    const r = P(-t.y, t.x); // right of travel (y points south)
    const base = P(b.x - t.x * STOP_LINE_SETBACK, b.y - t.y * STOP_LINE_SETBACK);
    const across = lanes.map((l) => {
      const e = l.pts[l.pts.length - 1];
      return (e.x - b.x) * r.x + (e.y - b.y) * r.y;
    });
    const lo = Math.min(...across) - LANE_WIDTH / 2;
    const hi = Math.max(...across) + LANE_WIDTH / 2;
    const at = (o) => P(base.x + r.x * o, base.y + r.y * o);
    const post = at(side > 0 ? hi + POST_OFFSET : lo - POST_OFFSET);
    return { roadId, stopLine: [at(lo), at(hi)], post, facingDeg: compass(h + Math.PI) };
  });
}

const pointObject = (name, type, p, properties) => ({
  id: nextId++,
  name,
  type,
  point: true,
  x: px(p.x),
  y: px(p.y),
  width: 0,
  height: 0,
  rotation: 0,
  visible: true,
  properties,
});

const signalObjects = [];
const signObjects = [];
for (const ap of approachesTo(junctions[0])) {
  // Top junction: the loop (R1, R2) is one phase group, the cross street (R3) the other.
  const line = `stop-${ap.roadId}-top`;
  markingObjects.push(polyObject(line, 'stop-line', ap.stopLine, []));
  signalObjects.push(
    pointObject(`sig-${ap.roadId}-top`, '', ap.post, [
      prop('junction', 'string', junctions[0].name),
      prop('group', 'string', ap.roadId === 'R3' ? 'B' : 'A'),
      prop('stopLine', 'string', line),
      prop('facingDeg', 'float', ap.facingDeg),
    ]),
  );
}
for (const ap of approachesTo(junctions[1])) {
  // Bottom junction: the cross street stops (Zeichen 206); the loop has priority.
  if (ap.roadId !== 'R3') continue;
  const line = `stop-${ap.roadId}-bottom`;
  markingObjects.push(polyObject(line, 'stop-line', ap.stopLine, []));
  signObjects.push(
    pointObject(`stop-sign-${ap.roadId}-bottom`, 'stop', ap.post, [
      prop('stopLine', 'string', line),
      prop('facingDeg', 'float', ap.facingDeg),
    ]),
  );
}

// --- Speed limits: the whole map is built-up (50); the cross street is a Zone 30 ---

/** The Zone 30 starts and ends this far into the cross street from each junction edge, m. */
const ZONE_INSET = 6;
const ZONE_LIMIT = 30;
const zoneTop = CROSS_TOP + ZONE_INSET;
const zoneBottom = CROSS_BOTTOM - ZONE_INSET;
const zoneObjects = [
  polyObject('town', 'built-up', [P(0, 0), P(MAP_SIZE_M, 0), P(MAP_SIZE_M, MAP_SIZE_M), P(0, MAP_SIZE_M)], [], 'polygon'),
  polyObject(
    'zone-30-R3',
    'speed-zone',
    [P(CROSS_X - CROSS_HALF - 0.5, zoneTop), P(CROSS_X + CROSS_HALF + 0.5, zoneTop), P(CROSS_X + CROSS_HALF + 0.5, zoneBottom), P(CROSS_X - CROSS_HALF - 0.5, zoneBottom)],
    [prop('limit', 'int', ZONE_LIMIT)],
    'polygon',
  ),
];
// Signs on the driving side of each direction: the southbound lanes run in the
// street's polyline direction, so their kerb is on the driving side of it.
const southKerb = CROSS_X - side * (CROSS_HALF + POST_OFFSET);
const northKerb = CROSS_X + side * (CROSS_HALF + POST_OFFSET);
const zoneSign = (name, type, x, y, facingDeg) =>
  pointObject(name, type, P(x, y), [prop('facingDeg', 'float', facingDeg), prop('value', 'int', ZONE_LIMIT)]);
signObjects.push(
  zoneSign('zone-30-start-south', 'speed-zone', southKerb, zoneTop, 0),
  zoneSign('zone-30-end-south', 'speed-zone-end', southKerb, zoneBottom, 0),
  zoneSign('zone-30-start-north', 'speed-zone', northKerb, zoneBottom, 180),
  zoneSign('zone-30-end-north', 'speed-zone-end', northKerb, zoneTop, 180),
);

// A 50 sign on the right just after the start (a reminder of the town limit),
// and a 30 limit (Zeichen 274) through the north-west bend for traffic driving
// clockwise (north, then east): 30 before the bend, back to 50 after it.
const BEND_LIMIT = 30;
const TOWN_LIMIT = 50;
const START_SIGN_Y = 160;
const BEND_LIMIT_START_Y = 80; // on the west side, before the bend
const BEND_LIMIT_END_X = 80; // on the top side, after the bend
// The driving-side kerb of the loop: east of the west side going north, south of the top going east.
const loopKerb = 40 + side * (LOOP_HALF + POST_OFFSET);
const limitSign = (name, value, x, y, facingDeg) =>
  pointObject(name, 'speed-limit', P(x, y), [prop('facingDeg', 'float', facingDeg), prop('value', 'int', value)]);
signObjects.push(
  limitSign('limit-50-start', TOWN_LIMIT, loopKerb, START_SIGN_Y, 180),
  limitSign('limit-30-bend', BEND_LIMIT, loopKerb, BEND_LIMIT_START_Y, 180),
  limitSign('limit-50-after-bend', TOWN_LIMIT, BEND_LIMIT_END_X, loopKerb, 270),
);
zoneObjects.push(
  polyObject(
    'limit-30-bend',
    'speed-limit',
    [P(30, 30), P(BEND_LIMIT_END_X, 30), P(BEND_LIMIT_END_X, BEND_LIMIT_START_Y), P(30, BEND_LIMIT_START_Y)],
    // Clockwise travel round this bend heads between north and east.
    [prop('limit', 'int', BEND_LIMIT), prop('directionDeg', 'float', 45)],
    'polygon',
  ),
);

// --- Traffic (rule-abiding, deterministic) -------------------------------------
// A lead car about 25 m ahead of the start, driving the same way: right at the
// top into the cross street, stop sign and right at the bottom, then up the
// west side again. And an oncoming car down the west side and straight across
// the bottom junction.
const vehicle = (name, x, y, lanes, speed, startSeconds = 0) =>
  pointObject(name, '', P(x, y), [
    prop('lanes', 'string', lanes),
    prop('speed', 'float', speed),
    prop('startSeconds', 'float', startSeconds),
  ]);
const westNorthbound = 40 + side * (LANE_WIDTH / 2);
const topWestbound = 40 - side * (LANE_WIDTH / 2);
const vehicleObjects = [
  vehicle('lead', westNorthbound, 145, 'R2-fwd,R3-fwd-2,R2-fwd', 40),
  vehicle('oncoming', 100, topWestbound, 'R2-rev,R1-rev', 45, 2),
];

const JUNCTION_CONTROL = {
  'J-top': [prop('priority', 'string', 'signals'), prop('greenSeconds', 'float', SIGNAL_GREEN_SECONDS)],
  'J-bottom': [prop('priority', 'string', 'priority-road')],
};

const junctionObjects = junctions.map(({ name, cx, cy }) =>
  polyObject(
    name,
    '',
    [
      P(cx - CROSS_HALF, cy - LOOP_HALF),
      P(cx + CROSS_HALF, cy - LOOP_HALF),
      P(cx + CROSS_HALF, cy + LOOP_HALF),
      P(cx - CROSS_HALF, cy + LOOP_HALF),
    ],
    JUNCTION_CONTROL[name],
    'polygon',
  ),
);

// Zebra across the west side of the loop, kerb to kerb (west to east).
const crossingObjects = [
  polyObject('Z-west', 'zebra', [P(40 - LOOP_HALF, ZEBRA_Y), P(40 + LOOP_HALF, ZEBRA_Y)], [prop('width', 'float', ZEBRA_WIDTH)]),
];
// Pedestrian on the east kerb: steps first into the northbound lane.
const pedestrianObjects = [
  {
    id: nextId++,
    name: 'ped-1',
    type: '',
    point: true,
    x: px(40 + LOOP_HALF + 1),
    y: px(ZEBRA_Y),
    width: 0,
    height: 0,
    rotation: 0,
    visible: true,
    properties: [prop('crossing', 'string', 'Z-west'), prop('triggerDistance', 'float', ZEBRA_TRIGGER)],
  },
];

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

// Route: north up the west side, right at the top junction into the cross
// street (southbound), left at the bottom junction (needs the left lane), then
// east along the bottom to the finish.
const point = (name, x, y) => ({ id: nextId++, name, type: '', point: true, x: px(x), y: px(y), width: 0, height: 0, rotation: 0, visible: true });
const crossSouthboundOuter = CROSS_X - side * (1.5 * LANE_WIDTH);
const bottomEastbound = 220 + side * (LANE_WIDTH / 2);
const routeObjects = [startObject, point('wp1', crossSouthboundOuter, 100), point('finish', 175, bottomEastbound)];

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
  nextlayerid: 11,
  nextobjectid: nextId,
  properties: [prop('pixelsPerMeter', 'float', PIXELS_PER_METER), prop('speedUnit', 'string', 'kmh')],
  tilesets: [],
  layers: [
    layer(1, 'lanes', laneObjects),
    layer(2, 'markings', markingObjects),
    layer(3, 'junctions', junctionObjects),
    layer(4, 'route', routeObjects),
    layer(5, 'crossings', crossingObjects),
    layer(6, 'pedestrians', pedestrianObjects),
    layer(7, 'signals', signalObjects),
    layer(8, 'signs', signObjects),
    layer(9, 'zones', zoneObjects),
    layer(10, 'vehicles', vehicleObjects),
  ],
};

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'maps', 'test-loop.tmj');
writeFileSync(out, JSON.stringify(map, null, 1) + '\n');
console.log(`Wrote ${out}`);
