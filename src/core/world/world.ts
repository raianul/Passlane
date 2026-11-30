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

/**
 * Fixed-time signal plan of a junction with priority `signals`. The signal
 * groups (sorted by name) get green in turn; each group's slot is
 * red-amber, green, amber, then all-red before the next group starts.
 */
export interface SignalPlan {
  greenSeconds: number;
  amberSeconds: number;
  redAmberSeconds: number;
  allRedSeconds: number;
}

export interface Junction {
  id: string;
  polygon: Vec2[];
  priority: JunctionPriority;
  /** Present when priority is `signals`. */
  signalPlan: SignalPlan | null;
}

/** A traffic light for one approach to a junction. */
export interface Signal {
  id: string;
  position: Vec2;
  /** Direction the light faces, rad: towards the traffic it controls (opposite to their travel). */
  facing: number;
  junctionId: string;
  /** Phase group: signals in one group show the same aspect. */
  group: string;
  /** The stop-line marking where this approach must stop. */
  stopLineId: string;
}

export type SignType = 'stop' | 'give-way' | 'priority-road';
export const SIGN_TYPES: readonly SignType[] = ['stop', 'give-way', 'priority-road'];

/** A traffic sign. Which traffic it applies to follows from the way it faces. */
export interface Sign {
  id: string;
  type: SignType;
  position: Vec2;
  /** Direction the sign faces, rad: towards the traffic it applies to. */
  facing: number;
  /** Stop line belonging to the sign (needed for `stop`), or null. */
  stopLineId: string | null;
}

export type CrossingType = 'zebra' | 'signal';
export const CROSSING_TYPES: readonly CrossingType[] = ['zebra', 'signal'];

/**
 * A pedestrian crossing: `zebra` (Zeichen 293) or `signal` (crosswalk with a
 * pedestrian light). German zebras are never combined with traffic lights.
 */
export interface Crossing {
  id: string;
  type: CrossingType;
  /** Walking line across the road, kerb to kerb: exactly two points. */
  points: [Vec2, Vec2];
  /** Depth of the striped band along the road, m. */
  width: number;
}

/** A pedestrian who will use a crossing during the drive. */
export interface PedestrianSpec {
  id: string;
  crossingId: string;
  /** The kerb end of the crossing the pedestrian starts from: 0 = points[0], 1 = points[1]. */
  startEnd: 0 | 1;
  /** The pedestrian appears at the kerb once the car is this close to the crossing, m. */
  triggerDistance: number;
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
  crossings: Crossing[];
  pedestrians: PedestrianSpec[];
  signals: Signal[];
  signs: Sign[];
  spawn: Spawn;
  route: RouteSpec;
}
