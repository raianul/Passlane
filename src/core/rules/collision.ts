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

/** Whether two convex polygons overlap (separating axis test). */
export function polygonsOverlap(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i] as Vec2;
      const q = poly[(i + 1) % poly.length] as Vec2;
      const nx = -(q.y - p.y);
      const ny = q.x - p.x;
      const range = (pts: readonly Vec2[]) => {
        let min = Infinity;
        let max = -Infinity;
        for (const r of pts) {
          const d = r.x * nx + r.y * ny;
          min = Math.min(min, d);
          max = Math.max(max, d);
        }
        return [min, max] as const;
      };
      const [aMin, aMax] = range(a);
      const [bMin, bMax] = range(b);
      if (aMax < bMin || bMax < aMin) return false;
    }
  }
  return true;
}

/**
 * Collision with another vehicle (StVO §1 Abs. 2): the car bodies overlap.
 * Reported once per vehicle.
 */
export function checkVehicleCollisions(
  state: CollisionState,
  body: readonly Vec2[],
  others: readonly { id: string; body: readonly Vec2[]; cyclist?: boolean }[],
): { state: CollisionState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  let hit = state.hit;
  for (const o of others) {
    if (hit.has(o.id) || !polygonsOverlap(body, o.body)) continue;
    hit = new Set(hit).add(o.id);
    const c = o.body.reduce((acc, p) => ({ x: acc.x + p.x / o.body.length, y: acc.y + p.y / o.body.length }), { x: 0, y: 0 });
    hits.push({ ruleId: o.cyclist ? RULE_IDS.collisionCyclist : RULE_IDS.collisionVehicle, position: c });
  }
  return { state: { hit }, hits };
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
