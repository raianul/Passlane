import { dist, pointInPolygon, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { Junction, JunctionPriority, Lane, Sign } from '../world/world';
import { mustYield, type JunctionMove, type PriorityRules, type YieldReason } from './priority';
import { RULE_IDS, type RuleHit } from './types';

/**
 * The player's priority at junctions (who goes first: see priority.ts).
 * A road user who must give way may only drive on when they will neither
 * endanger nor substantially hinder the one with priority (StVO §8 Abs. 2).
 *
 * Game check, with a time gap per rule (`gapSeconds`):
 * - on entering a junction: anyone the car must give way to by sign or by
 *   the priority side (give way to the right) who is in the junction, or
 *   due there within the gap, has been cut off;
 * - turning: once the car is clearly swinging round (turned `SWING` from its
 *   entry direction), oncoming traffic (when turning across it) and cyclists
 *   going straight on beside the car, in the junction or due within the gap,
 *   have been cut off.
 * One fault per junction pass and reason.
 *
 * TODO(rules): the gaps are game settings; confirm with a driving
 * instructor. Simplification: every such road user counts, even one whose
 * path the car would not cross.
 */

export interface GiveWayParams {
  /** Gap per reason, s. */
  signGapSeconds: number;
  sideGapSeconds: number;
  oncomingGapSeconds: number;
  bikeGapSeconds: number;
}

/** A lane that ends at a junction: the way traffic arrives there. */
export interface Approach {
  laneId: string;
  junctionId: string;
  /** Direction of the lane at its end, rad. */
  heading: number;
  /** A give-way or stop sign applies. */
  signed: boolean;
}

/** A give-way or stop sign this close to a lane's end applies to it, m. */
const SIGN_REACH = 10;
/** ...if it faces the lane's traffic within this angle, rad. */
const FACING_TOLERANCE = Math.PI / 4;
/** How far past a lane's end its junction is looked for, m. */
const JUNCTION_REACH = 1.5;
/** Turned this far from the entry direction, the car is swinging across, rad. */
const SWING = (25 * Math.PI) / 180;
/** Moving at all, m/s. */
const MIN_SPEED = 0.5;

/** Every lane that ends at a junction, with its direction and whether a give-way or stop sign applies. */
export function junctionApproaches(lanes: readonly Lane[], signs: readonly Sign[], junctions: readonly Junction[]): Approach[] {
  const yieldSigns = signs.filter((s) => s.type === 'give-way' || s.type === 'stop');
  const out: Approach[] = [];
  for (const lane of lanes) {
    const last = lane.points[lane.points.length - 1] as Vec2;
    const before = lane.points[lane.points.length - 2] as Vec2;
    const heading = Math.atan2(last.y - before.y, last.x - before.x);
    const probe = { x: last.x + Math.cos(heading) * JUNCTION_REACH, y: last.y + Math.sin(heading) * JUNCTION_REACH };
    const junction = junctions.find((j) => pointInPolygon(probe, j.polygon));
    if (!junction) continue;
    const signed = yieldSigns.some(
      (s) => dist(s.position, last) <= SIGN_REACH && Math.abs(angleDiff(s.facing + Math.PI, heading)) < FACING_TOLERANCE,
    );
    out.push({ laneId: lane.id, junctionId: junction.id, heading, signed });
  }
  return out;
}

/** Another road user at a junction, as the check sees it. */
export interface OtherAtJunction {
  move: JunctionMove;
  /** Seconds until it enters the junction: 0 when inside, null when it isn't heading there (or has left). */
  secondsToJunction: number | null;
  /** Standing still (waiting at the junction). */
  standing?: boolean;
  /** How long it has waited to give way there, s, and a fixed order to break ties (AI traffic only). */
  waited?: number;
  rank?: number;
}

interface Pass {
  junctionId: string;
  priority: JunctionPriority;
  move: JunctionMove;
  /** The turn across oncoming traffic has been judged. */
  swungAcross: boolean;
}

export interface GiveWayState {
  pass: Pass | null;
  /** Last lane the car was in outside a junction. */
  lastLaneId: string | null;
}

export const INITIAL_GIVE_WAY_STATE: GiveWayState = { pass: null, lastLaneId: null };

const RULE_FOR: Record<YieldReason, string> = {
  sign: RULE_IDS.giveWayFailed,
  side: RULE_IDS.giveWayRightFailed,
  oncoming: RULE_IDS.turnOncomingFailed,
  bike: RULE_IDS.turnCyclistFailed,
};

export function checkGiveWay(
  state: GiveWayState,
  car: { x: number; y: number; heading: number; speed: number },
  laneId: string | null,
  junction: Pick<Junction, 'id' | 'priority'> | null,
  approaches: readonly Approach[],
  trafficAt: (junctionId: string) => readonly OtherAtJunction[],
  params: GiveWayParams,
  rules: PriorityRules,
): { state: GiveWayState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: car.x, y: car.y };
  const gap: Record<YieldReason, number> = {
    sign: params.signGapSeconds,
    side: params.sideGapSeconds,
    oncoming: params.oncomingGapSeconds,
    bike: params.bikeGapSeconds,
  };
  const cutOff = (move: JunctionMove, priority: JunctionPriority, others: readonly OtherAtJunction[], reasons: readonly YieldReason[]) => {
    for (const o of others) {
      if (o.secondsToJunction === null) continue;
      const reason = mustYield(move, o.move, priority, rules);
      if (reason && reasons.includes(reason) && o.secondsToJunction < gap[reason]) return reason;
    }
    return null;
  };

  let pass = state.pass;
  if (junction === null) {
    pass = null;
  } else if (pass === null || pass.junctionId !== junction.id) {
    // Entering: judged as going straight on (the turn isn't known yet).
    const approach = approaches.find((a) => a.laneId === state.lastLaneId && a.junctionId === junction.id);
    const move: JunctionMove = { entryHeading: approach?.heading ?? car.heading, turn: null, signed: approach?.signed ?? false };
    pass = { junctionId: junction.id, priority: junction.priority, move, swungAcross: false };
    const reason = cutOff(move, junction.priority, trafficAt(junction.id), ['sign', 'side']);
    if (reason) hits.push({ ruleId: RULE_FOR[reason], position });
  }

  if (pass && !pass.swungAcross && car.speed > MIN_SPEED) {
    // Turning: across oncoming traffic, and (either way) across cyclists going straight on beside the car.
    const turned = angleDiff(pass.move.entryHeading, car.heading);
    if (Math.abs(turned) > SWING) {
      const move: JunctionMove = { ...pass.move, turn: turned < 0 ? 'left' : 'right' };
      pass = { ...pass, move, swungAcross: true };
      const reason = cutOff(move, pass.priority, trafficAt(pass.junctionId), ['oncoming', 'bike']);
      if (reason) hits.push({ ruleId: RULE_FOR[reason], position });
    }
  }

  return { state: { pass, lastLaneId: junction === null && laneId !== null ? laneId : state.lastLaneId }, hits };
}
