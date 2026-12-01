import { describe, expect, it } from 'vitest';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveInput } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import { region, scoringConfig } from '../../helpers/routeDrive';
import { tiledMap } from '../../helpers/tiled';

describe('hazard warning lights', () => {
  const world = parseTiledMap(tiledMap({ lanes: [{ name: 'L', roadId: 'R', width: 3.5, points: [[0, 50], [200, 50]] }], start: { x: 5, y: 50, headingDeg: 90 } }, 220));
  const ctx = createDriveContext(world, region, scoringConfig);
  const input = (hazardTap: boolean): DriveInput => ({ car: { ...NO_INPUT, throttle: 0.3 }, indicatorTap: null, hazardTap, cameraMode: 'north-up' });

  it('a tap switches them on (flashing from then on) and another switches them off, also while driving; the indicator is untouched', () => {
    let state = createDriveState(ctx, 'north-up');
    expect(state.hazardLightsSince).toBeNull();
    for (let i = 0; i < 60; i++) state = stepDrive(state, input(i === 30), ctx, 1 / 60).state;
    expect(state.hazardLightsSince).toBeCloseTo(31 / 60);
    expect(state.indicator.side).toBeNull();
    state = stepDrive(state, input(true), ctx, 1 / 60).state;
    expect(state.hazardLightsSince).toBeNull();
  });
});
