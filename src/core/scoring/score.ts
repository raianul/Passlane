import type { RuleEvent, Severity } from '../rules/types';

/**
 * The running score of one drive: points, every event in order (the fault
 * log), and counts per severity. A critical fault ends the run.
 */

export interface ScoreState {
  points: number;
  /** Every scored event, rewards included, in the order they happened. */
  log: readonly RuleEvent[];
  counts: Readonly<Record<Severity, number>>;
}

export const INITIAL_SCORE: ScoreState = {
  points: 0,
  log: [],
  counts: { reward: 0, minor: 0, serious: 0, critical: 0 },
};

export function applyEvents(score: ScoreState, events: readonly RuleEvent[]): ScoreState {
  if (events.length === 0) return score;
  const counts = { ...score.counts };
  let points = score.points;
  for (const e of events) {
    counts[e.severity] += 1;
    points += e.points;
  }
  return { points, log: [...score.log, ...events], counts };
}

/** Why a run ended. */
export type RunEnd = 'arrived' | 'critical';
