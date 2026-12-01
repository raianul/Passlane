import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import type { Vec2 } from '../../../src/core/geometry';
import { parseRegionRules } from '../../../src/core/region';
import { parseScoringConfig } from '../../../src/core/scoring/config';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import euDeRules from '../../../src/regions/eu-de/rules.json';
import euDeScoring from '../../../src/regions/eu-de/scoring.json';
import { followPath } from '../../helpers/autopilot';

const DT = 1 / 60;
const region = parseRegionRules(euDeRules);
const scoring = parseScoringConfig(euDeScoring);
const kmh = (v: number) => v / 3.6;

/**
 * In town: a road west-east at y = 100 with Schutzstreifen, and a side road
 * south from J (x = 150). A cyclist rides east on the strip, `cyclistAt` m in.
 */
function town(cyclistAt: number) {
  return parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 300 })
      .node('W', 0, 100)
      .node('J', 150, 100)
      .node('E', 290, 100)
      .node('S', 150, 290)
      .road('w', { from: 'W', to: 'J', bike: 'protective-strip' })
      .road('e', { from: 'J', to: 'E', bike: 'protective-strip' })
      .road('s', { from: 'J', to: 'S' })
      .junction('J', { type: 'give-way', roads: ['s'] })
      .area('town', 'built-up', [[-10, -10], [310, -10], [310, 310], [-10, 310]])
      .vehicle('cyclist', { kind: 'bike', path: [['w', 'fwd', 'bike'], ['e', 'fwd', 'bike']], at: cyclistAt, speed: 18 })
      .start('w', 'fwd', 1, 60)
      .build(),
  );
}

function drive(world: ReturnType<typeof town>, path: Vec2[], speed: number, seconds: number, waitWhile?: (t: number) => boolean) {
  const ctx = createDriveContext(world, region, scoring);
  let state = createDriveState(ctx, 'car-up');
  const events: string[] = [];
  for (let i = 0; i < seconds / DT && !state.ended; i++) {
    const car = waitWhile?.(state.time) ? { ...NO_INPUT, brake: 1 } : followPath(state.car, path, speed);
    const r = stepDrive(state, { car, indicatorTap: null, cameraMode: 'car-up' }, ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { events, state };
}

// Along the road, then right (south) into the side road.
const turnRight: Vec2[] = [{ x: 60, y: 101.75 }, { x: 145, y: 101.75 }, { x: 148.25, y: 106 }, { x: 148.25, y: 290 }];

describe('cyclists in a drive', () => {
  it('turning right across a cyclist going straight on beside you is a critical fault', () => {
    // The cyclist starts beside the car and reaches the junction as the car turns.
    const { events, state } = drive(town(60), turnRight, kmh(20), 20);
    expect(events).toContain('turn.cyclist-failed');
    expect(state.ended).toBe('critical');
  });

  it('letting the cyclist go first is fine', () => {
    const { events } = drive(town(60), turnRight, kmh(20), 30, (t) => t > 3 && t < 14);
    expect(events).not.toContain('turn.cyclist-failed');
    expect(events).not.toContain('collision.cyclist');
  });

  it('overtaking a cyclist in the strip from the middle of the lane is too close (1.3 m); moving over is fine', () => {
    const ahead = town(90);
    const straight = [{ x: 60, y: 101.75 }, { x: 290, y: 101.75 }];
    expect(drive(ahead, straight, kmh(40), 15).events).toContain('overtaking.cyclist-distance');
    // Over the centre line (it is dashed) to pass with room, then back.
    const wide = [{ x: 60, y: 101.75 }, { x: 80, y: 101.75 }, { x: 95, y: 99.5 }, { x: 150, y: 99.5 }, { x: 165, y: 101.75 }, { x: 290, y: 101.75 }];
    expect(drive(ahead, wide, kmh(40), 15).events).not.toContain('overtaking.cyclist-distance');
  });
});
