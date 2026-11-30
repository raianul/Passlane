import { describe, expect, it } from 'vitest';
import { parseScoringConfig, resolveHit } from '../../../src/core/scoring/config';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';

describe('scoring config', () => {
  it('loads the EU/German scoring', () => {
    const config = parseScoringConfig(euDeScoring);
    expect(config.get('lane.solid-line')).toEqual({
      severity: 'serious',
      points: -30,
      messageKey: 'fault.lane.solid-line',
    });
  });

  it('resolves a hit into an event', () => {
    const config = parseScoringConfig(euDeScoring);
    const event = resolveHit(config, { ruleId: 'lane.solid-line', position: { x: 1, y: 2 } });
    expect(event).toEqual({
      ruleId: 'lane.solid-line',
      severity: 'serious',
      points: -30,
      messageKey: 'fault.lane.solid-line',
      position: { x: 1, y: 2 },
    });
  });

  it('throws for a rule without scoring', () => {
    expect(() => resolveHit(new Map(), { ruleId: 'x', position: { x: 0, y: 0 } })).toThrow(/x/);
  });

  it('rejects a bad severity', () => {
    expect(() => parseScoringConfig({ events: { a: { severity: 'awful', points: 1, messageKey: 'k' } } })).toThrow(
      /severity/,
    );
  });
});
