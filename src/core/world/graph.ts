import { headingOf, pointInPolygon, polylineLength, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import { angleDiff } from '../math';
import { isCarLane, type Junction, type Lane, type World } from './world';

/**
 * Road network for routing. Lanes that belong to the same road, run the same
 * way and connect the same two junctions form one LaneGroup (one "road
 * direction" with one or more lanes side by side). Groups connect at
 * junctions; U-turns back onto the same road are not connections.
 */

export type Turn = 'left' | 'right' | 'straight';

export interface LaneGroup {
  id: string;
  roadId: string;
  /** Lanes side by side, sorted by index (1 = next to the center line). */
  lanes: Lane[];
  /** Junction at the start / end of the group, or null for a dead end. */
  from: string | null;
  to: string | null;
  /** Length along lane 1, m. */
  length: number;
  startHeading: number;
  endHeading: number;
}

export interface RoadGraph {
  groups: LaneGroup[];
  groupOfLane: ReadonlyMap<string, LaneGroup>;
  /** Groups reachable from a group through the junction at its end. */
  next: ReadonlyMap<string, LaneGroup[]>;
}

/** How far past a lane's end we look for a junction, m. Lanes end at the junction edge. */
const JUNCTION_REACH = 1;
/** Heading change beyond which a pass through a junction counts as a turn, rad. */
const TURN_THRESHOLD = Math.PI / 4;

function junctionNear(junctions: readonly Junction[], p: Vec2, dirX: number, dirY: number): Junction | null {
  const probe = { x: p.x + dirX * JUNCTION_REACH, y: p.y + dirY * JUNCTION_REACH };
  return junctions.find((j) => pointInPolygon(probe, j.polygon)) ?? null;
}

export function buildRoadGraph(world: World): RoadGraph {
  const byKey = new Map<string, LaneGroup>();
  // Cars are routed on car lanes only; bike lanes beside them are not lanes to choose.
  for (const lane of world.lanes.filter(isCarLane)) {
    const pts = lane.points;
    const first = pts[0] as Vec2;
    const second = pts[1] as Vec2;
    const beforeLast = pts[pts.length - 2] as Vec2;
    const last = pts[pts.length - 1] as Vec2;
    const startHeading = headingOf(first, second);
    const endHeading = headingOf(beforeLast, last);
    const from = junctionNear(world.junctions, first, -Math.cos(startHeading), -Math.sin(startHeading))?.id ?? null;
    const to = junctionNear(world.junctions, last, Math.cos(endHeading), Math.sin(endHeading))?.id ?? null;
    const key = `${lane.roadId}|${from}|${to}`;
    const group = byKey.get(key);
    if (group) {
      group.lanes.push(lane);
    } else {
      byKey.set(key, {
        id: key,
        roadId: lane.roadId,
        lanes: [lane],
        from,
        to,
        length: polylineLength(pts),
        startHeading,
        endHeading,
      });
    }
  }

  const groups = [...byKey.values()];
  const groupOfLane = new Map<string, LaneGroup>();
  for (const g of groups) {
    g.lanes.sort((a, b) => a.index - b.index);
    const lane1 = g.lanes[0] as Lane;
    g.length = polylineLength(lane1.points);
    for (const lane of g.lanes) groupOfLane.set(lane.id, g);
  }

  const next = new Map<string, LaneGroup[]>();
  for (const g of groups) {
    next.set(
      g.id,
      g.to === null ? [] : groups.filter((h) => h.from === g.to && h.roadId !== g.roadId),
    );
  }
  return { groups, groupOfLane, next };
}

/** Classifies the change of direction between two headings. */
export function classifyTurn(fromHeading: number, toHeading: number): Turn {
  const d = angleDiff(fromHeading, toHeading);
  if (d > TURN_THRESHOLD) return 'right';
  if (d < -TURN_THRESHOLD) return 'left';
  return 'straight';
}

/**
 * The lane(s) to be in before a turn (StVO §9 Abs. 1: keep to the near side
 * to turn towards the driving side, to the center to turn away from it).
 * Returns null when there is no choice: one lane, or going straight.
 * The near-side lane is the outermost one, so this works for left- and
 * right-hand traffic alike.
 */
export function requiredLanes(group: LaneGroup, turn: Turn, drivingSide: DrivingSide): Lane[] | null {
  if (turn === 'straight' || group.lanes.length < 2) return null;
  const nearSideTurn = turn === drivingSide;
  return [nearSideTurn ? (group.lanes[group.lanes.length - 1] as Lane) : (group.lanes[0] as Lane)];
}

/** Which side of the road a lane is on, as seen by its driver: inner lanes are away from the driving side. */
export function laneSide(group: LaneGroup, lane: Lane, drivingSide: DrivingSide): 'left' | 'right' {
  const outermost = group.lanes[group.lanes.length - 1] as Lane;
  const opposite = drivingSide === 'right' ? 'left' : 'right';
  return lane.id === outermost.id ? drivingSide : opposite;
}
