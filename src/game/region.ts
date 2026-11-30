import { parseLevelsConfig, type LevelsConfig } from '../core/progression/levels';
import { parseProgressionConfig, type ProgressionConfig } from '../core/progression/passRules';
import { parseRegionRules, type RegionRules } from '../core/region';
import { initialRegion, parseRegionCatalog, type RegionEntry } from '../core/regionCatalog';
import { parseScoringConfig, type ScoringConfig } from '../core/scoring/config';
import regionsJson from '../regions/regions.json';
import { hasMap } from './maps';
import { loadRegionChoice, saveRegionChoice } from './save';

/**
 * The regions and the one being played. Each region's config is found by
 * folder (src/regions/<id>/), so a new region needs config, not code.
 * Scenes read the active region through the live exports below; the region
 * select screen changes it with `selectRegion`.
 */

const byRegion = <T>(files: Record<string, T>): Map<string, T> =>
  new Map(Object.entries(files).map(([path, json]) => [path.replace(/^\.\.\/regions\/([^/]+)\/.*$/, '$1'), json]));

const RULES = byRegion(import.meta.glob<unknown>('../regions/*/rules.json', { eager: true, import: 'default' }));
const SCORING = byRegion(import.meta.glob<unknown>('../regions/*/scoring.json', { eager: true, import: 'default' }));
const PROGRESSION = byRegion(import.meta.glob<unknown>('../regions/*/progression.json', { eager: true, import: 'default' }));
const LEVELS = byRegion(import.meta.glob<unknown>('../regions/*/levels/levels.json', { eager: true, import: 'default' }));

const hasConfig = (id: string): boolean => [RULES, SCORING, PROGRESSION, LEVELS].every((m) => m.has(id));

export const regionCatalog: readonly RegionEntry[] = parseRegionCatalog(regionsJson, hasConfig);

interface RegionBundle {
  region: RegionRules;
  scoring: ScoringConfig;
  progression: ProgressionConfig;
  levels: LevelsConfig;
}

function loadBundle(id: string): RegionBundle {
  const levels = parseLevelsConfig(LEVELS.get(id));
  // Fail at start-up, not when a route is picked, if a route names a missing map.
  for (const level of levels.levels) {
    for (const route of level.routes) {
      if (!hasMap(route.map)) throw new Error(`${id} levels.json: route "${route.id}" uses unknown map "${route.map}"`);
    }
  }
  const region = parseRegionRules(RULES.get(id));
  if (region.id !== id) throw new Error(`src/regions/${id}/rules.json: "id" is "${region.id}"`);
  return {
    region,
    scoring: parseScoringConfig(SCORING.get(id)),
    progression: parseProgressionConfig(PROGRESSION.get(id)),
    levels,
  };
}

// Every available region is checked at start-up.
const bundles = new Map(regionCatalog.filter((e) => e.status === 'available').map((e) => [e.id, loadBundle(e.id)]));

const first = bundles.get(initialRegion(regionCatalog, loadRegionChoice()).id) as RegionBundle;
export let activeRegion: RegionRules = first.region;
export let activeScoring: ScoringConfig = first.scoring;
export let activeProgression: ProgressionConfig = first.progression;
export let activeLevels: LevelsConfig = first.levels;

/** Makes a region the active one and remembers the choice. Throws for a region that can't be played. */
export function selectRegion(id: string): void {
  const bundle = bundles.get(id);
  if (!bundle) throw new Error(`Region "${id}" is not available`);
  activeRegion = bundle.region;
  activeScoring = bundle.scoring;
  activeProgression = bundle.progression;
  activeLevels = bundle.levels;
  saveRegionChoice(id);
}
