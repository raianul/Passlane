import { dist, pointInPolygon, type Vec2 } from '../geometry';
import { approachTo, type CrossingFrame } from '../world/crossing';
import type { PedestrianSpec } from '../world/world';
import { bodyCorners, type CarParams } from './car';

/** A car pedestrians watch: position, heading and speed are enough. */
export interface MovingCar {
  x: number;
  y: number;
  heading: number;
  speed: number;
}

/**
 * Pedestrians who use crossings. They are deterministic and obey the rules
 * (StVO §25 Abs. 3: cross with regard to vehicle traffic): a pedestrian
 * waits at the kerb, visibly wanting to cross, and steps out only when every
 * approaching car can still stop comfortably. A driver who comes in too
 * fast meets a pedestrian waiting at the kerb, never one stepping out in
 * front of the car.
 *
 * Phases: hidden (not there yet) -> waiting (at the kerb) -> crossing -> done.
 */

export type PedestrianPhase = 'hidden' | 'waiting' | 'crossing' | 'done';

export interface PedestrianParams {
  /** Walking speed, m/s. */
  walkSpeed: number;
  /** Time at the kerb before checking traffic and stepping out, s. */
  waitSeconds: number;
  /** A car is "able to stop" if it can do so at this deceleration, m/s². */
  comfortDecel: number;
  /** Driver reaction time allowed for in that check, s. */
  reactionSeconds: number;
  /** Extra distance the car must be able to stop short of the crossing, m. */
  safetyMargin: number;
  /** Below this speed towards the crossing, the car counts as standing, m/s. */
  standingSpeed: number;
  /** Body radius, for collisions and drawing, m. */
  radius: number;
}

export const DEFAULT_PEDESTRIAN_PARAMS: Readonly<PedestrianParams> = {
  walkSpeed: 1.4,
  waitSeconds: 1.5,
  comfortDecel: 3,
  reactionSeconds: 1,
  safetyMargin: 2,
  standingSpeed: 0.5,
  radius: 0.3,
};

export interface PedestrianState {
  id: string;
  crossingId: string;
  phase: PedestrianPhase;
  position: Vec2;
  /** Direction the pedestrian faces, rad (same convention as car heading). */
  heading: number;
  /** Sim time the current phase began, s. */
  since: number;
}

export function createPedestrians(specs: readonly PedestrianSpec[], frames: ReadonlyMap<string, CrossingFrame>): PedestrianState[] {
  return specs.map((spec) => {
    const frame = frames.get(spec.crossingId) as CrossingFrame;
    const start = frame.crossing.points[spec.startEnd];
    const target = frame.crossing.points[spec.startEnd === 0 ? 1 : 0];
    return {
      id: spec.id,
      crossingId: spec.crossingId,
      phase: 'hidden',
      position: start,
      heading: Math.atan2(target.y - start.y, target.x - start.x),
      since: 0,
    };
  });
}

/** Whether the car could stop short of the crossing if a pedestrian stepped out now. */
export function carCanStop(frame: CrossingFrame, car: MovingCar, carParams: Pick<CarParams, 'length' | 'width'>, params: PedestrianParams): boolean {
  if (bodyCorners(car, carParams).some((p) => pointInPolygon(p, frame.band))) return false;
  const approach = approachTo(frame, car, carParams.length / 2);
  if (!approach || approach.closingSpeed < params.standingSpeed) return true;
  const v = approach.closingSpeed;
  return approach.distance > (v * v) / (2 * params.comfortDecel) + v * params.reactionSeconds + params.safetyMargin;
}

export function stepPedestrians(
  peds: readonly PedestrianState[],
  specs: readonly PedestrianSpec[],
  frames: ReadonlyMap<string, CrossingFrame>,
  car: MovingCar,
  carParams: Pick<CarParams, 'length' | 'width'>,
  params: PedestrianParams,
  time: number,
  dt: number,
  /** Other traffic (same size as the player's car): everyone approaching must be able to stop. */
  others: readonly MovingCar[] = [],
): PedestrianState[] {
  return peds.map((ped, i) => {
    const spec = specs[i] as PedestrianSpec;
    const frame = frames.get(ped.crossingId) as CrossingFrame;
    switch (ped.phase) {
      case 'hidden': {
        // At a junction the car arrives from another road, so the distance to the crossing counts.
        const near =
          frame.crossing.type === 'junction'
            ? dist(car, frame.center) <= spec.triggerDistance
            : (approachTo(frame, car, carParams.length / 2)?.distance ?? Infinity) <= spec.triggerDistance;
        return near ? { ...ped, phase: 'waiting', since: time } : ped;
      }
      case 'waiting':
        return time - ped.since >= params.waitSeconds && [car, ...others].every((c) => carCanStop(frame, c, carParams, params))
          ? { ...ped, phase: 'crossing', since: time }
          : ped;
      case 'crossing': {
        const target = frame.crossing.points[spec.startEnd === 0 ? 1 : 0];
        const dx = target.x - ped.position.x;
        const dy = target.y - ped.position.y;
        const remaining = Math.hypot(dx, dy);
        const step = params.walkSpeed * dt;
        if (remaining <= step) return { ...ped, phase: 'done', position: target, since: time };
        return { ...ped, position: { x: ped.position.x + (dx / remaining) * step, y: ped.position.y + (dy / remaining) * step } };
      }
      case 'done':
        return ped;
    }
  });
}
