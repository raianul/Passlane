import { describe, expect, it } from 'vitest';
import { INITIAL_TURN_PEDESTRIAN_STATE, checkTurnPedestrians, type TurnPedestrianState } from '../../../src/core/rules/turnPedestrians';
import type { PedestrianState } from '../../../src/core/sim/pedestrian';
import { crossingFrame } from '../../../src/core/world/crossing';

// A side road runs north from a junction J; people cross its mouth along y = 40 (x 46.5..53.5), band y 38.5..41.5.
const frame = crossingFrame({ id: 'X', type: 'junction', width: 3, points: [{ x: 46.5, y: 40 }, { x: 53.5, y: 40 }], junctionId: 'J' });
const walker = (phase: PedestrianState['phase']): PedestrianState => ({ id: 'P', crossingId: 'X', phase, position: { x: 50, y: 40 }, heading: 0, since: 0, route: [], s: 0, cross: null });

/** Steps: [car y (the wheels are around it), junction the car is in]. */
function run(steps: [number, string | null][], peds: PedestrianState[]) {
  let state: TurnPedestrianState = INITIAL_TURN_PEDESTRIAN_STATE;
  const hits: string[] = [];
  steps.forEach(([y, junctionId], i) => {
    const wheels = [{ x: 51, y: y - 1.3 }, { x: 52.5, y: y - 1.3 }, { x: 51, y: y + 1.3 }, { x: 52.5, y: y + 1.3 }];
    const r = checkTurnPedestrians(state, wheels, { x: 51.75, y }, junctionId, i * 0.5, [frame], peds);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  });
  return hits;
}

// Turning in from the junction (y 50 and below is J) northwards over the crossing.
const turningIn: [number, string | null][] = [[52, 'J'], [47, 'J'], [44, null], [41, null], [38, null], [34, null]];

describe('checkTurnPedestrians', () => {
  it('turning in over the crossing while someone crosses is a fault, once', () => {
    expect(run(turningIn, [walker('crossing')])).toEqual(['turn.pedestrian-failed']);
  });

  it('nobody crossing (still waiting, or already across) is fine', () => {
    expect(run(turningIn, [walker('waiting')])).toEqual([]);
    expect(run(turningIn, [walker('done')])).toEqual([]);
  });

  it('driving over it without coming from the junction is not turning', () => {
    expect(run([[80, null], [60, null], [44, null], [41, null], [38, null]], [walker('crossing')])).toEqual([]);
  });
});
