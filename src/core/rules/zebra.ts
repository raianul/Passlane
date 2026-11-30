import { pointInPolygon, type Vec2 } from '../geometry';
import type { PedestrianState } from '../sim/pedestrian';
import { approachTo, type CrossingFrame } from '../world/crossing';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Zebra crossings (StVO §26):
 * - Abs. 1: let pedestrians who are crossing, or recognisably want to cross,
 *   cross the road; wait if necessary. Driving onto the stripes while one
 *   is crossing (critical) or waiting at the kerb (fault) breaks this.
 * - Abs. 2: don't drive onto the crossing if you would have to wait on it.
 *   Standing still with a wheel on the stripes is a fault, once per time
 *   on the stripes.
 * - Reward: driving on after letting a pedestrian cross, without a fault.
 *
 * "Driving onto" is the step in which the first wheel touches the band.
 * Any pedestrian anywhere on the crossing counts, including the far half of
 * the road: §26 says to let them cross the road ("die Fahrbahn").
 * TODO(rules): check whether a driver may go once the pedestrian has cleared their half.
 */

export interface ZebraParams {
  /** The reward needs a pedestrian waiting or crossing while the car was this close, m. */
  approachMeters: number;
}

export interface ZebraRules {
  passedCrossing: boolean;
  passedWaiting: boolean;
  stoppedOnCrossing: boolean;
  yieldReward: boolean;
}

interface CrossingCheck {
  /** A wheel touched the stripes in the previous step. */
  onStripes: boolean;
  /** "Stopped on the crossing" was already reported for this time on the stripes. */
  stopReported: boolean;
  /** A pedestrian waited or crossed during the current approach. */
  sawPedestrian: boolean;
}

export interface ZebraState {
  crossings: ReadonlyMap<string, CrossingCheck>;
}

export const INITIAL_ZEBRA_STATE: ZebraState = { crossings: new Map() };

const FRESH: CrossingCheck = { onStripes: false, stopReported: false, sawPedestrian: false };

export interface ZebraCar {
  x: number;
  y: number;
  heading: number;
  speed: number;
  /** Distance from the car's reference point to its front, m. */
  frontOffset: number;
  stopped: boolean;
  wheels: readonly Vec2[];
}

export function checkZebras(
  state: ZebraState,
  zebras: readonly CrossingFrame[],
  car: ZebraCar,
  pedestrians: readonly PedestrianState[],
  params: ZebraParams,
  rules: ZebraRules,
): { state: ZebraState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const next = new Map<string, CrossingCheck>();
  const position = { x: car.x, y: car.y };

  for (const frame of zebras) {
    const id = frame.crossing.id;
    const prev = state.crossings.get(id) ?? FRESH;
    const onStripes = car.wheels.some((w) => pointInPolygon(w, frame.band));
    const peds = pedestrians.filter((p) => p.crossingId === id);
    const crossing = peds.some((p) => p.phase === 'crossing');
    const waiting = peds.some((p) => p.phase === 'waiting');
    let { stopReported, sawPedestrian } = prev;

    if (onStripes && !prev.onStripes) {
      if (crossing) {
        if (rules.passedCrossing) hits.push({ ruleId: RULE_IDS.zebraPassedCrossing, position });
      } else if (waiting) {
        if (rules.passedWaiting) hits.push({ ruleId: RULE_IDS.zebraPassedWaiting, position });
      } else if (sawPedestrian && rules.yieldReward) {
        hits.push({ ruleId: RULE_IDS.zebraYield, position });
      }
      sawPedestrian = false;
    }

    if (onStripes && car.stopped && !stopReported) {
      if (rules.stoppedOnCrossing) hits.push({ ruleId: RULE_IDS.zebraStoppedOnCrossing, position });
      stopReported = true;
    }
    if (!onStripes) stopReported = false;

    if (!onStripes) {
      const approach = approachTo(frame, car, car.frontOffset);
      if (!approach || approach.distance > params.approachMeters) sawPedestrian = false;
      else if (crossing || waiting) sawPedestrian = true;
    }

    next.set(id, { onStripes, stopReported, sawPedestrian });
  }
  return { state: { crossings: next }, hits };
}
