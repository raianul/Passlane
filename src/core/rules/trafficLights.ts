import { pointInPolygon, type Vec2 } from '../geometry';
import { showsRed, type Aspect } from '../world/signals';
import { distanceToStopLine } from '../world/stopLine';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Traffic lights (StVO §37 Abs. 2 Nr. 1, stop line Zeichen 294).
 * Red ("Halt vor der Kreuzung") and red-amber mean stop at the stop line.
 * - Front crosses the stop line on red and the car goes on into the
 *   junction while it is still red: red light run.
 * - Front crosses the stop line on red but the car stops before the
 *   junction: stopped past the line (once per time past it).
 * - Front crosses the stop line on amber although, when amber came on, the
 *   car could still have stopped comfortably before the line: amber run.
 *   TODO(rules): §37 says amber means "wait before the junction" and gives no
 *   exception; the "could no longer stop safely" allowance and its thresholds
 *   (comfortDecel, reactionSeconds) are what driving schools teach. Confirm.
 * - Stopping at red within `stopZoneMeters` of the line, then going on
 *   green: reward.
 */

export interface TrafficLightParams {
  comfortDecel: number;
  reactionSeconds: number;
  stopZoneMeters: number;
}

export interface TrafficLightRules {
  redRun: boolean;
  stoppedPastLine: boolean;
  amberRun: boolean;
  stoppedAtRed: boolean;
}

/** One controlled approach: a signal with its stop line and junction. */
export interface SignalApproach {
  signalId: string;
  stopLine: readonly Vec2[];
  /** Direction of the traffic it controls, rad. */
  travelHeading: number;
  junction: readonly Vec2[];
}

interface ApproachCheck {
  prevDistance: number | null;
  prevAspect: Aspect | null;
  /** When amber came on, the car could still stop before the line. */
  amberCanStop: boolean;
  stoppedAtRed: boolean;
  /** Crossed the line on red, not yet in the junction. */
  pastOnRed: boolean;
  stopPastReported: boolean;
}

export interface TrafficLightState {
  approaches: ReadonlyMap<string, ApproachCheck>;
}

export const INITIAL_TRAFFIC_LIGHT_STATE: TrafficLightState = { approaches: new Map() };

const FRESH: ApproachCheck = {
  prevDistance: null,
  prevAspect: null,
  amberCanStop: false,
  stoppedAtRed: false,
  pastOnRed: false,
  stopPastReported: false,
};

export interface LightCar {
  heading: number;
  speed: number;
  stopped: boolean;
  front: Vec2;
}

export function checkTrafficLights(
  state: TrafficLightState,
  approaches: readonly SignalApproach[],
  aspects: ReadonlyMap<string, Aspect>,
  car: LightCar,
  params: TrafficLightParams,
  rules: TrafficLightRules,
): { state: TrafficLightState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const next = new Map<string, ApproachCheck>();

  for (const ap of approaches) {
    const prev = state.approaches.get(ap.signalId) ?? FRESH;
    const aspect = aspects.get(ap.signalId) ?? 'red';
    const d = distanceToStopLine(ap.stopLine, ap.travelHeading, car.front, car.heading);
    let { amberCanStop, stoppedAtRed, pastOnRed, stopPastReported } = prev;

    if (aspect === 'amber' && prev.prevAspect !== 'amber') {
      const v = Math.max(0, car.speed);
      amberCanStop = d !== null && d > (v * v) / (2 * params.comfortDecel) + v * params.reactionSeconds;
    }

    if (showsRed(aspect) && car.stopped && d !== null && d >= 0 && d <= params.stopZoneMeters) stoppedAtRed = true;

    const crossed = prev.prevDistance !== null && prev.prevDistance > 0 && d !== null && d <= 0;
    if (crossed) {
      if (showsRed(aspect)) {
        pastOnRed = true;
      } else if (aspect === 'amber') {
        if (amberCanStop && rules.amberRun) hits.push({ ruleId: RULE_IDS.signalAmberRun, position: car.front });
      } else if (stoppedAtRed && rules.stoppedAtRed) {
        hits.push({ ruleId: RULE_IDS.signalStoppedAtRed, position: car.front });
      }
      stoppedAtRed = false;
    }

    if (pastOnRed) {
      if (!showsRed(aspect) || (d !== null && d > 0)) {
        // Light changed, or the car backed out behind the line.
        pastOnRed = false;
      } else if (pointInPolygon(car.front, ap.junction)) {
        if (rules.redRun) hits.push({ ruleId: RULE_IDS.signalRedRun, position: car.front });
        pastOnRed = false;
      } else if (car.stopped && !stopPastReported) {
        if (rules.stoppedPastLine) hits.push({ ruleId: RULE_IDS.signalStoppedPastLine, position: car.front });
        stopPastReported = true;
      }
      if (!pastOnRed) stopPastReported = false;
    }

    next.set(ap.signalId, { prevDistance: d, prevAspect: aspect, amberCanStop, stoppedAtRed, pastOnRed, stopPastReported });
  }
  return { state: { approaches: next }, hits };
}
