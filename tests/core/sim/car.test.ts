import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAR_PARAMS as P,
  NO_INPUT,
  createCar,
  stepCar,
  type CarInput,
  type CarState,
} from '../../../src/core/sim/car';
import { NORTH } from '../../../src/core/view/camera';

const DT = 1 / 60;

function run(car: CarState, input: Partial<CarInput>, seconds: number): CarState {
  let s = car;
  const full: CarInput = { ...NO_INPUT, ...input };
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s = stepCar(s, full, P, DT);
    // A gear request is a one-off event, like a key press.
    full.gearRequest = null;
  }
  return s;
}

describe('stepCar', () => {
  it('stays put with no input', () => {
    const car = run(createCar(0, 0, NORTH), {}, 2);
    expect(car.x).toBe(0);
    expect(car.y).toBe(0);
    expect(car.speed).toBe(0);
  });

  it('accelerates forward along its heading', () => {
    const car = run(createCar(0, 0, NORTH), { throttle: 1 }, 2);
    expect(car.speed).toBeGreaterThan(5);
    // Heading north means moving towards negative y.
    expect(car.y).toBeLessThan(-5);
    expect(Math.abs(car.x)).toBeLessThan(1e-6);
  });

  it('never exceeds top speed', () => {
    const car = run(createCar(0, 0, 0), { throttle: 1 }, 120);
    expect(car.speed).toBeLessThanOrEqual(P.maxSpeed);
    expect(car.speed).toBeGreaterThan(P.maxSpeed * 0.8);
  });

  it('brakes to a full stop and does not roll backwards while braking', () => {
    const moving = run(createCar(0, 0, 0), { throttle: 1 }, 3);
    const stopped = run(moving, { brake: 1 }, 5);
    expect(stopped.speed).toBe(0);
    expect(stopped.gear).toBe('D');
    expect(stopped.braking).toBe(true);
  });

  it('coasts to a stop when no pedal is pressed', () => {
    const moving = run(createCar(0, 0, 0), { throttle: 1 }, 2);
    const coasted = run(moving, {}, 60);
    expect(coasted.speed).toBe(0);
  });

  it('reverses only after selecting R at a standstill', () => {
    const inR = run(createCar(0, 0, NORTH), { gearRequest: 'R' }, DT);
    expect(inR.gear).toBe('R');
    const backing = run(inR, { throttle: 1 }, 3);
    expect(backing.speed).toBeLessThan(0);
    expect(backing.speed).toBeGreaterThanOrEqual(-P.maxReverseSpeed);
    // Reversing while facing north moves towards positive y.
    expect(backing.y).toBeGreaterThan(0);
  });

  it('ignores a gear change while moving', () => {
    const moving = run(createCar(0, 0, 0), { throttle: 1 }, 2);
    const after = stepCar(moving, { ...NO_INPUT, gearRequest: 'R' }, P, DT);
    expect(after.gear).toBe('D');
  });

  it('steering right turns clockwise when driving forward', () => {
    const moving = run(createCar(0, 0, NORTH), { throttle: 1 }, 1);
    const turned = run(moving, { throttle: 0.3, steer: 1 }, 1);
    // Clockwise from north (-PI/2) means the heading increases towards 0 (east).
    expect(turned.heading).toBeGreaterThan(NORTH);
    expect(turned.x).toBeGreaterThan(0);
  });

  it('turns the wheels but not the car at a standstill', () => {
    const car = run(createCar(0, 0, NORTH), { steer: 1 }, 1);
    expect(car.steerAngle).toBeCloseTo(P.maxSteerAngle);
    expect(car.heading).toBeCloseTo(NORTH);
  });

  it('allows less steering lock at speed', () => {
    const slow = run(createCar(0, 0, 0), { steer: 1 }, 1);
    const fast = run(run(createCar(0, 0, 0), { throttle: 1 }, 6), { throttle: 1, steer: 1 }, 1);
    expect(fast.steerAngle).toBeLessThan(slow.steerAngle * 0.6);
  });

  it('cannot pull away against the handbrake', () => {
    const car = run(createCar(0, 0, 0), { throttle: 1, handbrake: true }, 3);
    expect(car.speed).toBe(0);
  });

  it('is deterministic', () => {
    const input = { throttle: 1, steer: 0.4 };
    const a = run(createCar(1, 2, 0.3), input, 5);
    const b = run(createCar(1, 2, 0.3), input, 5);
    expect(a).toEqual(b);
  });
});
