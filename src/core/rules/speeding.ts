import type { Vec2 } from '../geometry';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Speeding (StVO §3 Abs. 3 default limits; Zeichen 274, 274.1, 325.1).
 * An episode starts once the car has been more than `minorOver` over the
 * limit for `minSeconds`, and ends when it is back at or under the limit.
 * Each episode is reported once at minor level and, if it gets worse than
 * `seriousOver`, once more at serious level. `ids` names the rules the hits
 * go to (the fog limit has its own, StVO §3 Abs. 1).
 */

export interface SpeedingIds {
  minor: string;
  serious: string;
}

const LIMIT_IDS: SpeedingIds = { minor: RULE_IDS.speedOverMinor, serious: RULE_IDS.speedOverSerious };

export interface SpeedingParams {
  /** How far over the limit counts, m/s. */
  minorOver: number;
  seriousOver: number;
  /** How long the car must be over before it counts, s. */
  minSeconds: number;
}

export interface SpeedingRules {
  minor: boolean;
  serious: boolean;
}

export interface SpeedingState {
  /** Sim time the car went over the minor margin, or null. */
  overSince: number | null;
  /** Inside an episode (until the car is back under the limit). */
  reportedMinor: boolean;
  reportedSerious: boolean;
}

export const INITIAL_SPEEDING_STATE: SpeedingState = { overSince: null, reportedMinor: false, reportedSerious: false };

export function checkSpeeding(
  state: SpeedingState,
  speed: number,
  limit: number,
  position: Vec2,
  time: number,
  params: SpeedingParams,
  rules: SpeedingRules,
  ids: SpeedingIds = LIMIT_IDS,
): { state: SpeedingState; hits: RuleHit[] } {
  const v = Math.abs(speed);
  if (v <= limit) return { state: INITIAL_SPEEDING_STATE, hits: [] };

  const hits: RuleHit[] = [];
  let { overSince, reportedMinor, reportedSerious } = state;
  if (v > limit + params.minorOver) {
    overSince ??= time;
  } else if (!reportedMinor) {
    // Back inside the margin before it counted: start timing afresh next time.
    overSince = null;
  }
  const counted = overSince !== null && time - overSince >= params.minSeconds;
  if (counted && !reportedMinor) {
    reportedMinor = true;
    if (rules.minor) hits.push({ ruleId: ids.minor, position });
  }
  if (counted && v > limit + params.seriousOver && !reportedSerious) {
    reportedSerious = true;
    if (rules.serious) hits.push({ ruleId: ids.serious, position });
  }
  return { state: { overSince, reportedMinor, reportedSerious }, hits };
}
