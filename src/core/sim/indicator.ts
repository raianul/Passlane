/**
 * Turn indicators. A tap switches one side on, a second tap on the same side
 * switches it off, a tap on the other side switches over. Like a real stalk,
 * the indicator cancels itself after a real turn: once the wheels have been
 * turned well into the indicated direction and come back to the center.
 * Small steering (a lane change) does not cancel it.
 */

export type IndicatorSide = 'left' | 'right';

export interface IndicatorParams {
  /** Wheel angle towards the indicated side that counts as a real turn, rad. */
  selfCancelSteer: number;
  /** Wheel angle at which the steering counts as back to center, rad. */
  centerSteer: number;
  /** Blink frequency, Hz. Visual only. */
  blinkHz: number;
}

export const DEFAULT_INDICATOR_PARAMS: Readonly<IndicatorParams> = {
  selfCancelSteer: 0.25,
  centerSteer: 0.05,
  // UNECE regulations allow 90 ± 30 flashes per minute; 1.5 Hz is 90.
  blinkHz: 1.5,
};

export interface IndicatorState {
  side: IndicatorSide | null;
  /** Sim time when the current side was switched on, s. */
  since: number;
  /** Largest wheel angle towards the indicated side since it was switched on, rad. */
  peakSteer: number;
}

export const INDICATOR_OFF: IndicatorState = { side: null, since: 0, peakSteer: 0 };

/** Wheel angle towards `side` (positive steer angles turn right). */
function steerTowards(side: IndicatorSide, steerAngle: number): number {
  return side === 'right' ? steerAngle : -steerAngle;
}

export function stepIndicator(
  state: IndicatorState,
  tap: IndicatorSide | null,
  steerAngle: number,
  time: number,
  params: IndicatorParams,
): IndicatorState {
  if (tap !== null) {
    return tap === state.side ? INDICATOR_OFF : { side: tap, since: time, peakSteer: 0 };
  }
  if (state.side === null) return state;

  const towards = steerTowards(state.side, steerAngle);
  const peakSteer = Math.max(state.peakSteer, towards);
  if (peakSteer >= params.selfCancelSteer && towards <= params.centerSteer) return INDICATOR_OFF;
  return { ...state, peakSteer };
}

/** Whether the lamp is lit at `time` (blinks from the moment it was switched on). */
export function isIndicatorLit(state: IndicatorState, time: number, params: IndicatorParams): boolean {
  if (state.side === null) return false;
  return Math.floor((time - state.since) * params.blinkHz * 2) % 2 === 0;
}
