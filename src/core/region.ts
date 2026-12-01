import { speedFromDisplay, type SpeedUnit } from './units';

export type DrivingSide = 'left' | 'right';

/** One entry of rules.json "rules". Every rule must cite its source. */
export interface RuleConfig {
  enabled: boolean;
  /** Legal source, e.g. "StVO Anlage 2, Zeichen 295". */
  source: string;
  /** Numeric settings of the rule (thresholds in seconds, meters, ...). */
  params: Readonly<Record<string, number>>;
}

/**
 * The parts of a region's rules.json that the game reads so far.
 * Rule entries are added milestone by milestone, each with a cited source.
 */
/** Default limits where no signed limit applies, m/s (rules.json "speedLimits", given in the region's unit). */
export interface DefaultSpeedLimits {
  builtUp: number;
  rural: number;
  playStreet: number;
  /** On a motorway; Infinity where there is no general limit. */
  motorway: number;
}

export interface RegionRules {
  id: string;
  drivingSide: DrivingSide;
  speedUnit: SpeedUnit;
  rules: ReadonlyMap<string, RuleConfig>;
  speedLimits: DefaultSpeedLimits;
  /**
   * At junctions without priority signs, traffic from this side goes first
   * (Germany: right, StVO §8 Abs. 1). Null when the region has no such rule.
   */
  priorityFromSide: 'left' | 'right' | null;
}

export function isRuleEnabled(region: RegionRules, ruleId: string): boolean {
  return region.rules.get(ruleId)?.enabled === true;
}

/** A numeric rule setting from rules.json. Throws if the config doesn't define it. */
export function ruleParam(region: RegionRules, ruleId: string, name: string): number {
  const value = region.rules.get(ruleId)?.params[name];
  if (value === undefined) throw new Error(`rules.json (${region.id}): rule "${ruleId}" needs params.${name}`);
  return value;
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
    const params: Record<string, number> = {};
    if (v.params !== undefined) {
      if (typeof v.params !== 'object' || v.params === null) throw new Error(`${where}: "params" must be an object`);
      for (const [name, value] of Object.entries(v.params)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${where}: params.${name} must be a number`);
        params[name] = value;
      }
    }
    rules.set(ruleId, { enabled: v.enabled, source: v.source, params });
  }

  // Each default limit is { value, source }, like rules: every number cites where it comes from.
  const rawLimits = r.speedLimits;
  if (typeof rawLimits !== 'object' || rawLimits === null) throw new Error(`rules.json (${r.id}): "speedLimits" must be an object`);
  const unit = r.speedUnit;
  // `value: null` (allowed only where `noneAllowed`) means no general limit.
  const limit = (name: string, noneAllowed = false): number => {
    const v = (rawLimits as Record<string, unknown>)[name];
    const where = `rules.json (${r.id}) speedLimits.${name}`;
    if (typeof v !== 'object' || v === null) throw new Error(`${where}: expected { value, source }`);
    const e = v as Record<string, unknown>;
    if (typeof e.source !== 'string' || e.source === '') throw new Error(`${where}: "source" is required`);
    if (noneAllowed && e.value === null) return Infinity;
    if (typeof e.value !== 'number' || !(e.value > 0)) throw new Error(`${where}: "value" must be a positive number`);
    return speedFromDisplay(e.value, unit);
  };
  const speedLimits = {
    builtUp: limit('built-up'),
    rural: limit('rural'),
    playStreet: limit('play-street'),
    motorway: limit('motorway', true),
  };

  // { value, source } like the limits; optional.
  let priorityFromSide: 'left' | 'right' | null = null;
  if (r.priorityFromSide !== undefined) {
    const where = `rules.json (${r.id}) priorityFromSide`;
    const e = r.priorityFromSide as Record<string, unknown> | null;
    if (typeof e !== 'object' || e === null) throw new Error(`${where}: expected { value, source }`);
    if (e.value !== 'left' && e.value !== 'right') throw new Error(`${where}: "value" must be "left" or "right"`);
    if (typeof e.source !== 'string' || e.source === '') throw new Error(`${where}: "source" is required`);
    priorityFromSide = e.value;
  }

  return { id: r.id, drivingSide: r.drivingSide, speedUnit: r.speedUnit, rules, speedLimits, priorityFromSide };
}
