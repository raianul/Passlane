import type { SpeedUnit } from './units';

export type DrivingSide = 'left' | 'right';

/**
 * The parts of a region's rules.json that the game reads so far.
 * Rule entries are added milestone by milestone, each with a cited source.
 */
export interface RegionRules {
  id: string;
  drivingSide: DrivingSide;
  speedUnit: SpeedUnit;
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
  return { id: r.id, drivingSide: r.drivingSide, speedUnit: r.speedUnit };
}
