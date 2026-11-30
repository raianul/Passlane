import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../src/core/region';
import euDe from '../../src/regions/eu-de/rules.json';

describe('parseRegionRules', () => {
  it('accepts the EU/German config', () => {
    expect(parseRegionRules(euDe)).toEqual({ id: 'eu-de', drivingSide: 'right', speedUnit: 'kmh' });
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
