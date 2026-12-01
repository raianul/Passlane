import type { Vec2 } from '../geometry';
import type { Weather } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Driving in fog, snow or rain (level 4):
 *
 * - Speed (StVO §3 Abs. 1 Satz 3): when fog, snow or rain cut visibility to
 *   under `fogVisibility` (50 m), no faster than `fogMaxSpeed` (50 km/h).
 *   This is a cap on the limit (`speedLimitAt`'s `weatherCap`); the speeding
 *   checker judges it under the `speed.fog-*` rule IDs.
 * - Low beam (StVO §17 Abs. 3 Satz 1): when fog, snow or rain impede
 *   visibility considerably, drive with low beam by day too. Judged when the
 *   car first pulls away (on: reward; off: fault), and once more if it is
 *   switched off while driving.
 *
 * TODO(rules): "erheblich" (considerably) has no number in the StVO;
 * `lowBeamVisibility` is a game setting. The rear fog light (§17 Abs. 3
 * Satz 4: only under 50 m visibility in fog) is not modelled.
 */

/** The most the weather allows, m/s (Infinity when it allows any speed). */
export function weatherSpeedCap(weather: Weather, fogVisibility: number, fogMaxSpeed: number): number {
  return weather.kind !== 'clear' && weather.visibility < fogVisibility ? fogMaxSpeed : Infinity;
}

/** Whether the weather calls for low beam. */
export function lowBeamRequired(weather: Weather, lowBeamVisibility: number): boolean {
  return weather.kind !== 'clear' && weather.visibility < lowBeamVisibility;
}

export interface LowBeamParams {
  /** Low beam is required when visibility is under this, m. */
  lowBeamVisibility: number;
  /** Moving at least this fast counts as driving, m/s. */
  minSpeed: number;
}

export interface LowBeamRules {
  reward: boolean;
  missing: boolean;
}

export interface LowBeamState {
  /** Judged at pulling away. */
  judged: boolean;
  /** Reported driving without it after that. */
  offReported: boolean;
}

export const INITIAL_LOW_BEAM_STATE: LowBeamState = { judged: false, offReported: false };

export function checkLowBeam(
  state: LowBeamState,
  required: boolean,
  lightsOn: boolean,
  speed: number,
  position: Vec2,
  params: LowBeamParams,
  rules: LowBeamRules,
): { state: LowBeamState; hits: RuleHit[] } {
  if (!required || Math.abs(speed) < params.minSpeed) return { state, hits: [] };
  const hits: RuleHit[] = [];
  if (!state.judged) {
    if (lightsOn ? rules.reward : rules.missing) hits.push({ ruleId: lightsOn ? RULE_IDS.lowBeamOn : RULE_IDS.lowBeamMissing, position });
    return { state: { judged: true, offReported: !lightsOn }, hits };
  }
  if (!lightsOn && !state.offReported) {
    if (rules.missing) hits.push({ ruleId: RULE_IDS.lowBeamMissing, position });
    return { state: { ...state, offReported: true }, hits };
  }
  return { state, hits };
}
