import { describe, expect, it } from 'vitest';
import { angleDiff } from '../../../src/core/math';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followLane } from '../../helpers/autopilot';

const DT = 1 / 60;

/**
 * Drives the autopilot from the start, through the north-west bend of the
 * test loop, and records the camera's rotation per step.
 */
function cameraRotationThroughBend(speed: number) {
  // Without pedestrians and traffic: this is about the camera, and either could end or block the run.
  const world = { ...parseTiledMap(JSON.parse(testLoop)), pedestrians: [], vehicles: [] };
  const ctx = createDriveContext(world, parseRegionRules(euDeRules), parseScoringConfig(euDeScoring));
  const lane = world.lanes.find((l) => l.id === 'R2-fwd')!;
  let state = createDriveState(ctx, 'car-up');
  const deltas: number[] = [];
  let prevUp = state.camera.upHeading;
  // Until the car is past the bend, on the top straight heading east.
  for (let i = 0; i < 60 * 30 && !(state.car.x > 80 && state.car.y < 45); i++) {
    const input = { car: followLane(state.car, lane, speed), indicatorTap: null, cameraMode: 'car-up' as const };
    state = stepDrive(state, input, ctx, DT).state;
    deltas.push(angleDiff(prevUp, state.camera.upHeading));
    prevUp = state.camera.upHeading;
  }
  return { deltas, finalUp: state.camera.upHeading, finalCar: state.car };
}

/** Largest change in rotation speed between two steps: a staircase shows up as big jumps. */
function maxRotationJerk(deltas: number[]): number {
  let max = 0;
  for (let i = 1; i < deltas.length; i++) max = Math.max(max, Math.abs((deltas[i] ?? 0) - (deltas[i - 1] ?? 0)));
  return max;
}

describe('camera on a curved road', () => {
  for (const kmh of [30, 50]) {
    it(`rotates smoothly through a bend at ${kmh} km/h`, () => {
      const { deltas, finalUp, finalCar } = cameraRotationThroughBend(kmh / 3.6);
      // The autopilot made it round the bend, and the view ended pointing east.
      expect(finalCar.x).toBeGreaterThan(80);
      expect(Math.abs(angleDiff(finalUp, 0))).toBeLessThan(0.05);
      // No step-to-step jump in rotation speed above ~0.3° per step.
      expect(maxRotationJerk(deltas)).toBeLessThan(0.005);
    });
  }
});
