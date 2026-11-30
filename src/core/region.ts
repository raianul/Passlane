import type { SpeedUnit } from './units';

export type DrivingSide = 'left' | 'right';

/** One entry of rules.json "rules". Every rule must cite its source. */
export interface RuleConfig {
  enabled: boolean;
  /** Legal source, e.g. "StVO Anlage 2, Zeichen 295". */
  source: string;
}

/**
 * The parts of a region's rules.json that the game reads so far.
 * Rule entries are added milestone by milestone, each with a cited source.
 */
export interface RegionRules {
  id: string;
  drivingSide: DrivingSide;
  speedUnit: SpeedUnit;
  rules: ReadonlyMap<string, RuleConfig>;
}

export function isRuleEnabled(region: RegionRules, ruleId: string): boolean {
  return region.rules.get(ruleId)?.enabled === true;
}

/** Validates raw JSON from a region's rules.json. Throws on bad config. */
export function parseRegionRules(raw: unknown): RegionRules {
  if (typeof raw !== 'object' || raw === null) throw new Error('rules.json: expected an object');
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== 'string' || r.id === '') throw new Error('rules.json: "id" must be a non-empty string');
  if (r.drivingSide !== 'left' && r.drivingSide !== 'right') {
    throw new Error(`rules.json (${r.id}): "drivingSide" must be "left" or "right"`);
  }
  if (r.speedUnit !== 'kmh' && r.speedUnit !== 'mph') {
    throw new Error(`rules.json (${r.id}): "speedUnit" must be "kmh" or "mph"`);
  }

  const rules = new Map<string, RuleConfig>();
  const rawRules = r.rules ?? {};
  if (typeof rawRules !== 'object' || rawRules === null) throw new Error(`rules.json (${r.id}): "rules" must be an object`);
  for (const [ruleId, value] of Object.entries(rawRules)) {
    const where = `rules.json (${r.id}) rule "${ruleId}"`;
    if (typeof value !== 'object' || value === null) throw new Error(`${where}: expected an object`);
    const v = value as Record<string, unknown>;
    if (typeof v.enabled !== 'boolean') throw new Error(`${where}: "enabled" must be true or false`);
    if (typeof v.source !== 'string' || v.source === '') throw new Error(`${where}: "source" is required`);
    rules.set(ruleId, { enabled: v.enabled, source: v.source });
  }

  return { id: r.id, drivingSide: r.drivingSide, speedUnit: r.speedUnit, rules };
}
