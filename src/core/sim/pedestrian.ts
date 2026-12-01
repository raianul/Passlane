import { dist, pointAtDistance, pointInPolygon, polylineLength, projectOnPolyline, type Vec2 } from '../geometry';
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
 * Each pedestrian walks a route: along the pavement to the crossing's kerb,
 * across, and on along the pavement; a stroller only walks along the pavement.
 *
 * Phases: hidden (not there yet) -> walking (on the pavement) -> waiting (at
 * the kerb) -> crossing -> walking -> done.
 */

export type PedestrianPhase = 'hidden' | 'walking' | 'waiting' | 'crossing' | 'done';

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
  crossingId: string | null;
  phase: PedestrianPhase;
  position: Vec2;
  /** Direction the pedestrian faces, rad (same convention as car heading). */
  heading: number;
  /** Sim time the current phase began, s. */
  since: number;
  /** The whole walk: walk-in, the crossing, walk-out. */
  route: Vec2[];
  /** Distance walked along the route, m. */
  s: number;
  /** Where along the route the crossing starts and ends, m; null for a stroller. */
  cross: { from: number; to: number } | null;
}

export function createPedestrians(specs: readonly PedestrianSpec[], frames: ReadonlyMap<string, CrossingFrame>): PedestrianState[] {
  return specs.map((spec) => {
    const frame = spec.crossingId === null ? undefined : frames.get(spec.crossingId);
    let route: Vec2[];
    let cross: PedestrianState['cross'] = null;
    if (frame) {
      const start = frame.crossing.points[spec.startEnd];
      const end = frame.crossing.points[spec.startEnd === 0 ? 1 : 0];
      const walkIn = spec.walkIn.length > 0 ? spec.walkIn : [start];
      const from = polylineLength(walkIn);
      route = [...walkIn.slice(0, -1), start, end, ...spec.walkOut.slice(1)];
      cross = { from, to: from + dist(start, end) };
    } else {
      route = spec.walkIn;
    }
    const a = route[0] as Vec2;
    const b = (route[1] ?? a) as Vec2;
    return {
      id: spec.id,
      crossingId: spec.crossingId,
      phase: 'hidden',
      position: a,
      heading: Math.atan2(b.y - a.y, b.x - a.x),
      since: 0,
      route,
      s: 0,
      cross,
    };
  });
}

/** Position and heading at distance `s` along a route. */
function poseOn(route: readonly Vec2[], s: number): { position: Vec2; heading: number } {
  const position = pointAtDistance(route, s);
  const ahead = pointAtDistance(route, s + 0.5);
  const heading = dist(position, ahead) > 1e-6 ? Math.atan2(ahead.y - position.y, ahead.x - position.x) : 0;
  return { position, heading };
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
    const frame = spec.crossingId === null ? undefined : frames.get(spec.crossingId);
    const total = polylineLength(ped.route);
    /** Walks on along the route; at the kerb (start of the crossing) they stop and wait. */
    const walk = (phase: 'walking' | 'crossing'): PedestrianState => {
      let s = ped.s + params.walkSpeed * dt;
      let next: PedestrianPhase = phase;
      if (phase === 'walking' && ped.cross && ped.s <= ped.cross.from && s >= ped.cross.from) {
        s = ped.cross.from;
        next = 'waiting';
      } else if (phase === 'crossing' && ped.cross && s >= ped.cross.to) {
        next = 'walking';
      }
      if (s >= total) return { ...ped, phase: 'done', s: total, ...poseOn(ped.route, total), since: time };
      return { ...ped, phase: next, s, ...poseOn(ped.route, s), since: next === ped.phase ? ped.since : time };
    };
    switch (ped.phase) {
      case 'hidden': {
        // At a junction (or on the pavement) the car arrives from another road: the distance counts.
        const near = !frame
          ? (projectOnPolyline(car, ped.route)?.distance ?? Infinity) <= spec.triggerDistance
          : frame.crossing.type === 'junction'
            ? dist(car, frame.center) <= spec.triggerDistance
            : (approachTo(frame, car, carParams.length / 2)?.distance ?? Infinity) <= spec.triggerDistance;
        if (!near) return ped;
        // Someone who starts at the kerb waits there straight away.
        const phase: PedestrianPhase = ped.cross && ped.cross.from === 0 ? 'waiting' : 'walking';
        return { ...ped, phase, since: time };
      }
      case 'walking':
        return walk('walking');
      case 'waiting':
        return frame && time - ped.since >= params.waitSeconds && [car, ...others].every((c) => carCanStop(frame, c, carParams, params))
          ? { ...ped, phase: 'crossing', since: time }
          : ped;
      case 'crossing':
        return walk('crossing');
      case 'done':
        return ped;
    }
  });
}
