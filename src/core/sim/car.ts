import type { Vec2 } from '../geometry';
import { approach, clamp, wrapAngle } from '../math';

/**
 * Arcade car model: a kinematic bicycle model with an automatic gearbox.
 *
 * Coordinates: meters, x to the east, y to the SOUTH (same as Tiled and the
 * screen). `heading` is measured from +x, so a positive change turns the car
 * clockwise as seen from above. Heading -PI/2 points north.
 */

export type Gear = 'D' | 'R';

export interface CarParams {
  /** Distance between front and rear axle, m. */
  wheelBase: number;
  /** Body length and width, m (for rendering and later collisions). */
  length: number;
  width: number;
  /** Distance between left and right wheel centers, m. */
  trackWidth: number;
  /** Max front wheel angle at standstill, rad. */
  maxSteerAngle: number;
  /** Speed (m/s) at which the max steer angle is halved, for stability. */
  steerFalloffSpeed: number;
  /** How fast the front wheels turn, rad/s. */
  steerRate: number;
  /** Full-throttle acceleration from standstill in D, m/s². */
  engineAccel: number;
  /** Full-throttle acceleration from standstill in R, m/s². */
  reverseAccel: number;
  /** Top speed in D and in R, m/s. */
  maxSpeed: number;
  maxReverseSpeed: number;
  /** Deceleration at full brake, with the handbrake, and when coasting, m/s². */
  brakeDecel: number;
  handbrakeDecel: number;
  rollingDecel: number;
  /** Speeds below this count as standing still, m/s. */
  stopThreshold: number;
}

/** A compact car, roughly VW Golf sized. Tuned for feel, not realism. */
export const DEFAULT_CAR_PARAMS: Readonly<CarParams> = {
  wheelBase: 2.63,
  length: 4.3,
  width: 1.8,
  trackWidth: 1.55,
  maxSteerAngle: (35 * Math.PI) / 180,
  steerFalloffSpeed: 12,
  steerRate: 2.5,
  engineAccel: 3.5,
  reverseAccel: 2,
  maxSpeed: 50,
  maxReverseSpeed: 4,
  brakeDecel: 8,
  handbrakeDecel: 5,
  rollingDecel: 0.4,
  stopThreshold: 0.05,
};

/** On a wet road the brakes stop the car at this share of the dry deceleration (game feel: wet asphalt grips less). */
export const WET_BRAKE_SHARE = 0.7;

/** The car's parameters on a wet road: longer braking. */
export function wetCarParams(params: CarParams): CarParams {
  return { ...params, brakeDecel: params.brakeDecel * WET_BRAKE_SHARE, handbrakeDecel: params.handbrakeDecel * WET_BRAKE_SHARE };
}

export interface CarInput {
  /** -1 full left .. 1 full right. */
  steer: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  handbrake: boolean;
  /** Gear change request; only accepted while standing still. */
  gearRequest: Gear | null;
}

export const NO_INPUT: Readonly<CarInput> = {
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  gearRequest: null,
};

export interface CarState {
  x: number;
  y: number;
  heading: number;
  /** Signed speed along the heading, m/s. Negative when rolling backwards. */
  speed: number;
  /** Current front wheel angle, rad. Positive steers right. */
  steerAngle: number;
  gear: Gear;
  /** True while the brake pedal is pressed (drives the brake lights). */
  braking: boolean;
}

export function createCar(x: number, y: number, heading: number): CarState {
  return { x, y, heading: wrapAngle(heading), speed: 0, steerAngle: 0, gear: 'D', braking: false };
}

export function isStopped(car: CarState, params: CarParams): boolean {
  return Math.abs(car.speed) < params.stopThreshold;
}

/**
 * What the engine adds to the speed at this throttle, m/s² (signed along the
 * heading), before rolling resistance and brakes. Engine force fades out
 * towards top speed in the current gear.
 */
export function driveAcceleration(speed: number, gear: Gear, throttle: number, params: CarParams): number {
  const dir = gear === 'D' ? 1 : -1;
  const gearMax = gear === 'D' ? params.maxSpeed : params.maxReverseSpeed;
  const gearAccel = gear === 'D' ? params.engineAccel : params.reverseAccel;
  const engineFactor = clamp(1 - (speed * dir) / gearMax, 0, 1);
  return dir * clamp(throttle, 0, 1) * gearAccel * engineFactor;
}

/** Advances the car by `dt` seconds. Pure: returns a new state. */
export function stepCar(car: CarState, input: CarInput, params: CarParams, dt: number): CarState {
  const steerInput = clamp(input.steer, -1, 1);
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);

  // Gear changes only at a standstill, like an automatic gearbox.
  let gear = car.gear;
  if (input.gearRequest !== null && isStopped(car, params)) gear = input.gearRequest;

  const driveAccel = driveAcceleration(car.speed, gear, throttle, params);

  // Resistive forces oppose motion and can stop the car but never reverse it.
  const resist =
    brake * params.brakeDecel + (input.handbrake ? params.handbrakeDecel : 0) + params.rollingDecel;

  let speed = car.speed + driveAccel * dt;
  if (speed > 0) speed = Math.max(0, speed - resist * dt);
  else if (speed < 0) speed = Math.min(0, speed + resist * dt);
  if (driveAccel === 0 && Math.abs(speed) < params.stopThreshold) speed = 0;

  // Less steering lock at speed keeps the car controllable.
  const maxSteer = params.maxSteerAngle / (1 + Math.abs(speed) / params.steerFalloffSpeed);
  const steerAngle = approach(car.steerAngle, steerInput * maxSteer, params.steerRate * dt);

  const heading = wrapAngle(car.heading + (speed / params.wheelBase) * Math.tan(steerAngle) * dt);
  const x = car.x + Math.cos(heading) * speed * dt;
  const y = car.y + Math.sin(heading) * speed * dt;

  return { x, y, heading, speed, steerAngle, gear, braking: brake > 0 };
}

/**
 * Contact points of the four wheels: front-left, front-right, rear-left,
 * rear-right. The car position is the middle between the axles.
 */
export function wheelPositions(car: CarState, params: CarParams): Vec2[] {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Right-hand side of the car (y points south).
  const rx = -fy;
  const ry = fx;
  const halfBase = params.wheelBase / 2;
  const halfTrack = params.trackWidth / 2;
  const at = (along: number, side: number): Vec2 => ({
    x: car.x + fx * along + rx * side,
    y: car.y + fy * along + ry * side,
  });
  return [at(halfBase, -halfTrack), at(halfBase, halfTrack), at(-halfBase, -halfTrack), at(-halfBase, halfTrack)];
}

/** Corners of the car body: front-left, front-right, rear-right, rear-left (a polygon in order). */
export function bodyCorners(car: { x: number; y: number; heading: number }, params: Pick<CarParams, 'length' | 'width'>): Vec2[] {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  const hl = params.length / 2;
  const hw = params.width / 2;
  const at = (along: number, side: number): Vec2 => ({
    x: car.x + fx * along + rx * side,
    y: car.y + fy * along + ry * side,
  });
  return [at(hl, -hw), at(hl, hw), at(-hl, hw), at(-hl, -hw)];
}
