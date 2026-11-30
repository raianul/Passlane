import type { Vec2 } from '../geometry';
import { isRuleEnabled, ruleParam, type RegionRules } from '../region';
import {
  INITIAL_LANE_CHANGE_STATE,
  checkLaneChanges,
  type LaneChangeParams,
  type LaneChangeRules,
  type LaneChangeState,
} from '../rules/laneChange';
import { detectMarkingContacts } from '../rules/markingContact';
import { INITIAL_SOLID_LINE_STATE, checkSolidLines, type SolidLineState } from '../rules/solidLine';
import { RULE_IDS, type RuleEvent, type RuleHit } from '../rules/types';
import { resolveHit, type ScoringConfig } from '../scoring/config';
import { routeMaxScore } from '../scoring/maxScore';
import { INITIAL_SCORE, applyEvents, type RunEnd, type ScoreState } from '../scoring/score';
import {
  DEFAULT_CAMERA_PARAMS,
  createCamera,
  stepCamera,
  type CameraMode,
  type CameraParams,
  type CameraState,
} from '../view/camera';
import { createNavPlan, createNavState, stepNav, type NavPlan, type NavState } from '../route/navigation';
import {
  INITIAL_JUNCTION_TURN_STATE,
  checkJunctionTurns,
  type JunctionTurnContext,
  type JunctionTurnState,
} from '../rules/junctionTurns';
import {
  INITIAL_COLLISION_STATE,
  checkPedestrianCollisions,
  checkVehicleCollisions,
  type CollisionState,
} from '../rules/collision';
import { INITIAL_FOLLOWING_STATE, checkFollowing, type FollowingParams, type FollowingState } from '../rules/following';
import {
  INITIAL_GIVE_WAY_STATE,
  checkGiveWay,
  yieldApproaches,
  type GiveWayParams,
  type GiveWayState,
  type PriorityTraffic,
  type YieldApproach,
} from '../rules/giveWay';
import { INITIAL_NO_OVERTAKING_STATE, checkNoOvertaking, type NoOvertakingParams, type NoOvertakingState } from '../rules/noOvertaking';
import { INITIAL_WRONG_WAY_STATE, checkWrongWay, oneWayLanes, type WrongWayState } from '../rules/wrongWay';
import { INITIAL_ZEBRA_STATE, checkZebras, type ZebraParams, type ZebraRules, type ZebraState } from '../rules/zebra';
import {
  INITIAL_TRAFFIC_LIGHT_STATE,
  checkTrafficLights,
  type SignalApproach,
  type TrafficLightParams,
  type TrafficLightRules,
  type TrafficLightState,
} from '../rules/trafficLights';
import {
  INITIAL_STOP_SIGN_STATE,
  checkStopSigns,
  type StopApproach,
  type StopSignParams,
  type StopSignRules,
  type StopSignState,
} from '../rules/stopSign';
import { INITIAL_SPEEDING_STATE, checkSpeeding, type SpeedingParams, type SpeedingRules, type SpeedingState } from '../rules/speeding';
import { speedFromDisplay } from '../units';
import { speedLimitAt, type SpeedLimit } from '../world/speedLimits';
import { crossingFrame, type CrossingFrame } from '../world/crossing';
import { signalAspect, signalTimings, type Aspect, type SignalTiming } from '../world/signals';
import { carFront } from '../world/stopLine';
import { buildRoadGraph, type RoadGraph } from '../world/graph';
import { junctionAt, laneAt } from '../world/queries';
import type { Junction, Lane, Marking, World } from '../world/world';
import {
  DEFAULT_CAR_PARAMS,
  bodyCorners,
  createCar,
  isStopped,
  stepCar,
  wheelPositions,
  type CarInput,
  type CarParams,
  type CarState,
} from './car';
import {
  DEFAULT_TRAFFIC_PARAMS,
  createVehicles,
  planVehicles,
  stepTraffic,
  type TrafficParams,
  type VehiclePlan,
  type VehicleState,
} from './traffic';
import {
  DEFAULT_PEDESTRIAN_PARAMS,
  createPedestrians,
  stepPedestrians,
  type PedestrianParams,
  type PedestrianState,
} from './pedestrian';
import {
  DEFAULT_INDICATOR_PARAMS,
  INDICATOR_OFF,
  stepIndicator,
  type IndicatorParams,
  type IndicatorSide,
  type IndicatorState,
} from './indicator';

/**
 * One drive on one map: advances the car, indicators, camera and every rule
 * checker by one fixed step. Pure and Phaser-free, so whole drives can be tested.
 */

export interface DriveContext {
  world: World;
  region: RegionRules;
  scoring: ScoringConfig;
  carParams: CarParams;
  cameraParams: CameraParams;
  indicatorParams: IndicatorParams;
  laneChangeRules: LaneChangeRules;
  laneChangeParams: LaneChangeParams;
  junctionTurns: JunctionTurnContext;
  graph: RoadGraph;
  nav: NavPlan;
  markingsById: ReadonlyMap<string, Marking>;
  crossingFrames: ReadonlyMap<string, CrossingFrame>;
  zebras: CrossingFrame[];
  zebraRules: ZebraRules;
  zebraParams: ZebraParams;
  pedestrianParams: PedestrianParams;
  signalTimings: ReadonlyMap<string, SignalTiming>;
  signalApproaches: SignalApproach[];
  trafficLightParams: TrafficLightParams;
  trafficLightRules: TrafficLightRules;
  stopApproaches: StopApproach[];
  stopSignParams: StopSignParams;
  stopSignRules: StopSignRules;
  /** Reward points the planned route offers (CLAUDE.md, Progression). */
  maxScore: number;
  speedingParams: SpeedingParams;
  speedingRules: SpeedingRules;
  vehiclePlans: VehiclePlan[];
  trafficParams: TrafficParams;
  followingParams: FollowingParams;
  followingEnabled: boolean;
  /** Lanes of one-way roads (wrong-way rule). */
  oneWayLanes: Lane[];
  /** Lanes that end at a junction behind a give-way or stop sign. */
  yieldApproaches: YieldApproach[];
  /** Per vehicle plan: the junctions on its path, where along it, and whether it gives way there. */
  vehicleJunctions: VehicleJunction[][];
  giveWayParams: GiveWayParams;
  noOvertakingParams: NoOvertakingParams;
}

/** A junction on a vehicle's path. */
export interface VehicleJunction {
  junctionId: string;
  /** Path distance where it enters and leaves the junction, m. */
  s0: number;
  s1: number;
  /** It comes from a give-way or stop approach. */
  yields: boolean;
}

/** After leaving a junction, how long to wait for the car to settle in a lane before judging the turn, s. */
const TURN_SETTLE_SECONDS = 3;

export function createDriveContext(
  world: World,
  region: RegionRules,
  scoring: ScoringConfig,
  carParams: CarParams = DEFAULT_CAR_PARAMS,
  cameraParams: CameraParams = DEFAULT_CAMERA_PARAMS,
): DriveContext {
  // Fail at load time, not mid-drive, if config is incomplete.
  for (const [ruleId, rule] of region.rules) {
    if (rule.enabled && !scoring.has(ruleId)) throw new Error(`Rule "${ruleId}" is enabled but has no scoring entry`);
  }
  const markingsById = new Map(world.markings.map((m) => [m.id, m]));
  const laneChangeRules: LaneChangeRules = {
    noIndicator: isRuleEnabled(region, RULE_IDS.laneChangeNoIndicator),
    late: isRuleEnabled(region, RULE_IDS.laneChangeLate),
    straddling: isRuleEnabled(region, RULE_IDS.straddling),
  };
  const laneChangeParams: LaneChangeParams = {
    minLeadSeconds: laneChangeRules.late ? ruleParam(region, RULE_IDS.laneChangeLate, 'minLeadSeconds') : 0,
    maxStraddleSeconds: laneChangeRules.straddling ? ruleParam(region, RULE_IDS.straddling, 'maxSeconds') : Infinity,
  };
  const graph = buildRoadGraph(world);
  const turnLate = isRuleEnabled(region, RULE_IDS.turnLate);
  const junctionTurns: JunctionTurnContext = {
    graph,
    drivingSide: region.drivingSide,
    params: {
      minLeadSeconds: turnLate ? ruleParam(region, RULE_IDS.turnLate, 'minLeadSeconds') : 0,
      settleSeconds: TURN_SETTLE_SECONDS,
    },
    rules: {
      noIndicator: isRuleEnabled(region, RULE_IDS.turnNoIndicator),
      late: turnLate,
      wrongLane: isRuleEnabled(region, RULE_IDS.turnWrongLane),
    },
  };
  const zebraRules: ZebraRules = {
    passedCrossing: isRuleEnabled(region, RULE_IDS.zebraPassedCrossing),
    passedWaiting: isRuleEnabled(region, RULE_IDS.zebraPassedWaiting),
    stoppedOnCrossing: isRuleEnabled(region, RULE_IDS.zebraStoppedOnCrossing),
    yieldReward: isRuleEnabled(region, RULE_IDS.zebraYield),
  };
  const crossingFrames = new Map(world.crossings.map((c) => [c.id, crossingFrame(c)]));
  const stopLinePoints = (id: string) => (markingsById.get(id) as Marking).points;
  const trafficLightRules: TrafficLightRules = {
    redRun: isRuleEnabled(region, RULE_IDS.signalRedRun),
    stoppedPastLine: isRuleEnabled(region, RULE_IDS.signalStoppedPastLine),
    amberRun: isRuleEnabled(region, RULE_IDS.signalAmberRun),
    stoppedAtRed: isRuleEnabled(region, RULE_IDS.signalStoppedAtRed),
  };
  const stopSignRules: StopSignRules = {
    noStop: isRuleEnabled(region, RULE_IDS.stopSignNoStop),
    correctStop: isRuleEnabled(region, RULE_IDS.stopSignCorrect),
  };
  const stopParamsRule = stopSignRules.noStop ? RULE_IDS.stopSignNoStop : null;
  const nav = createNavPlan(graph, world.route, region.drivingSide);
  const zebras = [...crossingFrames.values()].filter((f) => f.crossing.type === 'zebra');
  const stopApproaches: StopApproach[] = world.signs
    .filter((sign) => sign.type === 'stop' && sign.stopLineId !== null)
    .map((sign) => ({ signId: sign.id, stopLine: stopLinePoints(sign.stopLineId as string), travelHeading: sign.facing + Math.PI }));
  const maxScore = routeMaxScore({
    path: createNavState(nav, world.spawn.position).path,
    drivingSide: region.drivingSide,
    zebrasWithPedestrians: zebras.filter((z) => world.pedestrians.some((p) => p.crossingId === z.crossing.id)),
    stopApproaches,
    rewardPoints: (ruleId) => {
      const entry = scoring.get(ruleId);
      return isRuleEnabled(region, ruleId) && entry?.severity === 'reward' ? entry.points : 0;
    },
  });
  const speedingRules: SpeedingRules = {
    minor: isRuleEnabled(region, RULE_IDS.speedOverMinor),
    serious: isRuleEnabled(region, RULE_IDS.speedOverSerious),
  };
  // Margins are in the region's speed unit in rules.json; the sim works in m/s.
  const speedingParams: SpeedingParams = {
    minorOver: speedingRules.minor ? speedFromDisplay(ruleParam(region, RULE_IDS.speedOverMinor, 'overBy'), region.speedUnit) : Infinity,
    seriousOver: speedingRules.serious
      ? speedFromDisplay(ruleParam(region, RULE_IDS.speedOverSerious, 'overBy'), region.speedUnit)
      : Infinity,
    minSeconds: speedingRules.minor ? ruleParam(region, RULE_IDS.speedOverMinor, 'minSeconds') : 0,
  };
  const followingEnabled = isRuleEnabled(region, RULE_IDS.followingTooClose);
  const trafficParams: TrafficParams = { ...DEFAULT_TRAFFIC_PARAMS, length: carParams.length, width: carParams.width };
  const vehiclePlans = planVehicles(world.vehicles, world.lanes, world.junctions, world.signals, world.signs, markingsById, zebras);
  const approaches = yieldApproaches(world.lanes, world.signs, world.junctions);
  const giveWayEnabled = isRuleEnabled(region, RULE_IDS.giveWayFailed);
  const noOvertakingEnabled = isRuleEnabled(region, RULE_IDS.noOvertaking);
  return {
    world,
    region,
    scoring,
    carParams,
    cameraParams,
    indicatorParams: DEFAULT_INDICATOR_PARAMS,
    laneChangeRules,
    laneChangeParams,
    junctionTurns,
    graph,
    nav,
    markingsById,
    crossingFrames,
    zebras,
    zebraRules,
    zebraParams: {
      approachMeters: zebraRules.yieldReward ? ruleParam(region, RULE_IDS.zebraYield, 'approachMeters') : 0,
    },
    pedestrianParams: DEFAULT_PEDESTRIAN_PARAMS,
    signalTimings: signalTimings(world),
    signalApproaches: world.signals.map((sig) => ({
      signalId: sig.id,
      stopLine: stopLinePoints(sig.stopLineId),
      travelHeading: sig.facing + Math.PI,
      junction: (world.junctions.find((j) => j.id === sig.junctionId) as Junction).polygon,
    })),
    trafficLightParams: {
      comfortDecel: trafficLightRules.amberRun ? ruleParam(region, RULE_IDS.signalAmberRun, 'comfortDecel') : 0,
      reactionSeconds: trafficLightRules.amberRun ? ruleParam(region, RULE_IDS.signalAmberRun, 'reactionSeconds') : 0,
      stopZoneMeters: trafficLightRules.stoppedAtRed ? ruleParam(region, RULE_IDS.signalStoppedAtRed, 'stopZoneMeters') : 0,
    },
    trafficLightRules,
    stopApproaches,
    stopSignParams: {
      stopZoneMeters: stopParamsRule ? ruleParam(region, stopParamsRule, 'stopZoneMeters') : 0,
      passMeters: stopParamsRule ? ruleParam(region, stopParamsRule, 'passMeters') : 0,
    },
    stopSignRules,
    maxScore,
    speedingParams,
    speedingRules,
    vehiclePlans,
    trafficParams,
    followingParams: {
      minSeconds: followingEnabled ? ruleParam(region, RULE_IDS.followingTooClose, 'minSeconds') : 0,
      holdSeconds: followingEnabled ? ruleParam(region, RULE_IDS.followingTooClose, 'holdSeconds') : 0,
      minSpeed: followingEnabled ? speedFromDisplay(ruleParam(region, RULE_IDS.followingTooClose, 'minSpeed'), region.speedUnit) : 0,
      carLength: carParams.length,
    },
    followingEnabled,
    oneWayLanes: oneWayLanes(world.lanes),
    yieldApproaches: approaches,
    vehicleJunctions: vehiclePlans.map((plan) =>
      plan.path.spans.flatMap((span, i) => {
        if (span.junctionId === null) return [];
        const before = plan.path.spans[i - 1]?.laneId ?? null;
        const yields = approaches.some((a) => a.laneId === before && a.junctionId === span.junctionId);
        return [{ junctionId: span.junctionId, s0: span.s0, s1: span.s1, yields }];
      }),
    ),
    giveWayParams: { gapSeconds: giveWayEnabled ? ruleParam(region, RULE_IDS.giveWayFailed, 'gapSeconds') : 0 },
    noOvertakingParams: {
      minSpeed: noOvertakingEnabled ? speedFromDisplay(ruleParam(region, RULE_IDS.noOvertaking, 'minSpeed'), region.speedUnit) : 0,
    },
  };
}

/** Where the other vehicles are relative to a junction, for the give-way check. */
export function trafficAtJunction(ctx: DriveContext, vehicles: readonly VehicleState[], junctionId: string): PriorityTraffic[] {
  const half = ctx.trafficParams.length / 2;
  return vehicles.flatMap((v, i) => {
    if (v.phase !== 'driving') return [];
    return (ctx.vehicleJunctions[i] ?? [])
      .filter((j) => j.junctionId === junctionId)
      .map((j) => {
        const front = v.s + half;
        const rear = v.s - half;
        let secondsToJunction: number | null = null;
        if (front >= j.s0 && rear <= j.s1) secondsToJunction = 0;
        else if (front < j.s0 && v.speed > 0.1) secondsToJunction = (j.s0 - front) / v.speed;
        return { secondsToJunction, yields: j.yields };
      });
  });
}

export interface DriveState {
  /** Sim time since the drive started, s. */
  time: number;
  car: CarState;
  indicator: IndicatorState;
  camera: CameraState;
  wheels: Vec2[];
  solidLine: SolidLineState;
  laneChange: LaneChangeState;
  junctionTurns: JunctionTurnState;
  nav: NavState;
  pedestrians: PedestrianState[];
  zebra: ZebraState;
  collisions: CollisionState;
  /** Aspect of every traffic light, by signal ID. */
  signalAspects: ReadonlyMap<string, Aspect>;
  trafficLights: TrafficLightState;
  stopSigns: StopSignState;
  /** The limit where the car is now. */
  speedLimit: SpeedLimit;
  speeding: SpeedingState;
  vehicles: VehicleState[];
  vehicleCollisions: CollisionState;
  following: FollowingState;
  wrongWay: WrongWayState;
  giveWay: GiveWayState;
  noOvertaking: NoOvertakingState;
  score: ScoreState;
  /** Set when the run is over; the drive no longer advances. */
  ended: RunEnd | null;
}

function aspectsAt(ctx: DriveContext, time: number): Map<string, Aspect> {
  return new Map(ctx.world.signals.map((sig) => [sig.id, signalAspect(sig, ctx.signalTimings, time)]));
}

export function createDriveState(ctx: DriveContext, cameraMode: CameraMode): DriveState {
  const { position, heading } = ctx.world.spawn;
  const car = createCar(position.x, position.y, heading);
  return {
    time: 0,
    car,
    indicator: INDICATOR_OFF,
    camera: createCamera(cameraMode, heading),
    wheels: wheelPositions(car, ctx.carParams),
    solidLine: INITIAL_SOLID_LINE_STATE,
    laneChange: INITIAL_LANE_CHANGE_STATE,
    junctionTurns: INITIAL_JUNCTION_TURN_STATE,
    nav: createNavState(ctx.nav, position),
    pedestrians: createPedestrians(ctx.world.pedestrians, ctx.crossingFrames),
    zebra: INITIAL_ZEBRA_STATE,
    collisions: INITIAL_COLLISION_STATE,
    signalAspects: aspectsAt(ctx, 0),
    trafficLights: INITIAL_TRAFFIC_LIGHT_STATE,
    stopSigns: INITIAL_STOP_SIGN_STATE,
    speedLimit: speedLimitAt(ctx.world.zones, ctx.region.speedLimits, position, heading),
    speeding: INITIAL_SPEEDING_STATE,
    vehicles: createVehicles(ctx.vehiclePlans),
    vehicleCollisions: INITIAL_COLLISION_STATE,
    following: INITIAL_FOLLOWING_STATE,
    wrongWay: INITIAL_WRONG_WAY_STATE,
    giveWay: INITIAL_GIVE_WAY_STATE,
    noOvertaking: INITIAL_NO_OVERTAKING_STATE,
    score: INITIAL_SCORE,
    ended: null,
  };
}

export interface DriveInput {
  car: CarInput;
  /** Indicator stalk tap this step, if any. */
  indicatorTap: IndicatorSide | null;
  cameraMode: CameraMode;
}

export interface DriveStepResult {
  state: DriveState;
  events: RuleEvent[];
}

export function stepDrive(state: DriveState, input: DriveInput, ctx: DriveContext, dt: number): DriveStepResult {
  if (state.ended) return { state, events: [] };
  const time = state.time + dt;
  const car = stepCar(state.car, input.car, ctx.carParams, dt);
  const indicator = stepIndicator(state.indicator, input.indicatorTap, car.heading, car.steerAngle, time, ctx.indicatorParams);
  const wheels = wheelPositions(car, ctx.carParams);
  // Lights first: traffic reacts to them.
  const signalAspects = aspectsAt(ctx, time);
  const vehicles = stepTraffic(
    state.vehicles,
    ctx.vehiclePlans,
    { id: 'player', x: car.x, y: car.y, heading: car.heading, speed: car.speed },
    { zones: ctx.world.zones, speedLimits: ctx.region.speedLimits, aspects: signalAspects, pedestrians: state.pedestrians },
    ctx.trafficParams,
    time,
    dt,
  );
  const driving = vehicles.filter((v) => v.phase === 'driving');
  const pedestrians = stepPedestrians(
    state.pedestrians,
    ctx.world.pedestrians,
    ctx.crossingFrames,
    car,
    ctx.carParams,
    ctx.pedestrianParams,
    time,
    dt,
    driving,
  );

  const lane = laneAt(ctx.world, car, car.heading);
  const camera = stepCamera(
    state.camera,
    { mode: input.cameraMode, carHeading: car.heading, roadHeading: lane?.heading ?? null, frozen: car.gear === 'R' },
    ctx.cameraParams,
    dt,
  );

  const hits: RuleHit[] = [];
  const contacts = detectMarkingContacts(state.wheels, wheels, ctx.world.markings);

  let solidLine = state.solidLine;
  if (isRuleEnabled(ctx.region, RULE_IDS.solidLine)) {
    const result = checkSolidLines(solidLine, contacts, ctx.markingsById);
    solidLine = result.state;
    hits.push(...result.hits);
  }

  const laneResult = checkLaneChanges(
    state.laneChange,
    contacts,
    ctx.markingsById,
    car,
    indicator,
    time,
    ctx.laneChangeParams,
    ctx.laneChangeRules,
  );
  hits.push(...laneResult.hits);

  const junction = junctionAt(ctx.world, car);
  const turnResult = checkJunctionTurns(state.junctionTurns, car, lane, junction, indicator, time, ctx.junctionTurns);
  hits.push(...turnResult.hits);

  const zebraResult = checkZebras(
    state.zebra,
    ctx.zebras,
    { ...car, frontOffset: ctx.carParams.length / 2, stopped: isStopped(car, ctx.carParams), wheels },
    pedestrians,
    ctx.zebraParams,
    ctx.zebraRules,
  );
  hits.push(...zebraResult.hits);

  const collisionResult = checkPedestrianCollisions(
    state.collisions,
    bodyCorners(car, ctx.carParams),
    pedestrians,
    ctx.pedestrianParams.radius,
  );
  hits.push(...collisionResult.hits);

  const vehicleCollisionResult = checkVehicleCollisions(
    state.vehicleCollisions,
    bodyCorners(car, ctx.carParams),
    driving.map((v) => ({ id: v.id, body: bodyCorners(v, ctx.carParams) })),
  );
  hits.push(...vehicleCollisionResult.hits);
  const followingResult = checkFollowing(state.following, car, driving, time, ctx.followingParams, ctx.followingEnabled);
  hits.push(...followingResult.hits);

  const stopped = isStopped(car, ctx.carParams);
  const front = carFront(car, ctx.carParams.length);
  const lightResult = checkTrafficLights(
    state.trafficLights,
    ctx.signalApproaches,
    signalAspects,
    { heading: car.heading, speed: car.speed, stopped, front },
    ctx.trafficLightParams,
    ctx.trafficLightRules,
  );
  hits.push(...lightResult.hits);

  const stopResult = checkStopSigns(state.stopSigns, ctx.stopApproaches, { heading: car.heading, stopped, front }, ctx.stopSignParams, ctx.stopSignRules);
  hits.push(...stopResult.hits);

  const speedLimit = speedLimitAt(ctx.world.zones, ctx.region.speedLimits, car, car.heading);
  const speedingResult = checkSpeeding(state.speeding, car.speed, speedLimit.limit, { x: car.x, y: car.y }, time, ctx.speedingParams, ctx.speedingRules);
  hits.push(...speedingResult.hits);

  const wrongWayResult = checkWrongWay(state.wrongWay, car, ctx.oneWayLanes);
  hits.push(...wrongWayResult.hits);
  const giveWayResult = checkGiveWay(
    state.giveWay,
    car,
    lane?.lane.id ?? null,
    junction?.id ?? null,
    ctx.yieldApproaches,
    (id) => trafficAtJunction(ctx, vehicles, id),
    ctx.giveWayParams,
  );
  hits.push(...giveWayResult.hits);
  const noOvertakingResult = checkNoOvertaking(state.noOvertaking, car, driving, ctx.world.zones, ctx.noOvertakingParams);
  hits.push(...noOvertakingResult.hits);

  const navResult = stepNav(state.nav, { car, lane: lane?.lane ?? null, pass: turnResult.pass, time }, ctx.nav);
  hits.push(...navResult.hits);

  // Only rules the region enables are scored.
  const events = hits.filter((h) => isRuleEnabled(ctx.region, h.ruleId)).map((hit) => resolveHit(ctx.scoring, hit));
  const score = applyEvents(state.score, events);
  // A critical fault ends the run at once (CLAUDE.md, Scoring); so does reaching the finish.
  const ended: RunEnd | null = events.some((e) => e.severity === 'critical')
    ? 'critical'
    : navResult.nav.arrived && ctx.nav.hasFinish
      ? 'arrived'
      : null;

  return {
    state: {
      time,
      car,
      indicator,
      camera,
      wheels,
      solidLine,
      laneChange: laneResult.state,
      junctionTurns: turnResult.state,
      nav: navResult.nav,
      pedestrians,
      zebra: zebraResult.state,
      collisions: collisionResult.state,
      signalAspects,
      trafficLights: lightResult.state,
      stopSigns: stopResult.state,
      speedLimit,
      speeding: speedingResult.state,
      vehicles,
      vehicleCollisions: vehicleCollisionResult.state,
      following: followingResult.state,
      wrongWay: wrongWayResult.state,
      giveWay: giveWayResult.state,
      noOvertaking: noOvertakingResult.state,
      score,
      ended,
    },
    events,
  };
}
