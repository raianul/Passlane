import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INDICATOR_PARAMS as P,
  INDICATOR_OFF,
  isIndicatorLit,
  stepIndicator,
  type IndicatorState,
} from '../../../src/core/sim/indicator';

const NORTH = -Math.PI / 2;
const deg = (d: number) => (d * Math.PI) / 180;

describe('stepIndicator', () => {
  it('a tap switches on, a second tap on the same side switches off', () => {
    const on = stepIndicator(INDICATOR_OFF, 'left', NORTH, 0, 5, P);
    expect(on).toMatchObject({ side: 'left', since: 5 });
    expect(stepIndicator(on, 'left', NORTH, 0, 6, P).side).toBeNull();
  });

  it('a tap on the other side switches over and restarts the timer', () => {
    const left = stepIndicator(INDICATOR_OFF, 'left', NORTH, 0, 5, P);
    expect(stepIndicator(left, 'right', NORTH, 0, 7, P)).toMatchObject({ side: 'right', since: 7 });
  });

  it('cancels itself after a real turn once the wheels are back to center', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'right', NORTH, 0, 0, P);
    s = stepIndicator(s, null, NORTH + deg(45), 0.4, 1, P); // turning right, wheels turned
    s = stepIndicator(s, null, NORTH + deg(85), 0.3, 2, P);
    expect(s.side).toBe('right');
    s = stepIndicator(s, null, NORTH + deg(90), 0.02, 3, P); // straight again
    expect(s.side).toBeNull();
  });

  it('does not cancel after a lane change, even with full steering lock', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'left', NORTH, 0, 0, P);
    s = stepIndicator(s, null, NORTH - deg(15), -0.3, 1, P);
    s = stepIndicator(s, null, NORTH, 0, 2, P);
    expect(s.side).toBe('left');
  });

  it('does not cancel on a turn the other way', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'left', NORTH, 0, 0, P);
    s = stepIndicator(s, null, NORTH + deg(90), 0.4, 1, P); // turned right
    s = stepIndicator(s, null, NORTH + deg(90), 0, 2, P);
    expect(s.side).toBe('left');
  });
});

describe('isIndicatorLit', () => {
  it('blinks at the configured rate, lit first', () => {
    const on = stepIndicator(INDICATOR_OFF, 'left', NORTH, 0, 10, P);
    const halfPeriod = 1 / (2 * P.blinkHz);
    expect(isIndicatorLit(on, 10, P)).toBe(true);
    expect(isIndicatorLit(on, 10 + halfPeriod * 1.5, P)).toBe(false);
    expect(isIndicatorLit(on, 10 + halfPeriod * 2.5, P)).toBe(true);
  });

  it('is never lit when off', () => {
    expect(isIndicatorLit(INDICATOR_OFF, 3, P)).toBe(false);
  });
});
