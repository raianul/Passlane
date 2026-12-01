import { describe, expect, it } from 'vitest';
import { evaluateRun, parseProgressionConfig } from '../../src/core/progression/passRules';
import progression from '../../src/regions/eu-de/progression.json';
import { careful, scoringConfig, signsAlong } from '../helpers/routeDrive';

const progressionConfig = parseProgressionConfig(progression);
const TURN = 'turn.clean';
const MERGE = 'motorway.merged';
const TUNNEL = 'lights.tunnel';

describe('A 71 motorway route (?map=a71)', () => {
  const { ctx, state, events, driver } = careful('a71');

  it('offers exactly the rewards a careful drive earns: five turns, the merge and low beam in the Rückweg tunnel', () => {
    expect(ctx.maxScore).toBe(5 * scoringConfig.get(TURN)!.points + scoringConfig.get(MERGE)!.points + scoringConfig.get(TUNNEL)!.points);
  });

  it('passes the motorway signs: start and end of the motorway, the lane end, the exit, the ramp limits', () => {
    const along = signsAlong(ctx, driver.plan);
    for (const sign of ['motorway', 'motorway-end', 'exit', 'lane-end', 'speed-limit', 'town-end'] as const) expect(along.has(sign), sign).toBe(true);
  });

  it('merges after the car coming up on the motorway, and exits from the deceleration lane', () => {
    expect(driver.plan.merges).toHaveLength(1);
    // Into the through lane nearest the acceleration lane (lane 2), then over to the deceleration lane (lane 3).
    expect(driver.plan.merges[0]!.laneId).toBe('a71-2-fwd-2');
    expect(driver.plan.actions.length).toBe(5 + 2);
  });

  it('can be driven by the rules: rewards only, no faults, and it passes with 3 stars', () => {
    expect(events).toEqual([TURN, TURN, TURN, MERGE, TURN, TUNNEL, TURN]);
    expect(state.ended).toBe('arrived');
    const result = evaluateRun(state.score, ctx.maxScore, true, progressionConfig.route, progressionConfig.stars);
    expect(result).toMatchObject({ passed: true, percent: 100, stars: 3 });
  });
});
