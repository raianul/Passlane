import { describe, expect, it } from 'vitest';
import { parseLevelsConfig, type LevelsConfig } from '../../../src/core/progression/levels';
import type { RunResult } from '../../../src/core/progression/passRules';
import {
  EMPTY_PROGRESS,
  bestExamResult,
  pickExamRoute,
  isExamUnlocked,
  isLevelComplete,
  isLevelUnlocked,
  isRouteUnlocked,
  nextRoute,
  parseProgress,
  recordRun,
  type Progress,
} from '../../../src/core/progression/progress';
import euDeLevels from '../../../src/regions/eu-de/levels/levels.json';

/** Names of the maps in src/maps (Vite lists them without reading them). */
const MAP_NAMES = new Set(Object.keys(import.meta.glob('../../../src/maps/*.tmj')).map((p) => p.replace(/^.*\/(.+)\.tmj$/, '$1')));

const routes = (l: number) => [1, 2, 3].map((r) => ({ id: `L${l}-R${r}`, map: 'm' }));
/** Two built levels and one not built yet. */
const levels: LevelsConfig = parseLevelsConfig({
  routesPerLevel: 3,
  levels: [
    { id: 'L1', number: 1, topicKey: 'level.1.topic', routes: routes(1) },
    { id: 'L2', number: 2, topicKey: 'level.2.topic', routes: routes(2) },
    { id: 'L3', number: 3, topicKey: 'level.3.topic', routes: [] },
  ],
});

const pass = (percent = 90, stars = 2): RunResult => ({ passed: true, percent, stars, reasons: [] });
const fail = (percent = 40): RunResult => ({ passed: false, percent, stars: 0, reasons: ['score'] });
const passAll = (p: Progress, ids: string[]) => ids.reduce((acc, id) => recordRun(acc, id, pass()), p);

describe('levels.json', () => {
  it('eu-de parses, and every route map exists', () => {
    const config = parseLevelsConfig(euDeLevels);
    expect(config.levels).toHaveLength(7);
    for (const route of [...config.levels.flatMap((l) => l.routes), ...config.exam]) {
      expect(MAP_NAMES.has(route.map), route.map).toBe(true);
    }
    expect(config.exam.length).toBeGreaterThanOrEqual(3);
  });

  it('exam routes are optional, and share the id space with level routes', () => {
    const lv = { id: 'L1', number: 1, topicKey: 'k', routes: routes(1) };
    expect(parseLevelsConfig({ routesPerLevel: 3, levels: [lv] }).exam).toEqual([]);
    expect(() => parseLevelsConfig({ routesPerLevel: 3, levels: [lv], exam: [{ id: (routes(1)[0] as { id: string }).id, map: 'x' }] })).toThrow(/duplicate/);
  });

  it('rejects a level with the wrong number of routes, out-of-order numbers, and duplicate ids', () => {
    const lv = (number: number, rts: unknown[]) => ({ id: `L${number}`, number, topicKey: 'k', routes: rts });
    expect(() => parseLevelsConfig({ routesPerLevel: 3, levels: [lv(1, routes(1).slice(0, 2))] })).toThrow(/needs 3 routes/);
    expect(() => parseLevelsConfig({ routesPerLevel: 3, levels: [lv(2, [])] })).toThrow(/"number" must be 1/);
    expect(() => parseLevelsConfig({ routesPerLevel: 3, levels: [lv(1, routes(1)), lv(2, routes(1))] })).toThrow(/duplicate/);
  });
});

describe('unlocking', () => {
  it('starts with only the first route of the first level', () => {
    expect(isRouteUnlocked(levels, EMPTY_PROGRESS, 0, 0)).toBe(true);
    expect(isRouteUnlocked(levels, EMPTY_PROGRESS, 0, 1)).toBe(false);
    expect(isLevelUnlocked(levels, EMPTY_PROGRESS, 1)).toBe(false);
  });

  it('passing a route unlocks the next; failing does not', () => {
    expect(isRouteUnlocked(levels, recordRun(EMPTY_PROGRESS, 'L1-R1', fail()), 0, 1)).toBe(false);
    expect(isRouteUnlocked(levels, recordRun(EMPTY_PROGRESS, 'L1-R1', pass()), 0, 1)).toBe(true);
  });

  it('passing all routes of a level unlocks the next level', () => {
    const p = passAll(EMPTY_PROGRESS, ['L1-R1', 'L1-R2', 'L1-R3']);
    expect(isLevelComplete(levels, p, 0)).toBe(true);
    expect(isRouteUnlocked(levels, p, 1, 0)).toBe(true);
    expect(isRouteUnlocked(levels, p, 1, 1)).toBe(false);
  });

  it('a level that is not built is never complete, so the exam stays locked', () => {
    const p = passAll(EMPTY_PROGRESS, ['L1-R1', 'L1-R2', 'L1-R3', 'L2-R1', 'L2-R2', 'L2-R3']);
    expect(isLevelUnlocked(levels, p, 2)).toBe(true);
    expect(isLevelComplete(levels, p, 2)).toBe(false);
    expect(isExamUnlocked(levels, p)).toBe(false);
  });

  it('the exam unlocks once every level is passed', () => {
    const two = parseLevelsConfig({
      routesPerLevel: 3,
      levels: [
        { id: 'L1', number: 1, topicKey: 'k', routes: routes(1) },
        { id: 'L2', number: 2, topicKey: 'k', routes: routes(2) },
      ],
    });
    const p = passAll(EMPTY_PROGRESS, ['L1-R1', 'L1-R2', 'L1-R3', 'L2-R1', 'L2-R2']);
    expect(isExamUnlocked(two, p)).toBe(false);
    expect(isExamUnlocked(two, recordRun(p, 'L2-R3', pass()))).toBe(true);
  });

  it('nextRoute goes to the next route, then to the next level, or nowhere', () => {
    let p = recordRun(EMPTY_PROGRESS, 'L1-R1', pass());
    expect(nextRoute(levels, p, 0, 0)).toEqual({ levelIndex: 0, routeIndex: 1 });
    p = passAll(p, ['L1-R2', 'L1-R3']);
    expect(nextRoute(levels, p, 0, 2)).toEqual({ levelIndex: 1, routeIndex: 0 });
    expect(nextRoute(levels, EMPTY_PROGRESS, 0, 0)).toBeNull();
  });
});

describe('recordRun', () => {
  it('keeps the best result: a worse replay does not undo a pass', () => {
    let p = recordRun(EMPTY_PROGRESS, 'L1-R1', pass(92, 2));
    p = recordRun(p, 'L1-R1', fail(30));
    expect(p.routes['L1-R1']).toEqual({ passed: true, bestPercent: 92, bestStars: 2 });
    p = recordRun(p, 'L1-R1', pass(97, 3));
    expect(p.routes['L1-R1']).toEqual({ passed: true, bestPercent: 97, bestStars: 3 });
  });
});

describe('parseProgress', () => {
  it('round-trips saved progress and drops malformed entries', () => {
    const saved = JSON.parse(JSON.stringify(recordRun(EMPTY_PROGRESS, 'L1-R1', pass())));
    saved.routes['bad'] = { passed: 'yes' };
    expect(parseProgress(saved)).toEqual({ routes: { 'L1-R1': { passed: true, bestPercent: 90, bestStars: 2 } } });
  });

  it('treats garbage as no progress', () => {
    expect(parseProgress(null)).toEqual(EMPTY_PROGRESS);
    expect(parseProgress({ routes: 5 })).toEqual(EMPTY_PROGRESS);
  });
});

describe('exam practice', () => {
  const config = parseLevelsConfig(euDeLevels);

  it('picks any route of the pool at random, but never the one just driven', () => {
    const n = config.exam.length;
    const picks = new Set(Array.from({ length: 50 }, (_, i) => pickExamRoute(config, null, i / 50)));
    expect(picks.size).toBe(n);
    for (let prev = 0; prev < n; prev++) {
      for (let i = 0; i < 50; i++) expect(pickExamRoute(config, prev, i / 50)).not.toBe(prev);
    }
    expect(pickExamRoute({ ...config, exam: [] }, null, 0.5)).toBeNull();
  });

  it('the best exam result is the best over all exam routes', () => {
    expect(bestExamResult(config, EMPTY_PROGRESS)).toBeNull();
    const p = recordRun(recordRun(EMPTY_PROGRESS, 'EXAM-1', fail(60)), 'EXAM-2', pass(88, 2));
    expect(bestExamResult(config, p)).toEqual({ passed: true, bestPercent: 88, bestStars: 2 });
  });
});
