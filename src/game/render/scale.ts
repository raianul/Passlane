/**
 * The ONE place where world meters become screen pixels, and where the
 * core camera heading becomes a Phaser camera rotation.
 */

export const PIXELS_PER_METER = 20;

export function toPx(meters: number): number {
  return meters * PIXELS_PER_METER;
}

/**
 * Phaser rotates the world by `camera.rotation` on screen, so a world
 * heading h appears at h + rotation. Screen-up is -PI/2, so to show
 * `upHeading` pointing up the rotation must be -PI/2 - upHeading.
 */
export function cameraRotationFor(upHeading: number): number {
  return -Math.PI / 2 - upHeading;
}
