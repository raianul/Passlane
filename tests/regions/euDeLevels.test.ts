import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { evaluateRun, parseProgressionConfig } from '../../src/core/progression/passRules';
import { parseRegionRules } from '../../src/core/region';
import { parseScoringConfig } from '../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../src/core/sim/drive';
import type { SignType } from '../../src/core/world/world';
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
const config = parseLevelsConfig(levels);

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
  return { ctx, state, events, driver };
}

const TURN = 'turn.clean';
const STOP = 'sign.stop-correct';
/** A bonus outside the route's maximum (it depends on the light when the car arrives). */
const RED = 'signal.stopped-at-red';
const BONUSES = [RED];

interface RouteExpectation {
  /** Rewards a careful drive earns, in order: they are also the route's maximum. */
  rewards: string[];
  laneChanges: number;
  /** Signs the route must show (what it teaches). */
  signs: SignType[];
  /** Other things it must have. */
  signals?: boolean;
  pedestrianCrossings?: number;
  /** Junctions without priority signs (give way to the right). */
  unsignedJunctions?: boolean;
}

// Difficulty grows within each level: more turns, lane changes, traffic and signs.
const EXPECTED: Record<string, RouteExpectation> = {
  'l1-r1': { rewards: [TURN, TURN], laneChanges: 0, signs: ['town', 'priority-junction'] },
  'l1-r2': { rewards: [TURN, TURN], laneChanges: 1, signs: ['town', 'priority-junction'] },
  'l1-r3': { rewards: [TURN, TURN, TURN], laneChanges: 1, signs: ['speed-limit', 'speed-limit-end', 'town', 'priority-junction'] },
  'l2-r1': { rewards: [TURN, STOP, TURN], laneChanges: 0, signs: ['town', 'speed-zone', 'speed-zone-end', 'play-street', 'play-street-end', 'stop'] },
  'l2-r2': { rewards: [TURN, TURN], laneChanges: 0, signs: ['priority-road', 'one-way', 'no-entry', 'give-way'] },
  'l2-r3': {
    rewards: [STOP, TURN, TURN, TURN],
    laneChanges: 0,
    signs: ['no-overtaking', 'no-overtaking-end', 'speed-limit', 'town', 'stop', 'give-way', 'one-way', 'no-entry'],
  },
  'l3-r1': { rewards: [TURN, TURN], laneChanges: 0, signs: ['speed-zone'], unsignedJunctions: true },
  'l3-r2': { rewards: [TURN, TURN, TURN], laneChanges: 0, signs: ['priority-road', 'give-way'], pedestrianCrossings: 2 },
  'l3-r3': { rewards: [RED, TURN, TURN], laneChanges: 1, signs: [], signals: true, pedestrianCrossings: 1, unsignedJunctions: true },
};

describe('EU-DE levels', () => {
  const built = config.levels.filter((l) => l.routes.length > 0);

  it('levels 1 to 3 are built, each route on its own map', () => {
    expect(built.map((l) => l.number)).toEqual([1, 2, 3]);
    for (const l of built) {
      expect(l.routes.map((r) => r.map)).toEqual([1, 2, 3].map((k) => `l${l.number}-r${k}`));
      for (const r of l.routes) expect(mapText(r.map)).toBeDefined();
    }
  });

  for (const level of built) {
    for (const route of level.routes) {
      describe(route.id, () => {
        const want = EXPECTED[route.map]!;
        const { ctx, state, events, driver } = careful(route.map);

        it('offers exactly the rewards a careful drive earns (bonuses aside)', () => {
          const sure = want.rewards.filter((id) => !BONUSES.includes(id));
          expect(ctx.maxScore).toBe(sure.reduce((sum, id) => sum + scoringConfig.get(id)!.points, 0));
        });

        it('shows what it teaches', () => {
          const types = new Set(ctx.world.signs.map((s) => s.type));
          for (const sign of want.signs) expect(types.has(sign), sign).toBe(true);
          expect(ctx.world.signals.length > 0).toBe(want.signals ?? false);
          expect(ctx.world.crossings.filter((c) => c.type === 'junction')).toHaveLength(want.pedestrianCrossings ?? 0);
          const unsigned = driver.plan.holds.some((h) => h.priority === 'give-way-right');
          expect(unsigned).toBe(want.unsignedJunctions ?? false);
        });

        if (level.number === 1) {
          it('has no lights, stop or give-way signs, or zebras (taught in later levels)', () => {
            expect(ctx.world.signals).toEqual([]);
            expect(ctx.world.signs.filter((s) => s.type === 'stop')).toEqual([]);
            expect(driver.plan.holds.filter((h) => h.control.kind !== 'none')).toEqual([]);
            expect(ctx.world.crossings).toEqual([]);
          });
        }

        it('can be driven by the rules: rewards only, no faults, and it passes with 3 stars', () => {
          expect(events).toEqual(want.rewards);
          expect(state.ended).toBe('arrived');
          const result = evaluateRun(state.score, ctx.maxScore, true, progressionConfig.route, progressionConfig.stars);
          expect(result).toMatchObject({ passed: true, percent: 100, stars: 3 });
        });

        it('needs the expected lane changes', () => {
          const turns = want.rewards.filter((r) => r === TURN).length;
          expect(driver.plan.actions.length).toBe(turns + want.laneChanges);
        });
      });
    }
  }
});
