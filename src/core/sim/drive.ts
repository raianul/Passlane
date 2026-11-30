import type { Vec2 } from '../geometry';
import { isRuleEnabled, type RegionRules } from '../region';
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
import { laneAt } from '../world/queries';
import type { Marking, World } from '../world/world';
import { DEFAULT_CAR_PARAMS, createCar, stepCar, wheelPositions, type CarInput, type CarParams, type CarState } from './car';

/**
 * One drive on one map: advances the car, the camera and every rule checker
 * by one fixed step. Pure and Phaser-free, so whole drives can be tested.
 */

export interface DriveContext {
  world: World;
  region: RegionRules;
  scoring: ScoringConfig;
  carParams: CarParams;
  cameraParams: CameraParams;
  markingsById: ReadonlyMap<string, Marking>;
}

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
  return { world, region, scoring, carParams, cameraParams, markingsById };
}

export interface DriveState {
  car: CarState;
  camera: CameraState;
  wheels: Vec2[];
  solidLine: SolidLineState;
}

export function createDriveState(ctx: DriveContext, cameraMode: CameraMode): DriveState {
  const { position, heading } = ctx.world.spawn;
  const car = createCar(position.x, position.y, heading);
  return {
    car,
    camera: createCamera(cameraMode, heading),
    wheels: wheelPositions(car, ctx.carParams),
    solidLine: INITIAL_SOLID_LINE_STATE,
  };
}

export interface DriveStepResult {
  state: DriveState;
  events: RuleEvent[];
}

export function stepDrive(
  state: DriveState,
  input: CarInput,
  cameraMode: CameraMode,
  ctx: DriveContext,
  dt: number,
): DriveStepResult {
  const car = stepCar(state.car, input, ctx.carParams, dt);
  const wheels = wheelPositions(car, ctx.carParams);

  const lane = laneAt(ctx.world, car, car.heading);
  const camera = stepCamera(
    state.camera,
    { mode: cameraMode, carHeading: car.heading, roadHeading: lane?.heading ?? null, frozen: car.gear === 'R' },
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

  return {
    state: { car, camera, wheels, solidLine },
    events: hits.map((hit) => resolveHit(ctx.scoring, hit)),
  };
}
