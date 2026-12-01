import { describe, expect, it } from 'vitest';
import { parseLevelsConfig } from '../../src/core/progression/levels';
import { evaluateRun, parseProgressionConfig } from '../../src/core/progression/passRules';
import type { Severity } from '../../src/core/rules/types';
import levels from '../../src/regions/eu-de/levels/levels.json';
import progression from '../../src/regions/eu-de/progression.json';
import { careful, scoringConfig } from '../helpers/routeDrive';

const config = parseLevelsConfig(levels);
const rules = parseProgressionConfig(progression);

/** Exam practice: every route in the pool can be driven by the rules and passes the stricter exam rules. */
describe('EU-DE exam practice routes', () => {
  for (const route of config.exam) {
    describe(`${route.id} (${route.map})`, () => {
      const { ctx, state, events, driver } = careful(route.map);

      it('a careful drive earns rewards only, arrives, and passes the exam rules with 100 %', () => {
        const severities = new Set<Severity>(events.map((id) => scoringConfig.get(id)!.severity));
        expect([...severities]).toEqual(['reward']);
        expect(state.ended).toBe('arrived');
        expect(evaluateRun(state.score, ctx.maxScore, true, rules.exam, rules.stars)).toMatchObject({ passed: true, percent: 100, stars: 3 });
      });

      it('mixes several kinds of situation (turns, and signs, lights or traffic to give way to)', () => {
        expect(events.filter((e) => e === 'turn.clean').length).toBeGreaterThanOrEqual(4);
        expect(driver.plan.holds.some((h) => h.control.kind !== 'none')).toBe(true);
      });
    });
  }
});
