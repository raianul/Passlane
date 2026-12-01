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
import type { Junction, JunctionPriority, Lane, Marking, Sign, Signal, VehicleSpec, Zone } from '../world/world';
import type { Approach, OtherAtJunction } from '../rules/giveWay';
import { mustYield, type JunctionMove, type PriorityRules } from '../rules/priority';

/**
 * Other traffic. Vehicles drive a fixed path, deterministically, and obey
 * the rules: they keep to the limit (slowing before a lower one), keep their
 * distance (Intelligent Driver Model), stop at red and at stop signs, let
 * pedestrians cross at zebras, give way at junctions by the same rules as
 * the player (priority.ts: signs, the priority side, oncoming traffic when
 * turning across it), and never drive into anyone, the player included.
 * They are lessons, not chaos (CLAUDE.md).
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
  /** Lets anyone with priority go first who is in the junction or due within this time, s. */
  yieldGapSeconds: number;
  /** Waiting this long at a give-way-to-the-right junction where everyone waits, it goes first, s. */
  deadlockSeconds: number;
  /** Looks for traffic to give way to from this far before a junction, m. */
  yieldLookAhead: number;
  length: number;
  width: number;
  /** A cyclist: body size, m, and gentler acceleration and braking, m/s². */
  bike: { length: number; width: number; accel: number; comfortDecel: number };
  /** A bus: body size, m. */
  bus: { length: number; width: number };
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
  yieldGapSeconds: 7,
  deadlockSeconds: 4,
  yieldLookAhead: 40,
  length: 4.3,
  width: 1.8,
  bike: { length: 1.8, width: 0.6, accel: 1, comfortDecel: 2 },
  bus: { length: 12, width: 2.55 },
};

type Stop = { kind: 'signal'; signalId: string; s: number } | { kind: 'stop-sign'; s: number; junction: Vec2[] };

/** Everything about a vehicle that is fixed for the drive. */
export interface VehiclePlan {
  spec: VehicleSpec;
  path: VehiclePath;
  startS: number;
  stops: Stop[];
  zebras: { crossingId: string; s: number }[];
  /** The junctions on the path, in order. */
  junctions: VehicleJunction[];
  /** Body size, m. */
  body: { length: number; width: number };
  /** Starts on a motorway: it appears already at its speed (nobody stands on the motorway). */
  rolling: boolean;
}

/** A junction on a vehicle's path. */
export interface VehicleJunction {
  junctionId: string;
  priority: JunctionPriority;
  /** Path distance where it enters and leaves the junction, m. */
  s0: number;
  s1: number;
  move: JunctionMove;
}

/**
 * Seconds until a road user enters a junction `distance` m ahead at `speed`.
 * One standing just before it (at a light, say) is about to pull away: it
 * counts as due soon. Further back, standing still, it isn't coming yet (null).
 */
export function secondsToEnter(distance: number, speed: number): number | null {
  const atSpeed = speed > 0.1 ? distance / speed : null;
  if (distance > STANDING_NEAR) return atSpeed;
  // Pulling away from the line: never later than the standing estimate (no jump as it starts to roll).
  const pullingAway = distance / PULL_AWAY_SPEED + PULL_AWAY_DELAY;
  return atSpeed === null ? pullingAway : Math.min(atSpeed, pullingAway);
}

/** A road user standing this close before a junction is about to enter it, m... */
const STANDING_NEAR = 6;
/** ...after this delay, at about this speed. */
const PULL_AWAY_DELAY = 1;
const PULL_AWAY_SPEED = 2;

/** Seconds until a vehicle's front enters a junction on its path: 0 while it is in it, null when it isn't coming (or is past). */
export function secondsToJunction(v: Pick<VehicleState, 's' | 'speed'>, j: VehicleJunction, length: number): number | null {
  const front = v.s + length / 2;
  const rear = v.s - length / 2;
  if (front >= j.s0 && rear <= j.s1) return 0;
  if (front < j.s0) return secondsToEnter(j.s0 - front, v.speed);
  return null;
}

export function planVehicles(
  specs: readonly VehicleSpec[],
  lanes: readonly Lane[],
  junctions: readonly Junction[],
  signals: readonly Signal[],
  signs: readonly Sign[],
  markings: ReadonlyMap<string, Marking>,
  zebras: readonly CrossingFrame[],
  approaches: readonly Approach[],
  params: TrafficParams = DEFAULT_TRAFFIC_PARAMS,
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
    const vehicleJunctions = path.spans.flatMap((span, k): VehicleJunction[] => {
      const junction = junctions.find((j) => j.id === span.junctionId);
      if (!junction) return [];
      const before = path.spans[k - 1]?.laneId ?? null;
      const approach = approaches.find((a) => a.laneId === before && a.junctionId === junction.id);
      const move: JunctionMove = {
        entryHeading: approach?.heading ?? poseAt(path, span.s0).heading,
        turn: span.turn,
        signed: approach?.signed ?? false,
        bike: spec.kind === 'bike',
      };
      return [{ junctionId: junction.id, priority: junction.priority, s0: span.s0, s1: span.s1, move }];
    });
    const body =
      spec.kind === 'bike'
        ? { length: params.bike.length, width: params.bike.width }
        : spec.kind === 'bus'
          ? { ...params.bus }
          : { length: params.length, width: params.width };
    const rolling = !spec.parked && (spec.atSpeed === true || lanes.find((l) => l.id === spec.laneIds[0])?.motorway === true);
    return { spec, path, startS: start?.s ?? 0, stops: stops.sort((a, b) => a.s - b.s), zebras: zebraStops, junctions: vehicleJunctions, body, rolling };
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
  /** Time spent waiting to give way at the next junction, s (for breaking a deadlock). */
  yielding: number;
  /** The junction where it took its turn to break a deadlock, or null. */
  waved: string | null;
  /** How long it has stood still, s. */
  stuck: number;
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
      yielding: 0,
      waved: null,
      stuck: 0,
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

/** The player's movement at the junction they are in or heading for, for others to give way (or not). */
export interface PlayerAtJunction extends OtherAtJunction {
  junctionId: string;
}

export interface TrafficWorld {
  zones: readonly Zone[];
  speedLimits: DefaultSpeedLimits;
  /** The most the weather allows, m/s (Infinity: no cap). */
  weatherCap: number;
  aspects: ReadonlyMap<string, Aspect>;
  pedestrians: readonly PedestrianState[];
  priority: PriorityRules;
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

/** Slower than this counts as standing still, m/s. */
const STILL = 0.3;
/** Taking its turn in a deadlock, nobody else may be due in the junction within this time, s. */
const CLEAR_SECONDS = 3;
/** Flow traffic (generated, appearing at speed) stuck this long leaves the road: a jam never blocks a route for good, s. */
const STUCK_SECONDS = 40;

/** A vehicle appears only when nobody is within this distance of its start point, m. */
const SPAWN_CLEARANCE = 12;

export function stepTraffic(
  vehicles: readonly VehicleState[],
  plans: readonly VehiclePlan[],
  player: RoadUser & { junction: PlayerAtJunction | null },
  world: TrafficWorld,
  params: TrafficParams,
  time: number,
  dt: number,
): VehicleState[] {
  return vehicles.map((v, i) => {
    const plan = plans[i] as VehiclePlan;
    if (v.phase === 'done') return v;
    // Parked (or a bus at its stop): there from the start, never moving.
    if (plan.spec.parked) return v.phase === 'driving' ? v : { ...v, phase: 'driving', speed: 0 };
    if (v.phase === 'waiting') {
      const due = time >= plan.spec.startSeconds;
      const near = plan.spec.triggerDistance === null || dist(player, plan.spec.start) <= plan.spec.triggerDistance;
      if (!due || !near) return v;
      // Coming up behind the player: only once the player is far enough past the start point.
      const behind = plan.spec.behindPlayer;
      if (behind !== undefined && (player.x - v.x) * Math.cos(v.heading) + (player.y - v.y) * Math.sin(v.heading) < behind) return v;
      // Flow traffic (appearing at speed) never appears on top of anyone: it waits until the spot is clear.
      const clear = (u: { x: number; y: number }) => Math.hypot(u.x - v.x, u.y - v.y) > SPAWN_CLEARANCE;
      if (plan.spec.atSpeed && (!clear(player) || vehicles.some((o, k) => k !== i && o.phase === 'driving' && !(plans[k] as VehiclePlan).spec.parked && !clear(o)))) return v;
      const speed = plan.rolling ? Math.min(plan.spec.speed, speedLimitAt(world.zones, world.speedLimits, v, v.heading, world.weatherCap).limit) : 0;
      return { ...v, phase: 'driving', speed };
    }

    const half = plan.body.length / 2;
    // A cyclist pulls away and brakes more gently than a car.
    const p = plan.spec.kind === 'bike' ? { ...params, accel: params.bike.accel, comfortDecel: params.bike.comfortDecel } : params;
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
    let yielding = v.yielding;
    let waved = v.waved;
    plan.stops.forEach((stop, k) => {
      if (stop.s < front - 0.5) return;
      if (stop.kind === 'signal') {
        const aspect = world.aspects.get(stop.signalId) ?? 'red';
        const toLine = stop.s - front;
        if (showsRed(aspect) || (aspect === 'amber' && toLine > (v.speed * v.speed) / (2 * p.comfortDecel))) obstacle(stop.s);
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

    // Give way at the next junction: wait before it while someone with priority is in it or due soon.
    const nextJunction = plan.junctions.find((j) => j.s1 > front);
    if (nextJunction && front < nextJunction.s0 - 0.5 && nextJunction.s0 - front < params.yieldLookAhead) {
      const atJunction: OtherAtJunction[] = vehicles.flatMap((o, k) => {
        if (k === i || o.phase !== 'driving') return [];
        return (plans[k] as VehiclePlan).junctions
          .filter((j) => j.junctionId === nextJunction.junctionId)
          .map((j) => ({ move: j.move, secondsToJunction: secondsToJunction(o, j, (plans[k] as VehiclePlan).body.length), standing: o.speed < STILL, waited: o.yielding, rank: k }));
      });
      if (player.junction?.junctionId === nextJunction.junctionId) atJunction.push(player.junction);
      const blockers = atJunction.filter(
        (o) =>
          o.secondsToJunction !== null &&
          o.secondsToJunction < params.yieldGapSeconds &&
          mustYield(nextJunction.move, o.move, nextJunction.priority, world.priority) !== null,
      );
      // A give-way-to-the-right deadlock (everyone waiting for the one on their right): after a while,
      // when everyone this car waits for is standing still, the one that has waited longest goes first
      // (ties in a fixed order), as drivers settle it with a wave. The player is never waved past.
      const waitedLonger = (o: OtherAtJunction) => o.waited !== undefined && (o.waited < yielding || (o.waited === yielding && (o.rank ?? -1) > i));
      const deadlocked =
        waved === nextJunction.junctionId ||
        (nextJunction.priority === 'give-way-right' &&
          yielding > params.deadlockSeconds &&
          v.speed < STILL &&
          blockers.every((o) => o.standing === true && waitedLonger(o)) &&
          // Only when nobody at all is moving into the junction, so two never go at once.
          atJunction.every((o) => o.standing === true || o.secondsToJunction === null || o.secondsToJunction > CLEAR_SECONDS));
      // Once it has taken its turn it drives through (it doesn't stop again because the others look on).
      if (deadlocked && blockers.length > 0) waved = nextJunction.junctionId;
      if (blockers.length > 0 && !deadlocked) {
        obstacle(nextJunction.s0 - 0.5);
        yielding += dt;
      } else if (blockers.length === 0) yielding = 0;
    }

    // Keep to the limit here and where the car would be after braking comfortably.
    const pose = { x: v.x, y: v.y };
    const ahead = poseAt(plan.path, v.s + (v.speed * v.speed) / (2 * p.comfortDecel) + 2);
    const desired = Math.min(
      plan.spec.speed,
      speedLimitAt(world.zones, world.speedLimits, pose, v.heading, world.weatherCap).limit,
      speedLimitAt(world.zones, world.speedLimits, ahead, ahead.heading, world.weatherCap).limit,
    );

    const a = Math.max(-params.maxDecel, Math.min(p.accel, idm(v.speed, desired, gap, leadSpeed, p)));
    const speed = Math.max(0, v.speed + a * dt);
    const s = v.s + speed * dt;
    if (s >= plan.path.length) return { ...v, phase: 'done', speed: 0, braking: false, indicator: null };
    const stuck = speed < STILL ? v.stuck + dt : 0;
    if (plan.spec.atSpeed && stuck > STUCK_SECONDS) return { ...v, phase: 'done', speed: 0, braking: false, indicator: null };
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
      yielding,
      waved,
      stuck,
    };
  });
}
