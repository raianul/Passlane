import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { parseProgressionConfig, evaluateRun } from '../../src/core/progression/passRules';
import type { SignType } from '../../src/core/world/world';
import levels from '../../src/regions/eu-de/levels/levels.json';
import progression from '../../src/regions/eu-de/progression.json';
import { careful, mapText, scoringConfig, signsAlong } from '../helpers/routeDrive';

const progressionConfig = parseProgressionConfig(progression);
const config = parseLevelsConfig(levels);

const TURN = 'turn.clean';
const STOP = 'sign.stop-correct';
/** A bonus outside the route's maximum (it depends on the light when the car arrives). */
const RED = 'signal.stopped-at-red';
/** Rolled up to a red light off the throttle (level 5): also a bonus, for the same reason. */
const COAST = 'eco.coasted';
const BONUSES = [RED, COAST];
const HAZARD = 'hazard.reacted';
const BUS = 'bus.passed-carefully';
const LOW_BEAM = 'lights.low-beam';
/** Under the route's fuel target (level 5), judged on arrival. */
const ECO = 'eco.economical';
const PULLED_OVER = 'car.warning-stopped';
const ENGINE_OFF = 'car.warning-engine-off';
const TUNNEL = 'lights.tunnel';
const EMERGENCY_STOP = 'hazard.emergency-stop';
const HAZARD_LIGHTS = 'hazard.warning-lights';
const MERGE = 'motorway.merged';
const BREAKDOWN = ['breakdown.hazard-lights', 'breakdown.stopped-at-side', 'breakdown.warning-triangle'];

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
  /** An eco route (level 5): engine starts off, fuel target. */
  eco?: boolean;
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
  'l2-r1': {
    rewards: [TURN, STOP, TURN],
    laneChanges: 0,
    signs: ['speed-zone', 'speed-zone-end', 'play-street', 'play-street-end', 'stop', 'town-end', 'roundabout', 'give-way'],
  },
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
  'l4-r2': { rewards: [LOW_BEAM, HAZARD, BUS, HAZARD], laneChanges: 0, signs: [], signals: true, hazards: 2, buses: 1 },
  'l4-r3': { rewards: [LOW_BEAM, TURN, HAZARD, TURN], laneChanges: 1, signs: ['town'], hazards: 1 },
  'l5-r1': { rewards: [ECO], laneChanges: 0, signs: ['environmental-zone', 'environmental-zone-end'], signals: true, eco: true },
  'l5-r2': { rewards: [COAST, RED, TURN, TURN, ECO], laneChanges: 1, signs: ['environmental-zone'], signals: true, eco: true },
  'l6-r1': { rewards: [PULLED_OVER, ENGINE_OFF], laneChanges: 0, signs: [], signals: true },
  'l6-r2': { rewards: [TUNNEL, TURN], laneChanges: 0, signs: ['tunnel', 'roundabout', 'give-way', 'town'] },
  'l6-r3': { rewards: [LOW_BEAM, EMERGENCY_STOP, HAZARD_LIGHTS], laneChanges: 0, signs: ['speed-limit'] },
  'l7-r1': { rewards: [...BREAKDOWN], laneChanges: 0, signs: ['route-number'] },
  'l7-r2': { rewards: [MERGE, ...BREAKDOWN], laneChanges: 1, signs: ['motorway', 'lane-end'] },
  'l7-r3': { rewards: [LOW_BEAM, ...BREAKDOWN], laneChanges: 0, signs: [] },
  'l5-r3': { rewards: [TURN, ECO], laneChanges: 1, signs: ['speed-limit-end', 'town', 'environmental-zone'], signals: true, eco: true },
};

describe('EU-DE levels', () => {
  const built = config.levels.filter((l) => l.routes.length > 0);

  it('levels 1 to 4 are built, each route on its own map', () => {
    expect(built.map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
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
          expect(ctx.eco).toBe(want.eco ?? false);
          if (want.eco) expect(ctx.fuelTarget).not.toBeNull();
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
