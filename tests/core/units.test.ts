import { describe, expect, it } from 'vitest';
import { navDistanceToDisplay, speedFromDisplay, speedToDisplay } from '../../src/core/units';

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

  it('rounds navigation distances coarser the further away they are', () => {
    expect(navDistanceToDisplay(12)).toBe(10);
    expect(navDistanceToDisplay(48)).toBe(50);
    expect(navDistanceToDisplay(83)).toBe(80);
    expect(navDistanceToDisplay(312)).toBe(300);
    expect(navDistanceToDisplay(-3)).toBe(0);
  });
});
