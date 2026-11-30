import { projectOnPolyline, type Vec2 } from '../geometry';
import type { IndicatorSide, IndicatorState } from '../sim/indicator';
import type { Marking } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Lane changes over dashed lines (StVO §7 Abs. 5, §5 Abs. 4a): every lane
 * change must be announced in good time with the indicator.
 *
 * A crossing starts when the car first touches a dashed line and is complete
 * when the contact ends with the car's center on the other side. The
 * indicator is judged at the START of the crossing:
 * - on towards the line for at least `minLeadSeconds`: fine
 * - on, but for less time: late
 * - off or the wrong way: no indicator (late if switched on during the crossing)
 * Staying on a line longer than `maxStraddleSeconds` is straddling, once per contact.
 * Touching a line and coming back is not a lane change.
 */

export interface LaneChangeParams {
  minLeadSeconds: number;
  maxStraddleSeconds: number;
}

/** Which lane-change rules the region enables. */
export interface LaneChangeRules {
  noIndicator: boolean;
  late: boolean;
  straddling: boolean;
}

type Judgement = 'ok' | 'late' | 'none';

interface Crossing {
  /** Side of the line the car's center started on (+1 / -1 relative to the line's direction). */
  startSide: number;
  /** Whether the line was to the car's left or right when contact began. */
  direction: IndicatorSide;
  startTime: number;
  judgement: Judgement;
  position: Vec2;
  straddleReported: boolean;
}

export interface LaneChangeState {
  /** Dashed markings the car is currently in contact with. */
  active: ReadonlyMap<string, Crossing>;
}

export const INITIAL_LANE_CHANGE_STATE: LaneChangeState = { active: new Map() };

export interface CarPose {
  x: number;
  y: number;
  heading: number;
}

/** +1 or -1: which side of the marking's direction `p` is on (0 if exactly on it). */
function sideOfLine(marking: Marking, p: Vec2): number {
  const proj = projectOnPolyline(p, marking.points);
  if (!proj) return 0;
  const a = marking.points[proj.segment] as Vec2;
  const b = marking.points[proj.segment + 1] as Vec2;
  return Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
}

/** Whether the line is to the car's left or right (y points south, so positive cross is right). */
function lineDirection(marking: Marking, car: CarPose): IndicatorSide {
  const proj = projectOnPolyline(car, marking.points);
  const q = proj ? proj.point : car;
  const cross = Math.cos(car.heading) * (q.y - car.y) - Math.sin(car.heading) * (q.x - car.x);
  return cross > 0 ? 'right' : 'left';
}

function judge(indicator: IndicatorState, direction: IndicatorSide, time: number, params: LaneChangeParams): Judgement {
  if (indicator.side !== direction) return 'none';
  return time - indicator.since >= params.minLeadSeconds ? 'ok' : 'late';
}

export function checkLaneChanges(
  state: LaneChangeState,
  contacts: ReadonlyMap<string, Vec2>,
  markingsById: ReadonlyMap<string, Marking>,
  car: CarPose,
  indicator: IndicatorState,
  time: number,
  params: LaneChangeParams,
  rules: LaneChangeRules,
): { state: LaneChangeState; hits: RuleHit[] } {
  const active = new Map<string, Crossing>();
  const hits: RuleHit[] = [];

  for (const [id, point] of contacts) {
    const marking = markingsById.get(id);
    // The dashed edge of a Schutzstreifen is not between two car lanes: the bike-lane rule judges it.
    if (!marking || marking.type !== 'dashed' || marking.bikeEdge) continue;
    const existing = state.active.get(id);
    if (!existing) {
      const direction = lineDirection(marking, car);
      active.set(id, {
        startSide: sideOfLine(marking, car),
        direction,
        startTime: time,
        judgement: judge(indicator, direction, time, params),
        position: point,
        straddleReported: false,
      });
      continue;
    }
    let crossing = existing;
    if (!crossing.straddleReported && time - crossing.startTime > params.maxStraddleSeconds) {
      if (rules.straddling) hits.push({ ruleId: RULE_IDS.straddling, position: point });
      crossing = { ...crossing, straddleReported: true };
    }
    active.set(id, crossing);
  }

  // Contacts that just ended: was it a complete crossing?
  for (const [id, crossing] of state.active) {
    if (active.has(id)) continue;
    const marking = markingsById.get(id);
    if (!marking) continue;
    const endSide = sideOfLine(marking, car);
    if (crossing.startSide === 0 || endSide === 0 || endSide === crossing.startSide) continue;

    let judgement = crossing.judgement;
    if (judgement === 'none' && indicator.side === crossing.direction) judgement = 'late';
    if (judgement === 'none' && rules.noIndicator) hits.push({ ruleId: RULE_IDS.laneChangeNoIndicator, position: crossing.position });
    if (judgement === 'late' && rules.late) hits.push({ ruleId: RULE_IDS.laneChangeLate, position: crossing.position });
  }

  return { state: { active }, hits };
}
