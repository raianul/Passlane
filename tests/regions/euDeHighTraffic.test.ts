import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { createDriveContext, createDriveState, stepDrive } from '../../src/core/sim/drive';
import { withTraffic } from '../../src/core/world/busyTraffic';
import { parseTiledMap } from '../../src/core/world/tiled';
import levels from '../../src/regions/eu-de/levels/levels.json';
import { carefulDriver } from '../helpers/carefulDriver';
import { mapText, region, scoringConfig } from '../helpers/routeDrive';

const config = parseLevelsConfig(levels);
const maps = [...config.levels.flatMap((l) => l.routes.map((r) => r.map)), ...config.exam.map((r) => r.map)];

/**
 * High traffic: every level and exam route can still be driven by the rules. The extra road users
 * never block a route or cause a crash, and the careful driver earns no fault among them.
 */
describe('EU-DE routes in high traffic', () => {
  for (const map of maps) {
    it(`${map}: arrives with no faults`, () => {
      const world = withTraffic(parseTiledMap(JSON.parse(mapText(map))), 'high', { drivingSide: region.drivingSide, speedLimits: region.speedLimits });
      const ctx = createDriveContext(world, region, scoringConfig);
      let state = createDriveState(ctx, 'car-up');
      const driver = carefulDriver(ctx, state);
      const faults: string[] = [];
      for (let i = 0; i < 60 * 400 && !state.ended; i++) {
        const r = stepDrive(state, driver.step(state), ctx, 1 / 60);
        state = r.state;
        faults.push(...r.events.filter((e) => e.severity !== 'reward').map((e) => e.ruleId));
      }
      expect(faults).toEqual([]);
      expect(state.ended).toBe('arrived');
    }, 60000);
  }
});
