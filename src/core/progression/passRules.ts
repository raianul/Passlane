import type { ScoreState } from '../scoring/score';

/**
 * Pass rules and stars (CLAUDE.md, Progression). All numbers come from the
 * region's progression.json. No storage here: saving progress is the game
 * layer's job.
 */

export interface PassRules {
  minPercent: number;
  maxSerious: number;
  maxCritical: number;
}

export interface ProgressionConfig {
  route: PassRules;
  exam: PassRules;
  /** Percent needed for 1, 2 and 3 stars, ascending. */
  stars: readonly number[];
}

function parsePassRules(raw: unknown, where: string): PassRules {
  if (typeof raw !== 'object' || raw === null) throw new Error(`${where}: expected an object`);
  const r = raw as Record<string, unknown>;
  const num = (name: string): number => {
    const v = r[name];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error(`${where}: "${name}" must be a number >= 0`);
    return v;
  };
  return { minPercent: num('minPercent'), maxSerious: num('maxSerious'), maxCritical: num('maxCritical') };
}

export function parseProgressionConfig(raw: unknown): ProgressionConfig {
  if (typeof raw !== 'object' || raw === null) throw new Error('progression.json: expected an object');
  const r = raw as Record<string, unknown>;
  const stars = r.stars;
  if (!Array.isArray(stars) || stars.length === 0 || stars.some((s, i) => typeof s !== 'number' || (i > 0 && s < stars[i - 1]))) {
    throw new Error('progression.json: "stars" must be ascending numbers');
  }
  return {
    route: parsePassRules(r.route, 'progression.json "route"'),
    exam: parsePassRules(r.exam, 'progression.json "exam"'),
    stars: stars as number[],
  };
}

/** Score as a percentage of the route's maximum, 0..100. A route without rewards counts as 100 % unless the score is negative. */
export function scorePercent(points: number, maxScore: number): number {
  if (maxScore <= 0) return points >= 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (points / maxScore) * 100));
}

export type FailReason = 'critical' | 'serious' | 'score' | 'unfinished';

export interface RunResult {
  passed: boolean;
  percent: number;
  stars: number;
  /** Why the run failed, in order of importance; empty if passed. */
  reasons: FailReason[];
}

export function evaluateRun(score: ScoreState, maxScore: number, finished: boolean, rules: PassRules, stars: readonly number[]): RunResult {
  const percent = scorePercent(score.points, maxScore);
  const reasons: FailReason[] = [];
  if (score.counts.critical > rules.maxCritical) reasons.push('critical');
  if (score.counts.serious > rules.maxSerious) reasons.push('serious');
  if (percent < rules.minPercent) reasons.push('score');
  // A critical fault also ends the run early; that is reason enough on its own.
  if (!finished && !reasons.includes('critical')) reasons.push('unfinished');
  const passed = reasons.length === 0;
  return { passed, percent, stars: passed ? stars.filter((s) => percent >= s).length : 0, reasons };
}
