import { angleDiff } from '../math';

/**
 * Turn indicators. A tap switches one side on, a second tap on the same side
 * switches it off, a tap on the other side switches over. Like a real stalk,
 * the indicator cancels itself after a real turn: once the car has turned far
 * enough towards the indicated side and the wheels are back to center.
 * A lane change turns the car only a little, so it does not cancel it.
 */

export type IndicatorSide = 'left' | 'right';

export interface IndicatorParams {
  /** How far the car must have turned towards the indicated side to count as a turn, rad. */
  selfCancelYaw: number;
  /** Wheel angle at which the steering counts as back to center, rad. */
  centerSteer: number;
  /** Blink frequency, Hz. Visual only. */
  blinkHz: number;
}

export const DEFAULT_INDICATOR_PARAMS: Readonly<IndicatorParams> = {
  selfCancelYaw: (50 * Math.PI) / 180,
  centerSteer: 0.05,
  // UNECE regulations allow 90 ± 30 flashes per minute; 1.5 Hz is 90.
  blinkHz: 1.5,
};

export interface IndicatorState {
  side: IndicatorSide | null;
  /** Sim time when the current side was switched on, s. */
  since: number;
  /** Car heading when it was switched on, rad. */
  startHeading: number;
  /** Largest turn of the car towards the indicated side since then, rad. */
  peakYaw: number;
}

export const INDICATOR_OFF: IndicatorState = { side: null, since: 0, startHeading: 0, peakYaw: 0 };

/** Positive when `amount` (positive = clockwise = right) goes towards `side`. */
function towards(side: IndicatorSide, amount: number): number {
  return side === 'right' ? amount : -amount;
}

export function stepIndicator(
  state: IndicatorState,
  tap: IndicatorSide | null,
  heading: number,
  steerAngle: number,
  time: number,
  params: IndicatorParams,
): IndicatorState {
  if (tap !== null) {
    return tap === state.side ? INDICATOR_OFF : { side: tap, since: time, startHeading: heading, peakYaw: 0 };
  }
  if (state.side === null) return state;

  const yaw = towards(state.side, angleDiff(state.startHeading, heading));
  const peakYaw = Math.max(state.peakYaw, yaw);
  const centered = Math.abs(steerAngle) <= params.centerSteer;
  if (peakYaw >= params.selfCancelYaw && centered) return INDICATOR_OFF;
  return { ...state, peakYaw };
}

/** Whether the lamp is lit at `time` (blinks from the moment it was switched on). */
export function isIndicatorLit(state: IndicatorState, time: number, params: IndicatorParams): boolean {
  if (state.side === null) return false;
  return Math.floor((time - state.since) * params.blinkHz * 2) % 2 === 0;
}
