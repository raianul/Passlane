import { dist, type Vec2 } from '../geometry';
import type { BreakdownSpec } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Breaking down (level 7; StVO §15): a vehicle that is left standing where
 * it can't be recognised in time as a standing obstacle must switch the
 * hazard lights on at once; then a warning sign (the warning triangle) goes
 * up, clearly visible, far enough back: on fast roads about 100 m.
 *
 * When the engine dies (it can't be restarted):
 * - hazard lights on within `hazardSeconds`: reward, otherwise a fault, once;
 * - the first stop: at the side of the road (reward) or in the lane (fault);
 * - the warning triangle out (T) within `triangleSeconds` of stopping:
 *   reward, otherwise a serious fault. Either way the lesson is then over.
 * The game sets the triangle down `triangleDistance` m back along the road.
 *
 * TODO(rules): "sofort" and "etwa 100 m" have no exact numbers here;
 * hazardSeconds and triangleSeconds are game settings. On motorways a
 * greater distance is usual (not in §15); not modelled yet.
 */

export interface BreakdownParams {
  hazardSeconds: number;
  triangleSeconds: number;
}

export interface BreakdownRules {
  hazardLights: boolean;
  hazardLightsLate: boolean;
  stoppedAtSide: boolean;
  stoppedInLane: boolean;
  triangle: boolean;
  triangleMissing: boolean;
}

export type BreakdownPhase = 'driving' | 'failed' | 'stopped' | 'done';

export interface BreakdownState {
  phase: BreakdownPhase;
  /** Index of the breakdown spec that happened (or next to happen). */
  next: number;
  failedAt: number;
  stoppedAt: number;
  /** The hazard-light judgement is made. */
  hazardJudged: boolean;
  /** Where the warning triangle stands, once out. */
  triangle: Vec2 | null;
}

export const INITIAL_BREAKDOWN_STATE: BreakdownState = { phase: 'driving', next: 0, failedAt: 0, stoppedAt: 0, hazardJudged: false, triangle: null };

export interface BreakdownInput {
  time: number;
  position: Vec2;
  stopped: boolean;
  atSide: boolean;
  hazardLightsOn: boolean;
  /** T pressed this step. */
  triangleTap: boolean;
  /** Where the triangle goes if put out now (back along the road), or null if it can't. */
  triangleSpot: Vec2 | null;
}

/** The engine is dead (from the breakdown on): it can't run or be started. */
export function engineDead(state: BreakdownState): boolean {
  return state.phase !== 'driving';
}

export function checkBreakdown(
  state: BreakdownState,
  specs: readonly BreakdownSpec[],
  input: BreakdownInput,
  params: BreakdownParams,
  rules: BreakdownRules,
): { state: BreakdownState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: input.position.x, y: input.position.y };
  let s = state;

  if (s.phase === 'driving') {
    const spec = specs[s.next];
    if (spec && dist(input.position, spec.position) <= spec.triggerDistance) s = { ...s, phase: 'failed', failedAt: input.time, next: s.next + 1 };
    return { state: s, hits };
  }
  if (s.phase === 'done') return { state: s, hits };

  // Hazard lights at once.
  if (!s.hazardJudged) {
    if (input.hazardLightsOn) {
      if (rules.hazardLights) hits.push({ ruleId: RULE_IDS.breakdownHazardLights, position });
      s = { ...s, hazardJudged: true };
    } else if (input.time - s.failedAt > params.hazardSeconds) {
      if (rules.hazardLightsLate) hits.push({ ruleId: RULE_IDS.breakdownHazardLightsLate, position });
      s = { ...s, hazardJudged: true };
    }
  }

  if (s.phase === 'failed' && input.stopped) {
    if (input.atSide) {
      if (rules.stoppedAtSide) hits.push({ ruleId: RULE_IDS.breakdownStoppedAtSide, position });
    } else if (rules.stoppedInLane) hits.push({ ruleId: RULE_IDS.breakdownStoppedInLane, position });
    return { state: { ...s, phase: 'stopped', stoppedAt: input.time }, hits };
  }

  if (s.phase === 'stopped') {
    if (input.triangleTap && input.stopped && input.triangleSpot) {
      if (rules.triangle) hits.push({ ruleId: RULE_IDS.breakdownTriangle, position });
      return { state: { ...s, phase: 'done', triangle: input.triangleSpot }, hits };
    }
    if (input.time - s.stoppedAt > params.triangleSeconds) {
      if (rules.triangleMissing) hits.push({ ruleId: RULE_IDS.breakdownTriangleMissing, position });
      return { state: { ...s, phase: 'done' }, hits };
    }
  }
  return { state: s, hits };
}
