import { headingOf, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import type { IndicatorState } from '../sim/indicator';
import { roundaboutMove, type RoundaboutMove } from '../route/planner';
import { classifyTurn, requiredLanes, type RoadGraph, type Turn } from '../world/graph';
import type { LaneMatch } from '../world/queries';
import type { Junction } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Turns at junctions (StVO §9 Abs. 1): announce in good time with the
 * indicator, and turn from the correct lane.
 *
 * A pass starts when the car's center enters a junction area. It ends once
 * the car has left it and settled in a lane (or after `settleSeconds`
 * without one). The turn is the change from the entry lane's direction to
 * the exit direction. The indicator is judged as it was on entering, and
 * the lane is the one the car was in just before the junction.
 *
 * Roundabouts (StVO §9a Abs. 1): entering one, the indicator must not be
 * used (a fault if it is on as the car enters the arm junction). Leaving it
 * is a turn like any other (§9 Abs. 1: indicate in good time). Passing an
 * arm while staying on the circle is straight on, however the circle bends.
 */

export type IndicatorJudgement = 'ok' | 'late' | 'none';

export interface JunctionPass {
  junctionId: string;
  entryLaneId: string | null;
  exitLaneId: string | null;
  turn: Turn;
  indicator: IndicatorJudgement;
  /** Whether the entry lane was right for this turn; null when there was no choice. */
  laneOk: boolean | null;
  /** At a roundabout's arm junction: onto the circle, past the arm, or off it; else null. */
  roundabout: RoundaboutMove | null;
}

export interface JunctionTurnParams {
  minLeadSeconds: number;
  settleSeconds: number;
}

export interface JunctionTurnRules {
  noIndicator: boolean;
  late: boolean;
  wrongLane: boolean;
  /** Indicator used on entering a roundabout. */
  roundaboutEntryIndicator: boolean;
}

interface Entry {
  junctionId: string;
  /** The junction is an arm of a roundabout. */
  roundabout: boolean;
  entryLaneId: string | null;
  entryHeading: number;
  entryTime: number;
  position: Vec2;
  indicator: IndicatorState;
}

export interface JunctionTurnState {
  /** Last lane the car was in outside any junction. */
  lastLaneId: string | null;
  inside: Entry | null;
  /** Left the junction, waiting to settle in a lane. */
  leaving: (Entry & { exitTime: number }) | null;
}

export const INITIAL_JUNCTION_TURN_STATE: JunctionTurnState = { lastLaneId: null, inside: null, leaving: null };

export interface JunctionTurnContext {
  graph: RoadGraph;
  drivingSide: DrivingSide;
  params: JunctionTurnParams;
  rules: JunctionTurnRules;
}

export interface CarPose {
  x: number;
  y: number;
  heading: number;
}

export function checkJunctionTurns(
  state: JunctionTurnState,
  car: CarPose,
  lane: LaneMatch | null,
  junction: Junction | null,
  indicator: IndicatorState,
  time: number,
  ctx: JunctionTurnContext,
): { state: JunctionTurnState; pass: JunctionPass | null; hits: RuleHit[] } {
  let { lastLaneId, inside, leaving } = state;
  let pass: JunctionPass | null = null;
  const hits: RuleHit[] = [];

  if (junction && !inside) {
    if (leaving) {
      // Back into a junction before settling: finish the previous pass first.
      ({ pass } = finish(leaving, null, car.heading, ctx, hits));
      leaving = null;
    }
    // Direction of the entry lane where it meets the junction; the car's own heading if it came from off-road.
    const pts = lastLaneId ? ctx.graph.groupOfLane.get(lastLaneId)?.lanes.find((l) => l.id === lastLaneId)?.points : undefined;
    const entryHeading =
      pts && pts.length >= 2 ? headingOf(pts[pts.length - 2] as Vec2, pts[pts.length - 1] as Vec2) : car.heading;
    inside = { junctionId: junction.id, roundabout: junction.roundaboutId !== null, entryLaneId: lastLaneId, entryHeading, entryTime: time, position: { x: car.x, y: car.y }, indicator };
  } else if (!junction && inside) {
    leaving = { ...inside, exitTime: time };
    inside = null;
  }

  if (!junction && lane) lastLaneId = lane.lane.id;

  if (leaving && !pass) {
    if (lane) {
      ({ pass } = finish(leaving, lane.lane.id, lane.heading, ctx, hits));
      leaving = null;
    } else if (time - leaving.exitTime > ctx.params.settleSeconds) {
      ({ pass } = finish(leaving, null, car.heading, ctx, hits));
      leaving = null;
    }
  }

  return { state: { lastLaneId, inside, leaving }, pass, hits };
}

function finish(
  entry: Entry,
  exitLaneId: string | null,
  exitHeading: number,
  ctx: JunctionTurnContext,
  hits: RuleHit[],
): { pass: JunctionPass } {
  const group = entry.entryLaneId ? ctx.graph.groupOfLane.get(entry.entryLaneId) : undefined;
  const exitGroup = exitLaneId ? ctx.graph.groupOfLane.get(exitLaneId) : undefined;
  let roundabout: RoundaboutMove | null = null;
  if (entry.roundabout && group) {
    // Without a lane to settle in, leaving the circle is a turn towards the driving side.
    const exitTurn = classifyTurn(entry.entryHeading, exitHeading);
    roundabout = exitGroup ? roundaboutMove(group, exitGroup) : group.ring !== null ? (exitTurn === ctx.drivingSide ? 'exit' : 'pass') : 'enter';
  }
  const turn = roundabout === 'pass' ? 'straight' : classifyTurn(entry.entryHeading, exitHeading);

  if (roundabout === 'enter') {
    if (entry.indicator.side !== null && ctx.rules.roundaboutEntryIndicator) {
      hits.push({ ruleId: RULE_IDS.roundaboutEntryIndicator, position: entry.position });
    }
    return {
      pass: { junctionId: entry.junctionId, entryLaneId: entry.entryLaneId, exitLaneId, turn, indicator: entry.indicator.side === null ? 'ok' : 'none', laneOk: null, roundabout },
    };
  }

  let indicator: IndicatorJudgement = 'ok';
  if (turn !== 'straight') {
    if (entry.indicator.side !== turn) indicator = 'none';
    else if (entry.entryTime - entry.indicator.since < ctx.params.minLeadSeconds) indicator = 'late';
  }

  let laneOk: boolean | null = null;
  if (group) {
    const required = requiredLanes(group, turn, ctx.drivingSide);
    if (required) laneOk = required.some((l) => l.id === entry.entryLaneId);
  }

  if (indicator === 'none' && ctx.rules.noIndicator) hits.push({ ruleId: RULE_IDS.turnNoIndicator, position: entry.position });
  if (indicator === 'late' && ctx.rules.late) hits.push({ ruleId: RULE_IDS.turnLate, position: entry.position });
  if (laneOk === false && ctx.rules.wrongLane) hits.push({ ruleId: RULE_IDS.turnWrongLane, position: entry.position });

  return {
    pass: { junctionId: entry.junctionId, entryLaneId: entry.entryLaneId, exitLaneId, turn, indicator, laneOk, roundabout },
  };
}
