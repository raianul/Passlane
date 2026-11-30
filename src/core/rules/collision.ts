import { pointInPolygon, projectOnSegment, type Vec2 } from '../geometry';
import type { PedestrianState } from '../sim/pedestrian';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Collision with a pedestrian (StVO §1 Abs. 2: no one may be harmed or
 * endangered): the car body touches a pedestrian's body circle. Reported
 * once per pedestrian. Ending the run on a critical fault comes with scoring.
 */

export interface CollisionState {
  /** Pedestrians already hit. */
  hit: ReadonlySet<string>;
}

export const INITIAL_COLLISION_STATE: CollisionState = { hit: new Set() };

/** Whether a circle touches a convex polygon. */
export function circleTouchesPolygon(center: Vec2, radius: number, polygon: readonly Vec2[]): boolean {
  if (pointInPolygon(center, polygon)) return true;
  return polygon.some((a, i) => projectOnSegment(center, a, polygon[(i + 1) % polygon.length] as Vec2).distance <= radius);
}

export function checkPedestrianCollisions(
  state: CollisionState,
  body: readonly Vec2[],
  pedestrians: readonly PedestrianState[],
  radius: number,
): { state: CollisionState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  let hit = state.hit;
  for (const ped of pedestrians) {
    if (ped.phase === 'hidden' || ped.phase === 'done' || hit.has(ped.id)) continue;
    if (!circleTouchesPolygon(ped.position, radius, body)) continue;
    hit = new Set(hit).add(ped.id);
    hits.push({ ruleId: RULE_IDS.collisionPedestrian, position: ped.position });
  }
  return { state: { hit }, hits };
}
