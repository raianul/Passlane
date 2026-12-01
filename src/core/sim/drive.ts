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
  junctionApproaches,
  type Approach,
  type GiveWayParams,
  type GiveWayState,
  type OtherAtJunction,
} from '../rules/giveWay';
import type { PriorityRules } from '../rules/priority';
import { angleDiff } from '../math';
import { pointAtDistance, distanceAlong, pointInPolygon, polylineLength, projectOnPolyline } from '../geometry';
import { INITIAL_NO_OVERTAKING_STATE, checkNoOvertaking, type NoOvertakingParams, type NoOvertakingState } from '../rules/noOvertaking';
import { DEFAULT_HAZARD_TIMING, createHazards, hazardActors, stepHazards, type HazardContext, type HazardParams, type HazardState } from '../events/hazards';
import { INITIAL_BUS_STOP_STATE, checkBusStops, type BusStopParams, type BusStopState } from '../rules/busStop';
import { INITIAL_MOTORWAY_STATE, auxiliaryLanes, checkMotorway, type MotorwayContext, type MotorwayState } from '../rules/motorway';
import { poseAt } from '../world/vehiclePath';
import { INITIAL_BIKE_LANE_STATE, bikeLaneAt, checkBikeLane, type BikeLaneParams, type BikeLaneState } from '../rules/bikeLane';
import {
  INITIAL_CYCLIST_PASSING_STATE,
  checkCyclistPassing,
  type Cyclist,
  type CyclistPassingParams,
  type CyclistPassingState,
} from '../rules/cyclistPassing';
import { INITIAL_OFF_ROAD_STATE, checkOffRoad, type OffRoadState } from '../rules/offRoad';
import { INITIAL_TURN_PEDESTRIAN_STATE, checkTurnPedestrians, type TurnPedestrianState } from '../rules/turnPedestrians';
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
import { INITIAL_BREAKDOWN_STATE, checkBreakdown, engineDead, type BreakdownParams, type BreakdownRules, type BreakdownState } from '../rules/breakdown';
import { checkEmergencyStop, initialEmergencyStop, type EmergencyStopParams, type EmergencyStopRules, type EmergencyStopState } from '../rules/emergencyStop';
import { INITIAL_TUNNEL_STATE, checkTunnel, type TunnelRules, type TunnelState } from '../rules/tunnel';
import { INITIAL_WARNING_LAMP_STATE, atRoadSide, checkWarningLamp, type WarningLampParams, type WarningLampRules, type WarningLampState } from '../rules/warningLamp';
import { INITIAL_ECO_STATE, checkEco, type EcoParams, type EcoRules, type EcoState } from '../rules/eco';
import { DEFAULT_FUEL_PARAMS, INITIAL_FUEL, averageConsumption, fuelRate, stepFuel, type FuelParams, type FuelState } from './fuel';
import { INITIAL_LOW_BEAM_STATE, checkLowBeam, lowBeamRequired, weatherSpeedCap, type LowBeamParams, type LowBeamRules, type LowBeamState } from '../rules/weather';
import { INITIAL_SPEEDING_STATE, checkSpeeding, type SpeedingParams, type SpeedingRules, type SpeedingState } from '../rules/speeding';
import { speedFromDisplay } from '../units';
import { speedLimitAt, type SpeedLimit } from '../world/speedLimits';
import { crossingFrame, type CrossingFrame } from '../world/crossing';
import { signalAspect, signalTimings, type Aspect, type SignalTiming } from '../world/signals';
import { carFront } from '../world/stopLine';
import { buildRoadGraph, type RoadGraph } from '../world/graph';
import { junctionAt, laneAt, type LaneMatch } from '../world/queries';
import type { Junction, Lane, Marking, World } from '../world/world';
import {
  DEFAULT_CAR_PARAMS,
  bodyCorners,
  createCar,
  driveAcceleration,
  isStopped,
  stepCar,
  wetCarParams,
  wheelPositions,
  type CarInput,
  type CarParams,
  type CarState,
} from './car';
import {
  DEFAULT_TRAFFIC_PARAMS,
  createVehicles,
  planVehicles,
  secondsToEnter,
  secondsToJunction,
  stepTraffic,
  type PlayerAtJunction,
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
  /** Every lane that ends at a junction: its direction there and whether a give-way or stop sign applies. */
  approaches: Approach[];
  priorityRules: PriorityRules;
  giveWayParams: GiveWayParams;
  noOvertakingParams: NoOvertakingParams;
  bikeLaneParams: BikeLaneParams;
  cyclistPassingParams: CyclistPassingParams;
  hazards: HazardContext;
  hazardParams: HazardParams;
  busStopParams: BusStopParams;
  motorway: MotorwayContext;
  /** The most the weather allows, m/s (Infinity: no cap). */
  weatherCap: number;
  /** Speeding over the weather cap (its own rules). */
  fogSpeedingRules: SpeedingRules;
  /** Whether the weather calls for low beam. */
  lowBeamRequired: boolean;
  lowBeamParams: LowBeamParams;
  lowBeamRules: LowBeamRules;
  /** Eco-driving route (level 5): engine starts off, eco rules run. */
  eco: boolean;
  ecoParams: EcoParams;
  ecoRules: EcoRules;
  /** Finishing at or under this average earns the economical-driving reward, l/100 km; null for none. */
  fuelTarget: number | null;
  fuelParams: FuelParams;
  warningLampParams: WarningLampParams;
  warningLampRules: WarningLampRules;
  tunnelRules: TunnelRules;
  emergencyStopParams: EmergencyStopParams;
  emergencyStopRules: EmergencyStopRules;
  breakdownParams: BreakdownParams;
  breakdownRules: BreakdownRules;
  /** How far back along the road the warning triangle is set down, m, and on a motorway. */
  triangleDistance: number;
  motorwayTriangleDistance: number;
}

const FOG_SPEEDING_IDS = { minor: RULE_IDS.fogSpeedMinor, serious: RULE_IDS.fogSpeedSerious };

/** Moving this fast counts as having pulled away (low beam), m/s. */
const LOW_BEAM_MIN_SPEED = 1;

/** After leaving a junction, how long to wait for the car to settle in a lane before judging the turn, s. */
const TURN_SETTLE_SECONDS = 3;

export function createDriveContext(
  world: World,
  region: RegionRules,
  scoring: ScoringConfig,
  dryCarParams: CarParams = DEFAULT_CAR_PARAMS,
  cameraParams: CameraParams = DEFAULT_CAMERA_PARAMS,
): DriveContext {
  // Fail at load time, not mid-drive, if config is incomplete.
  for (const [ruleId, rule] of region.rules) {
    if (rule.enabled && !scoring.has(ruleId)) throw new Error(`Rule "${ruleId}" is enabled but has no scoring entry`);
  }
  const carParams = world.weather.kind === 'rain' ? wetCarParams(dryCarParams) : dryCarParams;
  const fogSpeedingRules: SpeedingRules = {
    minor: isRuleEnabled(region, RULE_IDS.fogSpeedMinor),
    serious: isRuleEnabled(region, RULE_IDS.fogSpeedSerious),
  };
  const weatherCap = fogSpeedingRules.minor || fogSpeedingRules.serious
    ? weatherSpeedCap(
        world.weather,
        ruleParam(region, RULE_IDS.fogSpeedMinor, 'visibilityM'),
        speedFromDisplay(ruleParam(region, RULE_IDS.fogSpeedMinor, 'maxSpeed'), region.speedUnit),
      )
    : Infinity;
  const lowBeamRules: LowBeamRules = { reward: isRuleEnabled(region, RULE_IDS.lowBeamOn), missing: isRuleEnabled(region, RULE_IDS.lowBeamMissing) };
  const lowBeamParams: LowBeamParams = {
    lowBeamVisibility: lowBeamRules.missing ? ruleParam(region, RULE_IDS.lowBeamMissing, 'visibilityM') : 0,
    minSpeed: LOW_BEAM_MIN_SPEED,
  };
  // Low beam in fog or heavy rain (§17 Abs. 3), and at dusk (§17 Abs. 1).
  const needsLowBeam = lowBeamRequired(world.weather, lowBeamParams.lowBeamVisibility) || world.daylight === 'dusk';
  const breakdownRules: BreakdownRules = {
    hazardLights: isRuleEnabled(region, RULE_IDS.breakdownHazardLights),
    hazardLightsLate: isRuleEnabled(region, RULE_IDS.breakdownHazardLightsLate),
    stoppedAtSide: isRuleEnabled(region, RULE_IDS.breakdownStoppedAtSide),
    stoppedInLane: isRuleEnabled(region, RULE_IDS.breakdownStoppedInLane),
    triangle: isRuleEnabled(region, RULE_IDS.breakdownTriangle),
    triangleMissing: isRuleEnabled(region, RULE_IDS.breakdownTriangleMissing),
  };
  const breakdownParams: BreakdownParams = {
    hazardSeconds: breakdownRules.hazardLightsLate ? ruleParam(region, RULE_IDS.breakdownHazardLightsLate, 'withinSeconds') : Infinity,
    triangleSeconds: breakdownRules.triangleMissing ? ruleParam(region, RULE_IDS.breakdownTriangleMissing, 'withinSeconds') : Infinity,
  };
  const triangleDistance = breakdownRules.triangle ? ruleParam(region, RULE_IDS.breakdownTriangle, 'distanceM') : 100;
  const motorwayTriangleDistance = breakdownRules.triangle ? ruleParam(region, RULE_IDS.breakdownTriangle, 'motorwayDistanceM') : 200;
  const emergencyStopRules: EmergencyStopRules = {
    stopped: isRuleEnabled(region, RULE_IDS.emergencyStopped),
    collision: isRuleEnabled(region, RULE_IDS.obstacleCollision),
    hazardLights: isRuleEnabled(region, RULE_IDS.emergencyHazardLights),
    hazardLightsMissing: isRuleEnabled(region, RULE_IDS.emergencyHazardLightsMissing),
  };
  const emergencyStopParams: EmergencyStopParams = {
    stopWithin: emergencyStopRules.stopped ? ruleParam(region, RULE_IDS.emergencyStopped, 'stopWithinM') : 0,
    hazardSeconds: emergencyStopRules.hazardLightsMissing ? ruleParam(region, RULE_IDS.emergencyHazardLightsMissing, 'withinSeconds') : Infinity,
  };
  const eco = world.eco !== null;
  const ecoRules: EcoRules = {
    harsh: eco && isRuleEnabled(region, RULE_IDS.ecoHarshAcceleration),
    warmup: eco && isRuleEnabled(region, RULE_IDS.ecoWarmup),
    coasted: eco && isRuleEnabled(region, RULE_IDS.ecoCoasted),
  };
  const ecoParams: EcoParams = {
    maxAccel: ecoRules.harsh ? ruleParam(region, RULE_IDS.ecoHarshAcceleration, 'maxAccel') : Infinity,
    harshSeconds: ecoRules.harsh ? ruleParam(region, RULE_IDS.ecoHarshAcceleration, 'minSeconds') : 0,
    warmupSeconds: ecoRules.warmup ? ruleParam(region, RULE_IDS.ecoWarmup, 'maxSeconds') : Infinity,
    minCoastMeters: ecoRules.coasted ? ruleParam(region, RULE_IDS.ecoCoasted, 'minCoastMeters') : Infinity,
  };
  const warningLampRules: WarningLampRules = {
    stopped: isRuleEnabled(region, RULE_IDS.warningStopped),
    ignored: isRuleEnabled(region, RULE_IDS.warningIgnored),
    engineOff: isRuleEnabled(region, RULE_IDS.warningEngineOff),
    engineRunning: isRuleEnabled(region, RULE_IDS.warningEngineRunning),
  };
  const warningLampParams: WarningLampParams = {
    maxSeconds: warningLampRules.ignored ? ruleParam(region, RULE_IDS.warningIgnored, 'maxSeconds') : Infinity,
    engineOffSeconds: warningLampRules.engineRunning ? ruleParam(region, RULE_IDS.warningEngineRunning, 'engineOffSeconds') : Infinity,
  };
  const fuelTarget = eco && isRuleEnabled(region, RULE_IDS.ecoEconomical) ? (world.eco?.fuelTarget ?? null) : null;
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
      roundaboutEntryIndicator: isRuleEnabled(region, RULE_IDS.roundaboutEntryIndicator),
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
    hazardPoints: world.hazards.map((h) =>
      h.type === 'door' ? (world.vehicles.find((v) => v.id === h.vehicleId)?.start ?? { x: NaN, y: NaN }) : (h.childPath[h.childPath.length - 1] as Vec2),
    ),
    busPositions: world.vehicles.filter((v) => v.kind === 'bus' && v.parked && v.hazardLights).map((v) => v.start),
    lowBeamRequired: needsLowBeam,
    fuelTarget: fuelTarget !== null,
    warningLamps: world.warningLamps.length,
    obstacles: world.obstacles.length,
    breakdowns: world.breakdowns.length,
    tunnels: world.zones.filter((z) => z.type === 'tunnel').map((z) => z.polygon),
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
  const approaches = junctionApproaches(world.lanes, world.signs, world.junctions);
  // Traffic waits for pedestrians at zebras and at junction crossings alike.
  const waitCrossings = [...crossingFrames.values()].filter((f) => f.crossing.type === 'zebra' || f.crossing.type === 'junction');
  const vehiclePlans = planVehicles(
    world.vehicles,
    world.lanes,
    world.junctions,
    world.signals,
    world.signs,
    markingsById,
    waitCrossings,
    approaches,
    trafficParams,
  );
  const gapOf = (ruleId: string) => (isRuleEnabled(region, ruleId) ? ruleParam(region, ruleId, 'gapSeconds') : 0);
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
    approaches,
    priorityRules: { drivingSide: region.drivingSide, fromSide: region.priorityFromSide },
    giveWayParams: {
      signGapSeconds: gapOf(RULE_IDS.giveWayFailed),
      sideGapSeconds: gapOf(RULE_IDS.giveWayRightFailed),
      oncomingGapSeconds: gapOf(RULE_IDS.turnOncomingFailed),
      bikeGapSeconds: gapOf(RULE_IDS.turnCyclistFailed),
    },
    hazards: {
      specs: world.hazards,
      parked: new Map(
        vehiclePlans
          .filter((p) => p.spec.parked)
          .map((p) => [p.spec.id, { ...poseAt(p.path, p.startS), ...p.body }] as const),
      ),
      timing: DEFAULT_HAZARD_TIMING,
    },
    hazardParams: {
      safeSpeed: isRuleEnabled(region, RULE_IDS.hazardNoReaction)
        ? speedFromDisplay(ruleParam(region, RULE_IDS.hazardNoReaction, 'safeSpeed'), region.speedUnit)
        : Infinity,
    },
    busStopParams: {
      maxSpeed:
        region.speedLimits.playStreet +
        (isRuleEnabled(region, RULE_IDS.busPassedTooFast) ? speedFromDisplay(ruleParam(region, RULE_IDS.busPassedTooFast, 'toleranceKmh'), region.speedUnit) : 0),
    },
    cyclistPassingParams: isRuleEnabled(region, RULE_IDS.cyclistPassingDistance)
      ? {
          minTown: ruleParam(region, RULE_IDS.cyclistPassingDistance, 'minTown'),
          minRural: ruleParam(region, RULE_IDS.cyclistPassingDistance, 'minRural'),
        }
      : { minTown: 0, minRural: 0 },
    bikeLaneParams: { maxSeconds: isRuleEnabled(region, RULE_IDS.bikeLane) ? ruleParam(region, RULE_IDS.bikeLane, 'maxSeconds') : Infinity },
    noOvertakingParams: {
      minSpeed: noOvertakingEnabled ? speedFromDisplay(ruleParam(region, RULE_IDS.noOvertaking, 'minSpeed'), region.speedUnit) : 0,
    },
    motorway: motorwayContext(world, region, graph),
    weatherCap,
    fogSpeedingRules,
    lowBeamRequired: needsLowBeam,
    lowBeamParams,
    lowBeamRules,
    eco,
    ecoParams,
    ecoRules,
    fuelTarget,
    fuelParams: DEFAULT_FUEL_PARAMS,
    warningLampParams,
    warningLampRules,
    emergencyStopParams,
    emergencyStopRules,
    breakdownParams,
    breakdownRules,
    triangleDistance,
    motorwayTriangleDistance,
    tunnelRules: { reward: isRuleEnabled(region, RULE_IDS.tunnelLowBeam), missing: isRuleEnabled(region, RULE_IDS.tunnelLowBeamMissing) },
  };
}

/**
 * Where the warning triangle goes for a car stopped here: back along the nearest lane its way (a car
 * lane, or the hard shoulder it stands on), further on a motorway.
 */
function breakdownTriangleSpot(ctx: DriveContext, car: CarState): Vec2 | null {
  let best: { lane: Lane; d: number } | null = null;
  for (const lane of ctx.world.lanes) {
    if (lane.kind !== 'car' && lane.kind !== 'shoulder') continue;
    const proj = projectOnPolyline(car, lane.points);
    if (!proj || Math.abs(angleDiff(proj.heading, car.heading)) > Math.PI / 2) continue;
    if (!best || proj.distance < best.d) best = { lane, d: proj.distance };
  }
  if (!best) return null;
  const distance = best.lane.motorway ? ctx.motorwayTriangleDistance : ctx.triangleDistance;
  return triangleSpot(best.lane, car, distance, ctx.region.drivingSide);
}

/** Where the warning triangle goes: `distance` m back along the car's lane, near its kerb edge. */
function triangleSpot(lane: Lane, car: Vec2, distance: number, drivingSide: 'left' | 'right'): Vec2 | null {
  const proj = projectOnPolyline(car, lane.points);
  if (!proj) return null;
  const back = Math.max(0, distanceAlong(lane.points, proj) - distance);
  const p = pointAtDistance(lane.points, back);
  const q = pointAtDistance(lane.points, back + 1);
  const h = Math.atan2(q.y - p.y, q.x - p.x);
  const off = (drivingSide === 'right' ? 1 : -1) * (lane.width / 2 - TRIANGLE_FROM_EDGE);
  return { x: p.x - Math.sin(h) * off, y: p.y + Math.cos(h) * off };
}

/** The warning triangle stands this far in from the lane's kerb edge, m. */
const TRIANGLE_FROM_EDGE = 0.6;

function motorwayContext(world: World, region: RegionRules, graph: RoadGraph): MotorwayContext {
  const rules = {
    merge: isRuleEnabled(region, RULE_IDS.motorwayMergeFailed),
    overtakeRight: isRuleEnabled(region, RULE_IDS.overtakeRight),
    keepRight: isRuleEnabled(region, RULE_IDS.keepRight),
  };
  const kmh = (ruleId: string, name: string, enabled: boolean, fallback: number) =>
    enabled ? speedFromDisplay(ruleParam(region, ruleId, name), region.speedUnit) : fallback;
  return {
    graph,
    aux: auxiliaryLanes(graph),
    zones: world.zones,
    rules,
    params: {
      mergeGapSeconds: rules.merge ? ruleParam(region, RULE_IDS.motorwayMergeFailed, 'mergeGapSeconds') : 0,
      queueSpeed: kmh(RULE_IDS.overtakeRight, 'queueSpeedKmh', rules.overtakeRight, 0),
      queueMargin: kmh(RULE_IDS.overtakeRight, 'queueMarginKmh', rules.overtakeRight, 0),
      minSpeed: kmh(RULE_IDS.overtakeRight, 'minSpeedKmh', rules.overtakeRight, 0),
      keepRightSeconds: rules.keepRight ? ruleParam(region, RULE_IDS.keepRight, 'seconds') : Infinity,
      keepRightClearAhead: rules.keepRight ? ruleParam(region, RULE_IDS.keepRight, 'clearAheadM') : 0,
    },
  };
}

/** The other vehicles at a junction: how they pass it and when they get there (give-way check). */
export function trafficAtJunction(ctx: DriveContext, vehicles: readonly VehicleState[], junctionId: string): OtherAtJunction[] {
  return vehicles.flatMap((v, i) => {
    if (v.phase !== 'driving') return [];
    return (ctx.vehiclePlans[i]?.junctions ?? [])
      .filter((j) => j.junctionId === junctionId)
      .map((j) => ({ move: j.move, secondsToJunction: secondsToJunction(v, j, (ctx.vehiclePlans[i] as VehiclePlan).body.length) }));
  });
}

/**
 * The player's movement at the junction they are in or driving towards, so
 * traffic knows whether to give way. The turn is read from the indicator.
 */
function playerAtJunction(ctx: DriveContext, state: DriveState, car: CarState, lane: LaneMatch | null, junction: Junction | null, indicator: IndicatorState): PlayerAtJunction | null {
  const turn = indicator.side;
  if (junction) {
    const pass = state.giveWay.pass;
    const move = pass?.junctionId === junction.id ? pass.move : { entryHeading: car.heading, turn: null, signed: false };
    return { junctionId: junction.id, move: { ...move, turn: move.turn ?? turn }, secondsToJunction: 0 };
  }
  if (!lane) return null;
  const approach = ctx.approaches.find((a) => a.laneId === lane.lane.id);
  if (!approach) return null;
  const pts = lane.lane.points;
  const proj = projectOnPolyline(car, pts);
  const remaining = proj ? polylineLength(pts) - distanceAlong(pts, proj) : 0;
  return {
    junctionId: approach.junctionId,
    move: { entryHeading: approach.heading, turn, signed: approach.signed },
    secondsToJunction: secondsToEnter(remaining - ctx.carParams.length / 2, car.speed),
    standing: Math.abs(car.speed) < 0.3,
  };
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
  turnPedestrians: TurnPedestrianState;
  offRoad: OffRoadState;
  bikeLane: BikeLaneState;
  cyclistPassing: CyclistPassingState;
  hazards: HazardState[];
  busStops: BusStopState;
  motorway: MotorwayState;
  /** Low beam on. */
  lights: boolean;
  lowBeam: LowBeamState;
  /** The engine is running (it starts off on eco routes). */
  engineOn: boolean;
  /** Hazard warning lights: when they were switched on (they blink from then), s, or null when off. */
  hazardLightsSince: number | null;
  /** A warning lamp on the dashboard and how the driver is dealing with it (level 6). */
  warningLamp: WarningLampState;
  tunnel: TunnelState;
  emergencyStop: EmergencyStopState;
  breakdown: BreakdownState;
  eco: EcoState;
  fuel: FuelState;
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
    turnPedestrians: INITIAL_TURN_PEDESTRIAN_STATE,
    offRoad: INITIAL_OFF_ROAD_STATE,
    bikeLane: INITIAL_BIKE_LANE_STATE,
    cyclistPassing: INITIAL_CYCLIST_PASSING_STATE,
    hazards: createHazards(ctx.world.hazards),
    busStops: INITIAL_BUS_STOP_STATE,
    motorway: INITIAL_MOTORWAY_STATE,
    lights: false,
    lowBeam: INITIAL_LOW_BEAM_STATE,
    engineOn: !ctx.eco,
    hazardLightsSince: null,
    warningLamp: INITIAL_WARNING_LAMP_STATE,
    tunnel: INITIAL_TUNNEL_STATE,
    emergencyStop: initialEmergencyStop(ctx.world.obstacles),
    breakdown: INITIAL_BREAKDOWN_STATE,
    eco: INITIAL_ECO_STATE,
    fuel: INITIAL_FUEL,
    score: INITIAL_SCORE,
    ended: null,
  };
}

export interface DriveInput {
  car: CarInput;
  /** Indicator stalk tap this step, if any. */
  indicatorTap: IndicatorSide | null;
  /** Light switch tap this step: low beam on or off. */
  lightsTap?: boolean;
  /** Ignition tap this step: engine on or off (only at a standstill). */
  engineTap?: boolean;
  /** Hazard warning light switch tap this step: on or off. */
  hazardTap?: boolean;
  /** Put the warning triangle out this step (T; after a breakdown). */
  triangleTap?: boolean;
  cameraMode: CameraMode;
}

export interface DriveStepResult {
  state: DriveState;
  events: RuleEvent[];
}

export function stepDrive(state: DriveState, input: DriveInput, ctx: DriveContext, dt: number): DriveStepResult {
  if (state.ended) return { state, events: [] };
  const time = state.time + dt;
  // The engine is switched on or off only at a standstill; without it there is no drive.
  // After a breakdown the engine is dead: it stops at once and can't be started.
  const engineOn = engineDead(state.breakdown) ? false : input.engineTap && isStopped(state.car, ctx.carParams) ? !state.engineOn : state.engineOn;
  const carInput = engineOn ? input.car : { ...input.car, throttle: 0 };
  const driveAccel = driveAcceleration(state.car.speed, state.car.gear, carInput.throttle, ctx.carParams);
  const car = stepCar(state.car, carInput, ctx.carParams, dt);
  const fuel = stepFuel(state.fuel, fuelRate(engineOn, Math.abs(driveAccel), state.car.speed, carInput.throttle, ctx.fuelParams), car.speed, dt);
  const indicator = stepIndicator(state.indicator, input.indicatorTap, car.heading, car.steerAngle, time, ctx.indicatorParams);
  const wheels = wheelPositions(car, ctx.carParams);
  const lane = laneAt(ctx.world, car, car.heading);
  const junction = junctionAt(ctx.world, car);
  // Lights first: traffic reacts to them.
  const signalAspects = aspectsAt(ctx, time);
  const vehicles = stepTraffic(
    state.vehicles,
    ctx.vehiclePlans,
    { id: 'player', x: car.x, y: car.y, heading: car.heading, speed: car.speed, junction: playerAtJunction(ctx, state, car, lane, junction, indicator) },
    {
      zones: ctx.world.zones,
      speedLimits: ctx.region.speedLimits,
      weatherCap: ctx.weatherCap,
      aspects: signalAspects,
      pedestrians: state.pedestrians,
      priority: ctx.priorityRules,
    },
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

  // On a roundabout's circle the view holds still; it turns once, to the exit road, after leaving it.
  const onRing = lane !== null && (ctx.junctionTurns.graph.groupOfLane.get(lane.lane.id)?.ring ?? null) !== null;
  const camera = stepCamera(
    state.camera,
    { mode: input.cameraMode, carHeading: car.heading, roadHeading: onRing ? null : (lane?.heading ?? null), frozen: car.gear === 'R' },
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

  // Hazards: start them, judge the reaction, and add their moving parts to the collisions.
  const hazardResult = stepHazards(state.hazards, ctx.hazards, car, time, ctx.hazardParams);
  hits.push(...hazardResult.hits);
  const actors = hazardActors(hazardResult.states, ctx.hazards, time);
  const children: PedestrianState[] = actors.children.map((c) => ({
    id: `hazard-${c.id}`,
    crossingId: null,
    phase: 'crossing',
    position: c.position,
    heading: c.heading,
    since: 0,
    route: [],
    s: 0,
    cross: null,
  }));
  const collisionResult = checkPedestrianCollisions(
    state.collisions,
    bodyCorners(car, ctx.carParams),
    [...pedestrians, ...children],
    ctx.pedestrianParams.radius,
  );
  hits.push(...collisionResult.hits);

  const vehicleCollisionResult = checkVehicleCollisions(
    state.vehicleCollisions,
    bodyCorners(car, ctx.carParams),
    vehicles.flatMap((v, i) => {
      const plan = ctx.vehiclePlans[i] as VehiclePlan;
      return v.phase === 'driving' ? [{ id: v.id, body: bodyCorners(v, plan.body), cyclist: plan.spec.kind === 'bike' }] : [];
    }).concat(actors.doors.map((d) => ({ id: `door-${d.id}`, body: d.polygon, cyclist: false }))),
  );
  hits.push(...vehicleCollisionResult.hits);
  const cyclists: Cyclist[] = vehicles.flatMap((v, i) => {
    const plan = ctx.vehiclePlans[i] as VehiclePlan;
    if (v.phase !== 'driving' || plan.spec.kind !== 'bike') return [];
    return [{ ...v, ...plan.body, onCycleLane: bikeLaneAt(ctx.world.lanes, v)?.kind === 'cycle-lane' }];
  });
  const cyclistPassingResult = checkCyclistPassing(
    state.cyclistPassing,
    car,
    ctx.carParams,
    cyclists,
    (p) => ctx.world.zones.some((z) => z.type === 'built-up' && pointInPolygon(p, z.polygon)),
    ctx.cyclistPassingParams,
  );
  hits.push(...cyclistPassingResult.hits);
  const busStopResult = checkBusStops(
    state.busStops,
    { ...car, length: ctx.carParams.length },
    vehicles.flatMap((v, i) => {
      const spec = (ctx.vehiclePlans[i] as VehiclePlan).spec;
      return spec.kind === 'bus' && spec.parked && spec.hazardLights ? [{ id: v.id, x: v.x, y: v.y, heading: v.heading, ...(ctx.vehiclePlans[i] as VehiclePlan).body }] : [];
    }),
    ctx.busStopParams,
  );
  hits.push(...busStopResult.hits);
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

  const speedLimit = speedLimitAt(ctx.world.zones, ctx.region.speedLimits, car, car.heading, ctx.weatherCap);
  const foggy = speedLimit.source === 'weather';
  const speedingResult = checkSpeeding(
    state.speeding,
    car.speed,
    speedLimit.limit,
    { x: car.x, y: car.y },
    time,
    ctx.speedingParams,
    foggy ? ctx.fogSpeedingRules : ctx.speedingRules,
    foggy ? FOG_SPEEDING_IDS : undefined,
  );
  hits.push(...speedingResult.hits);

  const lights = input.lightsTap ? !state.lights : state.lights;
  const lowBeamResult = checkLowBeam(state.lowBeam, ctx.lowBeamRequired, lights, car.speed, { x: car.x, y: car.y }, ctx.lowBeamParams, ctx.lowBeamRules);
  hits.push(...lowBeamResult.hits);
  const tunnelResult = checkTunnel(state.tunnel, ctx.world.zones, car, lights, ctx.tunnelRules);
  hits.push(...tunnelResult.hits);

  const ecoResult = ctx.eco
    ? checkEco(
        state.eco,
        {
          time,
          dt,
          engineOn,
          driveAccel: Math.abs(driveAccel),
          throttle: carInput.throttle,
          speed: car.speed,
          position: car,
          stoppedAtRed: [...lightResult.state.approaches].some(([id, a]) => a.stoppedAtRed && !state.trafficLights.approaches.get(id)?.stoppedAtRed),
        },
        ctx.ecoParams,
        ctx.ecoRules,
      )
    : { state: state.eco, hits: [] };
  hits.push(...ecoResult.hits);
  const warningResult =
    ctx.world.warningLamps.length === 0
      ? { state: state.warningLamp, hits: [] }
      : checkWarningLamp(
          state.warningLamp,
          ctx.world.warningLamps,
          {
            time,
            position: car,
            stopped,
            engineOn,
            atSide: stopped && atRoadSide(ctx.world, ctx.graph, ctx.region.drivingSide, car, junction !== null),
          },
          ctx.warningLampParams,
          ctx.warningLampRules,
        );
  hits.push(...warningResult.hits);
  const hazardLightsSince = input.hazardTap ? (state.hazardLightsSince === null ? time : null) : state.hazardLightsSince;
  const emergencyResult =
    ctx.world.obstacles.length === 0
      ? { state: state.emergencyStop, hits: [] }
      : checkEmergencyStop(
          state.emergencyStop,
          ctx.world.obstacles,
          { time, position: car, body: bodyCorners(car, ctx.carParams), stopped, hazardLightsOn: hazardLightsSince !== null },
          ctx.emergencyStopParams,
          ctx.emergencyStopRules,
        );
  hits.push(...emergencyResult.hits);
  const breakdownResult =
    ctx.world.breakdowns.length === 0
      ? { state: state.breakdown, hits: [] }
      : checkBreakdown(
          state.breakdown,
          ctx.world.breakdowns,
          {
            time,
            position: car,
            stopped,
            atSide: stopped && atRoadSide(ctx.world, ctx.graph, ctx.region.drivingSide, car, junction !== null),
            hazardLightsOn: hazardLightsSince !== null,
            triangleTap: input.triangleTap ?? false,
            triangleSpot: input.triangleTap ? breakdownTriangleSpot(ctx, car) : null,
          },
          ctx.breakdownParams,
          ctx.breakdownRules,
        );
  hits.push(...breakdownResult.hits);

  const wrongWayResult = checkWrongWay(state.wrongWay, car, ctx.oneWayLanes);
  hits.push(...wrongWayResult.hits);
  const giveWayResult = checkGiveWay(
    state.giveWay,
    car,
    lane?.lane.id ?? null,
    junction,
    ctx.approaches,
    (id) => trafficAtJunction(ctx, vehicles, id),
    ctx.giveWayParams,
    ctx.priorityRules,
  );
  hits.push(...giveWayResult.hits);
  const offRoadResult = checkOffRoad(state.offRoad, ctx.world, car, wheels);
  hits.push(...offRoadResult.hits);
  const bikeLaneResult = checkBikeLane(state.bikeLane, ctx.world.lanes, car, time, ctx.bikeLaneParams);
  hits.push(...bikeLaneResult.hits);
  const turnPedestrianResult = checkTurnPedestrians(
    state.turnPedestrians,
    wheels,
    car,
    junction?.id ?? null,
    time,
    [...ctx.crossingFrames.values()],
    pedestrians,
  );
  hits.push(...turnPedestrianResult.hits);
  const noOvertakingResult = checkNoOvertaking(state.noOvertaking, car, driving, ctx.world.zones, ctx.noOvertakingParams);
  hits.push(...noOvertakingResult.hits);
  const motorwayResult = checkMotorway(
    state.motorway,
    { x: car.x, y: car.y, heading: car.heading, speed: car.speed, length: ctx.carParams.length },
    junction ? null : (lane?.lane.id ?? null),
    vehicles.flatMap((v, i) => {
      if (v.phase !== 'driving') return [];
      return [{ id: v.id, x: v.x, y: v.y, heading: v.heading, speed: v.speed, length: (ctx.vehiclePlans[i] as VehiclePlan).body.length, laneId: laneAt(ctx.world, v, v.heading)?.lane.id ?? null }];
    }),
    time,
    ctx.motorway,
  );
  hits.push(...motorwayResult.hits);

  const navResult = stepNav(state.nav, { car, lane: lane?.lane ?? null, pass: turnResult.pass, time }, ctx.nav);
  hits.push(...navResult.hits);
  // Economical driving: judged on arrival, against the route's fuel target.
  if (ctx.fuelTarget !== null && navResult.nav.arrived && !state.nav.arrived) {
    const average = averageConsumption(fuel);
    if (average !== null && average <= ctx.fuelTarget) hits.push({ ruleId: RULE_IDS.ecoEconomical, position: { x: car.x, y: car.y } });
  }

  // Only rules the region enables are scored.
  const events = hits.filter((h) => isRuleEnabled(ctx.region, h.ruleId)).map((hit) => resolveHit(ctx.scoring, hit));
  const score = applyEvents(state.score, events);
  // A critical fault ends the run at once (CLAUDE.md, Scoring); so does reaching the finish, or having
  // dealt with the last warning lamp (stopped at the side, engine off: the lesson is over).
  const lampsDone = ctx.world.warningLamps.length > 0 && warningResult.state.phase === 'done' && warningResult.state.next === ctx.world.warningLamps.length;
  const obstaclesDone = ctx.world.obstacles.length > 0 && emergencyResult.state.phases.every((p) => p === 'done');
  const breakdownDone = ctx.world.breakdowns.length > 0 && breakdownResult.state.phase === 'done';
  const ended: RunEnd | null = events.some((e) => e.severity === 'critical')
    ? 'critical'
    : (navResult.nav.arrived && ctx.nav.hasFinish) || lampsDone || obstaclesDone || breakdownDone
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
      turnPedestrians: turnPedestrianResult.state,
      offRoad: offRoadResult.state,
      bikeLane: bikeLaneResult.state,
      cyclistPassing: cyclistPassingResult.state,
      hazards: hazardResult.states,
      busStops: busStopResult.state,
      motorway: motorwayResult.state,
      lights,
      lowBeam: lowBeamResult.state,
      engineOn,
      warningLamp: warningResult.state,
      tunnel: tunnelResult.state,
      hazardLightsSince,
      emergencyStop: emergencyResult.state,
      breakdown: breakdownResult.state,
      eco: ecoResult.state,
      fuel,
      score,
      ended,
    },
    events,
  };
}
