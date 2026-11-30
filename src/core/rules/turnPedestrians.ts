import { pointInPolygon, type Vec2 } from '../geometry';
import type { PedestrianState } from '../sim/pedestrian';
import type { CrossingFrame } from '../world/crossing';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Pedestrians when turning (StVO §9 Abs. 3 Satz 3: whoever turns must take
 * special care of pedestrians and wait if necessary). People on the footway
 * crossing the road the car turns into go first. Game check: a wheel
 * touches a junction crossing, coming out of its junction (inside it at
 * most `TURN_WINDOW` before), while a pedestrian is crossing there. Once
 * per time on the crossing.
 *
 * TODO(rules): pedestrians still waiting at the kerb are not judged; their
 * crossing waits until turning cars can stop.
 */

/** The car counts as turning in if it was in the crossing's junction this recently, s. */
const TURN_WINDOW = 3;

export interface TurnPedestrianState {
  /** Junction crossings a wheel touched in the previous step. */
  on: readonly string[];
  /** The last junction the car was in, and when. */
  lastJunction: { id: string; time: number } | null;
}

export const INITIAL_TURN_PEDESTRIAN_STATE: TurnPedestrianState = { on: [], lastJunction: null };

export function checkTurnPedestrians(
  state: TurnPedestrianState,
  wheels: readonly Vec2[],
  car: Vec2,
  junctionId: string | null,
  time: number,
  crossings: readonly CrossingFrame[],
  pedestrians: readonly PedestrianState[],
): { state: TurnPedestrianState; hits: RuleHit[] } {
  const lastJunction = junctionId !== null ? { id: junctionId, time } : state.lastJunction;
  const on: string[] = [];
  const hits: RuleHit[] = [];
  for (const frame of crossings) {
    if (frame.crossing.type !== 'junction' || !wheels.some((w) => pointInPolygon(w, frame.band))) continue;
    const id = frame.crossing.id;
    on.push(id);
    if (state.on.includes(id)) continue;
    const turningIn = lastJunction !== null && lastJunction.id === frame.crossing.junctionId && time - lastJunction.time <= TURN_WINDOW;
    const someoneCrossing = pedestrians.some((p) => p.crossingId === id && p.phase === 'crossing');
    if (turningIn && someoneCrossing) hits.push({ ruleId: RULE_IDS.turnPedestrianFailed, position: { x: car.x, y: car.y } });
  }
  return { state: { on, lastJunction }, hits };
}
