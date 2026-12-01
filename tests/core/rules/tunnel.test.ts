import { describe, expect, it } from 'vitest';
import { MapBuilder } from '../../../scripts/roads/builder.ts';
import { INITIAL_TUNNEL_STATE, checkTunnel, type TunnelState } from '../../../src/core/rules/tunnel';
import { RULE_IDS } from '../../../src/core/rules/types';
import { NO_INPUT } from '../../../src/core/sim/car';
import { createDriveContext, createDriveState, stepDrive } from '../../../src/core/sim/drive';
import { parseTiledMap } from '../../../src/core/world/tiled';
import type { Zone } from '../../../src/core/world/world';
import { careful, region, scoringConfig, signsAlong } from '../../helpers/routeDrive';

const TUNNEL: Zone = { id: 'T', type: 'tunnel', polygon: [{ x: 100, y: 40 }, { x: 200, y: 40 }, { x: 200, y: 60 }, { x: 100, y: 60 }], limit: null, direction: null };
const RULES = { reward: true, missing: true };

/** Drives along y = 50 from x = 0 to 300 in 10 m steps with the lights `on(x)`; returns the hits. */
function pass(on: (x: number) => boolean) {
  let state: TunnelState = INITIAL_TUNNEL_STATE;
  const ids: string[] = [];
  for (let x = 0; x <= 300; x += 10) {
    const r = checkTunnel(state, [TUNNEL], { x, y: 50 }, on(x), RULES);
    state = r.state;
    ids.push(...r.hits.map((h) => h.ruleId));
  }
  return ids;
}

describe('low beam in a tunnel (Zeichen 327)', () => {
  it('on when entering: the reward, once', () => expect(pass(() => true)).toEqual([RULE_IDS.tunnelLowBeam]));
  it('off when entering: a fault, once, even if switched on inside', () => expect(pass((x) => x > 150)).toEqual([RULE_IDS.tunnelLowBeamMissing]));
  it('switched off inside: a fault, once', () => expect(pass((x) => x < 150)).toEqual([RULE_IDS.tunnelLowBeam, RULE_IDS.tunnelLowBeamMissing]));
  it('switched off again before the portal: a fault', () => expect(pass((x) => x < 50)).toEqual([RULE_IDS.tunnelLowBeamMissing]));
});

describe('a tunnel on a map', () => {
  const world = parseTiledMap(
    new MapBuilder({ drivingSide: 'right', sizeM: 420, laneWidth: 4 }).node('W', 0, 50).node('E', 400, 50).road('r', { from: 'W', to: 'E' }).tunnel('T', 'r', 150, 250).start('r', 'fwd', 1, 10).finish('r', 'fwd', 1, 350).build(),
  );

  it('the builder puts a tunnel zone over the road and Zeichen 327 before each portal', () => {
    expect(world.zones.filter((z) => z.type === 'tunnel')).toHaveLength(1);
    expect(world.signs.filter((s) => s.type === 'tunnel')).toHaveLength(2);
  });

  it('counts the low-beam reward in the maximum, and a drive without lights gets the fault', () => {
    const ctx = createDriveContext(world, region, scoringConfig);
    expect(ctx.maxScore).toBe(scoringConfig.get(RULE_IDS.tunnelLowBeam)!.points);
    let state = createDriveState(ctx, 'north-up');
    const ids: string[] = [];
    for (let i = 0; i < 60 * 60 && !state.ended; i++) {
      const r = stepDrive(state, { car: { ...NO_INPUT, throttle: state.car.speed < 12 ? 0.5 : 0 }, indicatorTap: null, cameraMode: 'north-up' }, ctx, 1 / 60);
      state = r.state;
      ids.push(...r.events.map((e) => e.ruleId));
    }
    expect(state.ended).toBe('arrived');
    expect(ids).toEqual([RULE_IDS.tunnelLowBeamMissing]);
  });
});

describe('L6-R2: the Rückweg tunnel', () => {
  it('the careful driver switches low beam on before the portal: rewards only, and the tunnel sign is passed', () => {
    const { ctx, state, events, driver } = careful('l6-r2');
    expect(events).toEqual([RULE_IDS.tunnelLowBeam, RULE_IDS.turnClean]);
    expect(ctx.maxScore).toBe(scoringConfig.get(RULE_IDS.tunnelLowBeam)!.points + scoringConfig.get(RULE_IDS.turnClean)!.points);
    expect(state.ended).toBe('arrived');
    expect(signsAlong(ctx, driver.plan).has('tunnel')).toBe(true);
  });
});
