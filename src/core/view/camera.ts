import { angleDiff, approachAngle, wrapAngle } from '../math';

/**
 * Camera rotation logic for the top-down view (see "Camera" in CLAUDE.md).
 *
 * The camera state is the world heading that is shown pointing UP on screen.
 * In car-up mode it waits until the car has settled on a road, then rotates
 * smoothly to that road's direction, so the player sees each turn happen.
 * Converting this to a renderer's rotation happens in the render layer.
 */

export type CameraMode = 'car-up' | 'north-up';

/** World heading of north (y points south, so north is -y). */
export const NORTH = -Math.PI / 2;

export interface CameraParams {
  /** Car must be within this angle of the road direction to count as aligned, rad. */
  alignTolerance: number;
  /** How long the car must stay aligned before the view rotates, s. */
  alignDelay: number;
  /** Rotation speed, rad/s. PI means a 90° rotation takes 0.5 s. */
  rotationSpeed: number;
}

export const DEFAULT_CAMERA_PARAMS: Readonly<CameraParams> = {
  alignTolerance: (12 * Math.PI) / 180,
  alignDelay: 0.3,
  rotationSpeed: Math.PI,
};

export interface CameraState {
  /** World heading currently shown as screen-up. */
  upHeading: number;
  /** World heading the camera is rotating towards. */
  targetHeading: number;
  /** How long the car has been aligned with `roadHeading`, s. */
  alignedTime: number;
}

export interface CameraInput {
  mode: CameraMode;
  carHeading: number;
  /** Direction of the lane the car is on, or null when unknown (e.g. inside a junction). */
  roadHeading: number | null;
  /** True while reversing or parking: the view must not rotate. */
  frozen: boolean;
}

export function createCamera(mode: CameraMode, carHeading: number): CameraState {
  const up = mode === 'north-up' ? NORTH : wrapAngle(carHeading);
  return { upHeading: up, targetHeading: up, alignedTime: 0 };
}

export function stepCamera(
  cam: CameraState,
  input: CameraInput,
  params: CameraParams,
  dt: number,
): CameraState {
  let { targetHeading, alignedTime } = cam;

  if (input.mode === 'north-up') {
    targetHeading = NORTH;
    alignedTime = 0;
  } else if (!input.frozen) {
    const road = input.roadHeading;
    const aligned = road !== null && Math.abs(angleDiff(input.carHeading, road)) <= params.alignTolerance;
    if (aligned) {
      alignedTime += dt;
      if (alignedTime >= params.alignDelay) targetHeading = wrapAngle(road);
    } else {
      alignedTime = 0;
    }
  }

  const upHeading = approachAngle(cam.upHeading, targetHeading, params.rotationSpeed * dt);
  return { upHeading, targetHeading, alignedTime };
}

/**
 * Stand-in for lane direction until maps with lanes exist (Milestone 2):
 * snaps a heading to the nearest of the four compass directions.
 */
export function nearestCardinal(heading: number): number {
  return wrapAngle(Math.round(heading / (Math.PI / 2)) * (Math.PI / 2));
}
