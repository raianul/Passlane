import { dist, pointInPolygon, type Vec2 } from '../geometry';
import type { DefaultSpeedLimits } from '../region';
import type { CrossingFrame } from '../world/crossing';
import { showsRed, type Aspect } from '../world/signals';
import { speedLimitAt } from '../world/speedLimits';
import {
  PATH_STEP,
  buildVehiclePath,
  crossingDistance,
  entryDistance,
  poseAt,
  projectOnPath,
  type VehiclePath,
} from '../world/vehiclePath';
import type { IndicatorSide } from './indicator';
import type { PedestrianState } from './pedestrian';
import type { Junction, Lane, Marking, Sign, Signal, VehicleSpec, Zone } from '../world/world';

/**
 * Other traffic. Vehicles drive a fixed path, deterministically, and obey
 * the rules: they keep to the limit (slowing before a lower one), keep their
 * distance (Intelligent Driver Model), stop at red and at stop signs, let
 * pedestrians cross at zebras, and never drive into anyone, the player
 * included. They are lessons, not chaos (CLAUDE.md).
 * TODO(M11): giving way at give-way and priority junctions (level maps keep
 * traffic on priority roads until then).
 */

export interface TrafficParams {
  /** Comfortable acceleration and braking, m/s². */
  accel: number;
  comfortDecel: number;
  /** Hardest braking, m/s². */
  maxDecel: number;
  /** Gap kept when standing behind something, m. */
  minGap: number;
  /** Time gap kept while driving, s. */
  timeGap: number;
  /** How far ahead a vehicle looks for obstacles, m. */
  lookAhead: number;
  /** Another road user within this sideways distance of the path is in the way, m. */
  laneHalfWidth: number;
  /** Standing time at a stop sign before going on, s. */
  stopSignSeconds: number;
  /** Indicator goes on this far before a turn, m. */
  indicateBefore: number;
  length: number;
  width: number;
}

export const DEFAULT_TRAFFIC_PARAMS: Readonly<TrafficParams> = {
  accel: 1.5,
  comfortDecel: 2.5,
  maxDecel: 8,
  minGap: 2,
  timeGap: 1.5,
  lookAhead: 60,
  laneHalfWidth: 1.6,
  stopSignSeconds: 1,
  indicateBefore: 35,
  length: 4.3,
  width: 1.8,
};

type Stop = { kind: 'signal'; signalId: string; s: number } | { kind: 'stop-sign'; s: number; junction: Vec2[] };

/** Everything about a vehicle that is fixed for the drive. */
export interface VehiclePlan {
  spec: VehicleSpec;
  path: VehiclePath;
  startS: number;
  stops: Stop[];
  zebras: { crossingId: string; s: number }[];
}

export function planVehicles(
  specs: readonly VehicleSpec[],
  lanes: readonly Lane[],
  junctions: readonly Junction[],
  signals: readonly Signal[],
  signs: readonly Sign[],
  markings: ReadonlyMap<string, Marking>,
  zebras: readonly CrossingFrame[],
): VehiclePlan[] {
  return specs.map((spec) => {
    const path = buildVehiclePath(
      spec.laneIds.map((id) => lanes.find((l) => l.id === id) as Lane),
      junctions,
      `vehicle "${spec.id}"`,
    );
    const start = projectOnPath(path, spec.start, 0, path.length);
    const stops: Stop[] = [];
    for (const sig of signals) {
      const s = crossingDistance(path, (markings.get(sig.stopLineId) as Marking).points, sig.facing + Math.PI);
      if (s !== null) stops.push({ kind: 'signal', signalId: sig.id, s });
    }
    for (const sign of signs) {
      if (sign.type !== 'stop' || !sign.stopLineId) continue;
      const s = crossingDistance(path, (markings.get(sign.stopLineId) as Marking).points, sign.facing + Math.PI);
      if (s === null) continue;
      // The junction just past the stop line.
      const ahead = poseAt(path, s + 4);
      const junction = junctions.find((j) => pointInPolygon(ahead, j.polygon));
      stops.push({ kind: 'stop-sign', s, junction: junction?.polygon ?? [] });
    }
    const zebraStops = zebras.flatMap((z) => {
      const s = entryDistance(path, z.band);
      return s === null ? [] : [{ crossingId: z.crossing.id, s }];
    });
    return { spec, path, startS: start?.s ?? 0, stops: stops.sort((a, b) => a.s - b.s), zebras: zebraStops };
  });
}

export type VehiclePhase = 'waiting' | 'driving' | 'done';

export interface VehicleState {
  id: string;
  phase: VehiclePhase;
  /** Distance along the path of the vehicle's center, m. */
  s: number;
  speed: number;
  x: number;
  y: number;
  heading: number;
  braking: boolean;
  indicator: IndicatorSide | null;
  /** Indexes into the plan's stops that this vehicle is done with (stop signs). */
  cleared: readonly number[];
  /** Time standing at the current stop sign, s. */
  standing: number;
}

export function createVehicles(plans: readonly VehiclePlan[]): VehicleState[] {
  return plans.map((plan) => {
    const pose = poseAt(plan.path, plan.startS);
    return {
      id: plan.spec.id,
      phase: 'waiting',
      s: plan.startS,
      speed: 0,
      ...pose,
      braking: false,
      indicator: null,
      cleared: [],
      standing: 0,
    };
  });
}

/** Any road user others must not drive into. */
export interface RoadUser {
  id: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
}

export interface TrafficWorld {
  zones: readonly Zone[];
  speedLimits: DefaultSpeedLimits;
  aspects: ReadonlyMap<string, Aspect>;
  pedestrians: readonly PedestrianState[];
}

/** IDM acceleration towards `desired`, given the gap (m) to the nearest obstacle and its speed. */
function idm(v: number, desired: number, gap: number, leadSpeed: number, p: TrafficParams): number {
  if (desired <= 0.01) return -p.comfortDecel;
  const free = 1 - (v / desired) ** 4;
  if (!Number.isFinite(gap)) return p.accel * free;
  if (gap <= 0.1) return -p.maxDecel;
  const sStar = p.minGap + Math.max(0, v * p.timeGap + (v * (v - leadSpeed)) / (2 * Math.sqrt(p.accel * p.comfortDecel)));
  return p.accel * (free - (sStar / gap) ** 2);
}

export function stepTraffic(
  vehicles: readonly VehicleState[],
  plans: readonly VehiclePlan[],
  player: RoadUser,
  world: TrafficWorld,
  params: TrafficParams,
  time: number,
  dt: number,
): VehicleState[] {
  return vehicles.map((v, i) => {
    const plan = plans[i] as VehiclePlan;
    if (v.phase === 'done') return v;
    if (v.phase === 'waiting') {
      const due = time >= plan.spec.startSeconds;
      const near = plan.spec.triggerDistance === null || dist(player, plan.spec.start) <= plan.spec.triggerDistance;
      return due && near ? { ...v, phase: 'driving' } : v;
    }

    const half = params.length / 2;
    const front = v.s + half;
    let gap = Infinity;
    let leadSpeed = 0;
    const obstacle = (s: number, speed = 0) => {
      const g = s - front;
      if (g < gap) {
        gap = g;
        leadSpeed = speed;
      }
    };

    // Other road users ahead on the path: the player and the other vehicles.
    const others: RoadUser[] = [player, ...vehicles.filter((o, k) => k !== i && o.phase === 'driving')];
    for (const o of others) {
      const at = projectOnPath(plan.path, o, v.s, v.s + params.lookAhead);
      if (!at || at.lateral > params.laneHalfWidth || at.s <= v.s) continue;
      const along = Math.cos(o.heading - (plan.path.headings[Math.round(at.s / PATH_STEP)] ?? 0));
      obstacle(at.s - half, Math.max(0, o.speed * along));
    }

    // Red lights: stop at the line; at amber, stop only if that is still comfortable.
    let cleared = v.cleared;
    let standing = v.standing;
    plan.stops.forEach((stop, k) => {
      if (stop.s < front - 0.5) return;
      if (stop.kind === 'signal') {
        const aspect = world.aspects.get(stop.signalId) ?? 'red';
        const toLine = stop.s - front;
        if (showsRed(aspect) || (aspect === 'amber' && toLine > (v.speed * v.speed) / (2 * params.comfortDecel))) obstacle(stop.s);
      } else if (!cleared.includes(k)) {
        // Stop sign: stand at the line, then go once the junction is clear.
        obstacle(stop.s);
        if (v.speed < 0.1 && stop.s - front < 3) {
          standing += dt;
          const clear = others.every((o) => !pointInPolygon(o, stop.junction));
          if (standing >= params.stopSignSeconds && clear) {
            cleared = [...cleared, k];
            standing = 0;
          }
        }
      }
    });

    // Zebras: wait while someone is waiting or crossing.
    for (const z of plan.zebras) {
      if (z.s < front - 0.5) continue;
      const busy = world.pedestrians.some((p) => p.crossingId === z.crossingId && (p.phase === 'waiting' || p.phase === 'crossing'));
      if (busy) obstacle(z.s - 1);
    }

    // Keep to the limit here and where the car would be after braking comfortably.
    const pose = { x: v.x, y: v.y };
    const ahead = poseAt(plan.path, v.s + (v.speed * v.speed) / (2 * params.comfortDecel) + 2);
    const desired = Math.min(
      plan.spec.speed,
      speedLimitAt(world.zones, world.speedLimits, pose, v.heading).limit,
      speedLimitAt(world.zones, world.speedLimits, ahead, ahead.heading).limit,
    );

    const a = Math.max(-params.maxDecel, Math.min(params.accel, idm(v.speed, desired, gap, leadSpeed, params)));
    const speed = Math.max(0, v.speed + a * dt);
    const s = v.s + speed * dt;
    if (s >= plan.path.length) return { ...v, phase: 'done', speed: 0, braking: false, indicator: null };
    const next = poseAt(plan.path, s);

    const turn = plan.path.spans.find((sp) => sp.turn && sp.turn !== 'straight' && sp.s1 > s && sp.s0 - (s + half) < params.indicateBefore);
    return {
      ...v,
      s,
      speed,
      ...next,
      braking: a < -0.5,
      indicator: turn ? (turn.turn as IndicatorSide) : null,
      cleared,
      standing,
    };
  });
}
