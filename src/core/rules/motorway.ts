import { pointInPolygon, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { LaneGroup, RoadGraph } from '../world/graph';
import type { Lane, Zone } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Rules for carriageways with several lanes one way (the motorway):
 *
 * - Merging (StVO §18 Abs. 3: on motorways, traffic on the through
 *   carriageway has priority over traffic entering it). Moving from an
 *   acceleration lane into a through lane is judged as the car's centre
 *   arrives in it: a vehicle in that lane alongside, or behind and closer
 *   than `mergeGapSeconds` at its speed, has been cut off (a fault); else
 *   the merge earns a reward.
 * - Overtaking on the right (StVO §5 Abs. 1: overtake on the left). Outside
 *   built-up areas, passing a moving vehicle that is in a lane nearer the
 *   centre of the carriageway (a lower lane index) is a fault. Not when the
 *   car is on an acceleration or deceleration lane (§7a Abs. 1 and 3), nor
 *   past a slow queue: the other at most `queueSpeed` and the car at most
 *   `queueMargin` faster (§7 Abs. 2a). Inside built-up areas lanes may be
 *   chosen freely (§7 Abs. 3), so passing on the right there is not judged.
 * - Keep right (StVO §2 Abs. 2, §7 Abs. 1: drive as far to the driving side
 *   as possible). Outside built-up areas, driving in a through lane other
 *   than the outermost one for more than `keepRightSeconds` while nobody is
 *   ahead in the lanes further out within `keepRightClearAhead` (nobody to
 *   overtake) is one fault per time.
 *
 * Lanes are compared by index (1 = next to the centre), so this holds for
 * either driving side.
 *
 * TODO(rules): mergeGapSeconds, keepRightSeconds and keepRightClearAhead
 * are game settings, not StVO numbers. Dense traffic (§7 Abs. 1, where lanes
 * may be kept) and stopping on the motorway (§18 Abs. 8) are not judged.
 */

export interface MotorwayParams {
  /** A vehicle behind in the lane merged into must be at least this many seconds away at its speed, s. */
  mergeGapSeconds: number;
  /** Passing on the right is allowed past a queue this slow, m/s... */
  queueSpeed: number;
  /** ...when the car is at most this much faster, m/s. */
  queueMargin: number;
  /** A vehicle slower than this is standing, not overtaken, m/s. */
  minSpeed: number;
  /** Keeping off the outer lane this long while it is free is the fault, s. */
  keepRightSeconds: number;
  /** The outer lanes count as free when nobody is ahead in them within this distance, m. */
  keepRightClearAhead: number;
}

export interface MotorwayRules {
  merge: boolean;
  overtakeRight: boolean;
  keepRight: boolean;
}

/** The lanes of a carriageway that are not through lanes. */
export interface AuxiliaryLanes {
  /** Acceleration lanes: they end while the lanes beside them go on. */
  acceleration: ReadonlySet<string>;
  /** Deceleration lanes: they lead off (to an exit) where the lanes beside them go on. */
  deceleration: ReadonlySet<string>;
}

/** Finds acceleration and deceleration lanes from the seams of the road graph. */
export function auxiliaryLanes(graph: RoadGraph): AuxiliaryLanes {
  const acceleration = new Set<string>();
  const deceleration = new Set<string>();
  for (const g of graph.groups) {
    if (g.seams.size === 0) continue;
    const leading = new Set([...g.seams.values()].flat().map((l) => l.id));
    for (const lane of g.lanes) if (!leading.has(lane.id)) acceleration.add(lane.id);
    if (g.seams.size < 2) continue;
    for (const lanes of g.seams.values()) {
      const outermost = g.lanes[g.lanes.length - 1] as Lane;
      if (lanes.length < g.lanes.length && lanes.includes(outermost)) for (const l of lanes) deceleration.add(l.id);
    }
  }
  return { acceleration, deceleration };
}

export interface MotorwayVehicle {
  id: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  /** Body length, m. */
  length: number;
  /** The lane it is in, or null. */
  laneId: string | null;
}

export interface MotorwayCar {
  x: number;
  y: number;
  heading: number;
  speed: number;
  length: number;
}

export interface MotorwayState {
  /** The lane the car was in last step (outside junctions), or null. */
  laneId: string | null;
  /** Vehicles in a lane nearer the centre that were ahead of the car last step. */
  aheadInner: readonly string[];
  /** Since when the car has kept off the free outer lane, or null; and whether that was reported. */
  keptLeftSince: number | null;
  keptLeftReported: boolean;
}

export const INITIAL_MOTORWAY_STATE: MotorwayState = { laneId: null, aheadInner: [], keptLeftSince: null, keptLeftReported: false };

export interface MotorwayContext {
  graph: RoadGraph;
  aux: AuxiliaryLanes;
  zones: readonly Zone[];
  params: MotorwayParams;
  rules: MotorwayRules;
}

/** Only vehicles this close sideways are being passed, m. */
const MAX_LATERAL = 9;
/** Same way: headings within this angle, rad. */
const SAME_WAY = Math.PI / 4;

const isThrough = (aux: AuxiliaryLanes, id: string): boolean => !aux.acceleration.has(id) && !aux.deceleration.has(id);

function builtUp(zones: readonly Zone[], p: Vec2): boolean {
  return zones.some((z) => z.type === 'built-up' && pointInPolygon(p, z.polygon));
}

/** Along (ahead positive) and sideways distance of `o` from the car. */
function relative(car: MotorwayCar, o: Vec2): { along: number; lateral: number } {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const dx = o.x - car.x;
  const dy = o.y - car.y;
  return { along: dx * fx + dy * fy, lateral: Math.abs(-dx * fy + dy * fx) };
}

export function checkMotorway(
  state: MotorwayState,
  car: MotorwayCar,
  laneId: string | null,
  others: readonly MotorwayVehicle[],
  time: number,
  ctx: MotorwayContext,
): { state: MotorwayState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: car.x, y: car.y };
  const { graph, aux, params, rules } = ctx;
  const group: LaneGroup | undefined = laneId ? graph.groupOfLane.get(laneId) : undefined;
  const lane = group?.lanes.find((l) => l.id === laneId);
  const sameWay = others.filter((o) => Math.abs(angleDiff(car.heading, o.heading)) < SAME_WAY);

  // Merging: from an acceleration lane into a through lane of the same carriageway.
  if (rules.merge && laneId && state.laneId && state.laneId !== laneId && aux.acceleration.has(state.laneId) && isThrough(aux, laneId)) {
    const cutOff = sameWay.some((o) => {
      if (o.laneId !== laneId || o.speed < params.minSpeed) return false;
      const { along } = relative(car, o);
      const reach = (car.length + o.length) / 2;
      if (Math.abs(along) <= reach) return true;
      if (along > 0) return false;
      return -along - reach < params.mergeGapSeconds * o.speed;
    });
    hits.push({ ruleId: cutOff ? RULE_IDS.motorwayMergeFailed : RULE_IDS.motorwayMerged, position });
  }

  const outside = !builtUp(ctx.zones, car);

  // Overtaking on the right.
  const aheadInner: string[] = [];
  if (group && lane) {
    for (const o of sameWay) {
      const other = o.laneId ? group.lanes.find((l) => l.id === o.laneId) : undefined;
      if (!other || other.index >= lane.index) continue;
      const { along, lateral } = relative(car, o);
      if (lateral > MAX_LATERAL) continue;
      if (along > 0) {
        aheadInner.push(o.id);
        continue;
      }
      if (!state.aheadInner.includes(o.id) || o.speed < params.minSpeed) continue;
      const queue = o.speed <= params.queueSpeed && car.speed - o.speed <= params.queueMargin;
      if (rules.overtakeRight && outside && isThrough(aux, lane.id) && !queue) {
        hits.push({ ruleId: RULE_IDS.overtakeRight, position });
      }
    }
  }

  // Keep right: in a through lane with a free through lane further out.
  let keptLeftSince: number | null = null;
  let keptLeftReported = false;
  if (rules.keepRight && outside && group && lane && isThrough(aux, lane.id) && car.speed >= params.minSpeed) {
    const outer = group.lanes.filter((l) => l.index > lane.index && isThrough(aux, l.id)).map((l) => l.id);
    const someoneToPass = sameWay.some((o) => {
      if (!o.laneId || !outer.includes(o.laneId)) return false;
      const { along } = relative(car, o);
      return along > -o.length && along < params.keepRightClearAhead;
    });
    if (outer.length > 0 && !someoneToPass) {
      keptLeftSince = state.keptLeftSince ?? time;
      keptLeftReported = state.keptLeftReported;
      if (!keptLeftReported && time - keptLeftSince >= params.keepRightSeconds) {
        hits.push({ ruleId: RULE_IDS.keepRight, position });
        keptLeftReported = true;
      }
    }
  }

  return { state: { laneId: laneId ?? state.laneId, aheadInner, keptLeftSince, keptLeftReported }, hits };
}
