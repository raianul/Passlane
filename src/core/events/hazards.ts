import { dist, pointAtDistance, polylineLength, type Vec2 } from '../geometry';
import { RULE_IDS, type RuleHit } from '../rules/types';
import type { HazardSpec } from '../world/world';

/**
 * Scripted hazards (level 4, Gefahrenlehre): lessons, not chaos (CLAUDE.md).
 * Each starts once the car is within its trigger distance of the danger
 * point, and plays out the same way every time:
 * - `ball`: a ball rolls into the road; a child runs after it (a moment
 *   later), stops in the lane, waits, and goes back;
 * - `runner`: a child runs into the road (from behind a bus), stops in the
 *   lane, waits, and goes back;
 * - `door`: the road-side door of a parked car opens and stays open.
 *
 * Judging (StVO §3 Abs. 2a: towards children, reduce speed and be ready to
 * brake so that they are not endangered; §1 Abs. 2): when the car passes the
 * danger point, its lowest speed over the last `NEAR` m before it must have
 * been at most `safeSpeed`: a reward, else a fault. Hitting the child or the
 * door is a collision (their own rules). A hazard the car never passes is
 * not judged. TODO(rules): safeSpeed is a game setting.
 */

export interface HazardTiming {
  /** Walking/running speed of the child, m/s, and how long after the ball they run out, s. */
  childSpeed: number;
  childDelay: number;
  /** How long the child stands in the lane before going back, s. */
  childHold: number;
  /** Rolling speed of the ball, m/s. */
  ballSpeed: number;
  /** A door: how long it takes to open, s; its length and how far it swings, rad. */
  doorOpenSeconds: number;
  doorLength: number;
  doorAngle: number;
}

export const DEFAULT_HAZARD_TIMING: Readonly<HazardTiming> = {
  childSpeed: 2.5,
  childDelay: 0.8,
  childHold: 3,
  ballSpeed: 4,
  doorOpenSeconds: 0.8,
  doorLength: 1,
  doorAngle: (70 * Math.PI) / 180,
};

export interface HazardParams {
  /** The car's lowest speed near the danger point must be at most this, m/s. */
  safeSpeed: number;
}

/** Judged over this distance before the danger point, m. */
const NEAR = 25;
/** A car is "past" the danger point once it is this far beyond it along its heading, m. */
const PAST = 1;

/** A parked vehicle a door belongs to: its pose and size. */
export interface ParkedBody {
  x: number;
  y: number;
  heading: number;
  length: number;
  width: number;
}

export interface HazardState {
  id: string;
  phase: 'waiting' | 'active' | 'judged';
  /** Sim time it started, s. */
  since: number;
  /** Lowest car speed seen within NEAR m before the danger point, m/s. */
  minSpeed: number;
}

/** The moving parts of the hazards at one moment, for collisions and drawing. */
export interface HazardActors {
  children: { id: string; position: Vec2; heading: number }[];
  balls: Vec2[];
  /** Open doors as polygons (4 points). */
  doors: { id: string; polygon: Vec2[] }[];
}

export interface HazardContext {
  specs: readonly HazardSpec[];
  /** Parked vehicles by ID (for doors). */
  parked: ReadonlyMap<string, ParkedBody>;
  timing: HazardTiming;
}

export function createHazards(specs: readonly HazardSpec[]): HazardState[] {
  return specs.map((s) => ({ id: s.id, phase: 'waiting', since: 0, minSpeed: Infinity }));
}

/** The door of a parked vehicle, opened by `fraction` (0..1), as a polygon. */
function doorPolygon(v: ParkedBody, side: 'left' | 'right', fraction: number, t: HazardTiming): Vec2[] {
  const fx = Math.cos(v.heading);
  const fy = Math.sin(v.heading);
  // Left of the heading (y points south): (fy, -fx).
  const s = side === 'left' ? 1 : -1;
  const lx = fy * s;
  const ly = -fx * s;
  // Hinge at the front of the side, the door swings out towards the back.
  const hinge = { x: v.x + fx * (v.length * 0.2) + lx * (v.width / 2), y: v.y + fy * (v.length * 0.2) + ly * (v.width / 2) };
  const a = t.doorAngle * fraction;
  // Closed, the door lies along the side pointing back; open, it swings outwards by `a`.
  const dx = -fx * Math.cos(a) + lx * Math.sin(a);
  const dy = -fy * Math.cos(a) + ly * Math.sin(a);
  const tip = { x: hinge.x + dx * t.doorLength, y: hinge.y + dy * t.doorLength };
  const th = 0.08;
  return [
    { x: hinge.x - lx * th, y: hinge.y - ly * th },
    { x: tip.x - lx * th, y: tip.y - ly * th },
    { x: tip.x + lx * th, y: tip.y + ly * th },
    { x: hinge.x + lx * th, y: hinge.y + ly * th },
  ];
}

/** The point the car must slow down for. */
export function dangerPoint(spec: HazardSpec, ctx: HazardContext): Vec2 {
  if (spec.type === 'door') {
    const v = ctx.parked.get(spec.vehicleId as string) as ParkedBody;
    const poly = doorPolygon(v, spec.side as 'left' | 'right', 1, ctx.timing);
    return poly[1] as Vec2;
  }
  return spec.childPath[spec.childPath.length - 1] as Vec2;
}

/** Where the moving parts are at `time`. */
export function hazardActors(states: readonly HazardState[], ctx: HazardContext, time: number): HazardActors {
  const actors: HazardActors = { children: [], balls: [], doors: [] };
  states.forEach((st, i) => {
    const spec = ctx.specs[i] as HazardSpec;
    if (st.phase === 'waiting') return;
    const t = time - st.since;
    if (spec.type === 'door') {
      const v = ctx.parked.get(spec.vehicleId as string);
      if (v) actors.doors.push({ id: spec.id, polygon: doorPolygon(v, spec.side as 'left' | 'right', Math.min(1, t / ctx.timing.doorOpenSeconds), ctx.timing) });
      return;
    }
    const path = spec.childPath;
    const len = polylineLength(path);
    if (spec.type === 'ball') {
      const a = path[0] as Vec2;
      const end = path[path.length - 1] as Vec2;
      const d = dist(a, end) || 1;
      const ballPath = [a, { x: end.x + ((end.x - a.x) / d) * spec.ballRoll, y: end.y + ((end.y - a.y) / d) * spec.ballRoll }];
      const s = ctx.timing.ballSpeed * t;
      if (s < polylineLength(ballPath)) actors.balls.push(pointAtDistance(ballPath, s));
    }
    // The child: out (after the ball), stand, back.
    const tc = t - (spec.type === 'ball' ? ctx.timing.childDelay : 0);
    if (tc < 0) return;
    const out = len / ctx.timing.childSpeed;
    let s: number;
    let back = false;
    if (tc < out) s = ctx.timing.childSpeed * tc;
    else if (tc < out + ctx.timing.childHold) s = len;
    else {
      s = len - ctx.timing.childSpeed * (tc - out - ctx.timing.childHold);
      back = true;
    }
    if (s <= 0) return;
    const p = pointAtDistance(path, s);
    const q = pointAtDistance(path, Math.min(len, s + 0.3));
    const heading = Math.atan2(q.y - p.y, q.x - p.x) + (back ? Math.PI : 0);
    actors.children.push({ id: spec.id, position: p, heading });
  });
  return actors;
}

export function stepHazards(
  states: readonly HazardState[],
  ctx: HazardContext,
  car: { x: number; y: number; heading: number; speed: number },
  time: number,
  params: HazardParams,
): { states: HazardState[]; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const next = states.map((st, i): HazardState => {
    const spec = ctx.specs[i] as HazardSpec;
    const p = dangerPoint(spec, ctx);
    const d = dist(car, p);
    if (st.phase === 'waiting') return d <= spec.triggerDistance ? { ...st, phase: 'active', since: time } : st;
    if (st.phase === 'judged') return st;
    const along = (p.x - car.x) * Math.cos(car.heading) + (p.y - car.y) * Math.sin(car.heading);
    const minSpeed = along >= 0 && along <= NEAR && d <= NEAR ? Math.min(st.minSpeed, car.speed) : st.minSpeed;
    if (along < -PAST && d < NEAR) {
      // Passed it: judge.
      hits.push({ ruleId: minSpeed <= params.safeSpeed ? RULE_IDS.hazardReacted : RULE_IDS.hazardNoReaction, position: p });
      return { ...st, phase: 'judged', minSpeed };
    }
    return { ...st, minSpeed };
  });
  return { states: next, hits };
}
