import type { LevelsConfig } from './levels';
import type { RunResult } from './passRules';

/**
 * The player's progress and the unlocking rules (CLAUDE.md, Progression):
 * passing a route unlocks the next route; passing all routes of a level
 * unlocks the next level; passing every level unlocks exam practice.
 * Replays keep the best result. Pure: saving is the game layer's job.
 */

export interface RouteProgress {
  passed: boolean;
  /** Best score percentage of any run, 0..100. */
  bestPercent: number;
  bestStars: number;
}

export interface Progress {
  routes: Readonly<Record<string, RouteProgress>>;
}

export const EMPTY_PROGRESS: Progress = { routes: {} };

/** Records a finished run, keeping the best of old and new. */
export function recordRun(progress: Progress, routeId: string, result: RunResult): Progress {
  const old = progress.routes[routeId];
  const next: RouteProgress = {
    passed: (old?.passed ?? false) || result.passed,
    bestPercent: Math.max(old?.bestPercent ?? 0, result.percent),
    bestStars: Math.max(old?.bestStars ?? 0, result.stars),
  };
  return { routes: { ...progress.routes, [routeId]: next } };
}

const passed = (progress: Progress, routeId: string): boolean => progress.routes[routeId]?.passed === true;

/** A level is complete when it is built and every route is passed. */
export function isLevelComplete(levels: LevelsConfig, progress: Progress, levelIndex: number): boolean {
  const level = levels.levels[levelIndex];
  return level !== undefined && level.routes.length > 0 && level.routes.every((r) => passed(progress, r.id));
}

export function isLevelUnlocked(levels: LevelsConfig, progress: Progress, levelIndex: number): boolean {
  return levelIndex === 0 || isLevelComplete(levels, progress, levelIndex - 1);
}

export function isRouteUnlocked(levels: LevelsConfig, progress: Progress, levelIndex: number, routeIndex: number): boolean {
  const level = levels.levels[levelIndex];
  if (!level || routeIndex >= level.routes.length || !isLevelUnlocked(levels, progress, levelIndex)) return false;
  return routeIndex === 0 || passed(progress, (level.routes[routeIndex - 1] as { id: string }).id);
}

export function isExamUnlocked(levels: LevelsConfig, progress: Progress): boolean {
  return levels.levels.length > 0 && levels.levels.every((_, i) => isLevelComplete(levels, progress, i));
}

/**
 * Picks an exam practice route: `random` in [0, 1) chooses among the pool,
 * never the one just driven (`previous`) when there is another. Null if the
 * pool is empty.
 */
export function pickExamRoute(levels: LevelsConfig, previous: number | null, random: number): number | null {
  const n = levels.exam.length;
  if (n === 0) return null;
  if (n === 1 || previous === null) return Math.min(n - 1, Math.floor(random * n));
  const k = Math.min(n - 2, Math.floor(random * (n - 1)));
  return k >= previous ? k + 1 : k;
}

/** Best exam practice result so far, over all exam routes (for the level select). */
export function bestExamResult(levels: LevelsConfig, progress: Progress): RouteProgress | null {
  const runs = levels.exam.map((r) => progress.routes[r.id]).filter((r): r is RouteProgress => r !== undefined);
  if (runs.length === 0) return null;
  return {
    passed: runs.some((r) => r.passed),
    bestPercent: Math.max(...runs.map((r) => r.bestPercent)),
    bestStars: Math.max(...runs.map((r) => r.bestStars)),
  };
}

/** The route after this one, if it is unlocked now: the next route of the level, or the first of the next level. */
export function nextRoute(
  levels: LevelsConfig,
  progress: Progress,
  levelIndex: number,
  routeIndex: number,
): { levelIndex: number; routeIndex: number } | null {
  const candidates = [
    { levelIndex, routeIndex: routeIndex + 1 },
    { levelIndex: levelIndex + 1, routeIndex: 0 },
  ];
  return candidates.find((c) => isRouteUnlocked(levels, progress, c.levelIndex, c.routeIndex)) ?? null;
}

/**
 * Reads saved progress, dropping anything malformed (old or hand-edited
 * saves must never crash the game).
 */
export function parseProgress(raw: unknown): Progress {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PROGRESS;
  const routes = (raw as Record<string, unknown>).routes;
  if (typeof routes !== 'object' || routes === null) return EMPTY_PROGRESS;
  const out: Record<string, RouteProgress> = {};
  for (const [id, v] of Object.entries(routes)) {
    if (typeof v !== 'object' || v === null) continue;
    const r = v as Record<string, unknown>;
    if (typeof r.passed !== 'boolean' || typeof r.bestPercent !== 'number' || typeof r.bestStars !== 'number') continue;
    out[id] = { passed: r.passed, bestPercent: r.bestPercent, bestStars: r.bestStars };
  }
  return { routes: out };
}
