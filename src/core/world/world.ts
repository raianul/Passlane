import type { Vec2 } from '../geometry';

/**
 * Renderer-independent world model (CLAUDE.md rule 6). Maps are parsed into
 * this; renderers and rules only ever read this, never Tiled data.
 * All units are meters and radians.
 */

/**
 * What a lane is for. Bike lanes are part of the roadway but not for cars:
 * `cycle-lane` is a Radfahrstreifen (Zeichen 237, solid line, cars must not
 * use it), `protective-strip` a Schutzstreifen (Zeichen 340 dashed line,
 * cars may cross it only when needed). A `parking` lane is a strip along
 * the kerb where cars park. A `shoulder` is a motorway's hard shoulder
 * (Seitenstreifen): not for driving, but where a broken-down car stops.
 */
export type LaneKind = 'car' | 'cycle-lane' | 'protective-strip' | 'parking' | 'shoulder';
export const LANE_KINDS: readonly LaneKind[] = ['car', 'cycle-lane', 'protective-strip', 'parking', 'shoulder'];

/** A lane for cyclists (cars may not use it; the bike-lane rule judges it). */
export const isBikeLane = (lane: Lane): boolean => lane.kind === 'cycle-lane' || lane.kind === 'protective-strip';

export const isCarLane = (lane: Lane): boolean => lane.kind === 'car';

export interface Lane {
  id: string;
  roadId: string;
  kind: LaneKind;
  /** Lane centerline in TRAVEL ORDER: traffic on this lane drives from the first to the last point. */
  points: Vec2[];
  /** Lane width, m. */
  width: number;
  /** Position among lanes going the same way: 1 is next to the center line, counting outwards. */
  index: number;
  /** Part of a motorway (Autobahn, Zeichen 330.1): a carriageway or a ramp. */
  motorway: boolean;
}

export type MarkingType = 'solid' | 'dashed' | 'double-solid' | 'stop-line';
export const MARKING_TYPES: readonly MarkingType[] = ['solid', 'dashed', 'double-solid', 'stop-line'];

export interface Marking {
  id: string;
  type: MarkingType;
  points: Vec2[];
  /** Painted width of one line, m. */
  width: number;
  /** The edge of a bike lane: crossing it is not a lane change (the bike-lane rule judges it). */
  bikeEdge: boolean;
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
  /** The roundabout this junction is an arm of (where an arm meets the circular carriageway), or null. */
  roundaboutId: string | null;
}

/**
 * A roundabout (Kreisverkehr, Zeichen 215 under Zeichen 205): a one-way
 * circular carriageway round a central island, with a junction where each
 * arm meets it. Traffic on the circle has priority (StVO §9a Abs. 1); which
 * way it goes round follows from its lanes (anticlockwise in right-hand traffic).
 */
export interface Roundabout {
  id: string;
  center: Vec2;
  /** Radius of the central island, m (it must not be driven over, StVO §9a Abs. 2). */
  islandRadius: number;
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

export type SignType =
  | 'stop'
  | 'give-way'
  /** Zeichen 301: priority at the next junction only. */
  | 'priority-junction'
  /** Zeichen 306: priority road (until Zeichen 307). */
  | 'priority-road'
  /** Zeichen 307: end of the priority road. */
  | 'priority-road-end'
  /** Zeichen 401: number of a federal road (Bundesstraße), in `text`. */
  | 'route-number'
  /** Zeichen 237: cycle path / Radfahrstreifen. */
  | 'bike-path'
  /** Zeichen 274 / 278: start and end of a speed limit. */
  | 'speed-limit'
  | 'speed-limit-end'
  /** Zeichen 274.1 / 274.2: start and end of a speed zone (Tempo 30-Zone). */
  | 'speed-zone'
  | 'speed-zone-end'
  /** Zeichen 310 / 311: town sign front and back (start and end of the built-up area). */
  | 'town'
  | 'town-end'
  /** Zeichen 325.1 / 325.2: start and end of a play street (verkehrsberuhigter Bereich). */
  | 'play-street'
  | 'play-street-end'
  /** Zeichen 220: one-way street, in the direction of the arrow (the way the traffic it faces travels). */
  | 'one-way'
  /** Zeichen 267: no entry (at the exit end of a one-way street). */
  | 'no-entry'
  /** Zeichen 276 / 280: start and end of a no-overtaking stretch. */
  | 'no-overtaking'
  | 'no-overtaking-end'
  /** Zeichen 330.1 / 330.2: start and end of a motorway (Autobahn). */
  | 'motorway'
  | 'motorway-end'
  /** Zeichen 333: exit from the motorway (Ausfahrt), where the exit ramp leaves. */
  | 'exit'
  /**
   * Zeichen 531 (Einengungstafel): the lane on the driving side ends ahead (an acceleration lane);
   * `text` is the distance to its end.
   */
  | 'lane-end'
  /** Zeichen 215: roundabout (under Zeichen 205 at each entry). */
  | 'roundabout'
  /** Zeichen 270.1 / 270.2: start and end of an environmental zone (Umweltzone). */
  | 'environmental-zone'
  | 'environmental-zone-end'
  /** Zeichen 327: tunnel (at each portal): low beam inside, no turning round. */
  | 'tunnel';
export const SIGN_TYPES: readonly SignType[] = [
  'stop',
  'give-way',
  'priority-junction',
  'priority-road',
  'priority-road-end',
  'route-number',
  'bike-path',
  'speed-limit',
  'speed-limit-end',
  'speed-zone',
  'speed-zone-end',
  'town',
  'town-end',
  'play-street',
  'play-street-end',
  'one-way',
  'no-entry',
  'no-overtaking',
  'no-overtaking-end',
  'motorway',
  'motorway-end',
  'exit',
  'lane-end',
  'roundabout',
  'environmental-zone',
  'environmental-zone-end',
  'tunnel',
];
/** Sign types that show a speed number. */
export const SIGNS_WITH_LIMIT: readonly SignType[] = ['speed-limit', 'speed-limit-end', 'speed-zone', 'speed-zone-end'];

/**
 * Areas the rules read. Most are speed limits: where one applies. Outside every zone the region's rural
 * limit applies. Signs mark the edges for the player; the zone polygon is
 * what the rules read.
 */
export type ZoneType =
  /** Geschlossene Ortschaft: the region's built-up limit (between town signs). */
  | 'built-up'
  /** A signed limit (Zeichen 274), optionally for one direction only. */
  | 'speed-limit'
  /** A speed zone (Zeichen 274.1). */
  | 'speed-zone'
  /** A play street (Zeichen 325.1): walking pace. */
  | 'play-street'
  /** A no-overtaking stretch (Zeichen 276 to 280), optionally for one direction only. Not a speed limit. */
  | 'no-overtaking'
  /** A motorway (Zeichen 330.1 to 330.2): the region's motorway limit (none in Germany). */
  | 'motorway'
  /**
   * An environmental zone (Zeichen 270.1 to 270.2): only vehicles with the right emissions sticker may
   * drive in. Not a speed limit; the player's car has its sticker, so no rule reads it yet.
   */
  | 'environmental-zone'
  /** A tunnel (Zeichen 327 at its portals): low beam inside. Not a speed limit. */
  | 'tunnel';
export const ZONE_TYPES: readonly ZoneType[] = ['built-up', 'speed-limit', 'speed-zone', 'play-street', 'no-overtaking', 'motorway', 'environmental-zone', 'tunnel'];

export interface Zone {
  id: string;
  type: ZoneType;
  polygon: Vec2[];
  /** The zone's own limit, m/s (speed-limit and speed-zone), or null for the region default. */
  limit: number | null;
  /** For a one-way zone (speed-limit, no-overtaking): the travel direction it applies to, rad. Null: both ways. */
  direction: number | null;
}

/** A traffic sign. Which traffic it applies to follows from the way it faces. */
export interface Sign {
  id: string;
  type: SignType;
  position: Vec2;
  /** Direction the sign faces, rad: towards the traffic it applies to. */
  facing: number;
  /** Stop line belonging to the sign (needed for `stop`), or null. */
  stopLineId: string | null;
  /** The number on a speed sign, in the map's speed unit; null for other signs. */
  value: number | null;
  /** Text on the sign (a town name), or null. */
  text: string | null;
}

export type CrossingType = 'zebra' | 'signal' | 'junction';
export const CROSSING_TYPES: readonly CrossingType[] = ['zebra', 'signal', 'junction'];

/**
 * A pedestrian crossing: `zebra` (Zeichen 293), `signal` (crosswalk with a
 * pedestrian light), or `junction`: no markings, where people on the
 * footway cross a side road at a junction (turning traffic lets them cross,
 * StVO §9 Abs. 3). German zebras are never combined with traffic lights.
 */
export interface Crossing {
  id: string;
  type: CrossingType;
  /** Walking line across the road, kerb to kerb: exactly two points. */
  points: [Vec2, Vec2];
  /** Depth of the striped band along the road, m. */
  width: number;
  /** For a `junction` crossing: the junction it lies next to; otherwise null. */
  junctionId: string | null;
}

/** A pedestrian who will use a crossing during the drive. */
/**
 * A pedestrian. Someone who uses a crossing walks `walkIn` along the
 * pavement to its kerb end, waits there, crosses, then walks `walkOut`.
 * Someone with no crossing just walks `walkIn` along the pavement (a stroller).
 */
export interface PedestrianSpec {
  id: string;
  /** The crossing they use, or null for someone just walking along the pavement. */
  crossingId: string | null;
  /** The kerb end of the crossing they start from: 0 = points[0], 1 = points[1]. */
  startEnd: 0 | 1;
  /**
   * They appear once the car is this close, m: to the crossing (for a
   * junction crossing or a stroller, as the crow flies), or along the road
   * to the crossing (zebra, signal crossing).
   */
  triggerDistance: number;
  /** Path to the kerb end (ending there), or a stroller's whole walk. Empty: they appear at the kerb. */
  walkIn: Vec2[];
  /** Path on from the far kerb end after crossing (starting there). */
  walkOut: Vec2[];
}

/**
 * A vehicle that drives a fixed path of lanes (joined through junctions).
 * Vehicles are deterministic and obey the rules (CLAUDE.md: no chaotic traffic).
 */
/** Other traffic: cars, and bicycles ridden by cyclists. */
export type VehicleKind = 'car' | 'bike' | 'bus';
export const VEHICLE_KINDS: readonly VehicleKind[] = ['car', 'bike', 'bus'];

export interface VehicleSpec {
  id: string;
  kind: VehicleKind;
  /** It stands where it is for the whole drive (parked, or a bus at its stop). */
  parked: boolean;
  /** Hazard warning lights on (a bus at a stop: pass at walking pace, StVO §20 Abs. 4). */
  hazardLights: boolean;
  /** Lanes in driving order; consecutive lanes meet at a junction or end to start. */
  laneIds: string[];
  /** Where it starts: a point on the first lane. */
  start: Vec2;
  /** Desired speed, m/s; it never goes over the limit either. */
  speed: number;
  /** Appears at this sim time, s... */
  startSeconds: number;
  /** ...or, if set, once the player's car is this close to its start point, m. */
  triggerDistance: number | null;
  /** It appears already moving at its speed (part of the flow of traffic), not from a standstill. */
  atSpeed?: boolean;
  /**
   * It appears only once the player is at least this far past its start point, along its lane (a car
   * that comes up behind the player), m.
   */
  behindPlayer?: number;
}

export interface Spawn {
  position: Vec2;
  heading: number;
}

export type HazardType = 'ball' | 'runner' | 'door';
export const HAZARD_TYPES: readonly HazardType[] = ['ball', 'runner', 'door'];

/**
 * A scripted hazard: a lesson, not chaos (CLAUDE.md). It starts once the car
 * is within `triggerDistance` of its danger point.
 * - `ball`: a ball rolls into the road and a child runs after it, stopping in the lane.
 * - `runner`: a child runs into the road (from behind a bus at its stop).
 * - `door`: the door of a parked car opens into the lane.
 */
export interface HazardSpec {
  id: string;
  type: HazardType;
  triggerDistance: number;
  /** ball, runner: the child's path from the pavement to where they stop in the lane. */
  childPath: Vec2[];
  /** ball: how far the ball rolls on past the child's stop, m. */
  ballRoll: number;
  /** door: the parked vehicle, and the side of it whose door opens. */
  vehicleId: string | null;
  side: 'left' | 'right' | null;
}

/** A warning lamp on the dashboard (level 6, Technik). Red: stop as soon as it is safe. */
export type WarningLampKind = 'oil-pressure';
export const WARNING_LAMP_KINDS: readonly WarningLampKind[] = ['oil-pressure'];

/** A warning lamp that comes on during the drive, once the car is within `triggerDistance` of `position`. */
export interface WarningLampSpec {
  id: string;
  kind: WarningLampKind;
  position: Vec2;
  triggerDistance: number;
}

/**
 * An obstacle that suddenly blocks a lane (level 6, emergency stop): a tree
 * coming down across it. It appears once the car is within `triggerDistance`
 * of it; before that it isn't there.
 */
export interface ObstacleSpec {
  id: string;
  /** Centre of the obstacle and the direction of its long side, rad. */
  position: Vec2;
  heading: number;
  length: number;
  width: number;
  triggerDistance: number;
}

/**
 * A breakdown (level 7): the engine dies when the car is within
 * `triggerDistance` of `position` and can't be restarted.
 */
export interface BreakdownSpec {
  id: string;
  position: Vec2;
  triggerDistance: number;
}

/** Time of day: at dusk low beam is required (StVO §17 Abs. 1). */
export type Daylight = 'day' | 'dusk';
export const DAYLIGHTS: readonly Daylight[] = ['day', 'dusk'];

/** The route to drive: via waypoints, in order, to the finish. Missing finish means free driving. */
export interface RouteSpec {
  waypoints: Vec2[];
  finish: Vec2 | null;
  /**
   * Junctions the route planner keeps out of, also when recalculating after
   * a wrong turn (areas the level doesn't teach yet). A path still goes
   * through them when there is no other way.
   */
  avoidJunctions: string[];
}

/** Weather on a route (level 4): it limits how far the driver can see. */
export type WeatherKind = 'clear' | 'rain' | 'fog';
export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'rain', 'fog'];

export interface Weather {
  kind: WeatherKind;
  /** How far the driver can see, m (Infinity in clear weather). */
  visibility: number;
}

export const CLEAR_WEATHER: Readonly<Weather> = { kind: 'clear', visibility: Infinity };

/**
 * An eco-driving route (level 5): the engine starts switched off, eco rules
 * are judged and the fuel meter shows. `fuelTarget` (l/100 km): finishing at
 * or under it earns the economical-driving reward; null for none.
 */
export interface EcoSpec {
  fuelTarget: number | null;
}

export interface World {
  /** Map size, m. */
  width: number;
  height: number;
  lanes: Lane[];
  markings: Marking[];
  junctions: Junction[];
  roundabouts: Roundabout[];
  crossings: Crossing[];
  pedestrians: PedestrianSpec[];
  signals: Signal[];
  signs: Sign[];
  zones: Zone[];
  vehicles: VehicleSpec[];
  /** Scripted hazards (level 4): a ball and a child, a child behind a bus, an opening door. */
  hazards: HazardSpec[];
  /** Warning lamps that come on during the drive (level 6). */
  warningLamps: WarningLampSpec[];
  /** Obstacles that suddenly block a lane (level 6). */
  obstacles: ObstacleSpec[];
  /** Breakdowns: where the engine dies (level 7). */
  breakdowns: BreakdownSpec[];
  spawn: Spawn;
  route: RouteSpec;
  weather: Weather;
  daylight: Daylight;
  /** Eco-driving route settings, or null on other routes. */
  eco: EcoSpec | null;
}
