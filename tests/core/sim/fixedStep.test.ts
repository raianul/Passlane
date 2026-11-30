import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../../src/core/sim/fixedStep';

describe('FixedStepper', () => {
  it('runs one step per 1/60 s and reports the leftover as alpha', () => {
    const stepper = new FixedStepper(1 / 60);
    let steps = 0;
    const alpha = stepper.advance(2.5 / 60, () => steps++);
    expect(steps).toBe(2);
    expect(alpha).toBeCloseTo(0.5);
  });

  it('carries leftover time into the next frame', () => {
    const stepper = new FixedStepper(1 / 60);
    let steps = 0;
    stepper.advance(0.6 / 60, () => steps++);
    stepper.advance(0.6 / 60, () => steps++);
    expect(steps).toBe(1);
  });

  it('runs exactly 60 steps for 60 frames of 1/60 s', () => {
    const stepper = new FixedStepper(1 / 60);
    let steps = 0;
    for (let i = 0; i < 60; i++) stepper.advance(1 / 60, () => steps++);
    expect(steps).toBe(60);
  });

  it('caps catch-up after a long pause', () => {
    const stepper = new FixedStepper(1 / 60, 5);
    let steps = 0;
    stepper.advance(10, () => steps++);
    expect(steps).toBe(5);
  });

  it('always passes the fixed dt to the step function', () => {
    const stepper = new FixedStepper(1 / 60);
    const dts: number[] = [];
    stepper.advance(3 / 60, (dt) => dts.push(dt));
    expect(dts).toEqual([1 / 60, 1 / 60, 1 / 60]);
  });
});
