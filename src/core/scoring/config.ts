import { SEVERITIES, type RuleEvent, type RuleHit, type Severity } from '../rules/types';

/** One entry of a region's scoring.json. */
export interface ScoringEntry {
  severity: Severity;
  points: number;
  messageKey: string;
}

export type ScoringConfig = ReadonlyMap<string, ScoringEntry>;

/** Validates raw JSON from scoring.json: `{ "events": { "<ruleId>": { severity, points, messageKey } } }`. */
export function parseScoringConfig(raw: unknown): ScoringConfig {
  if (typeof raw !== 'object' || raw === null) throw new Error('scoring.json: expected an object');
  const events = (raw as Record<string, unknown>).events;
  if (typeof events !== 'object' || events === null) throw new Error('scoring.json: "events" must be an object');

  const config = new Map<string, ScoringEntry>();
  for (const [ruleId, value] of Object.entries(events)) {
    const where = `scoring.json "${ruleId}"`;
    if (typeof value !== 'object' || value === null) throw new Error(`${where}: expected an object`);
    const e = value as Record<string, unknown>;
    if (!SEVERITIES.includes(e.severity as Severity)) throw new Error(`${where}: bad severity`);
    if (typeof e.points !== 'number' || !Number.isFinite(e.points)) throw new Error(`${where}: points must be a number`);
    if (typeof e.messageKey !== 'string' || e.messageKey === '') throw new Error(`${where}: messageKey missing`);
    config.set(ruleId, { severity: e.severity as Severity, points: e.points, messageKey: e.messageKey });
  }
  return config;
}

/** Turns a checker's hit into a full event. Throws if the rule has no scoring entry. */
export function resolveHit(config: ScoringConfig, hit: RuleHit): RuleEvent {
  const entry = config.get(hit.ruleId);
  if (!entry) throw new Error(`No scoring entry for rule "${hit.ruleId}"`);
  return { ruleId: hit.ruleId, ...entry, position: hit.position };
}
