import { describe, expect, it } from 'vitest';
import { speedFromDisplay, speedToDisplay } from '../../src/core/units';

describe('units', () => {
  it('converts m/s to km/h and mph', () => {
    expect(speedToDisplay(10, 'kmh')).toBeCloseTo(36);
    expect(speedToDisplay(10, 'mph')).toBeCloseTo(22.369, 2);
  });

  it('shows reverse speed as positive', () => {
    expect(speedToDisplay(-2, 'kmh')).toBeCloseTo(7.2);
  });

  it('round-trips limits from config', () => {
    expect(speedToDisplay(speedFromDisplay(50, 'kmh'), 'kmh')).toBeCloseTo(50);
    expect(speedToDisplay(speedFromDisplay(30, 'mph'), 'mph')).toBeCloseTo(30);
  });
});
