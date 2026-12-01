import { dist, headingOf, pointInPolygon, projectOnSegment, type Vec2 } from '../../src/core/geometry';
import { angleDiff, clamp } from '../../src/core/math';
import { maneuvers } from '../../src/core/route/planner';
import { NO_INPUT, type CarInput } from '../../src/core/sim/car';
import { showsRed } from '../../src/core/world/signals';
import { distanceToStopLine } from '../../src/core/world/stopLine';
import { mustYield, type JunctionMove } from '../../src/core/rules/priority';
import type { JunctionPriority } from '../../src/core/world/world';
import { trafficAtJunction, type DriveContext, type DriveState, type DriveInput } from '../../src/core/sim/drive';
import type { IndicatorSide } from '../../src/core/sim/indicator';
import type { PedestrianState } from '../../src/core/sim/pedestrian';
import { dangerPoint, hazardActors } from '../../src/core/events/hazards';
import type { HazardSpec } from '../../src/core/world/world';
import type { LaneGroup } from '../../src/core/world/graph';
import { laneAt } from '../../src/core/world/queries';
import { bikeLaneAt } from '../../src/core/rules/bikeLane';
import { speedLimitAt } from '../../src/core/world/speedLimits';
import { tunnelAt } from '../../src/core/rules/tunnel';
import type { Lane } from '../../src/core/world/world';

/**
 * A careful test driver for whole routes on road-builder maps: follows the
 * planned path, picks the lane each turn needs and changes lanes well before
 * the solid section, indicates in good time for lane changes and turns,
 * keeps under the limit (slowing before a lower one), slows for turns,
 * keeps a safe gap to vehicles ahead, stops fully at stop signs and at red,
 * and at every junction gives way (by the game's own priority rules) until
 * the traffic with priority is well clear. Used to show a route can be driven
 * without faults; it is not part of the game.
 */

/** Below the limit by this much, m/s (about 4 km/h), or by this share of a low limit (walking pace). */
const LIMIT_MARGIN = 1.1;
const LIMIT_MARGIN_SHARE = 0.15;
/** Speed through a turn, m/s. */
const TURN_SPEED = 6;
/** Planned deceleration towards a lower speed ahead, m/s². */
const PLAN_DECEL = 2;
/** Indicate this long before a lane change or turn starts, s (more than the rules' minimum lead). */
const INDICATE_LEAD_SECONDS = 3.5;
/** A lane change is driven over this distance, m. */
const CHANGE_LENGTH = 30;
/** And ends this far before the end of the lane (past the solid section before the junction), m. */
const CHANGE_END_BEFORE_JUNCTION = 45;
/** Time gap kept to a vehicle ahead, s, plus a standstill gap, m. */
const GAP_SECONDS = 2.2;
const GAP_STANDSTILL = 8;
/** A vehicle counts as ahead on the path within this lateral distance of it, m. */
const AHEAD_WIDTH = 2;
/** Side clearance the driver wants to pass a cyclist with, m (the legal minimum is 1.5 in town, 2 outside). */
const CYCLIST_CLEARANCE = 2.1;
/** A pedestrian walking up to a crossing this close to its kerb counts as about to cross, m. */
const SEES_WALKER_WITHIN = 10;
/** Waits at a give-way or stop sign until priority traffic is this much further away than the rule's gap, s. */
const GIVE_WAY_MARGIN = 4;
/** Approach speed towards a give-way line, m/s. */
const GIVE_WAY_SPEED = 3;
/** Stands this long at a stop line, s. */
const STOP_SECONDS = 1;
/** Stops this far short of an obstacle, m. */
const OBSTACLE_GAP = 3;
/** Looks this far ahead for a tunnel to switch low beam on for, m. */
const TUNNEL_LOOKAHEAD = [0, 20, 40, 60, 80];
/** Pulling over for a warning lamp: across to the side over this distance, standing still this far on, m. */
const PULL_OVER_ACROSS = 20;
const PULL_OVER_STOP = 45;
/** Pulled over to the kerb in the lane (no parking strip), this far off the lane's centre, m. */
const KERB_PULL = 1.0;

/** How far to the side to pull over from where the car is: into a parking strip or hard shoulder beside it, or to the kerb. */
function kerbOffset(ctx: DriveContext, car: Vec2): number {
  for (const lane of ctx.world.lanes) {
    if (lane.kind !== 'parking' && lane.kind !== 'shoulder') continue;
    let best = Infinity;
    for (let i = 0; i + 1 < lane.points.length; i++) best = Math.min(best, projectOnSegment(car, lane.points[i] as Vec2, lane.points[i + 1] as Vec2).distance);
    if (best < 5) return best;
  }
  return KERB_PULL;
}

/** On eco routes, never more throttle than this: smooth acceleration, well under the harsh-acceleration limit. */
const ECO_MAX_THROTTLE = 0.55;
/** Cruising speed where there is no limit (motorway), m/s: about 115 km/h, under the recommended 130. */
const CRUISE_NO_LIMIT = 32;
/** Before merging, lets traffic in the target lane go first that is behind (within this many seconds) or alongside, s. */
const MERGE_LOOK_SECONDS = 3;

interface Waypoint {
  /** Distance along the driver's path where the action begins, m. */
  at: number;
  side: IndicatorSide;
  /** Not before this distance (leaving a roundabout: only once going into it, never on the way in). */
  from?: number;
}

export interface CarefulPlan {
  path: Vec2[];
  /** Cumulative distance at each path point, m. */
  cum: number[];
  /** Lane changes and turns, in order. */
  actions: Waypoint[];
  /** Distances along the path of each turn's junction entry. */
  turnsAt: number[];
  /** Every junction on the way: where to wait if needed. */
  holds: Hold[];
  /** Junction crossings on the path: where along it the band begins, m. */
  crossings: { id: string; at: number }[];
  /** Merges from an acceleration lane: where the lane change starts, and into which lane. */
  merges: { at: number; laneId: string }[];
}

interface Hold {
  /** Distance along the path where the lane ends at the junction, m. */
  at: number;
  junctionId: string;
  priority: JunctionPriority;
  /** How the car passes the junction (for giving way). */
  move: JunctionMove;
  /** What stands at the end of the lane: a stop sign or a light (stop at the line), a give-way sign, or nothing. */
  control: { kind: 'stop' } | { kind: 'signal'; signalId: string } | { kind: 'give-way' } | { kind: 'none' };
  /** Junction crossings on the way out of the junction (pedestrians there go first). */
  crossingIds: string[];
}

function laneForEntry(group: LaneGroup, turn: 'left' | 'right' | 'straight', drivingSide: string, prev: Lane | null): Lane {
  if (turn === 'straight' && prev) return group.lanes.find((l) => l.index === prev.index) ?? (group.lanes[0] as Lane);
  // Turning towards the driving side ends in the outer lane, the other way in the inner one.
  return turn === drivingSide ? (group.lanes[group.lanes.length - 1] as Lane) : (group.lanes[0] as Lane);
}

function cumulative(points: readonly Vec2[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push((out[i - 1] as number) + dist(points[i - 1] as Vec2, points[i] as Vec2));
  return out;
}

function pointAlong(points: readonly Vec2[], cum: readonly number[], s: number): Vec2 {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Vec2;
    const b = points[i + 1] as Vec2;
    const c0 = cum[i] as number;
    const c1 = cum[i + 1] as number;
    if (s <= c1 || i + 2 === points.length) {
      const t = c1 > c0 ? clamp((s - c0) / (c1 - c0), 0, 1) : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return points[0] as Vec2;
}

/** Distance along the lane of the point nearest `p`. */
function along(points: readonly Vec2[], p: Vec2): number {
  const cum = cumulative(points);
  let best = { d: Infinity, s: 0 };
  for (let i = 0; i + 1 < points.length; i++) {
    const proj = projectOnSegment(p, points[i] as Vec2, points[i + 1] as Vec2);
    if (proj.distance < best.d) best = { d: proj.distance, s: (cum[i] as number) + (cum[i + 1]! - cum[i]!) * proj.t };
  }
  return best.s;
}

function slice(points: readonly Vec2[], s0: number, s1: number): Vec2[] {
  const cum = cumulative(points);
  const out = [pointAlong(points, cum, s0)];
  for (let i = 0; i < points.length; i++) if ((cum[i] as number) > s0 && (cum[i] as number) < s1) out.push(points[i] as Vec2);
  out.push(pointAlong(points, cum, s1));
  return out;
}

export function planCarefulDrive(ctx: DriveContext, state: DriveState): CarefulPlan {
  const side = ctx.region.drivingSide;
  const groups = state.nav.path;
  const moves = maneuvers(groups, side);
  const start = laneAt(ctx.world, state.car, state.car.heading)?.lane ?? null;
  const path: Vec2[] = [];
  const actions: Waypoint[] = [];
  const turnsAt: number[] = [];
  const holds: Hold[] = [];
  const merges: CarefulPlan['merges'] = [];
  let prev: Lane | null = start;
  let length = 0;
  /** Where the path went into the last roundabout (the end of the arm), m. */
  let roundaboutFrom = 0;
  const push = (pts: readonly Vec2[]) => {
    for (const p of pts) {
      const last = path[path.length - 1];
      if (last) length += dist(last, p);
      path.push(p);
    }
  };

  groups.forEach((group, i) => {
    const into = i === 0 ? null : (moves[i - 1] ?? null);
    // At a seam the car runs on in the lane its lane leads into.
    const seamEntry = into?.seam && prev ? (groups[i - 1] as LaneGroup).leadsInto.get(prev.id) : undefined;
    const entry = i === 0 ? (start ?? (group.lanes[0] as Lane)) : (seamEntry ?? laneForEntry(group, into?.turn ?? 'straight', side, prev));
    const out = moves[i];
    // Of the lanes that lead on, the one nearest the lane it is in.
    const nearest = out?.lanes ? [...out.lanes].sort((a, b) => Math.abs(a.index - entry.index) - Math.abs(b.index - entry.index))[0] : undefined;
    const exit = nearest ?? (group.lanes.find((l) => l.index === entry.index) as Lane);
    const s0 = i === 0 ? along(entry.points, state.car) : 0;
    const laneLen = cumulative(entry.points).at(-1) as number;
    if (into && into.turn !== 'straight') turnsAt.push(length);
    if (into?.roundabout === 'enter') roundaboutFrom = length;
    // Round a roundabout at turning speed.
    if (group.ring !== null) for (let d = 0; d < laneLen; d += 8) turnsAt.push(length + d);
    // Keep straight on into the junction before swinging round, so the car doesn't cut the corner:
    // across the road, well into it; towards the kerb side, far enough that the inner wheels clear the kerb.
    const last = path[path.length - 1];
    if (into && into.turn !== 'straight' && prev && last) {
      const a = prev.points[prev.points.length - 2] as Vec2;
      const b = prev.points[prev.points.length - 1] as Vec2;
      const h = Math.atan2(b.y - a.y, b.x - a.x);
      const target = entry.points[0] as Vec2;
      const ahead = (target.x - last.x) * Math.cos(h) + (target.y - last.y) * Math.sin(h);
      const share = into.turn === side ? 0.5 : 0.6;
      push([{ x: last.x + Math.cos(h) * ahead * share, y: last.y + Math.sin(h) * ahead * share }]);
    }
    if (exit.id === entry.id) {
      push(slice(entry.points, s0, laneLen));
    } else {
      // Change lanes towards the exit lane, ending well before the junction.
      const changeEnd = laneLen - CHANGE_END_BEFORE_JUNCTION;
      const changeStart = changeEnd - CHANGE_LENGTH;
      if (changeStart < s0 + 5) throw new Error(`group ${group.id}: too short for a lane change`);
      push(slice(entry.points, s0, changeStart));
      if (out?.seam === 'merge') merges.push({ at: length, laneId: exit.id });
      actions.push({ at: length, side: exit.index < entry.index === (side === 'right') ? 'left' : 'right' });
      push(slice(exit.points, changeEnd, laneLen));
    }
    // No indicator going into a roundabout (StVO §9a Abs. 1); leaving it, indicate once on it.
    if (out && out.turn !== 'straight' && out.roundabout !== 'enter') {
      actions.push({ at: length, side: out.turn, ...(out.roundabout === 'exit' ? { from: roundaboutFrom + 2 } : {}) });
    }
    const approach = ctx.approaches.find((a) => a.laneId === exit.id && a.junctionId === group.to);
    const junction = ctx.world.junctions.find((j) => j.id === group.to);
    if (approach && junction && out) {
      const end = exit.points[exit.points.length - 1] as Vec2;
      const signal = ctx.signalApproaches.find((sa) => {
        const d = distanceToStopLine(sa.stopLine, sa.travelHeading, end, approach.heading);
        return d !== null && d > -4 && d < 6;
      });
      const stop = approach.signed && ctx.world.signs.some((sg) => sg.type === 'stop' && dist(sg.position, end) < 10);
      const control: Hold['control'] = signal
        ? { kind: 'signal', signalId: signal.signalId }
        : stop
          ? { kind: 'stop' }
          : approach.signed || junction.priority === 'give-way-right'
            ? { kind: 'give-way' }
            : { kind: 'none' };
      const move: JunctionMove = { entryHeading: approach.heading, turn: out.turn, signed: approach.signed };
      holds.push({ at: length, junctionId: junction.id, priority: junction.priority, move, control, crossingIds: [] });
    }
    prev = exit;
  });
  const cum = cumulative(path);
  // Junction crossings the path runs over just after each junction.
  for (const hold of holds) {
    for (const frame of ctx.crossingFrames.values()) {
      if (frame.crossing.junctionId !== hold.junctionId) continue;
      const over = path.some((p, i) => (cum[i] as number) > hold.at && (cum[i] as number) < hold.at + 40 && pointInPolygon(p, frame.band));
      const near = [0, 1, 2, 3, 4, 5, 6, 7, 8].some((k) => pointInPolygon(pointAlong(path, cum, hold.at + 5 + k * 3), frame.band));
      if (over || near) hold.crossingIds.push(frame.crossing.id);
    }
  }
  // Where the path first enters each junction crossing's band.
  const crossings: CarefulPlan['crossings'] = [];
  for (const frame of ctx.crossingFrames.values()) {
    if (frame.crossing.type !== 'junction') continue;
    for (let d = 0; d < (cum.at(-1) as number); d += 0.5) {
      if (pointInPolygon(pointAlong(path, cum, d), frame.band)) {
        crossings.push({ id: frame.crossing.id, at: d });
        break;
      }
    }
  }
  return { path, cum, actions, turnsAt, holds, crossings, merges };
}

/** Where the car is along the plan, searched near the last known position. */
function progress(plan: CarefulPlan, p: Vec2, last: number): number {
  let best = { d: Infinity, s: last };
  for (let i = 0; i + 1 < plan.path.length; i++) {
    const c0 = plan.cum[i] as number;
    const c1 = plan.cum[i + 1] as number;
    if (c1 < last - 10 || c0 > last + 60) continue;
    const proj = projectOnSegment(p, plan.path[i] as Vec2, plan.path[i + 1] as Vec2);
    if (proj.distance < best.d) best = { d: proj.distance, s: c0 + (c1 - c0) * proj.t };
  }
  return best.s;
}

/** Someone crossing, waiting at the kerb, or walking up to it (a careful driver sees them coming). */
function aboutToCross(p: PedestrianState): boolean {
  if (p.phase === 'waiting' || p.phase === 'crossing') return true;
  return p.phase === 'walking' && p.cross !== null && p.s < p.cross.from && p.cross.from - p.s < SEES_WALKER_WITHIN;
}

export interface CarefulDriver {
  plan: CarefulPlan;
  step(state: DriveState): DriveInput;
}

export function carefulDriver(ctx: DriveContext, initial: DriveState): CarefulDriver {
  const plan = planCarefulDrive(ctx, initial);
  const total = plan.cum.at(-1) as number;
  let s = 0;
  /** Where the driver started pulling over for a warning lamp, and how far to the side it goes, m. */
  let pullOver: { from: number; offset: number } | null = null;
  /** Where each obstacle lies along the path, m. */
  const obstacleAt = ctx.world.obstacles.map((o) => along(plan.path, o.position));
  let lastTime = initial.time;
  /** Per hold: time stood at the line, and whether it has decided to go. */
  const holdState = plan.holds.map(() => ({ stood: 0, go: false }));

  const limitAhead = (d: number): number => {
    const p = pointAlong(plan.path, plan.cum, d);
    const q = pointAlong(plan.path, plan.cum, d + 1);
    const limit = Math.min(CRUISE_NO_LIMIT, speedLimitAt(ctx.world.zones, ctx.region.speedLimits, p, Math.atan2(q.y - p.y, q.x - p.x), ctx.weatherCap).limit);
    return limit - Math.min(LIMIT_MARGIN, limit * LIMIT_MARGIN_SHARE);
  };

  return {
    plan,
    step(state) {
      const car = state.car;
      // Low beam on before pulling away when the weather calls for it.
      if (ctx.lowBeamRequired && !state.lights) return { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, lightsTap: true, cameraMode: 'car-up' };
      // Low beam on before a tunnel (Zeichen 327).
      if (!state.lights && TUNNEL_LOOKAHEAD.some((d) => tunnelAt(ctx.world.zones, pointAlong(plan.path, plan.cum, s + d)) !== null)) {
        return { car: { ...NO_INPUT, steer: 0, throttle: 0 }, indicatorTap: null, lightsTap: true, cameraMode: 'car-up' };
      }
      // Engine on first (eco routes start with it off).
      if (!state.engineOn && state.breakdown.phase === 'driving') return { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, engineTap: true, cameraMode: 'car-up' };
      s = progress(plan, car, s);

      // A red warning lamp: once stopped at the side, the engine off; until then, pull over.
      const lamp = state.warningLamp.phase;
      if (lamp === 'stopped') return { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, engineTap: state.engineOn && Math.abs(car.speed) < 0.05, cameraMode: 'car-up' };
      if (lamp === 'on' && !pullOver) pullOver = { from: s, offset: kerbOffset(ctx, car) };
      // A breakdown: hazard lights on at once, roll to the side and stop, then the warning triangle.
      const breakdown = state.breakdown.phase;
      if (breakdown === 'stopped') return { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, triangleTap: true, cameraMode: 'car-up' };
      if (breakdown === 'failed') {
        if (state.hazardLightsSince === null) return { car: { ...NO_INPUT, steer: 0 }, indicatorTap: null, hazardTap: true, cameraMode: 'car-up' };
        if (!pullOver) pullOver = { from: s, offset: kerbOffset(ctx, car) };
      }
      // After an emergency stop: stand, hazard lights on.
      if (state.emergencyStop.phases.includes('stopped')) {
        return { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, hazardTap: state.hazardLightsSince === null, cameraMode: 'car-up' };
      }

      // Target speed: the lowest of every limit and turn ahead, reachable with a gentle brake.
      const brakeFrom = (v: number, d: number) => Math.sqrt(v * v + 2 * PLAN_DECEL * Math.max(0, d));
      let target = limitAhead(s);
      for (let d = 5; d < 200; d += 5) target = Math.min(target, brakeFrom(limitAhead(s + d), d));
      // Down to turning speed a few meters before the lane ends, until through the junction.
      for (const t of plan.turnsAt) {
        const d = t - s;
        if (d > -15) target = Math.min(target, brakeFrom(TURN_SPEED, d - 8));
      }
      // Keep a safe gap to traffic ahead on the path.
      // A cyclist it can't pass with the legal side clearance counts as ahead too: it stays behind
      // (Radfahrstreifen cyclists are separated by their line).
      state.vehicles.forEach((v, i) => {
        if (v.phase !== 'driving') return;
        const bike = ctx.vehiclePlans[i]?.spec.kind === 'bike';
        if (bike && bikeLaneAt(ctx.world.lanes, v)?.kind === 'cycle-lane') return;
        const width = bike ? ctx.carParams.width / 2 + 0.3 + CYCLIST_CLEARANCE : AHEAD_WIDTH;
        const vs = progress(plan, v, s);
        const lateral = dist(v, pointAlong(plan.path, plan.cum, vs));
        const gap = vs - s - ctx.carParams.length;
        if (lateral > width || vs <= s || gap > 120) return;
        const wanted = GAP_STANDSTILL + GAP_SECONDS * v.speed;
        target = Math.min(target, gap < wanted ? v.speed * Math.max(0, gap / wanted) : v.speed + (gap - wanted) / 4);
      });
      if (total - s < 3) target = 0;

      // Merging: traffic on the motorway goes first. Before moving over, drop back behind anyone in the
      // target lane who is alongside or close behind.
      for (const m of plan.merges) {
        if (s > m.at + 5 || m.at - s > 120) continue;
        state.vehicles.forEach((v) => {
          if (v.phase !== 'driving' || laneAt(ctx.world, v, v.heading)?.lane.id !== m.laneId) return;
          const along = (v.x - car.x) * Math.cos(car.heading) + (v.y - car.y) * Math.sin(car.heading);
          const reach = ctx.carParams.length + 4;
          if (along < reach && along > -reach - MERGE_LOOK_SECONDS * v.speed) target = Math.min(target, v.speed * 0.5);
        });
      }

      // Junctions: the nearest one not yet passed. Stop at stop signs and red lights; give way to anyone with priority.
      const dt = state.time - lastTime;
      lastTime = state.time;
      const k = plan.holds.findIndex((h, i) => !holdState[i]!.go && h.at - s > -3);
      const hold = plan.holds[k];
      if (hold) {
        const hs = holdState[k]!;
        const kind = hold.control.kind;
        const atLine = kind === 'stop' || kind === 'signal';
        // Car center where the front is just before the stop line (2 m before the lane end) or the lane end.
        const holdPoint = hold.at - (atLine ? 3 : 0.3) - ctx.carParams.length / 2;
        if (kind === 'stop') target = Math.min(target, brakeFrom(0, holdPoint - s));
        if (kind === 'give-way') target = Math.min(target, brakeFrom(GIVE_WAY_SPEED, holdPoint - s));
        if (kind === 'stop' && car.speed < 0.05 && holdPoint - s < 3) hs.stood += dt;
        const stopDone = kind !== 'stop' || hs.stood >= STOP_SECONDS;
        const aspect = hold.control.kind === 'signal' ? state.signalAspects.get(hold.control.signalId) : undefined;
        // Amber: stop if that is still comfortable, else go on.
        // Amber: stop if that is still comfortable (always, when standing or rolling slowly), else go on.
        const canStop = car.speed < 2 || holdPoint - s > (car.speed * car.speed) / (2 * PLAN_DECEL);
        const red = aspect !== undefined && (showsRed(aspect) || (aspect === 'amber' && canStop));
        const gap = {
          sign: ctx.giveWayParams.signGapSeconds,
          side: ctx.giveWayParams.sideGapSeconds,
          oncoming: ctx.giveWayParams.oncomingGapSeconds,
          bike: ctx.giveWayParams.bikeGapSeconds,
        };
        const clear = trafficAtJunction(ctx, state.vehicles, hold.junctionId).every((t) => {
          const reason = mustYield(hold.move, t.move, hold.priority, ctx.priorityRules);
          return reason === null || t.secondsToJunction === null || t.secondsToJunction > gap[reason] + GIVE_WAY_MARGIN;
        });
        const pedestrians = state.pedestrians.some((p) => p.crossingId !== null && hold.crossingIds.includes(p.crossingId) && aboutToCross(p));
        if (stopDone && clear && !red && !pedestrians && holdPoint - s < 6) hs.go = true;
        else if (!stopDone || !clear || red || pedestrians) target = Math.min(target, brakeFrom(0, holdPoint - s));
      }

      // Level 4 hazards: once one has started, be down to well under the safe speed at its danger
      // point; a child standing in the way is waited for.
      const actors = hazardActors(state.hazards, ctx.hazards, state.time);
      state.hazards.forEach((h, i) => {
        if (h.phase !== 'active') return;
        const p = dangerPoint(ctx.hazards.specs[i] as HazardSpec, ctx.hazards);
        const ps = progress(plan, p, s);
        if (dist(p, pointAlong(plan.path, plan.cum, ps)) > 8) return;
        const d = ps - s;
        if (d > -2 && d < 80) target = Math.min(target, brakeFrom(ctx.hazardParams.safeSpeed * 0.6, d - ctx.carParams.length / 2 - 4));
      });
      for (const c of actors.children) {
        const cs = progress(plan, c.position, s);
        const lateral = dist(c.position, pointAlong(plan.path, plan.cum, cs));
        if (lateral < ctx.carParams.width / 2 + 0.8 && cs > s) target = Math.min(target, brakeFrom(0, cs - s - ctx.carParams.length / 2 - 3));
      }
      // A bus at its stop with hazard lights: walking pace from before drawing level until past it.
      state.vehicles.forEach((v, i) => {
        const plan_ = ctx.vehiclePlans[i];
        if (!plan_ || plan_.spec.kind !== 'bus' || !plan_.spec.parked || !plan_.spec.hazardLights) return;
        const vs = progress(plan, v, s);
        if (dist(v, pointAlong(plan.path, plan.cum, vs)) > 9) return;
        const reach = (plan_.body.length + ctx.carParams.length) / 2 + 3;
        const walk = ctx.busStopParams.maxSpeed * 0.5;
        if (vs - s < reach + 40 && vs - s > -reach) target = Math.min(target, brakeFrom(walk, vs - s - reach));
      });

      // Someone on (or about to step onto) a junction crossing ahead: stop before it, also mid-turn.
      for (const c of plan.crossings) {
        const d = c.at - s;
        if (d < -2 || d > 25) continue;
        const busy = state.pedestrians.some((p) => p.crossingId === c.id && aboutToCross(p));
        if (busy) target = Math.min(target, brakeFrom(0, d - ctx.carParams.length / 2 - 1));
      }

      // Indicators: on in good time before each lane change or turn, unless already on that side.
      let indicatorTap: IndicatorSide | null = null;
      const next = plan.actions.find((a) => a.at > s - 2);
      if (next && s >= (next.from ?? -Infinity) && next.at - s < Math.max(25, car.speed * INDICATE_LEAD_SECONDS) && state.indicator.side !== next.side) {
        indicatorTap = next.side;
      }

      // An obstacle blocking the road ahead: stop a few metres before it (brakes hard when it appears close).
      state.emergencyStop.phases.forEach((phase, i) => {
        const o = ctx.world.obstacles[i];
        if (phase !== 'blocking' || !o) return;
        const d = (obstacleAt[i] as number) - s - ctx.carParams.length / 2 - o.width / 2 - OBSTACLE_GAP;
        if (d < 120) target = Math.min(target, brakeFrom(0, d));
      });

      // Pulling over: indicate towards the kerb, ease across over 20 m, and stop about 45 m on.
      if (pullOver) {
        target = Math.min(target, brakeFrom(0, pullOver.from + PULL_OVER_STOP - s));
        // With the hazard lights on (a breakdown) there is no indicator to set.
        if (state.hazardLightsSince === null) indicatorTap = state.indicator.side === ctx.region.drivingSide ? null : ctx.region.drivingSide;
      }

      // Pure pursuit towards a point ahead on the plan (from the tracked position, so the path's later parts never pull).
      const ahead = s + Math.max(5, car.speed * 0.6);
      let aim = pointAlong(plan.path, plan.cum, ahead);
      if (pullOver) {
        const q = pointAlong(plan.path, plan.cum, ahead + 1);
        const h = Math.atan2(q.y - aim.y, q.x - aim.x);
        const toKerb = ctx.region.drivingSide === 'right' ? 1 : -1;
        const off = pullOver.offset * Math.min(1, (ahead - pullOver.from) / PULL_OVER_ACROSS) * toKerb;
        aim = { x: aim.x - Math.sin(h) * off, y: aim.y + Math.cos(h) * off };
      }
      const steer = clamp(angleDiff(car.heading, headingOf(car, aim)) * 3, -1, 1);
      const err = target - car.speed;
      const input: CarInput = {
        ...NO_INPUT,
        steer,
        throttle: err > 0.2 ? clamp(err * 0.4, 0.15, ctx.eco ? ECO_MAX_THROTTLE : 1) : 0,
        brake: err < -0.3 ? clamp(-err * 0.3, 0.05, 1) : 0,
      };
      return { car: input, indicatorTap, cameraMode: 'car-up' };
    },
  };
}
