import { dist, offsetPolyline, pointAtDistance, polylineLength, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { DefaultSpeedLimits, DrivingSide } from '../region';
import { createNavPlan, createNavState } from '../route/navigation';
import { maneuvers } from '../route/planner';
import { buildRoadGraph, classifyTurn, requiredLanes, type LaneGroup, type RoadGraph } from './graph';
import { speedLimitAt } from './speedLimits';
import type { Crossing, Junction, Lane, PedestrianSpec, VehicleKind, VehicleSpec, World } from './world';

/**
 * Traffic density (a player setting): `low` is the route as authored; `high`
 * puts the route in busy traffic, every road user obeying the rules like the
 * rest (CLAUDE.md: no chaotic traffic). Around each road of the planned path:
 *
 * - oncoming traffic: a stream of cars (some buses) on the other side;
 * - a car ahead of the player, and on longer roads one coming up behind;
 * - at every junction passed, cars on each of its other arms, timed to arrive
 *   about when the player does: someone to give way to at a give-way sign,
 *   cars from the right and the left where right-before-left applies (the arm
 *   straight ahead stays empty there, or nobody could go), and oncoming cars
 *   at a turn across traffic;
 * - oncoming cyclists on bike lanes;
 * - people walking on both pavements, and someone crossing the mouth of each
 *   side road the player turns into (not at lights or roundabouts).
 *
 * The extra vehicles appear at speed when the player comes near (never on
 * top of anyone), drive on for several roads, and are deterministic: the same
 * route always gets the same traffic, so a busy route can be tested.
 */

export type TrafficDensity = 'low' | 'high';
export const TRAFFIC_DENSITIES: readonly TrafficDensity[] = ['low', 'high'];

/** Width of the pavement beside a road, m (as the road builder and renderer draw it). */
const FOOTWAY = 2.5;
/** Depth of a junction crossing (people crossing a side road at its mouth), m. */
const CROSSING_DEPTH = 3;
/** Spacing of cars in a stream, m, and how many at most per road. */
const STREAM_GAP = 50;
const STREAM_MAX = 10;
/** On a long road, one oncoming car per this many metres. */
const STREAM_EVERY = 120;
/** Motorway traffic in the lane next to the median: a little faster than the player, so it overtakes on the left, m/s. */
const MOTORWAY_FAST_LANE = 36;
/** Two cars on the same lane never start closer than this, m. */
const MIN_APART = 35;
/** Cars on a junction's other arms start this far before it, m. */
const ARM_STARTS = [45, 105];
/** They appear when the player is about this far from the junction, m (so they arrive together). */
const JUNCTION_APPEAR = 100;
/** Oncoming cars appear when the player is this far from entering their road, m. */
const ONCOMING_APPEAR = 80;
/** Roads the extra cars drive on after their first. */
const ONWARD = 3;
/** Desired speed of extra cars, as a share of the limit where they start. */
const SPEED_SHARE = 0.9;
/** Every this many extra cars, one is a bus. */
const BUS_EVERY = 5;

export interface BusyOptions {
  drivingSide: DrivingSide;
  speedLimits: DefaultSpeedLimits;
}

/** The world with the extra road users for the density (`low`: unchanged). */
export function withTraffic(world: World, density: TrafficDensity, opts: BusyOptions): World {
  if (density === 'low' || world.route.finish === null) return world;
  const graph = buildRoadGraph(world);
  const plan = createNavPlan(graph, world.route, opts.drivingSide);
  const path = createNavState(plan, world.spawn.position).path;
  if (path.length === 0) return world;
  const b = new Busy(world, graph, opts);
  b.add(path);
  return { ...world, vehicles: [...world.vehicles, ...b.vehicles], crossings: [...world.crossings, ...b.crossings], pedestrians: [...world.pedestrians, ...b.pedestrians] };
}

class Busy {
  readonly vehicles: VehicleSpec[] = [];
  readonly crossings: Crossing[] = [];
  readonly pedestrians: PedestrianSpec[] = [];
  private cars = 0;
  /** Start distances already taken, per lane. */
  private readonly taken = new Map<string, number[]>();
  private readonly random: () => number;

  constructor(
    private readonly world: World,
    private readonly graph: RoadGraph,
    private readonly opts: BusyOptions,
  ) {
    this.random = mulberry32(Math.round(world.spawn.position.x * 7919 + world.spawn.position.y * 104729));
  }

  add(path: readonly LaneGroup[]): void {
    const moves = maneuvers(path, this.opts.drivingSide);
    path.forEach((g, i) => {
      if (isMotorway(g)) {
        this.motorway(g, i);
        return;
      }
      const entry = laneOf(g).points[0] as Vec2;

      // Oncoming: a stream on the other side of this road.
      const back = this.reverseOf(g);
      if (back) {
        // Spread along the whole road: long country roads get more, further apart.
        const len = polylineLength(laneOf(back).points);
        const count = Math.min(STREAM_MAX, Math.max(2, Math.floor(len / STREAM_EVERY)));
        const gap = Math.max(STREAM_GAP, len / count);
        for (let k = 0; k < count; k++) {
          const at = 20 + k * gap;
          if (at > len - 30) break;
          const start = pointAtDistance(laneOf(back).points, at);
          this.car(`busy-on-${i}-${k}`, laneOf(back), at, [back, ...this.onward(back)], { triggerDistance: dist(start, entry) + ONCOMING_APPEAR });
        }
      }

      // Ahead of the player (every other road), and coming up behind on longer roads. Only on roads with
      // one lane each way, so they are never in a lane the player is about to change into.
      const len = g.length;
      const follow = [g, ...path.slice(i + 1, i + 3)];
      const route = [...follow, ...this.onward(follow[follow.length - 1] as LaneGroup).slice(0, 1)];
      if (g.lanes.length === 1) {
        if (i % 2 === 0 && len > 90) this.car(`busy-ahead-${i}`, laneOf(g), Math.min(60, len * 0.4), route, { triggerDistance: 90 });
        if (i % 2 === 1 && len > 120) this.car(`busy-behind-${i}`, laneOf(g), 10, route, { triggerDistance: 160, behindPlayer: 45 });
      }

      this.oncomingCyclist(g, i);
      this.walkers(g, i);

      // At the junction ahead: cars on its other arms, and people crossing the side road turned into.
      const m = moves[i];
      if (!m || m.junctionId === '') return;
      const j = this.world.junctions.find((x) => x.id === m.junctionId);
      if (!j) return;
      if (m.roundabout === null) this.junctionArms(j, g, i);
      const next = path[i + 1];
      if (next && m.turn !== 'straight' && j.priority !== 'signals' && j.roundaboutId === null) this.junctionCrossing(next, j.id, i);
    });
  }

  /**
   * Motorway traffic: a stream on the other carriageway, and faster cars in the lane next to the
   * median that overtake the player on the left (never a car the player would pass on the right).
   */
  private motorway(g: LaneGroup, i: number): void {
    const entry = laneOf(g).points[0] as Vec2;
    const other = this.graph.groups.find(
      (h) => h !== g && isMotorway(h) && h.roadId === g.roadId && Math.abs(angleDiff(h.startHeading, g.endHeading)) > (3 * Math.PI) / 4,
    );
    if (other) {
      const len = polylineLength(laneOf(other).points);
      for (let k = 0; k * 150 + 20 < len - 30 && k < STREAM_MAX; k++) {
        const at = 20 + k * 150;
        const start = pointAtDistance(laneOf(other).points, at);
        this.car(`busy-mw-on-${i}-${k}`, laneOf(other), at, [other, ...this.onward(other)], { triggerDistance: dist(start, entry) + 300 });
      }
    }
    if (g.lanes.length >= 2) {
      const fast = laneOf(g);
      this.car(`busy-mw-fast-${i}`, fast, 10, [g, ...this.onward(g)], { triggerDistance: 400, behindPlayer: 60 }, MOTORWAY_FAST_LANE);
    }
  }

  /** Cars on every other arm of `j`, timed to reach it about when the player does. */
  private junctionArms(j: Junction, from: LaneGroup, i: number): void {
    const centre = centroid(j.polygon);
    // At a give-way-to-the-right junction the arm straight ahead stays empty: with someone on every arm,
    // everyone would wait for the one on their right and nobody could go.
    const ahead = (h: LaneGroup) => Math.abs(angleDiff(h.endHeading, from.endHeading)) > (3 * Math.PI) / 4;
    const arms = this.graph.groups.filter((h) => h.to === j.id && h !== from && !isMotorway(h) && !(j.priority === 'give-way-right' && ahead(h)));
    arms.forEach((h, a) => {
      const lane = laneOf(h);
      const len = polylineLength(lane.points);
      ARM_STARTS.forEach((before, k) => {
        const at = len - before;
        if (at < 10) return;
        const start = pointAtDistance(lane.points, at);
        this.car(`busy-arm-${i}-${a}-${k}`, lane, at, [h, ...this.onward(h)], { triggerDistance: dist(start, centre) + JUNCTION_APPEAR });
      });
    });
  }

  /** The other direction of a road between the same two junctions, if it is two-way. */
  private reverseOf(g: LaneGroup): LaneGroup | null {
    return (
      this.graph.groups.find(
        (h) => h !== g && h.roadId === g.roadId && h.from === g.to && h.to === g.from && Math.abs(angleDiff(h.startHeading, g.endHeading)) > (3 * Math.PI) / 4,
      ) ?? null
    );
  }

  /** A few roads on from `g`, mostly straight on (a deterministic random walk); not onto motorways. */
  private onward(g: LaneGroup): LaneGroup[] {
    const out: LaneGroup[] = [];
    let at = g;
    // Motorway traffic stays on the motorway (through its seams); town traffic keeps off it.
    const motorway = isMotorway(g);
    for (let n = 0; n < (motorway ? ONWARD * 2 : ONWARD); n++) {
      const options = (this.graph.next.get(at.id) ?? []).filter((h) => isMotorway(h) === motorway && (!motorway || at.seams.has(h.id)));
      if (options.length === 0) break;
      const weights = options.map((h) => (Math.abs(angleDiff(at.endHeading, h.startHeading)) < Math.PI / 4 ? 3 : 1));
      let r = this.random() * weights.reduce((s, w) => s + w, 0);
      let pick = options[0] as LaneGroup;
      for (const [k, h] of options.entries()) {
        r -= weights[k] as number;
        if (r <= 0) {
          pick = h;
          break;
        }
      }
      out.push(pick);
      at = pick;
    }
    return out;
  }

  /** A car (every few a bus) starting `at` m along `lane` (of `groups[0]`), driving those groups. */
  private car(id: string, given: Lane, at: number, groups: readonly LaneGroup[], when: { triggerDistance: number; behindPlayer?: number }, speed?: number): void {
    const laneIds = this.lanesFor(groups, given);
    const lane = this.world.lanes.find((l) => l.id === laneIds[0]) as Lane;
    const taken = this.taken.get(lane.id) ?? [];
    if (taken.some((t) => Math.abs(t - at) < MIN_APART)) return;
    this.taken.set(lane.id, [...taken, at]);
    const start = pointAtDistance(lane.points, Math.min(at, polylineLength(lane.points) - 1));
    this.cars += 1;
    const kind: VehicleKind = this.cars % BUS_EVERY === 0 && !lane.id.includes('wv-') ? 'bus' : 'car';
    this.vehicles.push({
      id,
      kind,
      parked: false,
      hazardLights: false,
      laneIds,
      start,
      speed: speed ?? this.desiredSpeed(start, lane),
      startSeconds: 0,
      triggerDistance: when.triggerDistance,
      atSpeed: true,
      ...(when.behindPlayer === undefined ? {} : { behindPlayer: when.behindPlayer }),
    });
  }

  /**
   * The lane to drive in each group: the one the turn at its end needs (StVO §9 Abs. 1: towards the
   * kerb to turn that way, the centre to turn across), else the same lane as before; across a seam,
   * the lane it leads into. A vehicle never changes lanes, so it must be in the right one from the start.
   */
  private lanesFor(groups: readonly LaneGroup[], first: Lane): string[] {
    const ids: string[] = [];
    let prev = null as Lane | null;
    for (const [k, g] of groups.entries()) {
      let lane: Lane | undefined;
      const before = groups[k - 1];
      if (prev && before && before.seams.has(g.id)) {
        lane = before.leadsInto.get(prev.id);
        if (!lane || !g.lanes.includes(lane)) break;
      } else {
        const after = groups[k + 1];
        const turn = after && !g.seams.has(after.id) ? classifyTurn(g.endHeading, after.startHeading) : 'straight';
        const required = requiredLanes(g, turn, this.opts.drivingSide);
        const index: number = prev ? prev.index : first.index;
        lane = required?.[0] ?? (k === 0 && g.lanes.includes(first) ? first : (g.lanes.find((l) => l.index === index) ?? g.lanes[g.lanes.length - 1]));
      }
      if (!lane) break;
      ids.push(lane.id);
      prev = lane;
    }
    return ids;
  }

  private desiredSpeed(p: Vec2, lane: Lane): number {
    const a = lane.points[0] as Vec2;
    const b = lane.points[1] as Vec2;
    const limit = speedLimitAt(this.world.zones, this.opts.speedLimits, p, Math.atan2(b.y - a.y, b.x - a.x)).limit;
    // No limit (motorway): about 110 km/h.
    return Number.isFinite(limit) ? limit * SPEED_SHARE : 30;
  }

  /** An oncoming cyclist on the bike lane of the other side of the road, if it has one. */
  private oncomingCyclist(g: LaneGroup, i: number): void {
    const back = this.reverseOf(g);
    if (!back) return;
    const bike = this.world.lanes.find((l) => l.roadId === back.roadId && (l.kind === 'cycle-lane' || l.kind === 'protective-strip') && Math.abs(angleDiff(headingAt(l), back.startHeading)) < Math.PI / 4);
    if (!bike) return;
    const taken = this.taken.get(bike.id) ?? [];
    if (taken.length > 0) return;
    this.taken.set(bike.id, [15]);
    const start = pointAtDistance(bike.points, 15);
    this.vehicles.push({
      id: `busy-bike-${i}`,
      kind: 'bike',
      parked: false,
      hazardLights: false,
      laneIds: [bike.id],
      start,
      speed: 18 / 3.6,
      startSeconds: 0,
      triggerDistance: dist(start, laneOf(g).points[0] as Vec2) + ONCOMING_APPEAR,
      atSpeed: true,
    });
  }

  /** People walking along both pavements beside `g`, one each way. */
  private walkers(g: LaneGroup, i: number): void {
    const sides: [LaneGroup, number][] = [[g, 0]];
    const back = this.reverseOf(g);
    if (back) sides.push([back, 1]);
    for (const [group, k] of sides) {
      const lanes = this.world.lanes.filter((l) => l.roadId === group.roadId && Math.abs(angleDiff(headingAt(l), group.startHeading)) < Math.PI / 4);
      const outer = lanes.reduce<Lane | null>((o, l) => (!o || l.index > o.index ? l : o), null);
      if (!outer || polylineLength(outer.points) < 60) continue;
      const side = this.opts.drivingSide === 'right' ? 1 : -1;
      const pavement = offsetPolyline(outer.points, side * (outer.width / 2 + FOOTWAY / 2));
      const len = polylineLength(pavement);
      const from = Math.min(15, len / 4);
      const to = Math.min(len - 10, from + 140);
      const walk = [from, (from + to) / 2, to].map((s) => pointAtDistance(pavement, s));
      if ((i + k) % 2 === 1) walk.reverse();
      this.pedestrians.push({ id: `busy-walk-${i}-${k}`, crossingId: null, startEnd: 0, triggerDistance: 160, walkIn: walk, walkOut: [] });
    }
  }

  /**
   * A crossing over the mouth of `road` (the group leaving junction `junctionId`), just inside the
   * junction where the pavement runs across it, with someone about to cross from one kerb.
   */
  private junctionCrossing(road: LaneGroup, junctionId: string, i: number): void {
    if (this.world.crossings.some((c) => c.junctionId === junctionId)) return;
    const base = laneOf(road).points[0] as Vec2;
    const atJunction = this.world.lanes.filter((l) => {
      if (l.roadId !== road.roadId || l.kind === 'parking') return false;
      return [l.points[0] as Vec2, l.points[l.points.length - 1] as Vec2].some((p) => dist(p, base) < 25);
    });
    if (atJunction.length === 0) return;
    const out = road.startHeading;
    const nx = -Math.sin(out);
    const ny = Math.cos(out);
    let lo = Infinity;
    let hi = -Infinity;
    for (const l of atJunction) {
      const ends = [l.points[0] as Vec2, l.points[l.points.length - 1] as Vec2];
      const end = ends.reduce((a, b) => (dist(a, base) < dist(b, base) ? a : b));
      const o = (end.x - base.x) * nx + (end.y - base.y) * ny;
      lo = Math.min(lo, o - l.width / 2);
      hi = Math.max(hi, o + l.width / 2);
    }
    // Just inside the junction, where the pavement of the crossing road continues over the mouth.
    const back = CROSSING_DEPTH / 2 + 0.5;
    const c = { x: base.x - Math.cos(out) * back, y: base.y - Math.sin(out) * back };
    const at = (o: number): Vec2 => ({ x: c.x + nx * o, y: c.y + ny * o });
    const id = `busy-x-${i}`;
    this.crossings.push({ id, type: 'junction', points: [at(lo), at(hi)], width: CROSSING_DEPTH, junctionId });
    const startEnd = i % 2 === 0 ? 0 : 1;
    const far = startEnd === 0 ? at(hi) : at(lo);
    const sign = startEnd === 0 ? 1 : -1;
    this.pedestrians.push({
      id: `busy-ped-${i}`,
      crossingId: id,
      startEnd,
      triggerDistance: 70,
      walkIn: [],
      walkOut: [far, { x: far.x + nx * sign * 10, y: far.y + ny * sign * 10 }],
    });
  }
}

const laneOf = (g: LaneGroup): Lane => g.lanes[0] as Lane;
const isMotorway = (g: LaneGroup): boolean => g.lanes.some((l) => l.motorway);

function centroid(poly: readonly Vec2[]): Vec2 {
  const n = poly.length;
  return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
}

function headingAt(lane: Lane): number {
  const a = lane.points[0] as Vec2;
  const b = lane.points[1] as Vec2;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** A small seeded random generator: the same seed gives the same sequence. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
