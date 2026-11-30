import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { evaluateRun, parseProgressionConfig } from '../../src/core/progression/passRules';
import { parseRegionRules } from '../../src/core/region';
import { parseScoringConfig } from '../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../src/core/sim/drive';
import { parseTiledMap } from '../../src/core/world/tiled';
import levels from '../../src/regions/eu-de/levels/levels.json';
import progression from '../../src/regions/eu-de/progression.json';
import rules from '../../src/regions/eu-de/rules.json';
import scoring from '../../src/regions/eu-de/scoring.json';
import { carefulDriver } from '../helpers/carefulDriver';

const DT = 1 / 60;
const region = parseRegionRules(rules);
const scoringConfig = parseScoringConfig(scoring);
const progressionConfig = parseProgressionConfig(progression);
const maps = import.meta.glob<string>('../../src/maps/*.tmj', { query: '?raw', import: 'default', eager: true });
const mapText = (name: string) => maps[`../../src/maps/${name}.tmj`] as string;
const level1 = parseLevelsConfig(levels).levels[0]!;

function careful(map: string) {
  const ctx = createDriveContext(parseTiledMap(JSON.parse(mapText(map))), region, scoringConfig);
  let state = createDriveState(ctx, 'car-up');
  const driver = carefulDriver(ctx, state);
  const events: string[] = [];
  for (let i = 0; i < 60 * 300 && !state.ended; i++) {
    const r = stepDrive(state, driver.step(state), ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { ctx, state, events };
}

describe('EU-DE level 1 (Behaviour in traffic)', () => {
  it('has three routes, each on its own built map', () => {
    expect(level1.routes.map((r) => r.map)).toEqual(['l1-r1', 'l1-r2', 'l1-r3']);
    for (const r of level1.routes) expect(mapText(r.map)).toBeDefined();
  });

  // Turns and lane changes per route grow with difficulty.
  const expected: Record<string, { turns: number; laneChanges: number }> = {
    'l1-r1': { turns: 2, laneChanges: 0 },
    'l1-r2': { turns: 2, laneChanges: 1 },
    'l1-r3': { turns: 3, laneChanges: 1 },
  };

  for (const route of level1.routes) {
    describe(route.id, () => {
      const { ctx, state, events } = careful(route.map);
      const want = expected[route.map]!;

      it('offers a reward for every turn', () => {
        expect(ctx.maxScore).toBe(want.turns * scoringConfig.get('turn.clean')!.points);
      });

      it('has no lights, stop signs or zebras (taught in later levels)', () => {
        expect(ctx.world.signals).toEqual([]);
        expect(ctx.world.signs.filter((s) => s.type === 'stop')).toEqual([]);
        expect(ctx.world.crossings).toEqual([]);
      });

      it('can be driven by the rules: clean turns only, no faults, and it passes with 3 stars', () => {
        expect(events).toEqual(Array(want.turns).fill('turn.clean'));
        expect(state.ended).toBe('arrived');
        const result = evaluateRun(state.score, ctx.maxScore, true, progressionConfig.route, progressionConfig.stars);
        expect(result).toMatchObject({ passed: true, percent: 100, stars: 3 });
      });

      it('needs the expected lane changes', () => {
        expect(carefulDriver(ctx, createDriveState(ctx, 'car-up')).plan.actions.length).toBe(want.turns + want.laneChanges);
      });
    });
  }
});
