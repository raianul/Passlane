import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import { region, scoringConfig } from '../../helpers/routeDrive';

/**
 * Give way to the right with a car on every arm: each waits for the one on its right, a circle nobody
 * can break by the rules. Drivers settle it with a wave; the AI does too, after a short wait.
 */
describe('give-way-to-the-right deadlock', () => {
  it('four cars arriving together on all four arms all get through, without touching', () => {
    const b = new MapBuilder({ drivingSide: 'right', sizeM: 300, laneWidth: 4 })
      .node('C', 150, 150)
      .node('N', 150, 10)
      .node('E', 290, 150)
      .node('S', 150, 290)
      .node('W', 10, 150)
      .road('n', { from: 'N', to: 'C' })
      .road('e', { from: 'E', to: 'C' })
      .road('s', { from: 'S', to: 'C' })
      .road('w', { from: 'W', to: 'C' })
      .junction('C', { type: 'right-before-left' })
      .area('town', 'built-up', [[0, 0], [300, 0], [300, 300], [0, 300]]);
    // Each goes straight across: in on its arm (fwd), out on the opposite one (rev).
    const across = { n: 's', e: 'w', s: 'n', w: 'e' } as const;
    for (const [arm, out] of Object.entries(across)) b.vehicle(`car-${arm}`, { path: [[arm, 'fwd', 1], [out, 'rev', 1]], at: 60, speed: 30 });
    // The player stands far away, out of it.
    b.start('w', 'fwd', 1, 5);
    const world = parseTiledMap(b.build());
    const ctx = createDriveContext(world, region, scoringConfig);
    let state = createDriveState(ctx, "north-up");
    let closest = Infinity;
    for (let i = 0; i < 60 * 90; i++) {
      state = stepDrive(state, { car: { ...NO_INPUT, brake: 1 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, 1 / 60).state;
      const moving = state.vehicles.filter((v) => v.phase === 'driving');
      for (const a of moving) for (const c of moving) if (a !== c) closest = Math.min(closest, Math.hypot(a.x - c.x, a.y - c.y));
    }
    expect(state.vehicles.every((v) => v.phase === "done")).toBe(true);
    expect(closest).toBeGreaterThan(3);
  });
});
