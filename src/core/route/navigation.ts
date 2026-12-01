import { projectOnPolyline, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import type { JunctionPass } from '../rules/junctionTurns';
import { RULE_IDS, type RuleHit } from '../rules/types';
import { laneSide, type LaneGroup, type RoadGraph } from '../world/graph';
import type { Lane, RouteSpec } from '../world/world';
import { alongGroup, locate, maneuvers, planPath, type Maneuver, type RoutePoint } from './planner';

/**
 * Turn-by-turn navigation along the map's route. Taking a different road
 * than planned is not a fault: the route is recalculated from where the car
 * is, through the remaining waypoints. A turn that follows the route with a
 * correct indicator and lane earns the clean-turn reward.
 */

/** Within this distance of the finish point (along the road), the drive has arrived, m. */
const ARRIVE_DISTANCE = 6;
/** How long "Route recalculated" stays on screen, s. */
const REROUTE_NOTICE = 3;

export interface NavPlan {
  graph: RoadGraph;
  drivingSide: DrivingSide;
  /** Route points after the start: waypoints, then the finish (last). */
  vias: RoutePoint[];
  hasFinish: boolean;
  /** Junctions the planner keeps out of (also when recalculating). */
  avoid: ReadonlySet<string>;
}

/** Snaps the map's route to the road network. Throws on a point that lies in no lane. */
export function createNavPlan(graph: RoadGraph, route: RouteSpec, drivingSide: DrivingSide): NavPlan {
  const points = [...route.waypoints, ...(route.finish ? [route.finish] : [])];
  const vias = points.map((p, i) => {
    const located = locate(graph, p);
    if (!located) throw new Error(`Route point ${i + 1} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) is not inside a lane`);
    return located;
  });
  return { graph, drivingSide, vias, hasFinish: route.finish !== null, avoid: new Set(route.avoidJunctions) };
}

export interface NavState {
  /** Planned chain of lane groups; the car is on path[position]. */
  path: LaneGroup[];
  position: number;
  /** Index into plan.vias of the next point to reach. */
  nextVia: number;
  arrived: boolean;
  /** Sim time of the last recalculation, or null. */
  reroutedAt: number | null;
}

export function createNavState(plan: NavPlan, start: Vec2): NavState {
  const at = locate(plan.graph, start);
  const path = at ? (planPath(plan.graph, at.group, plan.vias.map((v) => v.group), plan.avoid) ?? [at.group]) : [];
  return { path, position: 0, nextVia: 0, arrived: false, reroutedAt: null };
}

export interface NavStepInput {
  car: Vec2;
  /** The lane the car is in (outside junctions), if any. */
  lane: Lane | null;
  /** A junction pass that finished this step, if any. */
  pass: JunctionPass | null;
  time: number;
}

export function stepNav(nav: NavState, input: NavStepInput, plan: NavPlan): { nav: NavState; hits: RuleHit[] } {
  if (nav.arrived || nav.path.length === 0) return { nav, hits: [] };
  const hits: RuleHit[] = [];
  let { path, position, nextVia, reroutedAt } = nav;

  const group = input.lane ? plan.graph.groupOfLane.get(input.lane.id) : undefined;
  if (group && group.id !== path[position]?.id) {
    if (group.id === path[position + 1]?.id) {
      // Followed the route through a junction.
      const planned = maneuvers(path, plan.drivingSide)[position] as Maneuver;
      const pass = input.pass;
      if (pass && planned.turn !== 'straight' && planned.roundabout !== 'enter' && pass.turn === planned.turn && pass.indicator === 'ok' && pass.laneOk !== false) {
        hits.push({ ruleId: RULE_IDS.turnClean, position: input.car });
      }
      position += 1;
    } else {
      // Off the planned route: recalculate from here through the remaining points.
      const remaining = plan.vias.slice(nextVia).map((v) => v.group);
      path = planPath(plan.graph, group, remaining, plan.avoid) ?? [group];
      position = 0;
      reroutedAt = input.time;
    }
  }

  // Reached the group of the next waypoint (the finish is handled below).
  const current = path[position];
  while (current && nextVia < plan.vias.length - (plan.hasFinish ? 1 : 0) && plan.vias[nextVia]?.group.id === current.id) {
    nextVia += 1;
  }

  let arrived = false;
  const finish = plan.hasFinish ? plan.vias[plan.vias.length - 1] : undefined;
  if (finish && current && current.id === finish.group.id && nextVia === plan.vias.length - 1) {
    arrived = finish.along - alongGroup(current, input.car) <= ARRIVE_DISTANCE;
  }

  return { nav: { path, position, nextVia, arrived, reroutedAt }, hits };
}

export type NavInstruction =
  | { kind: 'turn'; turn: 'left' | 'right'; distance: number; laneHint: 'left' | 'right' | null; rerouted: boolean }
  /** Take the exit (leave the carriageway towards `side`) in `distance` m, where the exit lane leaves. */
  | { kind: 'exit'; side: 'left' | 'right'; distance: number; rerouted: boolean }
  /** Merge towards `side` from the acceleration lane, which ends in `distance` m. */
  | { kind: 'merge'; side: 'left' | 'right'; distance: number; rerouted: boolean }
  /**
   * A roundabout: take exit number `exit` (counting the arms you can leave by), `distance` m to where you
   * enter it; `inside` once on the circle (then `exit` counts from there).
   */
  | { kind: 'roundabout'; exit: number; distance: number; inside: boolean; drivingSide: DrivingSide; rerouted: boolean }
  | { kind: 'finish'; distance: number; rerouted: boolean }
  | { kind: 'arrived' }
  | { kind: 'none' };

/**
 * Which exit the path takes off a roundabout, counting from the arm junction
 * at `moves[from]` on: every arm you could leave by counts (an arm with only
 * an entry does not).
 */
function exitNumber(moves: readonly Maneuver[], from: number, path: readonly LaneGroup[], graph: RoadGraph): number {
  let n = 0;
  for (const m of moves.slice(from)) {
    const ring = path[m.index] as LaneGroup;
    if ((graph.next.get(ring.id) ?? []).some((g) => g.ring === null)) n += 1;
    if (m.roundabout !== 'pass') break;
  }
  return Math.max(1, n);
}

/** What the navigation panel should say right now. */
export function navInstruction(nav: NavState, car: Vec2, plan: NavPlan, time: number): NavInstruction {
  if (nav.arrived) return { kind: 'arrived' };
  const current = nav.path[nav.position];
  if (!current) return { kind: 'none' };
  const rerouted = nav.reroutedAt !== null && time - nav.reroutedAt < REROUTE_NOTICE;

  let distance = current.length - alongGroup(current, car);
  const moves = maneuvers(nav.path, plan.drivingSide);
  for (const [k, m] of moves.entries()) {
    if (k < nav.position) continue;
    const from = nav.path[m.index] as LaneGroup;
    if (m.roundabout !== null) {
      const inside = m.roundabout !== 'enter';
      return { kind: 'roundabout', exit: exitNumber(moves, inside ? k : k + 1, nav.path, plan.graph), distance: Math.max(0, distance), inside, drivingSide: plan.drivingSide, rerouted };
    }
    if (m.seam === 'exit') return { kind: 'exit', side: plan.drivingSide, distance: Math.max(0, distance), rerouted };
    if (m.seam === 'merge' && m.index > 0) {
      // Only when the path arrives on the lane that ends (from an on-ramp), not when it runs on through,
      // and only until the car has moved over.
      const into = [...(nav.path[m.index - 1] as LaneGroup).leadsInto.values()];
      const ending = from.lanes.filter((l) => !(m.lanes ?? []).includes(l));
      const onEnding = ending.some((l) => {
        const proj = projectOnPolyline(car, l.points);
        return proj !== null && proj.distance <= l.width / 2;
      });
      const arrives = into.some((l) => ending.includes(l));
      if (arrives && (m.index > nav.position || onEnding)) {
        const side = plan.drivingSide === 'right' ? 'left' : 'right';
        return { kind: 'merge', side, distance: Math.max(0, distance), rerouted };
      }
    }
    if (m.turn !== 'straight') {
      const laneHint = m.lanes?.[0] ? laneSide(from, m.lanes[0], plan.drivingSide) : null;
      return { kind: 'turn', turn: m.turn, distance: Math.max(0, distance), laneHint, rerouted };
    }
    distance += (nav.path[m.index + 1] as LaneGroup).length;
  }

  // No more turns: `distance` now runs to the end of the last group, and the
  // finish lies `finish.along` meters into that group.
  const finish = plan.hasFinish ? plan.vias[plan.vias.length - 1] : undefined;
  if (!finish) return { kind: 'none' };
  const last = nav.path[nav.path.length - 1] as LaneGroup;
  return { kind: 'finish', distance: Math.max(0, distance - (last.length - finish.along)), rerouted };
}
