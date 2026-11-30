import { parseProgressionConfig, type ProgressionConfig } from '../core/progression/passRules';
import { parseRegionRules, type RegionRules } from '../core/region';
import { parseScoringConfig, type ScoringConfig } from '../core/scoring/config';
import euDeRules from '../regions/eu-de/rules.json';
import euDeProgression from '../regions/eu-de/progression.json';
import euDeScoring from '../regions/eu-de/scoring.json';

/** Until the region select screen exists (Milestone 12), EU/German is the only region. */
export const activeRegion: RegionRules = parseRegionRules(euDeRules);
export const activeScoring: ScoringConfig = parseScoringConfig(euDeScoring);
export const activeProgression: ProgressionConfig = parseProgressionConfig(euDeProgression);
