import { describe, expect, it } from 'vitest';
import { DEFAULT_CAR_PARAMS, createCar, type CarState } from '../../../src/core/sim/car';
import {
  DEFAULT_PEDESTRIAN_PARAMS,
  carCanStop,
  createPedestrians,
  stepPedestrians,
  type PedestrianState,
} from '../../../src/core/sim/pedestrian';
import { crossingFrame } from '../../../src/core/world/crossing';
import type { Crossing, PedestrianSpec } from '../../../src/core/world/world';

const zebra: Crossing = { id: 'Z', type: 'zebra', width: 4, points: [{ x: 46.5, y: 50 }, { x: 53.5, y: 50 }], junctionId: null };
const frames = new Map([['Z', crossingFrame(zebra)]]);
const specs: PedestrianSpec[] = [{ id: 'P', crossingId: 'Z', startEnd: 1, triggerDistance: 40, walkIn: [], walkOut: [] }];
const params = DEFAULT_PEDESTRIAN_PARAMS;
const NORTH = -Math.PI / 2;
const DT = 1 / 60;

const carAt = (y: number, speed: number): CarState => ({ ...createCar(51.75, y, NORTH), speed });

/** Runs the pedestrians for `seconds` with a fixed car, from `start` at sim time `t0`. */
function run(start: PedestrianState[], car: CarState, seconds: number, t0 = 0) {
  let peds = start;
  let t = t0;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    t += DT;
    peds = stepPedestrians(peds, specs, frames, car, DEFAULT_CAR_PARAMS, params, t, DT);
  }
  return { peds, t };
}

describe('pedestrians at a zebra crossing', () => {
  it('start hidden at their kerb, facing across the road', () => {
    const [p] = createPedestrians(specs, frames);
    expect(p).toMatchObject({ phase: 'hidden', position: { x: 53.5, y: 50 } });
    expect(p!.heading).toBeCloseTo(Math.PI); // walking west
  });

  it('stay hidden until the car comes within the trigger distance', () => {
    const far = run(createPedestrians(specs, frames), carAt(100, 0), 1);
    expect(far.peds[0]!.phase).toBe('hidden');
    const near = run(createPedestrians(specs, frames), carAt(80, 0), 0.1);
    expect(near.peds[0]!.phase).toBe('waiting');
  });

  it('wait at the kerb, then cross in front of a standing car and finish at the far kerb', () => {
    const car = carAt(70, 0);
    let r = run(createPedestrians(specs, frames), car, 1);
    expect(r.peds[0]!.phase).toBe('waiting');
    r = run(r.peds, car, 1, r.t);
    expect(r.peds[0]!.phase).toBe('crossing');
    r = run(r.peds, car, 7 / params.walkSpeed, r.t);
    expect(r.peds[0]).toMatchObject({ phase: 'done', position: { x: 46.5, y: 50 } });
  });

  it('keep waiting while a fast car could not stop in time', () => {
    // 14 m/s (50 km/h), 20 m out: needs 14²/6 + 14 + 2 ≈ 49 m.
    const r = run(createPedestrians(specs, frames), carAt(74, 14), 3);
    expect(r.peds[0]!.phase).toBe('waiting');
  });
});

describe('carCanStop', () => {
  const frame = frames.get('Z')!;
  it('is true for a standing car and a slow car far away', () => {
    expect(carCanStop(frame, carAt(60, 0), DEFAULT_CAR_PARAMS, params)).toBe(true);
    expect(carCanStop(frame, carAt(90, 6), DEFAULT_CAR_PARAMS, params)).toBe(true);
  });

  it('is false for a car on the stripes, even standing', () => {
    expect(carCanStop(frame, carAt(53, 0), DEFAULT_CAR_PARAMS, params)).toBe(false);
  });

  it('is false for a car too close for its speed', () => {
    expect(carCanStop(frame, carAt(65, 8), DEFAULT_CAR_PARAMS, params)).toBe(false);
  });
});

describe('pedestrians who walk', () => {
  const frames = new Map([['Z', crossingFrame(zebra)]]);
  // Walk 7 m along the pavement to the east kerb end (53.5, 50), cross, walk on 5 m.
  const walker: PedestrianSpec = {
    id: 'W',
    crossingId: 'Z',
    startEnd: 1,
    triggerDistance: 40,
    walkIn: [{ x: 60.5, y: 50 }, { x: 53.5, y: 50 }],
    walkOut: [{ x: 46.5, y: 50 }, { x: 41.5, y: 50 }],
  };
  const stroller: PedestrianSpec = { id: 'S', crossingId: null, startEnd: 0, triggerDistance: 30, walkIn: [{ x: 0, y: 0 }, { x: 14, y: 0 }], walkOut: [] };
  // A car far down the road, standing: everyone can cross in front of it.
  const car = { x: 51, y: 85, heading: -Math.PI / 2, speed: 0 };

  function run(specs: PedestrianSpec[], seconds: number) {
    let peds = createPedestrians(specs, frames);
    const phases: string[][] = specs.map(() => []);
    for (let t = 0; t < seconds; t += 0.1) {
      peds = stepPedestrians(peds, specs, frames, car, DEFAULT_CAR_PARAMS, DEFAULT_PEDESTRIAN_PARAMS, t, 0.1);
      peds.forEach((p, i) => {
        const list = phases[i]!;
        if (list.at(-1) !== p.phase) list.push(p.phase);
      });
    }
    return { peds, phases };
  }

  it('walks to the kerb, waits, crosses, walks on, and is done', () => {
    const { peds, phases } = run([walker], 30);
    expect(phases[0]).toEqual(['walking', 'waiting', 'crossing', 'walking', 'done']);
    expect(peds[0]!.position.x).toBeCloseTo(41.5);
  });

  it('a stroller walks along the pavement once the car is near, and is done at the end', () => {
    const far = run([stroller], 5);
    expect(far.phases[0]).toEqual(['hidden']);
    const near = { ...stroller, triggerDistance: 200 };
    const { peds, phases } = run([near], 15);
    expect(phases[0]).toEqual(['walking', 'done']);
    expect(peds[0]!.position.x).toBeCloseTo(14);
  });
});
