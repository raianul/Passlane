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
import { INITIAL_COLLISION_STATE, checkPedestrianCollisions, type CollisionState } from '../rules/collision';
import { INITIAL_ZEBRA_STATE, checkZebras, type ZebraParams, type ZebraRules, type ZebraState } from '../rules/zebra';
import { crossingFrame, type CrossingFrame } from '../world/crossing';
import { buildRoadGraph, type RoadGraph } from '../world/graph';
import { junctionAt, laneAt } from '../world/queries';
import type { Marking, World } from '../world/world';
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
    nav: createNavPlan(graph, world.route, region.drivingSide),
    markingsById: new Map(world.markings.map((m) => [m.id, m])),
    crossingFrames,
    zebras: [...crossingFrames.values()].filter((f) => f.crossing.type === 'zebra'),
    zebraRules,
    zebraParams: {
      approachMeters: zebraRules.yieldReward ? ruleParam(region, RULE_IDS.zebraYield, 'approachMeters') : 0,
    },
    pedestrianParams: DEFAULT_PEDESTRIAN_PARAMS,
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
  const time = state.time + dt;
  const car = stepCar(state.car, input.car, ctx.carParams, dt);
  const indicator = stepIndicator(state.indicator, input.indicatorTap, car.heading, car.steerAngle, time, ctx.indicatorParams);
  const wheels = wheelPositions(car, ctx.carParams);
  const pedestrians = stepPedestrians(
    state.pedestrians,
    ctx.world.pedestrians,
    ctx.crossingFrames,
    car,
    ctx.carParams,
    ctx.pedestrianParams,
    time,
    dt,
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

  const navResult = stepNav(state.nav, { car, lane: lane?.lane ?? null, pass: turnResult.pass, time }, ctx.nav);
  hits.push(...navResult.hits);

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
    },
    // Only rules the region enables are scored.
    events: hits.filter((h) => isRuleEnabled(ctx.region, h.ruleId)).map((hit) => resolveHit(ctx.scoring, hit)),
  };
}
