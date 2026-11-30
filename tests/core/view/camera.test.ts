import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_PARAMS as P,
  NORTH,
  createCamera,
  stepCamera,
  type CameraInput,
  type CameraState,
} from '../../../src/core/view/camera';

const DT = 1 / 60;
const EAST = 0;

function run(cam: CameraState, input: CameraInput, seconds: number): CameraState {
  let s = cam;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = stepCamera(s, input, P, DT);
  return s;
}

const carUp = (carHeading: number, roadHeading: number | null, frozen = false): CameraInput => ({
  mode: 'car-up',
  carHeading,
  roadHeading,
  frozen,
});

describe('stepCamera (car-up)', () => {
  it('starts with the car pointing up', () => {
    expect(createCamera('car-up', EAST).upHeading).toBe(EAST);
  });

  it('does not rotate while the car is turning (not aligned with a road)', () => {
    const cam = createCamera('car-up', NORTH);
    // Mid-turn: car at 45°, road direction unknown inside the junction.
    const after = run(cam, carUp(-Math.PI / 4, null), 1);
    expect(after.upHeading).toBeCloseTo(NORTH);
  });

  it('waits for the align delay before rotating to the new road', () => {
    const cam = createCamera('car-up', NORTH);
    const early = run(cam, carUp(EAST, EAST), P.alignDelay * 0.5);
    expect(early.upHeading).toBeCloseTo(NORTH);
    const later = run(early, carUp(EAST, EAST), P.alignDelay * 0.5 + 0.1);
    expect(later.upHeading).toBeGreaterThan(NORTH);
  });

  it('completes most of a 90° rotation in about 0.5 s and settles soon after', () => {
    const cam = createCamera('car-up', NORTH);
    const mostly = run(cam, carUp(EAST, EAST), P.alignDelay + 0.55);
    expect(Math.abs(mostly.upHeading - EAST)).toBeLessThan((6 * Math.PI) / 180);
    const settled = run(mostly, carUp(EAST, EAST), 0.5);
    expect(Math.abs(settled.upHeading - EAST)).toBeLessThan((0.5 * Math.PI) / 180);
  });

  it('starts and stops rotating gently (no sudden jump in rotation speed)', () => {
    let cam = createCamera('car-up', NORTH);
    let prevSpeed = 0;
    let maxJump = 0;
    for (let i = 0; i < 120; i++) {
      cam = stepCamera(cam, carUp(EAST, EAST), P, DT);
      maxJump = Math.max(maxJump, Math.abs(cam.angularVelocity - prevSpeed) * DT);
      prevSpeed = cam.angularVelocity;
    }
    // Under ~1° per step of change in rotation per step.
    expect(maxJump).toBeLessThan((1.2 * Math.PI) / 180);
  });

  it('keeps following the road while the car is somewhat off its direction', () => {
    // Settle on an eastbound road, then the car points 20° off (e.g. mid lane change).
    const settled = run(createCamera('car-up', EAST), carUp(EAST, EAST), 1);
    expect(settled.following).toBe(true);
    const curveRoad = 0.3;
    const after = run(settled, carUp(curveRoad + 0.35, curveRoad), 1);
    expect(after.following).toBe(true);
    expect(after.upHeading).toBeCloseTo(curveRoad, 2);
  });

  it('stops following when the car leaves the road direction by a lot', () => {
    const settled = run(createCamera('car-up', EAST), carUp(EAST, EAST), 1);
    const after = run(settled, carUp(Math.PI / 2, EAST), 0.1);
    expect(after.following).toBe(false);
  });

  it('ignores small steering wiggles (uses the road heading, not the car heading)', () => {
    const cam = createCamera('car-up', NORTH);
    const wiggle = (5 * Math.PI) / 180;
    const after = run(cam, carUp(NORTH + wiggle, NORTH), 2);
    expect(after.upHeading).toBeCloseTo(NORTH);
  });

  it('does not rotate while frozen (reversing or parking)', () => {
    const cam = createCamera('car-up', NORTH);
    const after = run(cam, carUp(EAST, EAST, true), 2);
    expect(after.upHeading).toBeCloseTo(NORTH);
  });

  it('rotates along the shortest arc across the ±PI boundary', () => {
    const cam = createCamera('car-up', Math.PI - 0.1);
    const target = -Math.PI + 0.1;
    const after = run(cam, carUp(target, target), P.alignDelay + 1);
    expect(after.upHeading).toBeCloseTo(target);
  });
});

describe('stepCamera (north-up)', () => {
  it('always shows north up', () => {
    const cam = createCamera('north-up', EAST);
    expect(cam.upHeading).toBe(NORTH);
    const after = run(cam, { mode: 'north-up', carHeading: EAST, roadHeading: EAST, frozen: false }, 2);
    expect(after.upHeading).toBeCloseTo(NORTH);
  });

  it('rotates back to north when switched from car-up', () => {
    const cam = createCamera('car-up', EAST);
    const after = run(cam, { mode: 'north-up', carHeading: EAST, roadHeading: EAST, frozen: false }, 1);
    expect(after.upHeading).toBeCloseTo(NORTH);
  });
});
