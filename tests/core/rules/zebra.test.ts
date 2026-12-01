import { describe, expect, it } from 'vitest';
import { INITIAL_ZEBRA_STATE, checkZebras, type ZebraState } from '../../../src/core/rules/zebra';
import { DEFAULT_CAR_PARAMS, createCar, wheelPositions } from '../../../src/core/sim/car';
import type { PedestrianPhase, PedestrianState } from '../../../src/core/sim/pedestrian';
import { crossingFrame } from '../../../src/core/world/crossing';
import type { Crossing } from '../../../src/core/world/world';

// Zebra across a north-south road at y = 50, band y 48 .. 52. The car drives north at x = 51.75.
const zebra: Crossing = { id: 'Z', type: 'zebra', width: 4, points: [{ x: 46.5, y: 50 }, { x: 53.5, y: 50 }], junctionId: null };
const frames = [crossingFrame(zebra)];
const NORTH = -Math.PI / 2;
const params = { approachMeters: 30 };
const allRules = { passedCrossing: true, passedWaiting: true, stoppedOnCrossing: true, yieldReward: true };

const ped = (phase: PedestrianPhase): PedestrianState => ({
  id: 'P',
  crossingId: 'Z',
  phase,
  position: { x: 53.5, y: 50 },
  heading: Math.PI,
  since: 0,
  route: [],
  s: 0,
  cross: null,
});

/** One step per entry: car center y, speed, and the pedestrian's phase. */
function run(steps: { y: number; speed?: number; ped?: PedestrianPhase }[]) {
  let state: ZebraState = INITIAL_ZEBRA_STATE;
  const hits: string[] = [];
  for (const { y, speed = 5, ped: phase = 'hidden' } of steps) {
    const car = { ...createCar(51.75, y, NORTH), speed };
    const r = checkZebras(
      state,
      frames,
      { ...car, frontOffset: DEFAULT_CAR_PARAMS.length / 2, stopped: speed === 0, wheels: wheelPositions(car, DEFAULT_CAR_PARAMS) },
      [ped(phase)],
      params,
      allRules,
    );
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

/**
 * Car center y from 100 to 40 in 1 m steps. The front wheels reach the band (y 52) at y ≈ 53.3;
 * the car front is within approachMeters (30 m) of the band once its center is below y ≈ 84.
 */
const driveThrough = (phaseAt: (y: number) => PedestrianPhase = () => 'hidden', speed = 5) =>
  Array.from({ length: 61 }, (_, i) => ({ y: 100 - i, speed, ped: phaseAt(100 - i) }));

describe('checkZebras', () => {
  it('nothing happens with no pedestrian', () => {
    expect(run(driveThrough())).toEqual([]);
  });

  it('driving onto the stripes while a pedestrian is crossing is reported', () => {
    expect(run(driveThrough(() => 'crossing'))).toEqual(['zebra.passed-crossing']);
  });

  it('driving onto the stripes while a pedestrian waits at the kerb is reported', () => {
    expect(run(driveThrough(() => 'waiting'))).toEqual(['zebra.passed-waiting']);
  });

  it('a pedestrian who crossed in front of the car earns the yield reward when the car drives on', () => {
    // Pedestrian waits and crosses while the car is 30 m to 10 m out, then is done.
    expect(run(driveThrough((y) => (y > 75 ? 'waiting' : y > 62 ? 'crossing' : 'done')))).toEqual(['zebra.yield']);
  });

  it('no reward when the pedestrian was only seen from far away', () => {
    // Crossing only while the car is more than 30 m out, done before it comes closer.
    expect(run(driveThrough((y) => (y > 88 ? 'crossing' : 'done')))).toEqual([]);
  });

  it('standing with a wheel on the stripes is reported once per time on the stripes', () => {
    const steps = [
      { y: 56, speed: 3 },
      { y: 53, speed: 1 },
      { y: 53, speed: 0 },
      { y: 53, speed: 0 },
      // Creeps forward and stops again without leaving the stripes: no second report.
      { y: 52, speed: 1 },
      { y: 51, speed: 0 },
      { y: 40, speed: 5 },
    ];
    expect(run(steps)).toEqual(['zebra.stopped-on-crossing']);
  });

  it('stopping before the stripes is fine', () => {
    expect(run([{ y: 60, speed: 2 }, { y: 56, speed: 0 }, { y: 56, speed: 0 }])).toEqual([]);
  });

  it('respects disabled rules', () => {
    const car = { ...createCar(51.75, 53, NORTH), speed: 0 };
    const r = checkZebras(
      INITIAL_ZEBRA_STATE,
      frames,
      { ...car, frontOffset: 2.15, stopped: true, wheels: wheelPositions(car, DEFAULT_CAR_PARAMS) },
      [ped('crossing')],
      params,
      { passedCrossing: false, passedWaiting: false, stoppedOnCrossing: false, yieldReward: false },
    );
    expect(r.hits).toEqual([]);
  });
});
