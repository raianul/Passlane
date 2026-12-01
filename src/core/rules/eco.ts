import type { Vec2 } from '../geometry';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Eco-driving (level 5, Umweltschutz). Judged only on routes that ask for it
 * (the map's `eco` property):
 *
 * - Warming up (StVO §30 Abs. 1 Satz 2: it is forbidden to let engines run
 *   unnecessarily): the engine runs at a standstill for more than
 *   `warmupSeconds` before the car first pulls away. Once per drive.
 * - Harsh acceleration (game rule, eco-driving technique): the engine pushes
 *   harder than `maxAccel` for longer than `harshSeconds`. Once per episode.
 * - Coasting (game reward, a bonus): stopping at a red light after rolling
 *   at least `minCoastMeters` off the throttle.
 */

export interface EcoParams {
  maxAccel: number;
  harshSeconds: number;
  warmupSeconds: number;
  minCoastMeters: number;
}

export interface EcoRules {
  harsh: boolean;
  warmup: boolean;
  coasted: boolean;
}

export interface EcoState {
  harshSince: number | null;
  harshReported: boolean;
  /** When the engine was started (before pulling away), s, or null. */
  engineStartedAt: number | null;
  pulledAway: boolean;
  warmupReported: boolean;
  /** Distance driven, m, and where the throttle was last used. */
  odometer: number;
  lastThrottleAt: number;
}

export const INITIAL_ECO_STATE: EcoState = {
  harshSince: null,
  harshReported: false,
  engineStartedAt: null,
  pulledAway: false,
  warmupReported: false,
  odometer: 0,
  lastThrottleAt: 0,
};

export interface EcoInput {
  time: number;
  dt: number;
  engineOn: boolean;
  /** What the engine adds, m/s². */
  driveAccel: number;
  throttle: number;
  speed: number;
  position: Vec2;
  /** The car came to a stop at a red light this step. */
  stoppedAtRed: boolean;
}

/** Moving this fast counts as having pulled away, m/s. */
const PULLED_AWAY_SPEED = 1;

export function checkEco(state: EcoState, input: EcoInput, params: EcoParams, rules: EcoRules): { state: EcoState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: input.position.x, y: input.position.y };
  let { harshSince, harshReported, engineStartedAt, pulledAway, warmupReported, odometer, lastThrottleAt } = state;

  // Warming up at a standstill.
  if (!pulledAway) {
    if (!input.engineOn) engineStartedAt = null;
    else engineStartedAt ??= input.time;
    if (Math.abs(input.speed) > PULLED_AWAY_SPEED) pulledAway = true;
    else if (engineStartedAt !== null && input.time - engineStartedAt > params.warmupSeconds && !warmupReported) {
      warmupReported = true;
      if (rules.warmup) hits.push({ ruleId: RULE_IDS.ecoWarmup, position });
    }
  }

  // Harsh acceleration.
  if (input.driveAccel > params.maxAccel) {
    harshSince ??= input.time;
    if (input.time - harshSince >= params.harshSeconds && !harshReported) {
      harshReported = true;
      if (rules.harsh) hits.push({ ruleId: RULE_IDS.ecoHarshAcceleration, position });
    }
  } else {
    harshSince = null;
    harshReported = false;
  }

  // Coasting up to a red light.
  odometer += Math.abs(input.speed) * input.dt;
  if (input.throttle > 0) lastThrottleAt = odometer;
  if (input.stoppedAtRed && odometer - lastThrottleAt >= params.minCoastMeters && rules.coasted) {
    hits.push({ ruleId: RULE_IDS.ecoCoasted, position });
  }

  return { state: { harshSince, harshReported, engineStartedAt, pulledAway, warmupReported, odometer, lastThrottleAt }, hits };
}
