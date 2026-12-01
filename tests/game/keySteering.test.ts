import { describe, expect, it } from 'vitest';
import { keySteerLimit, stepKeySteer } from '../../src/game/keySteering';

const kmh = (v: number) => v / 3.6;
const DT = 1 / 60;
/** Holds `keys` for `seconds` from `start`. */
const hold = (keys: -1 | 0 | 1, seconds: number, speed: number, start = 0) => {
  let s = start;
  for (let t = 0; t < seconds; t += DT) s = stepKeySteer(s, keys, speed, DT);
  return s;
};

describe('keyboard steering', () => {
  it('gives full steering slowly (junction turns) and less at speed', () => {
    expect(keySteerLimit(kmh(10))).toBe(1);
    expect(keySteerLimit(kmh(50))).toBeLessThan(0.85);
    expect(keySteerLimit(kmh(100))).toBeCloseTo(0.4);
  });

  it('builds up over about a third of a second', () => {
    expect(hold(1, 0.1, 0)).toBeCloseTo(0.3, 1);
    expect(hold(1, 0.4, 0)).toBe(1);
  });

  it('a short tap at 50 km/h is a small correction', () => {
    expect(Math.abs(hold(-1, 0.1, kmh(50)))).toBeLessThan(0.4);
  });

  it('letting go re-centres quickly', () => {
    expect(hold(0, 0.2, 0, 1)).toBe(0);
  });
});
