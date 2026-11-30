import type Phaser from 'phaser';
import { toPx } from './scale';

/**
 * Milestone 1 placeholder ground: an asphalt practice yard with a meter grid,
 * so movement and rotation are visible before real maps exist (Milestone 2).
 */
export const YARD_HALF_SIZE_M = 200;
const MINOR_STEP_M = 5;
const MAJOR_STEP_M = 25;

export function drawPracticeYard(scene: Phaser.Scene): void {
  const half = toPx(YARD_HALF_SIZE_M);
  const g = scene.add.graphics();

  g.fillStyle(0x3d4047);
  g.fillRect(-half, -half, half * 2, half * 2);

  for (let m = -YARD_HALF_SIZE_M; m <= YARD_HALF_SIZE_M; m += MINOR_STEP_M) {
    const major = m % MAJOR_STEP_M === 0;
    g.lineStyle(major ? 3 : 1, 0xffffff, major ? 0.28 : 0.1);
    const p = toPx(m);
    g.lineBetween(p, -half, p, half);
    g.lineBetween(-half, p, half, p);
  }

  // Start marker at the origin.
  g.lineStyle(4, 0xffffff, 0.8);
  g.lineBetween(toPx(-2), toPx(3), toPx(2), toPx(3));
}
