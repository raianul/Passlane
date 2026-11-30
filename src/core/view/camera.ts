import { angleDiff, wrapAngle } from '../math';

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
  /** Car must be within this angle of the road direction to START following it, rad. */
  alignTolerance: number;
  /** Once following, the camera keeps following until the car is more than this far off the road direction, rad. */
  releaseTolerance: number;
  /** How long the car must stay aligned before the view starts following, s. */
  alignDelay: number;
  /**
   * The view turns in two smooth stages: the target is eased with a
   * first-order filter (rate, 1/s), then a critically damped spring
   * (stiffness, 1/s) follows it. Rotation then starts and stops gently.
   * 12 and 12 give 90% of a 90° rotation in 0.45 s, settled by 0.75 s.
   */
  targetFilterRate: number;
  stiffness: number;
}

export const DEFAULT_CAMERA_PARAMS: Readonly<CameraParams> = {
  alignTolerance: (12 * Math.PI) / 180,
  releaseTolerance: (30 * Math.PI) / 180,
  alignDelay: 0.3,
  targetFilterRate: 12,
  stiffness: 12,
};

export interface CameraState {
  /** World heading currently shown as screen-up. */
  upHeading: number;
  /** Current rotation speed of the view, rad/s. */
  angularVelocity: number;
  /** World heading the camera is rotating towards. */
  targetHeading: number;
  /** Target after easing: what the spring actually follows. */
  easedTarget: number;
  /** How long the car has been aligned with the road, s. */
  alignedTime: number;
  /** True while the view is following the road direction. */
  following: boolean;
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
  return { upHeading: up, angularVelocity: 0, targetHeading: up, easedTarget: up, alignedTime: 0, following: false };
}

export function stepCamera(
  cam: CameraState,
  input: CameraInput,
  params: CameraParams,
  dt: number,
): CameraState {
  let { targetHeading, alignedTime, following } = cam;
  const road = input.roadHeading;

  if (input.mode === 'north-up') {
    targetHeading = NORTH;
    alignedTime = 0;
    following = false;
  } else if (!input.frozen) {
    const off = road === null ? Infinity : Math.abs(angleDiff(input.carHeading, road));
    if (following && off <= params.releaseTolerance) {
      targetHeading = wrapAngle(road as number);
    } else if (!following && off <= params.alignTolerance) {
      alignedTime += dt;
      if (alignedTime >= params.alignDelay) {
        following = true;
        targetHeading = wrapAngle(road as number);
      }
    } else {
      following = false;
      alignedTime = 0;
    }
  }

  // Stage 1: ease the target. Stage 2: critically damped spring towards it.
  // Both work along the shortest arc.
  const easing = 1 - Math.exp(-params.targetFilterRate * dt);
  const easedTarget = wrapAngle(cam.easedTarget + angleDiff(cam.easedTarget, targetHeading) * easing);
  const k = params.stiffness;
  const error = angleDiff(cam.upHeading, easedTarget);
  const angularVelocity = cam.angularVelocity + (k * k * error - 2 * k * cam.angularVelocity) * dt;
  const upHeading = wrapAngle(cam.upHeading + angularVelocity * dt);

  return { upHeading, angularVelocity, targetHeading, easedTarget, alignedTime, following };
}
