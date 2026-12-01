import { RULE_IDS, type RuleHit } from './types';

/**
 * Buses at their stop (StVO §20 Abs. 4): a bus that stands at its stop with
 * its hazard warning lights on may be passed only at walking pace, and also
 * by oncoming traffic on the same carriageway. While the car is alongside
 * such a bus (either direction), its highest speed is tracked; once it has
 * passed, walking pace (plus a small tolerance) earns the reward, faster is
 * the fault. One judgement per bus and pass.
 *
 * Walking pace is the region's play-street value (a game setting there).
 * TODO(rules): `toleranceKmh` is a game setting.
 */

export interface BusStopParams {
  /** Walking pace plus tolerance, m/s. */
  maxSpeed: number;
}

export interface StandingBus {
  id: string;
  x: number;
  y: number;
  heading: number;
  length: number;
  width: number;
}

export interface BusStopState {
  /** Highest speed while alongside each bus, m/s. */
  alongside: ReadonlyMap<string, number>;
}

export const INITIAL_BUS_STOP_STATE: BusStopState = { alongside: new Map() };

/** Alongside: overlapping the bus lengthwise (with this much slack), m... */
const SLACK = 2;
/** ...and this close sideways (the same carriageway), m. */
const MAX_LATERAL = 9;

export function checkBusStops(
  state: BusStopState,
  car: { x: number; y: number; speed: number; length: number },
  buses: readonly StandingBus[],
  params: BusStopParams,
): { state: BusStopState; hits: RuleHit[] } {
  const alongside = new Map<string, number>();
  const hits: RuleHit[] = [];
  for (const b of buses) {
    const fx = Math.cos(b.heading);
    const fy = Math.sin(b.heading);
    const dx = car.x - b.x;
    const dy = car.y - b.y;
    const along = dx * fx + dy * fy;
    const lateral = Math.abs(-dx * fy + dy * fx);
    const prev = state.alongside.get(b.id);
    if (lateral <= MAX_LATERAL && Math.abs(along) <= (b.length + car.length) / 2 + SLACK) {
      alongside.set(b.id, Math.max(prev ?? 0, car.speed));
    } else if (prev !== undefined) {
      hits.push({ ruleId: prev <= params.maxSpeed ? RULE_IDS.busPassedCarefully : RULE_IDS.busPassedTooFast, position: { x: b.x, y: b.y } });
    }
  }
  return { state: { alongside }, hits };
}
