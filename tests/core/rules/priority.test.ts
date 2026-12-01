import { describe, expect, it } from 'vitest';
import { arrivesFrom, mustYield, type JunctionMove, type PriorityRules } from '../../../src/core/rules/priority';

// Headings (y points south): north, east, south, west.
const N = -Math.PI / 2;
const E = 0;
const S = Math.PI / 2;
const W = Math.PI;
const move = (entryHeading: number, turn: JunctionMove['turn'] = 'straight', signed = false): JunctionMove => ({ entryHeading, turn, signed });
const de: PriorityRules = { drivingSide: 'right', fromSide: 'right' };

describe('arrivesFrom', () => {
  it('tells which side another road user comes from', () => {
    // I drive north. Someone heading west comes from my right (the east).
    expect(arrivesFrom(move(N), move(W))).toBe('right');
    expect(arrivesFrom(move(N), move(E))).toBe('left');
    expect(arrivesFrom(move(N), move(S))).toBe('ahead');
    expect(arrivesFrom(move(N), move(N))).toBe('behind');
  });
});

describe('mustYield (right-hand traffic, priority to the right)', () => {
  it('a give-way or stop approach yields to the priority road, not the other way round', () => {
    expect(mustYield(move(N, 'straight', true), move(W), 'priority-road', de)).toBe('sign');
    expect(mustYield(move(N, 'straight', true), move(E), 'priority-road', de)).toBe('sign');
    expect(mustYield(move(W), move(N, 'straight', true), 'priority-road', de)).toBeNull();
  });

  it('give way to the right at unsigned junctions, and between two signed approaches', () => {
    expect(mustYield(move(N), move(W), 'give-way-right', de)).toBe('side');
    expect(mustYield(move(N), move(E), 'give-way-right', de)).toBeNull();
    expect(mustYield(move(N, 'straight', true), move(W, 'straight', true), 'priority-road', de)).toBe('side');
  });

  it('turning left yields to oncoming traffic going straight or right, at any junction', () => {
    for (const p of ['priority-road', 'give-way-right', 'signals'] as const) {
      expect(mustYield(move(N, 'left'), move(S, 'straight'), p, de)).toBe('oncoming');
      expect(mustYield(move(N, 'left'), move(S, 'right'), p, de)).toBe('oncoming');
      expect(mustYield(move(N, 'straight'), move(S, 'left'), p, de)).toBeNull();
    }
  });

  it('two oncoming left turners may both turn', () => {
    expect(mustYield(move(N, 'left'), move(S, 'left'), 'signals', de)).toBeNull();
  });

  it('lights decide between crossing directions: no side rule at signals', () => {
    expect(mustYield(move(N), move(W), 'signals', de)).toBeNull();
  });

  it('turning either way yields to a cyclist going straight on beside you (from behind), not to a car', () => {
    const bike = (turn: JunctionMove['turn']): JunctionMove => ({ entryHeading: N, turn, signed: false, bike: true });
    expect(mustYield(move(N, 'right'), bike('straight'), 'priority-road', de)).toBe('bike');
    expect(mustYield(move(N, 'left'), bike('straight'), 'signals', de)).toBe('bike');
    expect(mustYield(move(N, 'straight'), bike('straight'), 'priority-road', de)).toBeNull();
    expect(mustYield(move(N, 'right'), bike('right'), 'priority-road', de)).toBeNull();
    expect(mustYield(move(N, 'right'), move(N, 'straight'), 'priority-road', de)).toBeNull();
  });

  it('works from config for left-hand traffic: turning right crosses oncoming traffic', () => {
    const lht: PriorityRules = { drivingSide: 'left', fromSide: 'right' };
    expect(mustYield(move(N, 'right'), move(S, 'straight'), 'priority-road', lht)).toBe('oncoming');
    expect(mustYield(move(N, 'left'), move(S, 'straight'), 'priority-road', lht)).toBeNull();
    // A region without a priority side rule.
    expect(mustYield(move(N), move(W), 'give-way-right', { drivingSide: 'left', fromSide: null })).toBeNull();
  });
});
