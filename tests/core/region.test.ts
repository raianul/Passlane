import { describe, expect, it } from 'vitest';
import { isRuleEnabled, parseRegionRules, ruleParam } from '../../src/core/region';
import euDe from '../../src/regions/eu-de/rules.json';

describe('parseRegionRules', () => {
  it('accepts the EU/German config', () => {
    const region = parseRegionRules(euDe);
    expect(region.id).toBe('eu-de');
    expect(region.drivingSide).toBe('right');
    expect(region.speedUnit).toBe('kmh');
    expect(isRuleEnabled(region, 'lane.solid-line')).toBe(true);
  });

  it('every EU/German rule cites a source', () => {
    for (const [, rule] of parseRegionRules(euDe).rules) expect(rule.source.length).toBeGreaterThan(0);
  });

  it('rejects a rule without a source', () => {
    const raw = { id: 'x', drivingSide: 'right', speedUnit: 'kmh', rules: { 'a.b': { enabled: true } } };
    expect(() => parseRegionRules(raw)).toThrow(/source/);
  });

  it('reads numeric rule params', () => {
    const region = parseRegionRules(euDe);
    expect(ruleParam(region, 'lane.change-indicator-late', 'minLeadSeconds')).toBe(2);
    expect(() => ruleParam(region, 'lane.solid-line', 'nope')).toThrow(/params\.nope/);
  });

  it('rejects a non-numeric param', () => {
    const raw = {
      id: 'x',
      drivingSide: 'right',
      speedUnit: 'kmh',
      rules: { 'a.b': { enabled: true, source: 's', params: { t: 'long' } } },
    };
    expect(() => parseRegionRules(raw)).toThrow(/params\.t/);
  });

  it('treats unknown rules as disabled', () => {
    expect(isRuleEnabled(parseRegionRules(euDe), 'no.such-rule')).toBe(false);
  });

  it('rejects a bad driving side', () => {
    expect(() => parseRegionRules({ id: 'x', drivingSide: 'middle', speedUnit: 'kmh' })).toThrow(/drivingSide/);
  });

  it('rejects a bad speed unit', () => {
    expect(() => parseRegionRules({ id: 'x', drivingSide: 'left', speedUnit: 'knots' })).toThrow(/speedUnit/);
  });

  it('rejects non-objects', () => {
    expect(() => parseRegionRules(null)).toThrow();
  });
});
