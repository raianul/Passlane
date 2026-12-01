import { dist, type Vec2 } from '../geometry';
import type { ObstacleSpec } from '../world/world';
import { polygonsOverlap } from './collision';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Emergency stop (level 6, Technik): an obstacle suddenly blocks the lane.
 *
 * - Stopping before it (standing within `stopWithin` m of it, not touching
 *   it): a reward (theory-test driving technique, game rule).
 * - Driving into it: a critical fault (StVO §1 Abs. 2: no one may be harmed
 *   or endangered), which ends the run.
 * - Once stopped, the hazard lights on within `hazardSeconds` to warn the
 *   traffic behind: a reward, otherwise a fault. Either way the lesson is
 *   then over and the drive ends.
 *   TODO(rules): StVO §15 (a vehicle standing where it can't be seen in time
 *   as an obstacle: hazard lights at once) and §16 Abs. 2 (hazard lights to
 *   warn of a danger); confirm that they apply to a car stopped behind an
 *   obstacle in its lane.
 */

export interface EmergencyStopParams {
  stopWithin: number;
  hazardSeconds: number;
}

export interface EmergencyStopRules {
  stopped: boolean;
  collision: boolean;
  hazardLights: boolean;
  hazardLightsMissing: boolean;
}

export type ObstaclePhase = 'hidden' | 'blocking' | 'stopped' | 'done';

export interface EmergencyStopState {
  /** Per obstacle, in map order. */
  phases: readonly ObstaclePhase[];
  /** When the car stopped before the current obstacle, s. */
  stoppedAt: number;
}

export function initialEmergencyStop(obstacles: readonly ObstacleSpec[]): EmergencyStopState {
  return { phases: obstacles.map(() => 'hidden'), stoppedAt: 0 };
}

/** The obstacle's outline: a rectangle round its centre along its heading. */
export function obstacleCorners(o: ObstacleSpec): Vec2[] {
  const fx = Math.cos(o.heading);
  const fy = Math.sin(o.heading);
  const hl = o.length / 2;
  const hw = o.width / 2;
  const at = (a: number, s: number): Vec2 => ({ x: o.position.x + fx * a - fy * s, y: o.position.y + fy * a + fx * s });
  return [at(hl, -hw), at(hl, hw), at(-hl, hw), at(-hl, -hw)];
}

export interface EmergencyStopInput {
  time: number;
  position: Vec2;
  body: readonly Vec2[];
  stopped: boolean;
  hazardLightsOn: boolean;
}

export function checkEmergencyStop(
  state: EmergencyStopState,
  obstacles: readonly ObstacleSpec[],
  input: EmergencyStopInput,
  params: EmergencyStopParams,
  rules: EmergencyStopRules,
): { state: EmergencyStopState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: input.position.x, y: input.position.y };
  let stoppedAt = state.stoppedAt;
  const phases = state.phases.map((phase, i): ObstaclePhase => {
    const o = obstacles[i] as ObstacleSpec;
    const d = dist(input.position, o.position);
    switch (phase) {
      case 'hidden':
        return d <= o.triggerDistance ? 'blocking' : 'hidden';
      case 'blocking':
        if (polygonsOverlap(input.body, obstacleCorners(o))) {
          if (rules.collision) hits.push({ ruleId: RULE_IDS.obstacleCollision, position });
          return 'done';
        }
        if (input.stopped && d <= params.stopWithin) {
          if (rules.stopped) hits.push({ ruleId: RULE_IDS.emergencyStopped, position });
          stoppedAt = input.time;
          return 'stopped';
        }
        return 'blocking';
      case 'stopped':
        if (input.hazardLightsOn) {
          if (rules.hazardLights) hits.push({ ruleId: RULE_IDS.emergencyHazardLights, position });
          return 'done';
        }
        if (input.time - stoppedAt > params.hazardSeconds) {
          if (rules.hazardLightsMissing) hits.push({ ruleId: RULE_IDS.emergencyHazardLightsMissing, position });
          return 'done';
        }
        return 'stopped';
      case 'done':
        return 'done';
    }
  });
  return { state: { phases, stoppedAt }, hits };
}
