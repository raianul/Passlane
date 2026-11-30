import { projectOnPolyline, type Vec2 } from '../geometry';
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
 * - each turn (clean turn),
 * - each stop sign on the path (full stop),
 * - each zebra on the path that has a pedestrian (letting them cross).
 * The stopped-at-red reward depends on the light when the car arrives, so
 * it is a bonus and not part of the maximum; the percentage is capped at 100.
 */

export interface MaxScoreInput {
  path: readonly LaneGroup[];
  drivingSide: DrivingSide;
  /** Zebra crossings that have at least one pedestrian. */
  zebrasWithPedestrians: readonly CrossingFrame[];
  stopApproaches: readonly StopApproach[];
  /** Points of a reward rule, or 0 if the region doesn't enable it. */
  rewardPoints: (ruleId: string) => number;
}

/** The lane ends at the junction just past the stop line: within this distance past it, m. */
const STOP_LINE_TO_LANE_END = 6;

const lanesOf = (path: readonly LaneGroup[]): Lane[] => path.flatMap((g) => g.lanes);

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

export function routeMaxScore(input: MaxScoreInput): number {
  const { path, rewardPoints } = input;
  const lanes = lanesOf(path);
  const turns = maneuvers(path, input.drivingSide).filter((m) => m.turn !== 'straight').length;
  const zebras = input.zebrasWithPedestrians.filter((z) => crossesZebra(lanes, z)).length;
  const stops = input.stopApproaches.filter((ap) => endsAtStopLine(lanes, ap)).length;
  return (
    turns * rewardPoints(RULE_IDS.turnClean) +
    zebras * rewardPoints(RULE_IDS.zebraYield) +
    stops * rewardPoints(RULE_IDS.stopSignCorrect)
  );
}
