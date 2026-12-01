import { angleDiff } from '../../src/core/math';
import { parseRegionRules } from '../../src/core/region';
import { parseScoringConfig } from '../../src/core/scoring/config';
import { createDriveContext, createDriveState, stepDrive } from '../../src/core/sim/drive';
import { parseTiledMap } from '../../src/core/world/tiled';
import type { SignType } from '../../src/core/world/world';
import rules from '../../src/regions/eu-de/rules.json';
import scoring from '../../src/regions/eu-de/scoring.json';
import { carefulDriver } from './carefulDriver';

/** Drives EU-DE route maps (src/maps) with the careful driver, for route tests. */

const DT = 1 / 60;
export const region = parseRegionRules(rules);
export const scoringConfig = parseScoringConfig(scoring);
const maps = import.meta.glob<string>('../../src/maps/*.tmj', { query: '?raw', import: 'default', eager: true });
export const mapText = (name: string): string => maps[`../../src/maps/${name}.tmj`] as string;

/** Drives a map with the careful driver until the run ends (or 5 minutes): rule IDs of every event, in order. */
export function careful(map: string) {
  const ctx = createDriveContext(parseTiledMap(JSON.parse(mapText(map))), region, scoringConfig);
  let state = createDriveState(ctx, 'car-up');
  const driver = carefulDriver(ctx, state);
  const events: string[] = [];
  for (let i = 0; i < 60 * 300 && !state.ended; i++) {
    const r = stepDrive(state, driver.step(state), ctx, DT);
    state = r.state;
    events.push(...r.events.map((e) => e.ruleId));
  }
  return { ctx, state, events, driver };
}

type Drive = ReturnType<typeof careful>;

/** Sign types standing beside the driver's path that the driver can see (not facing away). */
export function signsAlong(ctx: Drive['ctx'], plan: Drive['driver']['plan']): Set<SignType> {
  const seen = new Set<SignType>();
  const total = plan.cum.at(-1) as number;
  for (let d = 0; d < total; d += 4) {
    const i = Math.max(1, plan.cum.findIndex((c) => c > d));
    const a = plan.path[i - 1]!;
    const b = plan.path[i]!;
    const t = (d - plan.cum[i - 1]!) / Math.max(1e-6, plan.cum[i]! - plan.cum[i - 1]!);
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    for (const sign of ctx.world.signs) {
      // Facing the driver or across their way (a no-entry sign at a side street), not away from them.
      const facesDriver = Math.abs(angleDiff(sign.facing + Math.PI, heading)) < (100 * Math.PI) / 180;
      if (facesDriver && Math.hypot(sign.position.x - p.x, sign.position.y - p.y) < 12) seen.add(sign.type);
    }
  }
  return seen;
}
