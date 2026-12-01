import { describe, expect, it } from 'vitest';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followPath } from '../../helpers/autopilot';
import { carefulDriver } from '../../helpers/carefulDriver';

const maps = import.meta.glob<string>('../../../src/maps/*.tmj', { query: '?raw', import: 'default', eager: true });
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);

/** Drives the careful driver's line at a steady `kmh`, without reacting to anything. */
function careless(map: string, kmh: number, seconds: number) {
  const ctx = createDriveContext(parseTiledMap(JSON.parse(maps[`../../../src/maps/${map}.tmj`] as string)), region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const path = carefulDriver(ctx, state).plan.path;
  const events: string[] = [];
  for (let i = 0; i < seconds * 60 && !state.ended; i++) {
    const r = stepDrive(state, { car: followPath(state.car, path, kmh / 3.6), indicatorTap: null, cameraMode: 'car-up' }, ctx, 1 / 60);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { events, state };
}

describe('level 4 hazards in a drive', () => {
  it('rolling on past the ball and the child: the fault, or hitting the child', () => {
    const { events } = careless('l4-r1', 28, 40);
    expect(events.some((e) => e === 'hazard.no-reaction' || e === 'collision.pedestrian')).toBe(true);
  });

  it('rushing past the school bus at its stop at 30 km/h: you hit the child running out in front of it', () => {
    // That is why only walking pace is allowed there (StVO §20 Abs. 4); the rule itself has its unit tests.
    const { events, state } = careless('l4-r2', 30, 60);
    expect(events).toContain('collision.pedestrian');
    expect(state.ended).toBe('critical');
  });
});
