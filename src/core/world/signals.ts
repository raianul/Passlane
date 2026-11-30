import type { Junction, Signal, SignalPlan, World } from './world';

/**
 * Traffic light aspects from a junction's fixed-time plan. Pure: the aspect
 * depends only on sim time, so every run of a route sees the same lights.
 *
 * StVO §37 Abs. 2: the sequence is green, amber, red, red and amber together,
 * green. Red and red-amber both mean "stop" (red is still showing).
 */

export type Aspect = 'red' | 'red-amber' | 'green' | 'amber';

/** Red and red-amber: the light still shows red. */
export const showsRed = (a: Aspect): boolean => a === 'red' || a === 'red-amber';

function slotSeconds(plan: SignalPlan): number {
  return plan.redAmberSeconds + plan.greenSeconds + plan.amberSeconds + plan.allRedSeconds;
}

/**
 * Aspect of the `index`-th of `groupCount` groups at `time`. Group 0 starts
 * its red-amber at time 0; the others wait for their slot (all red).
 */
export function aspectAt(plan: SignalPlan, index: number, groupCount: number, time: number): Aspect {
  const slot = slotSeconds(plan);
  const cycle = slot * groupCount;
  const t = (((time - index * slot) % cycle) + cycle) % cycle;
  if (t < plan.redAmberSeconds) return 'red-amber';
  if (t < plan.redAmberSeconds + plan.greenSeconds) return 'green';
  if (t < plan.redAmberSeconds + plan.greenSeconds + plan.amberSeconds) return 'amber';
  return 'red';
}

export interface SignalTiming {
  plan: SignalPlan;
  /** Position of this signal's group among the junction's groups (sorted by name). */
  index: number;
  groupCount: number;
}

/** Works out each signal's place in its junction's plan. */
export function signalTimings(world: World): Map<string, SignalTiming> {
  const out = new Map<string, SignalTiming>();
  for (const junction of world.junctions) {
    const plan = (junction as Junction).signalPlan;
    if (!plan) continue;
    const mine = world.signals.filter((s) => s.junctionId === junction.id);
    const groups = [...new Set(mine.map((s) => s.group))].sort();
    for (const s of mine) out.set(s.id, { plan, index: groups.indexOf(s.group), groupCount: groups.length });
  }
  return out;
}

export function signalAspect(signal: Signal, timings: ReadonlyMap<string, SignalTiming>, time: number): Aspect {
  const t = timings.get(signal.id);
  return t ? aspectAt(t.plan, t.index, t.groupCount, time) : 'red';
}
