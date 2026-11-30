import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import type { RuleEvent, Severity } from '../../../src/core/rules/types';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { INITIAL_SCORE, applyEvents } from '../../../src/core/scoring/score';
import { createDriveContext } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';

const ev = (ruleId: string, severity: Severity, points: number): RuleEvent => ({
  ruleId,
  severity,
  points,
  messageKey: ruleId,
  position: { x: 0, y: 0 },
});

describe('applyEvents', () => {
  it('adds points, keeps the log in order and counts severities', () => {
    let s = applyEvents(INITIAL_SCORE, [ev('turn.clean', 'reward', 10)]);
    s = applyEvents(s, [ev('lane.change-indicator-late', 'minor', -5), ev('turn.wrong-lane', 'serious', -30)]);
    expect(s.points).toBe(-25);
    expect(s.log.map((e) => e.ruleId)).toEqual(['turn.clean', 'lane.change-indicator-late', 'turn.wrong-lane']);
    expect(s.counts).toEqual({ reward: 1, minor: 1, serious: 1, critical: 0 });
  });

  it('returns the same state when nothing happened', () => {
    expect(applyEvents(INITIAL_SCORE, [])).toBe(INITIAL_SCORE);
  });
});

describe('route maximum score (test-loop map)', () => {
  it('counts the two turns, the zebra with a pedestrian and the stop sign on the route', () => {
    const scoring = parseScoringConfig(euDeScoring);
    const ctx = createDriveContext(parseTiledMap(JSON.parse(testLoop)), parseRegionRules(euDeRules), scoring);
    const pts = (id: string) => scoring.get(id)!.points;
    expect(ctx.maxScore).toBe(2 * pts('turn.clean') + pts('zebra.yield') + pts('sign.stop-correct'));
  });

  it('drops what the map does not have', () => {
    const scoring = parseScoringConfig(euDeScoring);
    const world = { ...parseTiledMap(JSON.parse(testLoop)), pedestrians: [], signs: [] };
    const ctx = createDriveContext(world, parseRegionRules(euDeRules), scoring);
    expect(ctx.maxScore).toBe(2 * scoring.get('turn.clean')!.points);
  });
});
