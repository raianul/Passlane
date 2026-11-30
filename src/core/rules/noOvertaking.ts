import { pointInPolygon, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { Zone } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * No overtaking (StVO Anlage 2, Zeichen 276: overtaking motor vehicles is
 * forbidden, up to Zeichen 280 or the next junction). Overtaking here is
 * passing a moving vehicle that travels the same way: it goes from ahead of
 * the car to behind it while the car is in a no-overtaking zone. Passing a
 * standing vehicle (parked, queuing) is not overtaking.
 *
 * TODO(rules): on roads with several lanes per direction, whether driving
 * past in another lane counts; level maps only put the ban on roads with one
 * lane each way. All traffic in the game is cars, so the exceptions for
 * single-track vehicles don't arise yet.
 */

export interface NoOvertakingParams {
  /** A vehicle slower than this is standing, not overtaken, m/s. */
  minSpeed: number;
}

/** Same way: headings within this angle, rad. */
const SAME_WAY = Math.PI / 4;
/** Only vehicles this close sideways are being passed, m. */
const MAX_LATERAL = 6;

export interface OtherVehicle {
  id: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
}

export interface NoOvertakingState {
  /** Vehicles going the same way that were ahead of the car last step. */
  ahead: readonly string[];
}

export const INITIAL_NO_OVERTAKING_STATE: NoOvertakingState = { ahead: [] };

export function inNoOvertakingZone(zones: readonly Zone[], p: Vec2, heading: number): boolean {
  return zones.some(
    (z) =>
      z.type === 'no-overtaking' &&
      pointInPolygon(p, z.polygon) &&
      (z.direction === null || Math.abs(angleDiff(heading, z.direction)) < Math.PI / 2),
  );
}

export function checkNoOvertaking(
  state: NoOvertakingState,
  car: { x: number; y: number; heading: number },
  others: readonly OtherVehicle[],
  zones: readonly Zone[],
  params: NoOvertakingParams,
): { state: NoOvertakingState; hits: RuleHit[] } {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const ahead: string[] = [];
  const hits: RuleHit[] = [];
  const banned = inNoOvertakingZone(zones, car, car.heading);
  for (const o of others) {
    if (Math.abs(angleDiff(car.heading, o.heading)) > SAME_WAY) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const along = dx * fx + dy * fy;
    const lateral = Math.abs(-dx * fy + dy * fx);
    if (lateral > MAX_LATERAL) continue;
    if (along > 0) {
      ahead.push(o.id);
    } else if (banned && state.ahead.includes(o.id) && o.speed >= params.minSpeed) {
      hits.push({ ruleId: RULE_IDS.noOvertaking, position: { x: car.x, y: car.y } });
    }
  }
  return { state: { ahead }, hits };
}
