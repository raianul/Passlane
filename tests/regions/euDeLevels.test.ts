import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { evaluateRun, parseProgressionConfig } from '../../src/core/progression/passRules';
import { parseRegionRules } from '../../src/core/region';
import { parseScoringConfig } from '../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../src/core/sim/drive';
import type { SignType } from '../../src/core/world/world';
import { angleDiff } from '../../src/core/math';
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
const HAZARD = 'hazard.reacted';
const BUS = 'bus.passed-carefully';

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
  /** Scripted hazards and buses at their stop (level 4). */
  hazards?: number;
  buses?: number;
}

// Difficulty grows within each level: more turns, lane changes, traffic and signs.
// All routes are driven in the one town, Lindenau (scripts/towns/eu-de.ts).
const EXPECTED: Record<string, RouteExpectation> = {
  'l1-r1': { rewards: [TURN, TURN], laneChanges: 0, signs: ['town', 'priority-road'] },
  'l1-r2': { rewards: [TURN, TURN], laneChanges: 1, signs: ['town', 'priority-road', 'priority-junction'] },
  'l1-r3': {
    rewards: [TURN, TURN],
    laneChanges: 0,
    signs: ['route-number', 'no-overtaking', 'no-overtaking-end', 'speed-limit', 'speed-limit-end', 'town', 'priority-road'],
  },
  'l2-r1': { rewards: [TURN, STOP, TURN], laneChanges: 0, signs: ['speed-zone', 'speed-zone-end', 'play-street', 'play-street-end', 'stop'] },
  'l2-r2': { rewards: [TURN, TURN, TURN], laneChanges: 0, signs: ['priority-road', 'no-entry', 'one-way', 'give-way'] },
  'l2-r3': {
    rewards: [STOP, TURN, TURN, TURN, TURN],
    laneChanges: 1,
    signs: ['no-overtaking', 'no-overtaking-end', 'speed-limit', 'town', 'stop', 'priority-road-end', 'give-way', 'no-entry'],
  },
  'l3-r1': { rewards: [TURN, TURN, TURN, TURN], laneChanges: 0, signs: ['speed-zone', 'give-way'], unsignedJunctions: true },
  'l3-r2': { rewards: [TURN, TURN, TURN, TURN], laneChanges: 0, signs: ['priority-road', 'give-way'], pedestrianCrossings: 2, unsignedJunctions: true },
  'l3-r3': { rewards: [RED, TURN, TURN], laneChanges: 1, signs: ['give-way'], signals: true, pedestrianCrossings: 1 },
  'l4-r1': { rewards: [TURN, HAZARD, STOP, TURN], laneChanges: 0, signs: ['speed-zone', 'play-street', 'stop'], hazards: 1 },
  'l4-r2': { rewards: [HAZARD, BUS, HAZARD], laneChanges: 0, signs: [], signals: true, hazards: 2, buses: 1 },
  'l4-r3': { rewards: [TURN, HAZARD, TURN], laneChanges: 1, signs: ['town'], hazards: 1 },
};

/** Sign types standing beside the driver's path that the driver can see (not facing away). */
function signsAlong(ctx: ReturnType<typeof careful>['ctx'], plan: ReturnType<typeof careful>['driver']['plan']): Set<SignType> {
  const seen = new Set<SignType>();
  const total = plan.cum.at(-1) as number;
  for (let d = 0; d < total; d += 4) {
    const i = Math.max(1, plan.cum.findIndex((c) => c > d));
    const a = plan.path[i - 1]!;
    const b = plan.path[i]!;
    const t = (d - plan.cum[i - 1]!) / Math.max(1e-6, plan.cum[i]! - plan.cum[i - 1]!);
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    for (const sign of ctx.world.signs) {
      // Facing the driver or across their way (a no-entry sign at a side street), not away from them.
      const facesDriver = Math.abs(angleDiff(sign.facing + Math.PI, heading)) < (100 * Math.PI) / 180;
      if (facesDriver && Math.hypot(sign.position.x - p.x, sign.position.y - p.y) < 12) seen.add(sign.type);
    }
  }
  return seen;
}

describe('EU-DE levels', () => {
  const built = config.levels.filter((l) => l.routes.length > 0);

  it('levels 1 to 4 are built, each route on its own map', () => {
    expect(built.map((l) => l.number)).toEqual([1, 2, 3, 4]);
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

        it('passes the signs and situations it teaches', () => {
          const along = signsAlong(ctx, driver.plan);
          for (const sign of want.signs) expect(along.has(sign), sign).toBe(true);
          expect(driver.plan.holds.some((h) => h.control.kind === 'signal')).toBe(want.signals ?? false);
          expect(ctx.world.crossings.filter((c) => c.type === 'junction')).toHaveLength(want.pedestrianCrossings ?? 0);
          const unsigned = driver.plan.holds.some((h) => h.priority === 'give-way-right');
          expect(unsigned).toBe(want.unsignedJunctions ?? false);
          expect(ctx.world.hazards).toHaveLength(want.hazards ?? 0);
          expect(ctx.world.vehicles.filter((v) => v.kind === 'bus' && v.hazardLights)).toHaveLength(want.buses ?? 0);
        });

        if (level.number === 1) {
          it('has priority at every junction on the way: no lights, stop or give-way (taught in later levels)', () => {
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
