import { describe, expect, it } from 'vitest';
import {
  INITIAL_TRAFFIC_LIGHT_STATE,
  checkTrafficLights,
  type SignalApproach,
  type TrafficLightState,
} from '../../../src/core/rules/trafficLights';
import type { Aspect } from '../../../src/core/world/signals';

// Northbound approach: stop line at y = 50 (x 50 .. 53.5), junction from y = 48 up to y = 41.
const NORTH = -Math.PI / 2;
const approach: SignalApproach = {
  signalId: 'S',
  stopLine: [{ x: 50, y: 50 }, { x: 53.5, y: 50 }],
  travelHeading: NORTH,
  junction: [{ x: 46, y: 41 }, { x: 54, y: 41 }, { x: 54, y: 48 }, { x: 46, y: 48 }],
};
const params = { comfortDecel: 3, reactionSeconds: 1, stopZoneMeters: 5 };
const allRules = { redRun: true, stoppedPastLine: true, amberRun: true, stoppedAtRed: true };

/** One step per entry: the car front's y, speed, and the light. */
function run(steps: { y: number; speed: number; aspect: Aspect }[]) {
  let state: TrafficLightState = INITIAL_TRAFFIC_LIGHT_STATE;
  const hits: string[] = [];
  for (const { y, speed, aspect } of steps) {
    const r = checkTrafficLights(
      state,
      [approach],
      new Map([['S', aspect]]),
      { heading: NORTH, speed, stopped: speed === 0, front: { x: 51.75, y } },
      params,
      allRules,
    );
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

/** Front from y = 70 to y = 30 in 1 m steps at constant speed. */
const through = (aspectAt: (y: number) => Aspect, speed = 10) =>
  Array.from({ length: 41 }, (_, i) => ({ y: 70 - i, speed, aspect: aspectAt(70 - i) }));

describe('checkTrafficLights', () => {
  it('driving through on green is fine', () => {
    expect(run(through(() => 'green'))).toEqual([]);
  });

  it('driving into the junction on red is a red light run', () => {
    expect(run(through(() => 'red'))).toEqual(['signal.red-run']);
  });

  it('red-amber still counts as red', () => {
    expect(run(through(() => 'red-amber'))).toEqual(['signal.red-run']);
  });

  it('stopping at red, then going on green, earns the reward', () => {
    const steps = [
      { y: 60, speed: 5, aspect: 'red' as Aspect },
      { y: 52, speed: 0, aspect: 'red' as Aspect },
      { y: 52, speed: 0, aspect: 'red-amber' as Aspect },
      { y: 51, speed: 2, aspect: 'green' as Aspect },
      { y: 49, speed: 4, aspect: 'green' as Aspect },
      { y: 40, speed: 6, aspect: 'green' as Aspect },
    ];
    expect(run(steps)).toEqual(['signal.stopped-at-red']);
  });

  it('stopping with the front past the line on red is a minor fault, not a red run', () => {
    const steps = [
      { y: 55, speed: 3, aspect: 'red' as Aspect },
      { y: 49.5, speed: 1, aspect: 'red' as Aspect },
      { y: 49, speed: 0, aspect: 'red' as Aspect },
      { y: 49, speed: 0, aspect: 'red' as Aspect },
      { y: 49, speed: 0, aspect: 'green' as Aspect },
      { y: 40, speed: 5, aspect: 'green' as Aspect },
    ];
    expect(run(steps)).toEqual(['signal.stopped-past-line']);
  });

  it('going on at amber when the car could still have stopped is a fault', () => {
    // Amber comes on with the front 19 m out at 5 m/s: stopping needs 25/6 + 5 ≈ 9 m.
    expect(run(through((y) => (y > 69 ? 'green' : 'amber'), 5))).toEqual(['signal.amber-run']);
  });

  it('going on at amber when the car could no longer stop is fine', () => {
    // Amber comes on 10 m out at 10 m/s: stopping needs ≈ 27 m.
    expect(run(through((y) => (y > 60 ? 'green' : 'amber')))).toEqual([]);
  });

  it('a car beside the stop line (another lane or road) is not checked', () => {
    let state: TrafficLightState = INITIAL_TRAFFIC_LIGHT_STATE;
    const hits: string[] = [];
    for (let y = 70; y >= 30; y--) {
      const r = checkTrafficLights(
        state,
        [approach],
        new Map([['S', 'red' as Aspect]]),
        { heading: NORTH, speed: 10, stopped: false, front: { x: 45, y } },
        params,
        allRules,
      );
      state = r.state;
      hits.push(...r.hits.map((h) => h.ruleId));
    }
    expect(hits).toEqual([]);
  });
});
