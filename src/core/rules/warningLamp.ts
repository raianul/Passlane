import { dist, projectOnPolyline, type Vec2 } from '../geometry';
import type { DrivingSide } from '../region';
import type { RoadGraph } from '../world/graph';
import type { Lane, WarningLampKind, WarningLampSpec, World } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * A red warning lamp (level 6, Technik): when the oil pressure lamp comes on,
 * stop as soon as it is safe, at the side of the road, and switch the engine
 * off. Car knowledge from the theory test, not a StVO rule (game rules):
 *
 * - stopped at the side (in a parking strip, or at the kerb in the lane on
 *   the driving side, not in a junction) within `maxSeconds`: reward;
 *   not stopped by then: a serious fault;
 * - once stopped there, the engine off within `engineOffSeconds`: reward,
 *   and the lesson is done (the drive ends); still running then: a fault.
 *
 * TODO(rules): pulling over is announced with the indicator; the StVO
 * section for that is to be confirmed, so it isn't scored yet.
 */

export interface WarningLampParams {
  maxSeconds: number;
  engineOffSeconds: number;
}

export interface WarningLampRules {
  stopped: boolean;
  ignored: boolean;
  engineOff: boolean;
  engineRunning: boolean;
}

export type WarningPhase = 'off' | 'on' | 'stopped' | 'done' | 'ignored';

export interface WarningLampState {
  phase: WarningPhase;
  /** The lamp that is lit, while one is. */
  kind: WarningLampKind | null;
  /** When the lamp came on / the car stopped at the side, s. */
  onAt: number;
  stoppedAt: number;
  /** Index of the next lamp spec to trigger. */
  next: number;
  /** The stop at the side was rewarded already (driving off and stopping again earns nothing more). */
  rewarded: boolean;
}

export const INITIAL_WARNING_LAMP_STATE: WarningLampState = { phase: 'off', kind: null, onAt: 0, stoppedAt: 0, next: 0, rewarded: false };

export interface WarningLampInput {
  time: number;
  position: Vec2;
  stopped: boolean;
  engineOn: boolean;
  /** The car stands at the side of the road (see `atRoadSide`). */
  atSide: boolean;
}

export function checkWarningLamp(
  state: WarningLampState,
  specs: readonly WarningLampSpec[],
  input: WarningLampInput,
  params: WarningLampParams,
  rules: WarningLampRules,
): { state: WarningLampState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const position = { x: input.position.x, y: input.position.y };
  let s = state;
  if (s.phase === 'off' || s.phase === 'done' || s.phase === 'ignored') {
    const spec = specs[s.next];
    if (spec && s.phase !== 'ignored' && dist(input.position, spec.position) <= spec.triggerDistance) {
      s = { phase: 'on', kind: spec.kind, onAt: input.time, stoppedAt: 0, next: s.next + 1, rewarded: false };
    }
    return { state: s, hits };
  }
  if (s.phase === 'on') {
    if (input.stopped && input.atSide) {
      if (rules.stopped && !s.rewarded) hits.push({ ruleId: RULE_IDS.warningStopped, position });
      return { state: { ...s, phase: 'stopped', stoppedAt: input.time, rewarded: true }, hits };
    }
    if (input.time - s.onAt > params.maxSeconds) {
      if (rules.ignored) hits.push({ ruleId: RULE_IDS.warningIgnored, position });
      return { state: { ...s, phase: 'ignored' }, hits };
    }
    return { state: s, hits };
  }
  // Stopped at the side: the engine off next.
  if (!input.engineOn) {
    if (rules.engineOff) hits.push({ ruleId: RULE_IDS.warningEngineOff, position });
    return { state: { ...s, phase: 'done', kind: null }, hits };
  }
  if (!input.stopped) return { state: { ...s, phase: 'on' }, hits };
  if (input.time - s.stoppedAt > params.engineOffSeconds) {
    if (rules.engineRunning) hits.push({ ruleId: RULE_IDS.warningEngineRunning, position });
    return { state: { ...s, phase: 'done', kind: null }, hits };
  }
  return { state: s, hits };
}

/** A car this far from its lane's centre towards the kerb stands at the side, m. */
const KERB_OFFSET = 0.6;

/**
 * Whether a car stands at the side of the road: in a parking strip or on a hard shoulder, or in the
 * outermost lane of its direction, off its centre towards the driving side
 * (pulled over to the kerb; not on a motorway, where only the hard shoulder
 * counts). Never inside a junction.
 */
export function atRoadSide(world: Pick<World, 'lanes' | 'junctions'>, graph: RoadGraph, drivingSide: DrivingSide, p: Vec2, inJunction: boolean): boolean {
  if (inJunction) return false;
  const within = (lane: Lane) => {
    const proj = projectOnPolyline(p, lane.points);
    return proj !== null && proj.distance <= lane.width / 2 ? proj : null;
  };
  if (world.lanes.some((l) => (l.kind === 'parking' || l.kind === 'shoulder') && within(l))) return true;
  for (const group of graph.groups) {
    const outer = group.lanes[group.lanes.length - 1] as Lane;
    // On a motorway only the hard shoulder is the side of the road.
    if (outer.motorway) continue;
    const proj = within(outer);
    if (!proj) continue;
    const a = outer.points[proj.segment] as Vec2;
    const b = outer.points[proj.segment + 1] as Vec2;
    // Positive cross product: to the right of travel (y points south).
    const right = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0;
    if (proj.distance >= KERB_OFFSET && right === (drivingSide === 'right')) return true;
  }
  return false;
}

