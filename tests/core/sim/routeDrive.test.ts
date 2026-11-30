import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../src/core/geometry';
import { parseRegionRules } from '../../../src/core/region';
import { navInstruction } from '../../../src/core/route/navigation';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import type { CarState } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import type { IndicatorSide } from '../../../src/core/sim/indicator';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followPath } from '../../helpers/autopilot';

const DT = 1 / 60;
// Without pedestrians, lights, signs and traffic: these tests are about turns; the others have their own tests.
const world = { ...parseTiledMap(JSON.parse(testLoop)), pedestrians: [], signals: [], signs: [], vehicles: [] };
const lane = (id: string) => world.lanes.find((l) => l.id === id)!;

/** Cross street southbound lanes: outer (index 2) at x = 124.75, inner (index 1) at x = 128.25. */
const OUTER_X = 124.75;
const INNER_X = 128.25;

/** Middle of the bottom junction. The path runs straight to it before turning left, so the turn doesn't cut the corner over the lines. */
const BOTTOM_TURN_Y = 220;

/** The route's path: west side north, right into the cross street, optionally into the left lane, left at the bottom. */
function routePath(changeToInner: boolean): Vec2[] {
  const x = changeToInner ? INNER_X : OUTER_X;
  const r3: Vec2[] = [
    { x: OUTER_X, y: 43.5 },
    ...(changeToInner ? [{ x: OUTER_X, y: 110 }, { x: INNER_X, y: 135 }] : []),
    { x, y: 216.5 },
    { x, y: BOTTOM_TURN_Y },
  ];
  return [...lane('R2-fwd').points, ...r3, ...lane('R1-rev').points];
}

/** Indicator taps, each once, when the car first meets the condition. */
type Tap = { side: IndicatorSide; when: (car: CarState) => boolean };

const TAP_RIGHT_ON_TOP_STRAIGHT: Tap = { side: 'right', when: (c) => c.y < 45 && c.x > 70 };
const TAP_LEFT_IN_CROSS_STREET: Tap = { side: 'left', when: (c) => c.x > 120 && c.y > 80 };

function driveRoute(path: Vec2[], taps: Tap[]) {
  const ctx = createDriveContext(world, parseRegionRules(euDeRules), parseScoringConfig(euDeScoring));
  let state = createDriveState(ctx, 'car-up');
  const done = new Set<Tap>();
  const events: string[] = [];
  for (let i = 0; i < 60 * 120 && !state.nav.arrived; i++) {
    const tap = taps.find((t) => !done.has(t) && t.when(state.car));
    if (tap) done.add(tap);
    const input = { car: followPath(state.car, path, 6, 5), indicatorTap: tap?.side ?? null, cameraMode: 'car-up' as const };
    const r = stepDrive(state, input, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { events, state, ctx };
}

describe('driving the test-loop route', () => {
  it('a correct drive earns two clean turns, no faults, and arrives', () => {
    const { events, state, ctx } = driveRoute(routePath(true), [TAP_RIGHT_ON_TOP_STRAIGHT, TAP_LEFT_IN_CROSS_STREET]);
    expect(events).toEqual(['turn.clean', 'turn.clean']);
    expect(state.nav.arrived).toBe(true);
    // Reaching the finish ends the run; the two clean turns are the score.
    expect(state.ended).toBe('arrived');
    expect(state.score.points).toBe(2 * ctx.scoring.get('turn.clean')!.points);
    expect(navInstruction(state.nav, state.car, ctx.nav, state.time)).toEqual({ kind: 'arrived' });
  });

  it('without indicators: both turns and the lane change are faults', () => {
    const { events } = driveRoute(routePath(true), []);
    expect(events).toEqual(['turn.no-indicator', 'lane.change-no-indicator', 'turn.no-indicator']);
  });

  it('turning left from the right-hand lane is a serious fault and no reward', () => {
    const { events } = driveRoute(routePath(false), [TAP_RIGHT_ON_TOP_STRAIGHT, TAP_LEFT_IN_CROSS_STREET]);
    expect(events).toEqual(['turn.clean', 'turn.wrong-lane']);
  });
});
