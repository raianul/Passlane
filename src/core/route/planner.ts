import { distanceAlong, projectOnPolyline, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import { classifyTurn, requiredLanes, type LaneGroup, type RoadGraph, type Turn } from '../world/graph';
import type { Lane } from '../world/world';

/** A point of the route snapped to the lane it lies in. */
export interface RoutePoint {
  group: LaneGroup;
  /** Distance along the group's lane 1, m. */
  along: number;
}

/** Margin beyond a lane edge within which a route point still belongs to the lane, m. */
const SNAP_MARGIN = 1;

/** Snaps a map point to the lane group it lies in (route points sit inside a lane). */
export function locate(graph: RoadGraph, p: Vec2): RoutePoint | null {
  let best: { group: LaneGroup; distance: number } | null = null;
  for (const group of graph.groups) {
    for (const lane of group.lanes) {
      const proj = projectOnPolyline(p, lane.points);
      if (!proj || proj.distance > lane.width / 2 + SNAP_MARGIN) continue;
      if (!best || proj.distance < best.distance) best = { group, distance: proj.distance };
    }
  }
  if (!best) return null;
  return { group: best.group, along: alongGroup(best.group, p) };
}

/** Distance of a point along a group, measured on its lane 1. */
export function alongGroup(group: LaneGroup, p: Vec2): number {
  const lane1 = group.lanes[0] as Lane;
  const proj = projectOnPolyline(p, lane1.points);
  return proj ? distanceAlong(lane1.points, proj) : 0;
}

/** Passing an avoided junction costs as much as this many meters: taken only when there is no way round. */
const AVOID_COST = 100_000;

/**
 * Shortest chain of groups from `from` to `to` (inclusive), by length,
 * keeping out of `avoid` junctions where it can. Null if unreachable.
 */
export function shortestPath(graph: RoadGraph, from: LaneGroup, to: LaneGroup, avoid: ReadonlySet<string> = new Set()): LaneGroup[] | null {
  if (from.id === to.id) return [from];
  const dist = new Map<string, number>([[from.id, 0]]);
  const prev = new Map<string, LaneGroup>();
  const open: LaneGroup[] = [from];
  while (open.length > 0) {
    open.sort((a, b) => (dist.get(a.id) ?? Infinity) - (dist.get(b.id) ?? Infinity));
    const current = open.shift() as LaneGroup;
    if (current.id === to.id) break;
    for (const n of graph.next.get(current.id) ?? []) {
      const through = current.to !== null && avoid.has(current.to) ? AVOID_COST : 0;
      const d = (dist.get(current.id) ?? Infinity) + n.length + through;
      if (d < (dist.get(n.id) ?? Infinity)) {
        dist.set(n.id, d);
        prev.set(n.id, current);
        if (!open.includes(n)) open.push(n);
      }
    }
  }
  if (!dist.has(to.id)) return null;
  const path: LaneGroup[] = [to];
  let g = to;
  while (g.id !== from.id) {
    g = prev.get(g.id) as LaneGroup;
    path.unshift(g);
  }
  return path;
}

/** Chains shortest paths through each via group in order. Null if any leg is unreachable. */
export function planPath(
  graph: RoadGraph,
  from: LaneGroup,
  vias: readonly LaneGroup[],
  avoid: ReadonlySet<string> = new Set(),
): LaneGroup[] | null {
  let path: LaneGroup[] = [from];
  for (const via of vias) {
    const leg = shortestPath(graph, path[path.length - 1] as LaneGroup, via, avoid);
    if (!leg) return null;
    path = [...path, ...leg.slice(1)];
  }
  return path;
}

export interface Maneuver {
  /** The junction passed, or '' at a seam. */
  junctionId: string;
  /** Index in the path of the group before the junction. */
  index: number;
  turn: Turn;
  /** Lanes to be in before the junction, or null when there is no choice. */
  lanes: Lane[] | null;
  /**
   * At a seam (lanes running on without a junction): `exit` when only the
   * outermost lanes lead on (an exit ramp: move towards the driving side),
   * `merge` when the outermost lane ends (an acceleration lane: move into
   * the through lanes), `continue` when every lane leads on. Null at a junction.
   */
  seam: 'exit' | 'merge' | 'continue' | null;
  /**
   * At a roundabout's arm junction: `enter` onto the circle, `pass` an arm
   * staying on it (straight on, however the circle bends), or `exit` off it.
   */
  roundabout: RoundaboutMove | null;
}

export type RoundaboutMove = 'enter' | 'pass' | 'exit';

/** The move between two groups at a roundabout's arm junction, or null away from roundabouts. */
export function roundaboutMove(from: LaneGroup, to: LaneGroup | null): RoundaboutMove | null {
  if (from.ring !== null) return to === null || to.ring === null ? 'exit' : 'pass';
  return to !== null && to.ring !== null ? 'enter' : null;
}

/** The junction moves along a path, including straight passes. */
export function maneuvers(path: readonly LaneGroup[], drivingSide: DrivingSide): Maneuver[] {
  const out: Maneuver[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i] as LaneGroup;
    const b = path[i + 1] as LaneGroup;
    const leading = a.seams.get(b.id);
    if (leading) {
      const outermost = a.lanes[a.lanes.length - 1] as Lane;
      const all = leading.length === a.lanes.length;
      const seam = all ? 'continue' : leading.includes(outermost) ? 'exit' : 'merge';
      out.push({ junctionId: '', index: i, turn: 'straight', lanes: all ? null : [...leading], seam, roundabout: null });
      continue;
    }
    const roundabout = roundaboutMove(a, b);
    // Passing an arm, the circle bends on: that is not a turn.
    const turn = roundabout === 'pass' ? 'straight' : classifyTurn(a.endHeading, b.startHeading);
    out.push({ junctionId: a.to ?? '', index: i, turn, lanes: requiredLanes(a, turn, drivingSide), seam: null, roundabout });
  }
  return out;
}
