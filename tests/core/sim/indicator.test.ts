import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INDICATOR_PARAMS as P,
  INDICATOR_OFF,
  isIndicatorLit,
  stepIndicator,
  type IndicatorState,
} from '../../../src/core/sim/indicator';

describe('stepIndicator', () => {
  it('a tap switches on, a second tap on the same side switches off', () => {
    const on = stepIndicator(INDICATOR_OFF, 'left', 0, 5, P);
    expect(on).toMatchObject({ side: 'left', since: 5 });
    expect(stepIndicator(on, 'left', 0, 6, P).side).toBeNull();
  });

  it('a tap on the other side switches over and restarts the timer', () => {
    const left = stepIndicator(INDICATOR_OFF, 'left', 0, 5, P);
    expect(stepIndicator(left, 'right', 0, 7, P)).toMatchObject({ side: 'right', since: 7 });
  });

  it('cancels itself after a real turn when the wheels come back to center', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'right', 0, 0, P);
    s = stepIndicator(s, null, 0.4, 1, P); // turning right
    expect(s.side).toBe('right');
    s = stepIndicator(s, null, 0.02, 2, P); // wheels straight again
    expect(s.side).toBeNull();
  });

  it('does not cancel on small steering (lane change)', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'left', 0, 0, P);
    s = stepIndicator(s, null, -0.08, 1, P);
    s = stepIndicator(s, null, 0, 2, P);
    expect(s.side).toBe('left');
  });

  it('does not cancel on a turn the other way', () => {
    let s: IndicatorState = stepIndicator(INDICATOR_OFF, 'left', 0, 0, P);
    s = stepIndicator(s, null, 0.4, 1, P); // turning right
    s = stepIndicator(s, null, 0, 2, P);
    expect(s.side).toBe('left');
  });
});

describe('isIndicatorLit', () => {
  it('blinks at the configured rate, lit first', () => {
    const on = stepIndicator(INDICATOR_OFF, 'left', 0, 10, P);
    const halfPeriod = 1 / (2 * P.blinkHz);
    expect(isIndicatorLit(on, 10, P)).toBe(true);
    expect(isIndicatorLit(on, 10 + halfPeriod * 1.5, P)).toBe(false);
    expect(isIndicatorLit(on, 10 + halfPeriod * 2.5, P)).toBe(true);
  });

  it('is never lit when off', () => {
    expect(isIndicatorLit(INDICATOR_OFF, 3, P)).toBe(false);
  });
});
