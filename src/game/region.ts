import { parseLevelsConfig, type LevelsConfig } from '../core/progression/levels';
import { parseProgressionConfig, type ProgressionConfig } from '../core/progression/passRules';
import { parseRegionRules, type RegionRules } from '../core/region';
import { parseScoringConfig, type ScoringConfig } from '../core/scoring/config';
import euDeRules from '../regions/eu-de/rules.json';
import euDeLevels from '../regions/eu-de/levels/levels.json';
import euDeProgression from '../regions/eu-de/progression.json';
import euDeScoring from '../regions/eu-de/scoring.json';
import { hasMap } from './maps';

/** Until the region select screen exists (Milestone 12), EU/German is the only region. */
export const activeRegion: RegionRules = parseRegionRules(euDeRules);
export const activeScoring: ScoringConfig = parseScoringConfig(euDeScoring);
export const activeProgression: ProgressionConfig = parseProgressionConfig(euDeProgression);
export const activeLevels: LevelsConfig = parseLevelsConfig(euDeLevels);

// Fail at start-up, not when a route is picked, if a route names a missing map.
for (const level of activeLevels.levels) {
  for (const route of level.routes) {
    if (!hasMap(route.map)) throw new Error(`levels.json: route "${route.id}" uses unknown map "${route.map}"`);
  }
}
