import type { Vec2 } from '../geometry';
import { angleDiff } from '../math';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Side clearance when overtaking a cyclist (StVO §5 Abs. 4 Satz 3: with a
 * motor vehicle at least 1.5 m inside built-up areas and 2 m outside).
 * While a cyclist going the same way is alongside the car, the smallest
 * body-to-body side clearance is tracked; once the car has passed (the
 * cyclist is behind it), a clearance below the minimum is one fault.
 *
 * A standing cyclist is not overtaken. TODO(rules): cyclists on a
 * Radfahrstreifen (separated by a solid line) are not judged; check whether
 * the minimum applies there too.
 */

export interface CyclistPassingParams {
  /** Minimum side clearance, m. */
  minTown: number;
  minRural: number;
}

export interface Cyclist {
  id: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  length: number;
  width: number;
  /** It rides a Radfahrstreifen (not judged). */
  onCycleLane: boolean;
}

interface Alongside {
  minClearance: number;
  required: number;
}

export interface CyclistPassingState {
  alongside: ReadonlyMap<string, Alongside>;
}

export const INITIAL_CYCLIST_PASSING_STATE: CyclistPassingState = { alongside: new Map() };

/** Same direction: headings within this angle, rad. */
const SAME_WAY = Math.PI / 4;
/** Only cyclists this close sideways are being overtaken, m. */
const MAX_LATERAL = 5;
/** A cyclist slower than this is standing, m/s. */
const MOVING = 1;
/** Alongside: overlapping lengthwise, with this much slack, m. */
const SLACK = 1;

export function checkCyclistPassing(
  state: CyclistPassingState,
  car: { x: number; y: number; heading: number; speed: number },
  carSize: { length: number; width: number },
  cyclists: readonly Cyclist[],
  inTown: (p: Vec2) => boolean,
  params: CyclistPassingParams,
): { state: CyclistPassingState; hits: RuleHit[] } {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const alongside = new Map<string, Alongside>();
  const hits: RuleHit[] = [];
  for (const c of cyclists) {
    if (c.onCycleLane || c.speed < MOVING || Math.abs(angleDiff(car.heading, c.heading)) > SAME_WAY) continue;
    const dx = c.x - car.x;
    const dy = c.y - car.y;
    const along = dx * fx + dy * fy;
    const lateral = Math.abs(-dx * fy + dy * fx);
    if (lateral > MAX_LATERAL) continue;
    const reach = (carSize.length + c.length) / 2;
    const prev = state.alongside.get(c.id);
    if (Math.abs(along) <= reach + SLACK) {
      const clearance = lateral - carSize.width / 2 - c.width / 2;
      const required = inTown(car) ? params.minTown : params.minRural;
      alongside.set(c.id, {
        minClearance: Math.min(prev?.minClearance ?? Infinity, clearance),
        required: Math.max(prev?.required ?? 0, required),
      });
    } else if (prev && along < 0 && car.speed > c.speed && prev.minClearance < prev.required) {
      // Passed it: the cyclist is now behind the car.
      hits.push({ ruleId: RULE_IDS.cyclistPassingDistance, position: { x: car.x, y: car.y } });
    }
  }
  return { state: { alongside }, hits };
}
