import type { Vec2 } from '../geometry';
import { distanceToStopLine } from '../world/stopLine';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Stop sign (StVO Anlage 2, Zeichen 206 "Halt. Vorfahrt gewähren": stop and
 * give way; with a stop line, Zeichen 294, stop there). The car must stand
 * still with its front between `stopZoneMeters` before the line and
 * `passMeters` past it. The stop is judged when the front gets `passMeters`
 * past the line: a full stop earns the reward, no stop is a fault.
 * Giving way after the stop needs cross traffic, which comes later.
 */

export interface StopSignParams {
  stopZoneMeters: number;
  passMeters: number;
}

export interface StopSignRules {
  noStop: boolean;
  correctStop: boolean;
}

export interface StopApproach {
  signId: string;
  stopLine: readonly Vec2[];
  /** Direction of the traffic the sign applies to, rad. */
  travelHeading: number;
}

interface StopCheck {
  prevDistance: number | null;
  stopped: boolean;
}

export interface StopSignState {
  approaches: ReadonlyMap<string, StopCheck>;
}

export const INITIAL_STOP_SIGN_STATE: StopSignState = { approaches: new Map() };

export function checkStopSigns(
  state: StopSignState,
  approaches: readonly StopApproach[],
  car: { heading: number; stopped: boolean; front: Vec2 },
  params: StopSignParams,
  rules: StopSignRules,
): { state: StopSignState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const next = new Map<string, StopCheck>();
  for (const ap of approaches) {
    const prev = state.approaches.get(ap.signId) ?? { prevDistance: null, stopped: false };
    const d = distanceToStopLine(ap.stopLine, ap.travelHeading, car.front, car.heading);
    // Leaving the approach (turned away, or beside the line) forgets an earlier stop.
    let stopped = d === null ? false : prev.stopped;
    if (d !== null && car.stopped && d <= params.stopZoneMeters && d > -params.passMeters) stopped = true;

    if (prev.prevDistance !== null && prev.prevDistance > -params.passMeters && d !== null && d <= -params.passMeters) {
      if (stopped) {
        if (rules.correctStop) hits.push({ ruleId: RULE_IDS.stopSignCorrect, position: car.front });
      } else if (rules.noStop) {
        hits.push({ ruleId: RULE_IDS.stopSignNoStop, position: car.front });
      }
      stopped = false;
    }
    next.set(ap.signId, { prevDistance: d, stopped });
  }
  return { state: { approaches: next }, hits };
}
