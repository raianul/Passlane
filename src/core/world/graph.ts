import { dist, headingOf, pointInPolygon, polylineLength, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import { angleDiff } from '../math';
import { isCarLane, type Junction, type Lane, type World } from './world';

/**
 * Road network for routing. Lanes that belong to the same road, run the same
 * way and connect the same two junctions form one LaneGroup (one "road
 * direction" with one or more lanes side by side). Groups connect at
 * junctions; U-turns back onto the same road are not connections.
 *
 * Groups also connect without a junction where lanes meet end to start (a
 * seam): a motorway carriageway that gains an acceleration lane, or loses a
 * deceleration lane to an exit ramp. There, each lane leads into the lane
 * that starts where it ends; a lane that leads nowhere ends (the end of an
 * acceleration lane: merge before it).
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
  /**
   * Seams: for each group this one runs into without a junction, the lanes
   * of this group that lead into it. Empty for groups that end at a junction.
   */
  seams: ReadonlyMap<string, readonly Lane[]>;
  /** At seams: the lane each of this group's lanes leads into, by lane ID. */
  leadsInto: ReadonlyMap<string, Lane>;
  /** On a roundabout's circular carriageway (between two of its arm junctions): the roundabout's ID, else null. */
  ring: string | null;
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
/** Lanes meet at a seam when one starts within this distance of where the other ends, m... */
const SEAM_GAP = 1;
/** ...running the same way (within this angle), rad. */
const SEAM_ANGLE = Math.PI / 6;

function junctionNear(junctions: readonly Junction[], p: Vec2, dirX: number, dirY: number): Junction | null {
  const probe = { x: p.x + dirX * JUNCTION_REACH, y: p.y + dirY * JUNCTION_REACH };
  return junctions.find((j) => pointInPolygon(probe, j.polygon)) ?? null;
}

export function buildRoadGraph(world: World): RoadGraph {
  const groups: LaneGroup[] = [];
  const byKey = new Map<string, LaneGroup[]>();
  // Cars are routed on car lanes only; bike lanes beside them are not lanes to choose.
  const carLanes = world.lanes.filter(isCarLane);
  for (const lane of carLanes) {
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
    // Between two seams both ends are null: the road's two directions share the key, so also match the direction.
    const same = byKey.get(key) ?? [];
    const group = same.find((g) => Math.abs(angleDiff(g.startHeading, startHeading)) < Math.PI / 2);
    if (group) {
      group.lanes.push(lane);
    } else {
      const g: LaneGroup = {
        id: same.length === 0 ? key : `${key}|${same.length + 1}`,
        roadId: lane.roadId,
        lanes: [lane],
        from,
        to,
        length: polylineLength(pts),
        startHeading,
        endHeading,
        seams: new Map(),
        leadsInto: new Map(),
        ring: null,
      };
      byKey.set(key, [...same, g]);
      groups.push(g);
    }
  }

  const roundaboutOf = new Map(world.junctions.map((j) => [j.id, j.roundaboutId]));
  const groupOfLane = new Map<string, LaneGroup>();
  for (const g of groups) {
    const ringAt = g.from === null ? null : (roundaboutOf.get(g.from) ?? null);
    g.ring = ringAt !== null && g.to !== null && roundaboutOf.get(g.to) === ringAt ? ringAt : null;
    g.lanes.sort((a, b) => a.index - b.index);
    const lane1 = g.lanes[0] as Lane;
    g.length = polylineLength(lane1.points);
    for (const lane of g.lanes) groupOfLane.set(lane.id, g);
  }

  // Seams: a lane that ends outside any junction leads into the lane that starts where it ends.
  for (const g of groups) {
    if (g.to !== null) continue;
    const seams = g.seams as Map<string, Lane[]>;
    for (const lane of g.lanes) {
      const end = lane.points[lane.points.length - 1] as Vec2;
      const endHeading = headingOf(lane.points[lane.points.length - 2] as Vec2, end);
      const next = carLanes.find(
        (m) =>
          m.id !== lane.id &&
          dist(m.points[0] as Vec2, end) <= SEAM_GAP &&
          Math.abs(angleDiff(endHeading, headingOf(m.points[0] as Vec2, m.points[1] as Vec2))) < SEAM_ANGLE,
      );
      const h = next ? groupOfLane.get(next.id) : undefined;
      if (!next || !h || h === g) continue;
      seams.set(h.id, [...(seams.get(h.id) ?? []), lane]);
      (g.leadsInto as Map<string, Lane>).set(lane.id, next);
    }
  }

  const next = new Map<string, LaneGroup[]>();
  for (const g of groups) {
    const viaJunction = g.to === null ? [] : groups.filter((h) => h.from === g.to && h.roadId !== g.roadId);
    next.set(g.id, [...viaJunction, ...groups.filter((h) => g.seams.has(h.id))]);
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
