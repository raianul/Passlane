/**
 * Road builder: describe a map as nodes and roads (centrelines); it derives
 * lanes, markings, junction areas, stop lines, signal and sign posts, speed
 * zones with their signs, zebras, traffic and the route, and returns a Tiled
 * map (.tmj JSON) in the format src/core/world/tiled.ts reads.
 *
 * Everything that depends on the driving side is derived from `drivingSide`,
 * so a map can be built for right- or left-hand traffic from one description.
 * Pure: no file access (scripts/build-maps.mjs writes the files).
 *
 * Units: meters; x east, y south. Compass degrees: 0 = north, 90 = east.
 * A road's 'fwd' direction runs from its `from` node to its `to` node.
 */

export type Pt = readonly [number, number];
export type DrivingSide = 'right' | 'left';
export type Dir = 'fwd' | 'rev';
type V = { x: number; y: number };

export interface BuilderOptions {
  drivingSide: DrivingSide;
  /** Square map size, m. */
  sizeM: number;
  speedUnit?: 'kmh' | 'mph';
  pixelsPerMeter?: number;
  laneWidth?: number;
}

export interface RoadOptions {
  from: string;
  to: string;
  /** Points between the two nodes (bends). */
  via?: readonly Pt[];
  /** Lanes per direction. A one-way road has `rev: 0`. Default 1 each way. */
  lanes?: { fwd: number; rev: number };
  /** Line between the two directions (two-way roads). Default dashed. */
  center?: 'dashed' | 'solid' | 'double-solid';
  /** Lane dividers turn solid this far before a junction (no lane changes there), m. Default 15. */
  noChangeZone?: number;
  /**
   * A bike lane on the kerb side of each direction: a Radfahrstreifen
   * (`cycle-lane`, solid line, Zeichen 237 at its start) or a Schutzstreifen
   * (`protective-strip`, dashed line).
   */
  bike?: BikeLaneKind;
  /** A parking strip along the kerb of each direction (outside the bike lane, if any). */
  parking?: boolean;
  /** Width of this road's lanes, m (default: the map's lane width). */
  laneWidth?: number;
  /** A hard shoulder (Seitenstreifen) outside the outermost lane of each direction (motorways). */
  shoulder?: boolean;
  /**
   * Part of a motorway (Autobahn): a carriageway pair or a ramp. Its lanes
   * are motorway lanes (verge instead of pavement, motorway rules).
   */
  motorway?: boolean;
  /**
   * A central reservation this wide between the two directions (a dual
   * carriageway), m, instead of a centre line; each direction gets a solid
   * edge line along it. Lanes are counted out from it (1 = next to it), so
   * a section with an extra outer lane (acceleration or deceleration lane)
   * keeps the other lanes where they are.
   */
  median?: number;
}

export type BikeLaneKind = 'cycle-lane' | 'protective-strip';

/** Areas with start and end signs where roads cross their edge. */
export type AreaType = 'built-up' | 'speed-zone' | 'play-street' | 'motorway' | 'environmental-zone';

/**
 * Bike lane widths, m. TODO(rules): typical German widths (ERA 2010:
 * Radfahrstreifen about 1.85 m, Schutzstreifen about 1.5 m); game geometry, not a rule.
 */
const BIKE_WIDTH: Record<BikeLaneKind, number> = { 'cycle-lane': 1.85, 'protective-strip': 1.5 };
/** Width of a parking strip along the kerb, m. Game geometry, not a rule. */
const PARKING_WIDTH = 2.2;
/** Width of a motorway's hard shoulder, m. TODO(rules): RAA gives about 2.5 to 3 m; game geometry. */
const SHOULDER_WIDTH = 2.5;

export type JunctionControl =
  | { type: 'signals'; greenSeconds: number; groups: Readonly<Record<string, string>> }
  | { type: 'stop'; roads: readonly string[]; prioritySign?: PrioritySign }
  | { type: 'give-way'; roads: readonly string[]; prioritySign?: PrioritySign }
  | { type: 'right-before-left' }
  /** An arm junction of a roundabout (set by `roundabout()`): the arm gives way to the circle. */
  | { type: 'roundabout'; id: string };

/**
 * The sign the priority approaches of a give-way or stop junction get:
 * Zeichen 301 (priority at this junction, the default), Zeichen 306 (a
 * priority road), or none.
 */
export type PrioritySign = 'priority-junction' | 'priority-road' | 'none';

export interface VehicleOptions {
  /** A car (default), a cyclist (rides bike lanes where the path uses them) or a bus. */
  kind?: 'car' | 'bike' | 'bus';
  /** Stands where it is all drive long (parked, or a bus at its stop). */
  parked?: boolean;
  hazardLights?: boolean;
  /** Lanes to drive, as [road, direction, lane index (1 = next to the centre line)]. */
  /** Lanes to drive, as [road, direction, lane index (1 = next to the centre line) or 'bike' for the bike lane]. */
  path: readonly (readonly [string, Dir, number | 'bike' | 'parking'])[];
  /** Start distance along the first lane, m. */
  at: number;
  /** Desired speed, in the map's speed unit. */
  speed: number;
  startSeconds?: number;
  triggerDistance?: number;
}

const STOP_LINE_SETBACK = 2;
/**
 * A priority sign stands this far before the junction (never further back
 * than half the road). TODO(rules): the VwV-StVO distances for Zeichen 301
 * and 306 in and outside towns; this is a game setting.
 */
const PRIORITY_SIGN_BEFORE = 20;
const POST_OFFSET = 1;
/** Width of a broad line (Breitstrich), as beside acceleration and deceleration lanes, m. Visual and game geometry. */
const BROAD_LINE_WIDTH = 0.3;
const DEFAULT_NO_CHANGE_ZONE = 15;
/**
 * Zeichen 327 stands this far before a tunnel portal, so the driver sees it in time to switch low beam
 * on. TODO(rules): the VwV-StVO placement for Zeichen 327; this is a game setting.
 */
const TUNNEL_SIGN_BEFORE = 15;
/** Depth of a fallen tree along the road (trunk and branches), m. Game geometry. */
const OBSTACLE_DEPTH = 1.6;
const ZEBRA_WIDTH = 4;
/** Extra room at each junction for the rounded kerb corners, m. */
const CORNER_RADIUS = 3;
/** Depth of a junction crossing (people crossing a side road at its mouth), m. */
const JUNCTION_CROSSING_WIDTH = 3;
/** Width of the pavement beside each road, m. Must match SIDEWALK_M in src/game/render/worldRenderer.ts. */
const FOOTWAY_WIDTH = 2.5;

// --- Geometry -----------------------------------------------------------------

const P = (x: number, y: number): V => ({ x, y });
const at0 = <T>(a: readonly T[], i: number): T => a[i] as T;

function length(pts: readonly V[]): number {
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) s += Math.hypot(at0(pts, i + 1).x - at0(pts, i).x, at0(pts, i + 1).y - at0(pts, i).y);
  return s;
}

/** Point and heading at distance `d` along a polyline (clamped). */
function pointAt(pts: readonly V[], d: number): { p: V; heading: number } {
  let left = Math.max(0, d);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = at0(pts, i);
    const b = at0(pts, i + 1);
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    if (left <= seg || i + 2 === pts.length) {
      const t = seg === 0 ? 0 : Math.min(1, left / seg);
      return { p: P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), heading };
    }
    left -= seg;
  }
  return { p: at0(pts, 0), heading: 0 };
}

/** The part of a polyline between distances d0 and d1. */
function slice(pts: readonly V[], d0: number, d1: number): V[] {
  const out: V[] = [pointAt(pts, d0).p];
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    s += Math.hypot(at0(pts, i + 1).x - at0(pts, i).x, at0(pts, i + 1).y - at0(pts, i).y);
    if (s > d0 && s < d1) out.push(at0(pts, i + 1));
  }
  out.push(pointAt(pts, d1).p);
  return out;
}

/** Offsets a polyline sideways; positive `d` is to the right of travel (y points south). */
function offset(pts: readonly V[], d: number): V[] {
  const normals: V[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const h = Math.atan2(at0(pts, i + 1).y - at0(pts, i).y, at0(pts, i + 1).x - at0(pts, i).x);
    normals.push(P(-Math.sin(h), Math.cos(h)));
  }
  return pts.map((p, i) => {
    const a = at0(normals, Math.max(0, i - 1));
    const b = at0(normals, Math.min(normals.length - 1, i));
    let mx = a.x + b.x;
    let my = a.y + b.y;
    const len = Math.hypot(mx, my) || 1;
    mx /= len;
    my /= len;
    const scale = 1 / (mx * b.x + my * b.y);
    return P(p.x + mx * d * scale, p.y + my * d * scale);
  });
}

function convexHull(points: readonly V[]): V[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: V, a: V, b: V) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: V[]) => {
    const h: V[] = [];
    for (const p of list) {
      while (h.length >= 2 && cross(at0(h, h.length - 2), at0(h, h.length - 1), p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

function pointInPolygon(p: V, poly: readonly V[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = at0(poly, i);
    const b = at0(poly, j);
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Distances along `pts` where it crosses the edges of `poly`, in order. */
function crossings(pts: readonly V[], poly: readonly V[]): number[] {
  const out: number[] = [];
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = at0(pts, i);
    const q = at0(pts, i + 1);
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    for (let k = 0; k < poly.length; k++) {
      const a = at0(poly, k);
      const b = at0(poly, (k + 1) % poly.length);
      const d = (q.x - p.x) * (b.y - a.y) - (q.y - p.y) * (b.x - a.x);
      if (Math.abs(d) < 1e-12) continue;
      const t = ((a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)) / d;
      const u = ((a.x - p.x) * (q.y - p.y) - (a.y - p.y) * (q.x - p.x)) / d;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push(s + t * seg);
    }
    s += seg;
  }
  return out.sort((a, b) => a - b);
}

/**
 * Points of a smooth bend for a road's `via`: a quadratic curve from `from`
 * (not included) to `to` (included), pulled towards `control`, in `segments`
 * short straight pieces. Chain bends so each control, the shared point and
 * the next control lie on one line, and the road has no kinks.
 */
export function bend(from: Pt, control: Pt, to: Pt, segments = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    out.push([a * from[0] + b * control[0] + c * to[0], a * from[1] + b * control[1] + c * to[1]]);
  }
  return out;
}

const compass = (heading: number): number => ((((heading * 180) / Math.PI + 90) % 360) + 360) % 360;

// --- Builder -----------------------------------------------------------------

interface Road {
  id: string;
  from: string;
  to: string;
  /** Full centreline, node to node. */
  center: V[];
  fwd: number;
  rev: number;
  centerType: 'dashed' | 'solid' | 'double-solid';
  noChangeZone: number;
  /** Cut back from each end for a junction, m (0 at a dead end). */
  cutStart: number;
  cutEnd: number;
  /** Zebra gaps in the centre markings, as distances along `center`. */
  gaps: [number, number][];
  bike: BikeLaneKind | null;
  parking: boolean;
  shoulder: boolean;
  motorway: boolean;
  median: number;
  laneWidth: number;
  /** The roundabout whose circle this road is a piece of, or null. */
  ring: string | null;
}

/**
 * Width of a roundabout's circular lane, m: wider than a street lane, as a car
 * keeps turning the whole way round. Game geometry, not a rule.
 * TODO(rules): typical German widths (RASt 06: Kreisfahrbahn 6.5 to 8 m for
 * small roundabouts, sized for lorries).
 */
const ROUNDABOUT_LANE_WIDTH = 6;
/** A roundabout's circle is drawn in pieces this long at most, m. */
const ROUNDABOUT_PIECE = 2.5;

interface TiledProp {
  name: string;
  type: string;
  value: string | number | boolean;
}

export class MapBuilder {
  readonly side: number;
  private readonly opts: Required<BuilderOptions>;
  private readonly nodes = new Map<string, V>();
  private readonly roads = new Map<string, Road>();
  private readonly control = new Map<string, JunctionControl>();
  private readonly roundabouts: { id: string; center: V; radius: number; laneWidth: number }[] = [];
  private readonly extraSigns: { road: string; dir: Dir; at: number; type: string; value?: number; text?: string }[] = [];
  private readonly areas: { id: string; type: AreaType; polygon: V[]; limit?: number; townName?: string }[] = [];
  private readonly limits: { id: string; road: string; dir: Dir | 'both'; from: number; to: number; limit: number; endValue?: number | null; signAt?: number }[] = [];
  private readonly tunnels: { id: string; road: string; from: number; to: number }[] = [];
  private readonly noOvertakings: { id: string; road: string; dir: Dir | 'both'; from: number; to: number }[] = [];
  private readonly zebras: { id: string; road: string; at: number }[] = [];
  private weatherSpec: { kind: 'rain' | 'fog'; visibility: number } | null = null;
  private ecoSpec: { fuelTarget: number | null } | null = null;
  private readonly obstacles: { id: string; road: string; dir: Dir; at: number; triggerDistance: number }[] = [];
  private duskSpec = false;
  private readonly breakdowns: { id: string; road: string; dir: Dir; at: number; triggerDistance: number }[] = [];
  private readonly warningLamps: { id: string; kind: 'oil-pressure'; road: string; dir: Dir; at: number; triggerDistance: number }[] = [];
  private readonly junctionCrossings: { id: string; road: string; node: string }[] = [];
  private readonly pedestrians: {
    id: string;
    crossing: string;
    side: 'left' | 'right';
    triggerDistance: number;
    walkIn: number;
    walkOut: number;
  }[] = [];
  private readonly strollers: { id: string; road: string; side: 'left' | 'right'; from: number; to: number; triggerDistance: number }[] = [];
  private readonly vehicles: { id: string; o: VehicleOptions }[] = [];
  private readonly hazards: (
    | { id: string; type: 'ball' | 'runner'; road: string; dir: Dir; at: number; triggerDistance: number; ballRoll: number }
    | { id: string; type: 'door'; parkedId: string; triggerDistance: number }
  )[] = [];
  private routePoints: { name: string; road: string; dir: Dir; lane: number; at: number }[] = [];
  private readonly avoided: string[] = [];

  constructor(options: BuilderOptions) {
    this.opts = { pixelsPerMeter: 4, laneWidth: 3.5, speedUnit: 'kmh', ...options };
    this.side = options.drivingSide === 'right' ? 1 : -1;
  }

  node(id: string, x: number, y: number): this {
    if (this.nodes.has(id)) throw new Error(`node "${id}" exists`);
    this.nodes.set(id, P(x, y));
    return this;
  }

  road(id: string, o: RoadOptions): this {
    const a = this.nodes.get(o.from);
    const b = this.nodes.get(o.to);
    if (!a || !b) throw new Error(`road "${id}": unknown node`);
    if (this.roads.has(id)) throw new Error(`road "${id}" exists`);
    const lanes = o.lanes ?? { fwd: 1, rev: 1 };
    if (lanes.fwd < 1 || lanes.rev < 0) throw new Error(`road "${id}": needs at least one forward lane`);
    this.roads.set(id, {
      id,
      from: o.from,
      to: o.to,
      center: [a, ...(o.via ?? []).map(([x, y]) => P(x, y)), b],
      fwd: lanes.fwd,
      rev: lanes.rev,
      centerType: o.center ?? 'dashed',
      noChangeZone: o.noChangeZone ?? DEFAULT_NO_CHANGE_ZONE,
      cutStart: 0,
      cutEnd: 0,
      gaps: [],
      bike: o.bike ?? null,
      parking: o.parking ?? false,
      shoulder: o.shoulder ?? false,
      motorway: o.motorway ?? false,
      median: o.median ?? 0,
      laneWidth: o.laneWidth ?? this.opts.laneWidth,
      ring: null,
    });
    if ((o.median ?? 0) > 0 && lanes.rev === 0) throw new Error(`road "${id}": a median needs lanes both ways`);
    return this;
  }

  /**
   * A roundabout (Zeichen 215 under 205 at each entry): a one-way circle of
   * `radius` m (to the middle of its lane) round `center`, and a node where
   * each arm meets it, at the given compass angle from the centre (as
   * `{ node: degrees }`). Connect the arms with `road()` to or from those
   * nodes, pointing at the centre. Traffic goes round anticlockwise in
   * right-hand traffic, clockwise in left-hand traffic. The circle's pieces
   * are roads `<id>-ring-<n>`; the island is what's inside the lane.
   */
  roundabout(id: string, center: Pt, radius: number, arms: Readonly<Record<string, number>>): this {
    const [cx, cy] = center;
    const entries = Object.entries(arms).sort((a, b) => a[1] - b[1]);
    if (entries.length < 2) throw new Error(`roundabout "${id}": needs at least two arms`);
    // Compass angle a: x = cx + r sin a, y = cy - r cos a. Anticlockwise (seen from above) is a falling angle.
    const at = (deg: number): V => P(cx + radius * Math.sin((deg * Math.PI) / 180), cy - radius * Math.cos((deg * Math.PI) / 180));
    for (const [node, deg] of entries) this.node(node, at(deg).x, at(deg).y);
    const sense = this.side > 0 ? -1 : 1;
    const order = sense < 0 ? [...entries].reverse() : entries;
    order.forEach(([node, deg], k) => {
      const [nextNode, nextDeg] = order[(k + 1) % order.length] as [string, number];
      // Going round from this arm to the next, the way traffic goes.
      let sweep = sense * (nextDeg - deg);
      while (sweep <= 0) sweep += 360;
      const pieces = Math.max(4, Math.ceil(((sweep * Math.PI) / 180) * radius / ROUNDABOUT_PIECE));
      const via: Pt[] = [];
      for (let i = 1; i < pieces; i++) {
        const p = at(deg + sense * (sweep * i) / pieces);
        via.push([p.x, p.y]);
      }
      const road = `${id}-ring-${k + 1}`;
      this.road(road, { from: node, to: nextNode, via, lanes: { fwd: 1, rev: 0 }, laneWidth: ROUNDABOUT_LANE_WIDTH });
      this.getRoad(road).ring = id;
    });
    for (const [node] of entries) this.control.set(node, { type: 'roundabout', id });
    this.roundabouts.push({ id, center: P(cx, cy), radius, laneWidth: ROUNDABOUT_LANE_WIDTH });
    return this;
  }

  junction(node: string, control: JunctionControl): this {
    if (!this.nodes.has(node)) throw new Error(`junction: unknown node "${node}"`);
    this.control.set(node, control);
    return this;
  }

  /** A sign on the driving-side kerb of `dir`, `at` m from the road's `from` node, facing that traffic. */
  sign(road: string, dir: Dir, at: number, type: string, extra: { value?: number; text?: string } = {}): this {
    this.extraSigns.push({ road, dir, at, type, ...extra });
    return this;
  }

  /** A town, Zone 30, play street or motorway: the zone, plus start/end signs wherever a road crosses its edge. */
  area(id: string, type: AreaType, polygon: readonly Pt[], extra: { limit?: number; townName?: string } = {}): this {
    if (type === 'speed-zone' && extra.limit === undefined) throw new Error(`area "${id}": a speed zone needs a limit`);
    this.areas.push({ id, type, polygon: polygon.map(([x, y]) => P(x, y)), ...extra });
    return this;
  }

  /**
   * A signed limit (Zeichen 274) on a stretch of road, from `from` to `to` m along it,
   * for one direction or both, with its signs. At the end: a sign with `endValue`, an end-of-limit
   * sign, or (`endValue: null`) none, for a limit that goes on along the next road.
   * A stretch that starts where another on the same road ends with `endValue` equal to its limit
   * gets no start sign of its own (that end sign already shows it). `signAt` posts the start sign
   * further along than `from` (a limit that comes on from the road before, repeated after a junction).
   * A speed funnel (100, 70, 50...) is a chain of these.
   */
  limit(
    id: string,
    road: string,
    dir: Dir | 'both',
    from: number,
    to: number,
    limit: number,
    opts: number | { endValue?: number | null; signAt?: number } = {},
  ): this {
    const { endValue, signAt } = typeof opts === 'number' ? { endValue: opts, signAt: undefined } : opts;
    this.limits.push({ id, road, dir, from, to, limit, ...(endValue === undefined ? {} : { endValue }), ...(signAt === undefined ? {} : { signAt }) });
    return this;
  }

  /**
   * A no-overtaking stretch (Zeichen 276 to 280) from `from` to `to` m along a
   * road, for one direction or both, with its signs. Meant for roads with one
   * lane each way.
   */
  noOvertaking(id: string, road: string, dir: Dir | 'both', from: number, to: number): this {
    this.noOvertakings.push({ id, road, dir, from, to });
    return this;
  }

  /**
   * A tunnel on `road` from `from` to `to` m along its centreline: a `tunnel` zone covering the road
   * there, and Zeichen 327 15 m before each portal, facing the traffic about to drive in.
   */
  tunnel(id: string, road: string, from: number, to: number): this {
    this.getRoad(road);
    this.tunnels.push({ id, road, from, to });
    return this;
  }

  zebra(id: string, road: string, at: number): this {
    this.zebras.push({ id, road, at });
    return this;
  }

  /**
   * Where people on the footway cross `road` at its mouth at junction `node`
   * (no markings). Turning traffic lets them cross (StVO §9 Abs. 3).
   */
  pedestrianCrossing(id: string, road: string, node: string): this {
    const r = this.getRoad(road);
    if (r.from !== node && r.to !== node) throw new Error(`pedestrian crossing "${id}": road "${road}" doesn't meet "${node}"`);
    this.junctionCrossings.push({ id, road, node });
    return this;
  }

  /** A pedestrian at a zebra or pedestrian crossing, starting from the kerb on `side` of the road's fwd direction. */
  pedestrian(
    id: string,
    crossing: string,
    side: 'left' | 'right',
    triggerDistance: number,
    walk: { walkIn?: number; walkOut?: number } = {},
  ): this {
    this.pedestrians.push({ id, crossing, side, triggerDistance, walkIn: walk.walkIn ?? 0, walkOut: walk.walkOut ?? 0 });
    return this;
  }

  /**
   * Someone walking along the pavement on `side` of `road` (as seen going
   * fwd), from `from` to `to` m along it (to < from walks the other way).
   * They appear once the player is within `triggerDistance` of their walk.
   */
  stroller(id: string, road: string, side: 'left' | 'right', from: number, to: number, triggerDistance: number): this {
    this.getRoad(road);
    this.strollers.push({ id, road, side, from, to, triggerDistance });
    return this;
  }

  /** A car (or bus) standing in the parking strip of `dir`, `at` m along it, all drive long. */
  parked(id: string, road: string, dir: Dir, at: number, o: { kind?: 'car' | 'bus'; hazardLights?: boolean } = {}): this {
    if (!this.getRoad(road).parking) throw new Error(`parked "${id}": road "${road}" has no parking strip`);
    return this.vehicle(id, { path: [[road, dir, 'parking']], at, speed: 0, parked: true, kind: o.kind ?? 'car', ...(o.hazardLights ? { hazardLights: true } : {}) });
  }

  /**
   * A ball rolls into the road and a child runs after it, from the pavement
   * on the kerb side of `dir`, `at` m along the road; the child stops 1 m into
   * the lane. It starts when the player is within `triggerDistance`.
   */
  ball(id: string, road: string, dir: Dir, at: number, triggerDistance: number, ballRoll = 10): this {
    this.hazards.push({ id, type: 'ball', road, dir, at, triggerDistance, ballRoll });
    return this;
  }

  /** A child runs into the road from the kerb side of `dir` (e.g. from behind a bus at its stop), stopping 1 m into the lane. */
  runner(id: string, road: string, dir: Dir, at: number, triggerDistance: number): this {
    this.hazards.push({ id, type: 'runner', road, dir, at, triggerDistance, ballRoll: 0 });
    return this;
  }

  /** The road-side door of the parked car `parkedId` opens when the player is within `triggerDistance`. */
  door(id: string, parkedId: string, triggerDistance: number): this {
    if (!this.vehicles.some((v) => v.id === parkedId && v.o.parked)) throw new Error(`door "${id}": "${parkedId}" is not parked`);
    this.hazards.push({ id, type: 'door', parkedId, triggerDistance });
    return this;
  }

  vehicle(id: string, o: VehicleOptions): this {
    this.vehicles.push({ id, o });
    return this;
  }

  start(road: string, dir: Dir, lane: number, at: number): this {
    this.routePoints = this.routePoints.filter((p) => p.name !== 'start');
    this.routePoints.push({ name: 'start', road, dir, lane, at });
    return this;
  }

  waypoint(road: string, dir: Dir, lane: number, at: number): this {
    const n = this.routePoints.filter((p) => p.name.startsWith('wp')).length + 1;
    this.routePoints.push({ name: `wp${n}`, road, dir, lane, at });
    return this;
  }

  /** Junctions the route planner keeps out of, also after a wrong turn (see RouteSpec.avoidJunctions). */
  avoid(...junctions: string[]): this {
    for (const j of junctions) if (!this.nodes.has(j)) throw new Error(`avoid: unknown node "${j}"`);
    this.avoided.push(...junctions);
    return this;
  }

  finish(road: string, dir: Dir, lane: number, at: number): this {
    this.routePoints.push({ name: 'finish', road, dir, lane, at });
    return this;
  }

  /**
   * An eco-driving route (level 5): the engine starts off, eco rules are judged and the fuel meter
   * shows; finishing at or under `fuelTarget` (l/100 km) earns the economical-driving reward.
   */
  eco(fuelTarget: number | null = null): this {
    this.ecoSpec = { fuelTarget };
    return this;
  }

  /**
   * A red warning lamp (level 6) that comes on when the car is within `triggerDistance` of the point
   * `at` m along lane 1 of `dir` (in travel order): pull over and switch the engine off.
   */
  warningLamp(id: string, road: string, dir: Dir, at: number, triggerDistance: number, kind: 'oil-pressure' = 'oil-pressure'): this {
    this.getRoad(road);
    this.warningLamps.push({ id, kind, road, dir, at, triggerDistance });
    return this;
  }

  /**
   * A tree that comes down across lane 1 of `dir`, `at` m along it (in travel order), when the car is
   * within `triggerDistance` of it (level 6, emergency stop).
   */
  obstacle(id: string, road: string, dir: Dir, at: number, triggerDistance: number): this {
    this.getRoad(road);
    this.obstacles.push({ id, road, dir, at, triggerDistance });
    return this;
  }

  /** The engine dies when the car is within `triggerDistance` of the point `at` m along lane 1 of `dir` (level 7). */
  breakdown(id: string, road: string, dir: Dir, at: number, triggerDistance: number): this {
    this.getRoad(road);
    this.breakdowns.push({ id, road, dir, at, triggerDistance });
    return this;
  }

  /** The drive takes place at dusk: low beam is required (StVO §17 Abs. 1). */
  dusk(): this {
    this.duskSpec = true;
    return this;
  }

  /** Rain or fog on the whole map, with how far the driver can see (m). */
  weather(kind: 'rain' | 'fog', visibility: number): this {
    this.weatherSpec = { kind, visibility };
    return this;
  }

  // --- Derived geometry ---

  /** Lane name: road, direction, index (1 = next to the centre line). */
  static laneName(road: string, dir: Dir, index: number | 'bike' | 'parking'): string {
    if (index === 'bike' || index === 'parking') return `${road}-${dir}-${index}`;
    return `${road}-${dir}-${index}`;
  }

  private getRoad(id: string): Road {
    const r = this.roads.get(id);
    if (!r) throw new Error(`unknown road "${id}"`);
    return r;
  }

  private oneWay(r: Road): boolean {
    return r.rev === 0;
  }

  /** Sideways offset (right of fwd) of a lane's centre. */
  private laneOffset(r: Road, dir: Dir, index: number): number {
    const w = r.laneWidth;
    if (this.oneWay(r)) {
      const half = (r.fwd * w) / 2;
      return this.side * (half - (r.fwd - index + 0.5) * w);
    }
    return (dir === 'fwd' ? 1 : -1) * this.side * (r.median / 2 + (index - 0.5) * w);
  }

  /**
   * Where a lane starts or ends, as a point for a node: e.g. the end of an
   * on-ramp, which must meet the start of an acceleration lane. Only for a
   * road end at a node that is no junction (a seam), where lanes aren't cut back.
   */
  /** Length of a road along its centreline, m. */
  roadLength(road: string): number {
    return length(this.getRoad(road).center);
  }

  laneEnd(road: string, dir: Dir, index: number, end: 'start' | 'end'): Pt {
    const r = this.getRoad(road);
    const pts = offset(r.center, this.laneOffset(r, dir, index));
    const inTravel = dir === 'fwd' ? pts : pts.reverse();
    const p = end === 'start' ? at0(inTravel, 0) : at0(inTravel, inTravel.length - 1);
    return [p.x, p.y];
  }

  /** Offsets (right of fwd) of the road edges: [left, right]. */
  private edges(r: Road): [number, number] {
    const w = r.laneWidth;
    const bw = (r.bike ? BIKE_WIDTH[r.bike] : 0) + (r.parking ? PARKING_WIDTH : 0) + (r.shoulder ? SHOULDER_WIDTH : 0);
    if (this.oneWay(r)) {
      // The bike lane is on the driving-side kerb.
      return [(-r.fwd * w) / 2 - (this.side < 0 ? bw : 0), (r.fwd * w) / 2 + (this.side > 0 ? bw : 0)];
    }
    const fwdEdge = this.side * (r.median / 2 + r.fwd * w + bw);
    const revEdge = -this.side * (r.median / 2 + r.rev * w + bw);
    return [Math.min(fwdEdge, revEdge), Math.max(fwdEdge, revEdge)];
  }

  /** Offset (right of fwd) of the line between the car lanes and the bike lane for `dir`. */
  private carEdge(r: Road, dir: Dir): number {
    const w = r.laneWidth;
    if (this.oneWay(r)) return (this.side * r.fwd * w) / 2;
    return (dir === 'fwd' ? 1 : -1) * this.side * (r.median / 2 + (dir === 'fwd' ? r.fwd : r.rev) * w);
  }

  /** Points of the bike lane for `dir`, in travel order. */
  private bikeLanePoints(r: Road, dir: Dir): V[] {
    const edge = this.carEdge(r, dir);
    const pts = offset(this.trimmed(r), edge + (Math.sign(edge) * BIKE_WIDTH[r.bike as BikeLaneKind]) / 2);
    return dir === 'fwd' ? pts : pts.reverse();
  }

  /** Points of the parking strip for `dir`, in travel order: outside the bike lane, if any. */
  private parkingPoints(r: Road, dir: Dir): V[] {
    const edge = this.carEdge(r, dir);
    const out = Math.sign(edge) * ((r.bike ? BIKE_WIDTH[r.bike] : 0) + PARKING_WIDTH / 2);
    const pts = offset(this.trimmed(r), edge + out);
    return dir === 'fwd' ? pts : pts.reverse();
  }

  /** Points of the hard shoulder for `dir`, in travel order: outside the outermost lane. */
  private shoulderPoints(r: Road, dir: Dir): V[] {
    const edge = this.carEdge(r, dir);
    const pts = offset(this.trimmed(r), edge + (Math.sign(edge) * SHOULDER_WIDTH) / 2);
    return dir === 'fwd' ? pts : pts.reverse();
  }

  /**
   * Whether the outermost lane of `dir` is an acceleration or deceleration
   * lane: a motorway section with more lanes that way than a motorway
   * section it runs on from or into at a seam.
   */
  private auxiliaryOuterLane(r: Road, dir: Dir): boolean {
    const n = dir === 'fwd' ? r.fwd : r.rev;
    if (!r.motorway || r.median === 0 || n < 2) return false;
    const seams = [r.from, r.to].filter((node) => this.roadsAt(node).length === 2 && !this.control.has(node));
    return [...this.roads.values()].some((q) => {
      if (q === r || !q.motorway || q.median === 0) return false;
      // Same orientation where one ends and the other starts; opposite where both start or both end.
      const same = (q.to === r.from && seams.includes(r.from)) || (q.from === r.to && seams.includes(r.to));
      const opposite = (q.from === r.from && seams.includes(r.from)) || (q.to === r.to && seams.includes(r.to));
      if (!same && !opposite) return false;
      const theirs = (dir === 'fwd') === same ? q.fwd : q.rev;
      return theirs < n;
    });
  }

  /** Points of a lane by index, or the bike lane, or the parking strip. */
  private anyLanePoints(road: string, dir: Dir, lane: number | 'bike' | 'parking'): V[] {
    const r = this.getRoad(road);
    if (lane === 'bike') return this.bikeLanePoints(r, dir);
    if (lane === 'parking') return this.parkingPoints(r, dir);
    return this.lanePoints(road, dir, lane);
  }

  /** Offset of the driving-side kerb for traffic going `dir`. */
  private kerb(r: Road, dir: Dir): number {
    const [l, rt] = this.edges(r);
    const drivingRight = this.side > 0;
    // Travelling fwd, the driving side is right (right-hand traffic); travelling rev, it's the other edge.
    return (dir === 'fwd') === drivingRight ? rt : l;
  }

  private roadsAt(node: string): { road: Road; atStart: boolean }[] {
    const out: { road: Road; atStart: boolean }[] = [];
    for (const r of this.roads.values()) {
      if (r.from === node) out.push({ road: r, atStart: true });
      if (r.to === node) out.push({ road: r, atStart: false });
    }
    return out;
  }

  private junctionNodes(): string[] {
    return [...this.nodes.keys()].filter((n) => this.roadsAt(n).length >= 3 || this.control.has(n));
  }

  /** Direction a road leaves a node in, rad. */
  private leaving(r: Road, atStart: boolean): number {
    const pts = atStart ? r.center : [...r.center].reverse();
    return Math.atan2(at0(pts, 1).y - at0(pts, 0).y, at0(pts, 1).x - at0(pts, 0).x);
  }

  /** Cuts roads back at junctions so lanes end at the junction edge. */
  private cutRoads(): Map<string, V[]> {
    const polygons = new Map<string, V[]>();
    for (const node of this.junctionNodes()) {
      const here = this.roadsAt(node);
      for (const { road, atStart } of here) {
        const h = this.leaving(road, atStart);
        let cut = 0;
        for (const other of here) {
          if (other.road === road && other.atStart === atStart) continue;
          // The road straight ahead (the same street continuing) doesn't cross this one.
          if (Math.cos(h - this.leaving(other.road, other.atStart)) < -0.95) continue;
          const [l, rt] = this.edges(other.road);
          const halfWidth = Math.max(-l, rt);
          const angle = Math.abs(Math.sin(h - this.leaving(other.road, other.atStart)));
          cut = Math.max(cut, halfWidth / Math.max(angle, 0.5));
        }
        // Lanes end where the kerb starts to round the corner, so the junction area covers turning cars.
        cut += 0.5 + CORNER_RADIUS;
        if (atStart) road.cutStart = cut;
        else road.cutEnd = cut;
      }
      const corners: V[] = [];
      for (const { road, atStart } of here) {
        const len = length(road.center);
        const d = atStart ? road.cutStart : len - road.cutEnd;
        const { p, heading } = pointAt(road.center, d);
        const nx = -Math.sin(heading);
        const ny = Math.cos(heading);
        for (const e of this.edges(road)) corners.push(P(p.x + nx * e, p.y + ny * e));
      }
      polygons.set(node, convexHull(corners));
    }
    return polygons;
  }

  private trimmed(r: Road): V[] {
    return slice(r.center, r.cutStart, length(r.center) - r.cutEnd);
  }

  /** Lane points in travel order. */
  lanePoints(road: string, dir: Dir, index: number): V[] {
    const r = this.getRoad(road);
    const pts = offset(this.trimmed(r), this.laneOffset(r, dir, index));
    return dir === 'fwd' ? pts : pts.reverse();
  }

  /** A point beside the road on the driving side of `dir`, at `at` m along the full centreline. */
  private post(r: Road, dir: Dir, at: number): { p: V; facingDeg: number } {
    const { p, heading } = pointAt(r.center, at);
    const off = this.kerb(r, dir) + Math.sign(this.kerb(r, dir) || 1) * POST_OFFSET;
    const travel = dir === 'fwd' ? heading : heading + Math.PI;
    return { p: P(p.x - Math.sin(heading) * off, p.y + Math.cos(heading) * off), facingDeg: compass(travel + Math.PI) };
  }

  // --- Output ---

  build(): Record<string, unknown> {
    const ppm = this.opts.pixelsPerMeter;
    const px = (m: number) => Math.round(m * ppm * 100) / 100;
    let nextId = 1;
    const prop = (name: string, type: string, value: string | number | boolean): TiledProp => ({ name, type, value });
    const poly = (name: string, type: string, pts: readonly V[], properties: TiledProp[], kind: 'polyline' | 'polygon' = 'polyline') => {
      const o = at0(pts, 0);
      return {
        id: nextId++,
        name,
        type,
        x: px(o.x),
        y: px(o.y),
        width: 0,
        height: 0,
        rotation: 0,
        visible: true,
        [kind]: pts.map((p) => ({ x: px(p.x - o.x), y: px(p.y - o.y) })),
        ...(properties.length ? { properties } : {}),
      };
    };
    const point = (name: string, type: string, p: V, properties: TiledProp[]) => ({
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
      ...(properties.length ? { properties } : {}),
    });

    // Zebra gaps must be known before markings are drawn.
    for (const z of this.zebras) this.getRoad(z.road).gaps.push([z.at - ZEBRA_WIDTH / 2, z.at + ZEBRA_WIDTH / 2]);
    const junctionPolys = this.cutRoads();
    const junctionAtEnd = (r: Road, atStart: boolean) => junctionPolys.has(atStart ? r.from : r.to);

    const lanes: object[] = [];
    const markings: object[] = [];
    const bikeSigns: { r: Road; dir: Dir; at: number }[] = [];
    for (const r of this.roads.values()) {
      const w = r.laneWidth;
      for (const dir of ['fwd', 'rev'] as const) {
        const n = dir === 'fwd' ? r.fwd : r.rev;
        for (let i = 1; i <= n; i++) {
          lanes.push(
            poly(MapBuilder.laneName(r.id, dir, i), '', this.lanePoints(r.id, dir, i), [
              prop('roadId', 'string', r.id),
              prop('width', 'float', w),
              prop('index', 'int', i),
              ...(r.motorway ? [prop('motorway', 'bool', true)] : []),
            ]),
          );
        }
        if (r.bike && n > 0) {
          lanes.push(
            poly(`${r.id}-${dir}-bike`, '', this.bikeLanePoints(r, dir), [
              prop('roadId', 'string', r.id),
              prop('kind', 'string', r.bike),
              prop('width', 'float', BIKE_WIDTH[r.bike]),
              prop('index', 'int', n + 1),
            ]),
          );
        }
        if (r.shoulder && n > 0) {
          lanes.push(
            poly(`${r.id}-${dir}-shoulder`, '', this.shoulderPoints(r, dir), [
              prop('roadId', 'string', r.id),
              prop('kind', 'string', 'shoulder'),
              prop('width', 'float', SHOULDER_WIDTH),
              prop('index', 'int', n + 3),
              ...(r.motorway ? [prop('motorway', 'bool', true)] : []),
            ]),
          );
        }
        if (r.parking && n > 0) {
          lanes.push(
            poly(`${r.id}-${dir}-parking`, '', this.parkingPoints(r, dir), [
              prop('roadId', 'string', r.id),
              prop('kind', 'string', 'parking'),
              prop('width', 'float', PARKING_WIDTH),
              prop('index', 'int', n + 2),
            ]),
          );
        }
      }
      const len = length(r.center);
      const d0 = r.cutStart;
      const d1 = len - r.cutEnd;
      // A central reservation: a solid edge line along each side of it.
      if (r.median > 0) {
        for (const dir of ['fwd', 'rev'] as const) {
          const off = (dir === 'fwd' ? 1 : -1) * this.side * (r.median / 2);
          markings.push(poly(`${r.id}-${dir}-median-edge`, 'solid', offset(slice(r.center, d0, d1), off), [prop('width', 'float', 0.15)]));
        }
      }
      // Centre line (two-way roads), broken at zebras.
      if (!this.oneWay(r) && r.median === 0) {
        let pieces: [number, number][] = [[d0, d1]];
        for (const [g0, g1] of r.gaps) pieces = pieces.flatMap(([a, b]) => (g1 <= a || g0 >= b ? [[a, b]] : [[a, g0], [g1, b]].filter(([x, y]) => (y as number) - (x as number) > 0.5)) as [number, number][]);
        pieces.forEach(([a, b], k) => markings.push(poly(`${r.id}-center-${k + 1}`, r.centerType, slice(r.center, a, b), [])));
      }
      // Bike lane edges: a solid broad line for a Radfahrstreifen, a dashed one for a Schutzstreifen.
      if (r.bike) {
        for (const dir of ['fwd', 'rev'] as const) {
          if ((dir === 'fwd' ? r.fwd : r.rev) === 0) continue;
          const solid = r.bike === 'cycle-lane';
          markings.push(
            poly(`${r.id}-${dir}-bike-edge`, solid ? 'solid' : 'dashed', offset(slice(r.center, d0, d1), this.carEdge(r, dir)), [
              prop('width', 'float', solid ? 0.25 : 0.12),
              prop('bikeEdge', 'bool', true),
            ]),
          );
          if (solid) bikeSigns.push({ r, dir, at: dir === 'fwd' ? d0 + 5 : d1 - 5 });
        }
      }
      // Lane dividers: dashed, solid on the approach to a junction. An acceleration or deceleration
      // lane is set off by a broad dashed line (Zeichen 340 as Breitstrich).
      for (const dir of ['fwd', 'rev'] as const) {
        const n = dir === 'fwd' ? r.fwd : r.rev;
        const aux = this.auxiliaryOuterLane(r, dir);
        for (let i = 1; i < n; i++) {
          const off = (this.laneOffset(r, dir, i) + this.laneOffset(r, dir, i + 1)) / 2;
          const approachAtEnd = dir === 'fwd' ? junctionAtEnd(r, false) : junctionAtEnd(r, true);
          const z = approachAtEnd ? r.noChangeZone : 0;
          const [dashA, dashB, solidA, solidB] = dir === 'fwd' ? [d0, d1 - z, d1 - z, d1] : [d0 + z, d1, d0, d0 + z];
          const name = `${r.id}-${dir}-divider-${i}`;
          const broad = aux && i === n - 1 ? [prop('width', 'float', BROAD_LINE_WIDTH)] : [];
          markings.push(poly(`${name}-dashed`, 'dashed', offset(slice(r.center, dashA, dashB), off), broad));
          if (z > 0) markings.push(poly(`${name}-solid`, 'solid', offset(slice(r.center, solidA, solidB), off), []));
        }
      }
    }

    // Junctions with their control: stop lines, signals and signs.
    const junctions: object[] = [];
    const signals: object[] = [];
    const signs: object[] = [];
    for (const [node, polygon] of junctionPolys) {
      const control = this.control.get(node) ?? { type: 'right-before-left' as const };
      const priority = control.type === 'signals' ? 'signals' : control.type === 'right-before-left' ? 'give-way-right' : 'priority-road';
      const props = [prop('priority', 'string', priority)];
      if (control.type === 'roundabout') props.push(prop('roundabout', 'string', control.id));
      if (control.type === 'signals') props.push(prop('greenSeconds', 'float', control.greenSeconds));
      junctions.push(poly(node, '', polygon, props, 'polygon'));
      for (const { road: r, atStart } of this.roadsAt(node)) {
        // Traffic arriving at this node: fwd lanes end at `to`, rev lanes end at `from`.
        const dir: Dir = atStart ? 'rev' : 'fwd';
        const count = dir === 'fwd' ? r.fwd : r.rev;
        if (count === 0) continue;
        const len = length(r.center);
        const at = atStart ? r.cutStart + STOP_LINE_SETBACK : len - r.cutEnd - STOP_LINE_SETBACK;
        const offs = Array.from({ length: count }, (_, k) => this.laneOffset(r, dir, k + 1));
        const lo = Math.min(...offs) - r.laneWidth / 2;
        const hi = Math.max(...offs) + r.laneWidth / 2;
        const { p, heading } = pointAt(r.center, at);
        const across = (o: number) => P(p.x - Math.sin(heading) * o, p.y + Math.cos(heading) * o);
        const stopLine = `stop-${r.id}-${node}`;
        const post = this.post(r, dir, at);
        if (control.type === 'signals') {
          const group = control.groups[r.id];
          if (group === undefined) throw new Error(`junction "${node}": no signal group for road "${r.id}"`);
          markings.push(poly(stopLine, 'stop-line', [across(lo), across(hi)], []));
          signals.push(
            point(`sig-${r.id}-${node}`, '', post.p, [
              prop('junction', 'string', node),
              prop('group', 'string', group),
              prop('stopLine', 'string', stopLine),
              prop('facingDeg', 'float', post.facingDeg),
            ]),
          );
        } else if (control.type === 'roundabout') {
          // Each arm gives way to the circle: Zeichen 205 with Zeichen 215 (roundabout) on the same post, just before it.
          if (r.ring === null) {
            signs.push(point(`give-way-${r.id}-${node}`, 'give-way', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
            const before = this.post(r, dir, atStart ? at + 1.5 : at - 1.5);
            signs.push(point(`roundabout-${r.id}-${node}`, 'roundabout', before.p, [prop('facingDeg', 'float', before.facingDeg)]));
          }
        } else if (control.type === 'stop' && control.roads.includes(r.id)) {
          markings.push(poly(stopLine, 'stop-line', [across(lo), across(hi)], []));
          signs.push(point(`stop-${r.id}-${node}`, 'stop', post.p, [prop('stopLine', 'string', stopLine), prop('facingDeg', 'float', post.facingDeg)]));
        } else if (control.type === 'give-way' && control.roads.includes(r.id)) {
          signs.push(point(`give-way-${r.id}-${node}`, 'give-way', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
        } else if ((control.type === 'give-way' || control.type === 'stop') && (control.prioritySign ?? 'priority-junction') !== 'none') {
          // A priority approach: tell its traffic they have priority here.
          const before = Math.min(PRIORITY_SIGN_BEFORE, (len - r.cutStart - r.cutEnd) / 2);
          const pPost = this.post(r, dir, atStart ? r.cutStart + before : len - r.cutEnd - before);
          const type = control.prioritySign ?? 'priority-junction';
          signs.push(point(`${type}-${r.id}-${node}`, type, pPost.p, [prop('facingDeg', 'float', pPost.facingDeg)]));
        }
      }
    }

    // Zeichen 237 at the start of each Radfahrstreifen, facing its traffic.
    for (const { r, dir, at } of bikeSigns) {
      const post = this.post(r, dir, at);
      signs.push(point(`bike-path-${r.id}-${dir}`, 'bike-path', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
    }

    // Free-standing signs.
    for (const s of this.extraSigns) {
      const post = this.post(this.getRoad(s.road), s.dir, s.at);
      signs.push(
        point(`sign-${s.road}-${s.dir}-${Math.round(s.at)}`, s.type, post.p, [
          prop('facingDeg', 'float', post.facingDeg),
          ...(s.value === undefined ? [] : [prop('value', 'int', s.value)]),
          ...(s.text === undefined ? [] : [prop('text', 'string', s.text)]),
        ]),
      );
    }

    // One-way roads: Zeichen 220 where traffic enters from a junction, Zeichen 267 (no entry) facing anyone
    // who would drive in from the junction at the other end.
    for (const r of this.roads.values()) {
      // A roundabout's circle is one-way too, but its entries are signed with Zeichen 215.
      if (!this.oneWay(r) || r.ring !== null) continue;
      const len = length(r.center);
      if (junctionPolys.has(r.from)) {
        const post = this.post(r, 'fwd', r.cutStart + 3);
        signs.push(point(`one-way-${r.id}`, 'one-way', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
      }
      if (junctionPolys.has(r.to)) {
        const post = this.post(r, 'rev', len - r.cutEnd - 1);
        signs.push(point(`no-entry-${r.id}`, 'no-entry', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
      }
    }

    // Areas: the zone, and start/end signs where each road crosses its edge.
    const zones: object[] = [];
    // Tunnels: a zone over the road (lanes and pavements), Zeichen 327 before each portal.
    for (const tn of this.tunnels) {
      const r = this.getRoad(tn.road);
      const [l, rt] = this.edges(r);
      const piece = slice(r.center, tn.from, tn.to);
      const polygon = [...offset(piece, l - FOOTWAY_WIDTH), ...offset(piece, rt + FOOTWAY_WIDTH).reverse()];
      zones.push(poly(tn.id, 'tunnel', polygon, [], 'polygon'));
      for (const dir of ['fwd', 'rev'] as const) {
        if ((dir === 'fwd' ? r.fwd : r.rev) === 0) continue;
        const post = this.post(r, dir, dir === 'fwd' ? tn.from - TUNNEL_SIGN_BEFORE : tn.to + TUNNEL_SIGN_BEFORE);
        signs.push(point(`tunnel-${tn.id}-${dir}`, 'tunnel', post.p, [prop('facingDeg', 'float', post.facingDeg)]));
      }
    }
    const AREA_SIGNS = {
      'built-up': ['town', 'town-end'],
      'speed-zone': ['speed-zone', 'speed-zone-end'],
      'play-street': ['play-street', 'play-street-end'],
      motorway: ['motorway', 'motorway-end'],
      'environmental-zone': ['environmental-zone', 'environmental-zone-end'],
    } as const;
    for (const a of this.areas) {
      zones.push(poly(a.id, a.type, a.polygon, a.limit === undefined || a.type !== 'speed-zone' ? [] : [prop('limit', 'int', a.limit)], 'polygon'));
      const [startType, endType] = AREA_SIGNS[a.type];
      const extra = (): TiledProp[] => [
        ...(a.type === 'speed-zone' && a.limit !== undefined ? [prop('value', 'int', a.limit)] : []),
        ...(a.townName ? [prop('text', 'string', a.townName)] : []),
      ];
      for (const r of this.roads.values()) {
        for (const d of crossings(r.center, a.polygon)) {
          const fwdEnters = pointInPolygon(pointAt(r.center, d + 0.5).p, a.polygon);
          for (const dir of ['fwd', 'rev'] as const) {
            if ((dir === 'fwd' ? r.fwd : r.rev) === 0) continue;
            const enters = dir === 'fwd' ? fwdEnters : !fwdEnters;
            const post = this.post(r, dir, d);
            signs.push(
              point(`${a.id}-${r.id}-${dir}-${Math.round(d)}`, enters ? startType : endType, post.p, [
                prop('facingDeg', 'float', post.facingDeg),
                ...extra(),
              ]),
            );
          }
        }
      }
    }

    // Signed limits on a stretch of road.
    for (const l of this.limits) {
      const r = this.getRoad(l.road);
      const [eL, eR] = this.edges(r);
      const stretch = slice(r.center, l.from, l.to);
      const band = [...offset(stretch, eL - 0.5), ...offset(stretch, eR + 0.5).reverse()];
      const chord = Math.atan2(at0(stretch, stretch.length - 1).y - at0(stretch, 0).y, at0(stretch, stretch.length - 1).x - at0(stretch, 0).x);
      const dirs: Dir[] = l.dir === 'both' ? ['fwd', 'rev'] : [l.dir];
      for (const dir of dirs) {
        const props = [prop('limit', 'int', l.limit)];
        if (l.dir !== 'both') props.push(prop('directionDeg', 'float', compass(dir === 'fwd' ? chord : chord + Math.PI)));
        if (dir === dirs[0]) zones.push(poly(l.id, 'speed-limit', band, props, 'polygon'));
        const [startAt, endAt] = dir === 'fwd' ? [l.from, l.to] : [l.to, l.from];
        const sp = this.post(r, dir, l.signAt ?? startAt);
        const ep = this.post(r, dir, endAt);
        const signedBefore = this.limits.some((o) => {
          if (o === l || o.road !== l.road || o.endValue !== l.limit || (o.dir !== dir && o.dir !== 'both')) return false;
          return (dir === 'fwd' ? o.to : o.from) === startAt;
        });
        if (!signedBefore) {
          signs.push(point(`${l.id}-${dir}-start`, 'speed-limit', sp.p, [prop('facingDeg', 'float', sp.facingDeg), prop('value', 'int', l.limit)]));
        }
        if (l.endValue === null) continue;
        signs.push(
          point(`${l.id}-${dir}-end`, l.endValue === undefined ? 'speed-limit-end' : 'speed-limit', ep.p, [
            prop('facingDeg', 'float', ep.facingDeg),
            prop('value', 'int', l.endValue ?? l.limit),
          ]),
        );
      }
    }

    // No-overtaking stretches: a zone per direction, and the start and end signs.
    for (const n of this.noOvertakings) {
      const r = this.getRoad(n.road);
      const [eL, eR] = this.edges(r);
      const stretch = slice(r.center, n.from, n.to);
      const band = [...offset(stretch, eL - 0.5), ...offset(stretch, eR + 0.5).reverse()];
      const chord = Math.atan2(at0(stretch, stretch.length - 1).y - at0(stretch, 0).y, at0(stretch, stretch.length - 1).x - at0(stretch, 0).x);
      const dirs: Dir[] = n.dir === 'both' ? ['fwd', 'rev'] : [n.dir];
      for (const dir of dirs) {
        if ((dir === 'fwd' ? r.fwd : r.rev) === 0) throw new Error(`no-overtaking "${n.id}": road "${r.id}" has no ${dir} lanes`);
        const props = n.dir === 'both' ? [] : [prop('directionDeg', 'float', compass(dir === 'fwd' ? chord : chord + Math.PI))];
        if (dir === dirs[0]) zones.push(poly(n.id, 'no-overtaking', band, props, 'polygon'));
        const [startAt, endAt] = dir === 'fwd' ? [n.from, n.to] : [n.to, n.from];
        const sp = this.post(r, dir, startAt);
        const ep = this.post(r, dir, endAt);
        signs.push(point(`${n.id}-${dir}-start`, 'no-overtaking', sp.p, [prop('facingDeg', 'float', sp.facingDeg)]));
        signs.push(point(`${n.id}-${dir}-end`, 'no-overtaking-end', ep.p, [prop('facingDeg', 'float', ep.facingDeg)]));
      }
    }

    // Zebras and junction crossings, and their pedestrians.
    const crossingObjs: object[] = [];
    const pedestrianObjs: object[] = [];
    const allCrossings = [
      ...this.zebras.map((z) => ({ ...z, props: [prop('width', 'float', ZEBRA_WIDTH)], type: 'zebra' })),
      ...this.junctionCrossings.map((c) => {
        const r = this.getRoad(c.road);
        if (!junctionPolys.has(c.node)) throw new Error(`pedestrian crossing "${c.id}": "${c.node}" is not a junction`);
        // Where the pavement of the road running across this one's mouth continues over it: people cross at the corner.
        const here = this.roadsAt(c.node);
        const own = here.find((o) => o.road === r) as { road: Road; atStart: boolean };
        const h = this.leaving(r, own.atStart);
        const across = here.filter((o) => o.road !== r && Math.abs(Math.sin(this.leaving(o.road, o.atStart) - h)) > 0.7);
        if (across.length === 0) throw new Error(`pedestrian crossing "${c.id}": no road runs across "${c.road}" at "${c.node}"`);
        const fromEnd = Math.max(...across.map((o) => Math.max(...this.edges(o.road).map(Math.abs)))) + FOOTWAY_WIDTH / 2;
        const at = r.from === c.node ? fromEnd : length(r.center) - fromEnd;
        const props = [prop('width', 'float', JUNCTION_CROSSING_WIDTH), prop('junction', 'string', c.node)];
        return { id: c.id, road: c.road, at, props, type: 'junction' };
      }),
    ];
    for (const z of allCrossings) {
      const r = this.getRoad(z.road);
      const [eL, eR] = this.edges(r);
      const { p, heading } = pointAt(r.center, z.at);
      const across = (o: number) => P(p.x - Math.sin(heading) * o, p.y + Math.cos(heading) * o);
      crossingObjs.push(poly(z.id, z.type, [across(eL), across(eR)], z.props));
      for (const ped of this.pedestrians.filter((pd) => pd.crossing === z.id)) {
        const props = [
          prop('crossing', 'string', z.id),
          prop('triggerDistance', 'float', ped.triggerDistance),
          ...(ped.walkOut > 0 ? [prop('walkOut', 'float', ped.walkOut)] : []),
        ];
        const kerb = ped.side === 'right' ? eR : eL;
        if (ped.walkIn <= 0) {
          pedestrianObjs.push(point(ped.id, '', across(kerb + Math.sign(kerb) * 1), props));
          continue;
        }
        // Walking in along the pavement: at a junction crossing straight along the crossing's line (the
        // pavement continues there); at a zebra along the road on the pavement, then out to the kerb.
        const out = Math.sign(kerb);
        const fwd = P(Math.cos(heading), Math.sin(heading));
        const walk =
          z.type === 'junction'
            ? [across(kerb + out * ped.walkIn), across(kerb)]
            : (() => {
                const onPavement = across(kerb + out * (FOOTWAY_WIDTH / 2));
                return [P(onPavement.x - fwd.x * ped.walkIn, onPavement.y - fwd.y * ped.walkIn), onPavement, across(kerb)];
              })();
        pedestrianObjs.push(poly(ped.id, '', walk, props));
      }
    }

    // Strollers: along a road's pavement.
    for (const st of this.strollers) {
      const r = this.getRoad(st.road);
      const [eL, eR] = this.edges(r);
      const off = st.side === 'right' ? eR + FOOTWAY_WIDTH / 2 : eL - FOOTWAY_WIDTH / 2;
      const [a, b] = st.from < st.to ? [st.from, st.to] : [st.to, st.from];
      let walk = offset(slice(r.center, a, b), off);
      if (st.from > st.to) walk = walk.reverse();
      pedestrianObjs.push(poly(st.id, '', walk, [prop('triggerDistance', 'float', st.triggerDistance)]));
    }

    // Traffic.
    const vehicleObjs = this.vehicles.map(({ id, o }) => {
      const [road, dir, lane] = at0(o.path, 0);
      const start = pointAt(this.anyLanePoints(road, dir, lane), o.at).p;
      return point(id, '', start, [
        prop('lanes', 'string', o.path.map(([rd, d, i]) => MapBuilder.laneName(rd, d, i)).join(',')),
        prop('speed', 'float', o.speed),
        ...(o.kind && o.kind !== 'car' ? [prop('kind', 'string', o.kind)] : []),
        ...(o.parked ? [prop('parked', 'bool', true)] : []),
        ...(o.hazardLights ? [prop('hazardLights', 'bool', true)] : []),
        ...(o.startSeconds === undefined ? [] : [prop('startSeconds', 'float', o.startSeconds)]),
        ...(o.triggerDistance === undefined ? [] : [prop('triggerDistance', 'float', o.triggerDistance)]),
      ]);
    });

    // Hazards.
    const hazardObjs = this.hazards.map((h) => {
      if (h.type === 'door') {
        const v = this.vehicles.find((x) => x.id === h.parkedId) as { id: string; o: VehicleOptions };
        const [road, dir] = at0(v.o.path, 0);
        const p = pointAt(this.anyLanePoints(road, dir, 'parking'), v.o.at).p;
        // The road side of a car parked at the kerb: its left in right-hand traffic.
        const side = this.side > 0 ? 'left' : 'right';
        return point(h.id, 'door', p, [
          prop('triggerDistance', 'float', h.triggerDistance),
          prop('vehicle', 'string', h.parkedId),
          prop('side', 'string', side),
        ]);
      }
      const r = this.getRoad(h.road);
      const { p, heading } = pointAt(r.center, h.at);
      const across = (o: number) => P(p.x - Math.sin(heading) * o, p.y + Math.cos(heading) * o);
      const kerb = this.kerb(r, h.dir);
      const out = Math.sign(kerb);
      const laneEdge = this.carEdge(r, h.dir);
      // From the pavement, across any parking strip and bike lane, to 1 m inside the car lane.
      const path = [across(kerb + out * (FOOTWAY_WIDTH / 2)), across(laneEdge), across(laneEdge - out * 1)];
      return poly(h.id, h.type, path, [
        prop('triggerDistance', 'float', h.triggerDistance),
        ...(h.type === 'ball' ? [prop('ballRoll', 'float', h.ballRoll)] : []),
      ]);
    });

    // Route.
    if (!this.routePoints.some((p) => p.name === 'start')) throw new Error('map needs a start (builder.start)');
    const route = this.routePoints.map((rp) => {
      const { p, heading } = pointAt(this.lanePoints(rp.road, rp.dir, rp.lane), rp.at);
      const startProps = [prop('headingDeg', 'float', compass(heading)), ...(this.avoided.length ? [prop('avoid', 'string', this.avoided.join(','))] : [])];
      return point(rp.name, '', p, rp.name === 'start' ? startProps : []);
    });

    const obstacleObjs = this.obstacles.map((o) => {
      const r = this.getRoad(o.road);
      const { p, heading } = pointAt(this.lanePoints(o.road, o.dir, 1), o.at);
      // Across the lane: the tree's long side is square to the traffic; it covers the lane, not the other one.
      return point(o.id, 'tree', p, [
        prop('headingDeg', 'float', compass(heading + Math.PI / 2)),
        prop('length', 'float', r.laneWidth),
        prop('width', 'float', OBSTACLE_DEPTH),
        prop('triggerDistance', 'float', o.triggerDistance),
      ]);
    });
    const breakdownObjs = this.breakdowns.map((b) =>
      point(b.id, '', pointAt(this.lanePoints(b.road, b.dir, 1), b.at).p, [prop('triggerDistance', 'float', b.triggerDistance)]),
    );
    const warningObjs = this.warningLamps.map((w) =>
      point(w.id, w.kind, pointAt(this.lanePoints(w.road, w.dir, 1), w.at).p, [prop('triggerDistance', 'float', w.triggerDistance)]),
    );

    const layer = (id: number, name: string, objects: object[]) => ({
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
    const tile = 16;
    const tiles = Math.ceil((this.opts.sizeM * ppm) / tile);
    return {
      compressionlevel: -1,
      type: 'map',
      version: '1.10',
      tiledversion: '1.11.2',
      orientation: 'orthogonal',
      renderorder: 'right-down',
      infinite: false,
      width: tiles,
      height: tiles,
      tilewidth: tile,
      tileheight: tile,
      nextlayerid: 16,
      nextobjectid: nextId,
      properties: [
        prop('pixelsPerMeter', 'float', ppm),
        prop('speedUnit', 'string', this.opts.speedUnit),
        ...(this.weatherSpec ? [prop('weather', 'string', this.weatherSpec.kind), prop('visibility', 'float', this.weatherSpec.visibility)] : []),
        ...(this.ecoSpec ? [prop('eco', 'bool', true)] : []),
        ...(this.duskSpec ? [prop('daylight', 'string', 'dusk')] : []),
        ...(this.ecoSpec && this.ecoSpec.fuelTarget !== null ? [prop('fuelTarget', 'float', this.ecoSpec.fuelTarget)] : []),
      ],
      tilesets: [],
      layers: [
        layer(1, 'lanes', lanes),
        layer(2, 'markings', markings),
        layer(3, 'junctions', junctions),
        layer(12, 'roundabouts', this.roundabouts.map((o) => point(o.id, '', o.center, [prop('islandRadius', 'float', o.radius - o.laneWidth / 2)]))),
        layer(4, 'route', route),
        layer(5, 'crossings', crossingObjs),
        layer(6, 'pedestrians', pedestrianObjs),
        layer(7, 'signals', signals),
        layer(8, 'signs', signs),
        layer(9, 'zones', zones),
        layer(10, 'vehicles', vehicleObjs),
        layer(11, 'hazards', hazardObjs),
        layer(13, 'warnings', warningObjs),
        layer(14, 'obstacles', obstacleObjs),
        layer(15, 'breakdowns', breakdownObjs),
      ],
    };
  }
}
