import { pointInPolygon, projectOnPolyline, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import { maneuvers } from '../route/planner';
import { RULE_IDS } from '../rules/types';
import type { StopApproach } from '../rules/stopSign';
import type { CrossingFrame } from '../world/crossing';
import type { LaneGroup } from '../world/graph';
import { distanceToStopLine } from '../world/stopLine';
import type { Lane } from '../world/world';

/**
 * A route's maximum score: the reward points it is sure to offer, known
 * before the drive from the planned path (CLAUDE.md, Progression):
 * - each turn (clean turn); entering a roundabout is not one (no indicator
 *   there), leaving it is,
 * - each stop sign on the path (full stop),
 * - each zebra on the path that has a pedestrian (letting them cross),
 * - each hazard beside the path (reacting to it), and each bus at a stop
 *   with hazard lights beside the path (passing it at walking pace),
 * - each merge from an on-ramp's acceleration lane onto the motorway,
 * - low beam when the weather calls for it, and economical driving where the route has a fuel target.
 * The stopped-at-red reward depends on the light when the car arrives, so
 * it is a bonus and not part of the maximum; the percentage is capped at 100.
 */

export interface MaxScoreInput {
  path: readonly LaneGroup[];
  drivingSide: DrivingSide;
  /** Zebra crossings that have at least one pedestrian. */
  zebrasWithPedestrians: readonly CrossingFrame[];
  stopApproaches: readonly StopApproach[];
  /** Hazards (their danger points) and buses standing at stops with hazard lights. */
  hazardPoints?: readonly Vec2[];
  busPositions?: readonly Vec2[];
  /** The weather calls for low beam (judged once, when pulling away). */
  lowBeamRequired?: boolean;
  /** The route has a fuel target (economical-driving reward on arrival). */
  fuelTarget?: boolean;
  /** Warning lamps on the route: each offers stopping at the side and switching the engine off. */
  warningLamps?: number;
  /** Obstacles on the route: each offers the emergency stop and the hazard lights after it. */
  obstacles?: number;
  /** Breakdowns on the route: each offers hazard lights, stopping at the side and the warning triangle. */
  breakdowns?: number;
  /** Tunnel zones (polygons): each one the path enters offers the low-beam reward. */
  tunnels?: readonly (readonly Vec2[])[];
  /** Points of a reward rule, or 0 if the region doesn't enable it. */
  rewardPoints: (ruleId: string) => number;
}

/** The lane ends at the junction just past the stop line: within this distance past it, m. */
const STOP_LINE_TO_LANE_END = 6;

const lanesOf = (path: readonly LaneGroup[]): Lane[] => path.flatMap((g) => g.lanes);

/** A point this close to one of the path's lanes lies on the way, m. */
function besidePath(lanes: readonly Lane[], p: Vec2, within: number): boolean {
  return lanes.some((lane) => {
    const proj = projectOnPolyline(p, lane.points);
    if (!proj || proj.distance > within) return false;
    const first = proj.segment === 0 && proj.t <= 0;
    const last = proj.segment === lane.points.length - 2 && proj.t >= 1;
    return !first && !last;
  });
}

function crossesZebra(lanes: readonly Lane[], zebra: CrossingFrame): boolean {
  return lanes.some((lane) => {
    const proj = projectOnPolyline(zebra.center, lane.points);
    return proj !== null && proj.distance <= zebra.length / 2;
  });
}

function endsAtStopLine(lanes: readonly Lane[], ap: StopApproach): boolean {
  return lanes.some((lane) => {
    const pts = lane.points;
    const last = pts[pts.length - 1] as Vec2;
    const before = pts[pts.length - 2] as Vec2;
    const heading = Math.atan2(last.y - before.y, last.x - before.x);
    const d = distanceToStopLine(ap.stopLine, ap.travelHeading, last, heading);
    return d !== null && d <= 0 && d >= -STOP_LINE_TO_LANE_END;
  });
}

/** Sample spacing along the path when looking for tunnel entries, m. */
const TUNNEL_SAMPLE = 2;

/** How many times the path drives into a tunnel (along each group's lane 1). */
function tunnelEntries(lanes: readonly Lane[], tunnels: readonly (readonly Vec2[])[]): number {
  if (tunnels.length === 0) return 0;
  let entries = 0;
  let inside = -1;
  for (const lane of lanes) {
    const pts = lane.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i] as Vec2;
      const b = pts[i + 1] as Vec2;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / TUNNEL_SAMPLE));
      for (let k = 0; k < n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        const here = tunnels.findIndex((t) => pointInPolygon(p, t));
        if (here !== -1 && here !== inside) entries += 1;
        inside = here;
      }
    }
  }
  return entries;
}

export function routeMaxScore(input: MaxScoreInput): number {
  const { path, rewardPoints } = input;
  const lanes = lanesOf(path);
  const turns = maneuvers(path, input.drivingSide).filter((m) => m.turn !== 'straight' && m.roundabout !== 'enter').length;
  const zebras = input.zebrasWithPedestrians.filter((z) => crossesZebra(lanes, z)).length;
  // The finish lies on the last group: a stop line at its end is never reached.
  const stopLanes = lanesOf(path.slice(0, -1));
  const stops = input.stopApproaches.filter((ap) => endsAtStopLine(stopLanes, ap)).length;
  const hazards = (input.hazardPoints ?? []).filter((p) => besidePath(lanes, p, 6)).length;
  const buses = (input.busPositions ?? []).filter((p) => besidePath(lanes, p, 8)).length;
  // A merge counts where the path arrives in the group on the lane that ends (from an on-ramp).
  const moves = maneuvers(path, input.drivingSide);
  const merges = moves.filter((m) => {
    if (m.seam !== 'merge' || m.index === 0) return false;
    const into = [...(path[m.index - 1] as LaneGroup).leadsInto.values()];
    return into.some((l) => (path[m.index] as LaneGroup).lanes.includes(l) && !(m.lanes ?? []).includes(l));
  }).length;
  return (
    turns * rewardPoints(RULE_IDS.turnClean) +
    zebras * rewardPoints(RULE_IDS.zebraYield) +
    stops * rewardPoints(RULE_IDS.stopSignCorrect) +
    hazards * rewardPoints(RULE_IDS.hazardReacted) +
    buses * rewardPoints(RULE_IDS.busPassedCarefully) +
    merges * rewardPoints(RULE_IDS.motorwayMerged) +
    (input.lowBeamRequired ? rewardPoints(RULE_IDS.lowBeamOn) : 0) +
    (input.fuelTarget ? rewardPoints(RULE_IDS.ecoEconomical) : 0) +
    (input.warningLamps ?? 0) * (rewardPoints(RULE_IDS.warningStopped) + rewardPoints(RULE_IDS.warningEngineOff)) +
    (input.obstacles ?? 0) * (rewardPoints(RULE_IDS.emergencyStopped) + rewardPoints(RULE_IDS.emergencyHazardLights)) +
    (input.breakdowns ?? 0) *
      (rewardPoints(RULE_IDS.breakdownHazardLights) + rewardPoints(RULE_IDS.breakdownStoppedAtSide) + rewardPoints(RULE_IDS.breakdownTriangle)) +
    tunnelEntries(path.map((g) => g.lanes[0] as Lane), input.tunnels ?? []) * rewardPoints(RULE_IDS.tunnelLowBeam)
  );
}
