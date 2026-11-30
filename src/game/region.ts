import { parseRegionRules, type RegionRules } from '../core/region';
import euDeRules from '../regions/eu-de/rules.json';

/** Until the region select screen exists (Milestone 12), EU/German is the only region. */
export const activeRegion: RegionRules = parseRegionRules(euDeRules);
