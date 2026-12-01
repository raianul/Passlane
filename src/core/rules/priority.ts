import { angleDiff } from '../math';
import type { DrivingSide } from '../region';
import type { Turn } from '../world/graph';
import type { JunctionPriority } from '../world/world';

/**
 * Who gives way to whom at a junction. One definition for the player's rules
 * and for AI traffic, so both follow the same rules:
 *
 * - `sign` (StVO §8 Abs. 2; Zeichen 205, 206): coming from an approach with a
 *   give-way or stop sign, give way to traffic on the priority road.
 * - `side` (StVO §8 Abs. 1 Satz 1, "rechts vor links"): at a junction without
 *   priority signs, give way to traffic coming from the right. Which side has
 *   priority comes from the region (`fromSide`). Two approaches that both have
 *   a give-way or stop sign meet as equals, so the same rule applies between
 *   them. TODO(rules): confirm the equal-approaches case with a driving instructor.
 * - `oncoming` (StVO §9 Abs. 3 Satz 1): turning away from the driving side
 *   (left in right-hand traffic), let oncoming traffic go first, unless it is
 *   turning the same way (then both may turn, passing in front of each other).
 *   This applies at traffic lights too.
 * - `bike` (StVO §9 Abs. 3 Satz 1): turning either way, let cyclists going
 *   straight on in the same direction pass, also when they ride on or beside
 *   the road (a bike lane): they come from behind on the same approach.
 *
 * Traffic lights decide between crossing directions; only `oncoming` is left there.
 */

export type YieldReason = 'sign' | 'side' | 'oncoming' | 'bike';

/** A road user's movement through one junction. */
export interface JunctionMove {
  /** Heading on arriving at the junction (the direction of the lane it comes from), rad. */
  entryHeading: number;
  /** How it leaves the junction; null when unknown (taken as straight on). */
  turn: Turn | null;
  /** It comes from an approach with a give-way or stop sign. */
  signed: boolean;
  /** A cyclist (turning traffic lets cyclists going straight on pass, even from behind). */
  bike?: boolean;
}

export interface PriorityRules {
  drivingSide: DrivingSide;
  /** Traffic from this side has priority at junctions without signs, or null if the region has no such rule. */
  fromSide: 'left' | 'right' | null;
}

/** Same direction, opposite, from one side: within this angle of the exact direction, rad. */
const TOLERANCE = Math.PI / 4;

/** Which side `other` arrives from, as `me` sees it, or 'ahead' / 'behind'. */
export function arrivesFrom(me: JunctionMove, other: JunctionMove): 'left' | 'right' | 'ahead' | 'behind' {
  // Someone arriving from my right travels towards my left: their heading is mine turned 90° left (−90° here, y down).
  const d = angleDiff(me.entryHeading, other.entryHeading);
  if (Math.abs(d) <= TOLERANCE) return 'behind';
  if (Math.abs(d) >= Math.PI - TOLERANCE) return 'ahead';
  return d < 0 ? 'right' : 'left';
}

/** Whether `me` must let `other` go first at a junction of the given priority, and why; null if not. */
export function mustYield(me: JunctionMove, other: JunctionMove, priority: JunctionPriority, rules: PriorityRules): YieldReason | null {
  const away: Turn = rules.drivingSide === 'right' ? 'left' : 'right';
  const from = arrivesFrom(me, other);

  if (priority === 'priority-road' && me.signed !== other.signed) return me.signed ? 'sign' : null;
  const equals = priority === 'give-way-right' || (priority === 'priority-road' && me.signed && other.signed);
  if (equals && rules.fromSide !== null && (from === 'left' || from === 'right')) {
    return from === rules.fromSide ? 'side' : null;
  }
  const turning = me.turn === 'left' || me.turn === 'right';
  if (turning && other.bike === true && from === 'behind' && (other.turn ?? 'straight') === 'straight') return 'bike';
  if (from === 'ahead' && me.turn === away && other.turn !== away) return 'oncoming';
  return null;
}
