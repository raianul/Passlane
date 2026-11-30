import type { Vec2 } from '../geometry';
import type { Marking } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Solid lane lines (StVO Anlage 2, Zeichen 295) must not be crossed or driven
 * on. Any wheel touching one is a hit, once per continuous contact: staying
 * on the line doesn't repeat the hit, leaving and touching it again does.
 */

export interface SolidLineState {
  /** Solid markings that a wheel touched in the previous step. */
  touching: ReadonlySet<string>;
}

export const INITIAL_SOLID_LINE_STATE: SolidLineState = { touching: new Set() };

const SOLID_TYPES = new Set<Marking['type']>(['solid', 'double-solid']);

export function checkSolidLines(
  state: SolidLineState,
  contacts: ReadonlyMap<string, Vec2>,
  markingsById: ReadonlyMap<string, Marking>,
): { state: SolidLineState; hits: RuleHit[] } {
  const touching = new Set<string>();
  const hits: RuleHit[] = [];
  for (const [id, point] of contacts) {
    const marking = markingsById.get(id);
    if (!marking || !SOLID_TYPES.has(marking.type)) continue;
    touching.add(id);
    if (!state.touching.has(id)) hits.push({ ruleId: RULE_IDS.solidLine, position: point });
  }
  return { state: { touching }, hits };
}
