import type { Vec2 } from '../geometry';

/**
 * Renderer-independent world model (CLAUDE.md rule 6). Maps are parsed into
 * this; renderers and rules only ever read this, never Tiled data.
 * All units are meters and radians.
 */

export interface Lane {
  id: string;
  roadId: string;
  /** Lane centerline in TRAVEL ORDER: traffic on this lane drives from the first to the last point. */
  points: Vec2[];
  /** Lane width, m. */
  width: number;
  /** Position among lanes going the same way: 1 is next to the center line, counting outwards. */
  index: number;
}

export type MarkingType = 'solid' | 'dashed' | 'double-solid' | 'stop-line';
export const MARKING_TYPES: readonly MarkingType[] = ['solid', 'dashed', 'double-solid', 'stop-line'];

export interface Marking {
  id: string;
  type: MarkingType;
  points: Vec2[];
  /** Painted width of one line, m. */
  width: number;
}

export type JunctionPriority = 'signals' | 'priority-road' | 'give-way-right';
export const JUNCTION_PRIORITIES: readonly JunctionPriority[] = ['signals', 'priority-road', 'give-way-right'];

export interface Junction {
  id: string;
  polygon: Vec2[];
  priority: JunctionPriority;
}

export interface Spawn {
  position: Vec2;
  heading: number;
}

/** The route to drive: via waypoints, in order, to the finish. Missing finish means free driving. */
export interface RouteSpec {
  waypoints: Vec2[];
  finish: Vec2 | null;
}

export interface World {
  /** Map size, m. */
  width: number;
  height: number;
  lanes: Lane[];
  markings: Marking[];
  junctions: Junction[];
  spawn: Spawn;
  route: RouteSpec;
}
