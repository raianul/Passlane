import { describe, expect, it } from 'vitest';
import { evaluateRun, parseProgressionConfig, scorePercent } from '../../../src/core/progression/passRules';
import { INITIAL_SCORE, type ScoreState } from '../../../src/core/scoring/score';
import euDeProgression from '../../../src/regions/eu-de/progression.json';

const config = parseProgressionConfig(euDeProgression);
const score = (points: number, serious = 0, critical = 0): ScoreState => ({
  ...INITIAL_SCORE,
  points,
  counts: { reward: 0, minor: 0, serious, critical },
});
const route = (s: ScoreState, finished = true) => evaluateRun(s, 100, finished, config.route, config.stars);

describe('progression.json (eu-de)', () => {
  it('has the documented thresholds', () => {
    expect(config.route).toEqual({ minPercent: 70, maxSerious: 1, maxCritical: 0 });
    expect(config.exam).toEqual({ minPercent: 80, maxSerious: 0, maxCritical: 0 });
    expect(config.stars).toEqual([70, 85, 95]);
  });

  it('rejects stars that are not ascending', () => {
    expect(() => parseProgressionConfig({ ...euDeProgression, stars: [85, 70] })).toThrow(/ascending/);
  });
});

describe('scorePercent', () => {
  it('clamps to 0..100', () => {
    expect(scorePercent(50, 100)).toBe(50);
    expect(scorePercent(-20, 100)).toBe(0);
    expect(scorePercent(130, 100)).toBe(100);
  });

  it('treats a route without rewards as full marks unless the score is negative', () => {
    expect(scorePercent(0, 0)).toBe(100);
    expect(scorePercent(-5, 0)).toBe(0);
  });
});

describe('evaluateRun (route rules)', () => {
  it('passes at 70 % with stars at 70, 85 and 95 %', () => {
    expect(route(score(70))).toEqual({ passed: true, percent: 70, stars: 1, reasons: [] });
    expect(route(score(85)).stars).toBe(2);
    expect(route(score(95)).stars).toBe(3);
  });

  it('fails below 70 %, with no stars', () => {
    expect(route(score(69))).toMatchObject({ passed: false, stars: 0, reasons: ['score'] });
  });

  it('allows one serious fault, not two', () => {
    expect(route(score(90, 1)).passed).toBe(true);
    expect(route(score(90, 2))).toMatchObject({ passed: false, reasons: ['serious'] });
  });

  it('fails on any critical fault (without also calling it unfinished)', () => {
    expect(route(score(90, 0, 1), false)).toMatchObject({ passed: false, reasons: ['critical'] });
  });

  it('fails a run that did not reach the finish', () => {
    expect(route(score(90), false)).toMatchObject({ passed: false, reasons: ['unfinished'] });
  });

  it('exam rules are stricter: no serious fault, 80 %', () => {
    expect(evaluateRun(score(90, 1), 100, true, config.exam, config.stars).passed).toBe(false);
    expect(evaluateRun(score(75), 100, true, config.exam, config.stars).passed).toBe(false);
    expect(evaluateRun(score(80), 100, true, config.exam, config.stars).passed).toBe(true);
  });
});
