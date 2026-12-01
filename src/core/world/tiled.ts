import type { Vec2 } from '../geometry';
import { dist } from '../geometry';
import { speedFromDisplay, type SpeedUnit } from '../units';
import {
  CROSSING_TYPES,
  JUNCTION_PRIORITIES,
  SIGN_TYPES,
  SIGNS_WITH_LIMIT,
  ZONE_TYPES,
  MARKING_TYPES,
  type Crossing,
  LANE_KINDS,
  type LaneKind,
  VEHICLE_KINDS,
  type VehicleKind,
  HAZARD_TYPES,
  type HazardSpec,
  type HazardType,
  type CrossingType,
  type Junction,
  type JunctionPriority,
  type Lane,
  type Marking,
  type MarkingType,
  type PedestrianSpec,
  WARNING_LAMP_KINDS,
  DAYLIGHTS,
  type Daylight,
  type ObstacleSpec,
  type BreakdownSpec,
  type WarningLampKind,
  type WarningLampSpec,
  type Roundabout,
  type Sign,
  type SignType,
  type Signal,
  type SignalPlan,
  type Spawn,
  type VehicleSpec,
  type Weather,
  type WeatherKind,
  type Zone,
  type ZoneType,
  type World,
  CLEAR_WEATHER,
  WEATHER_KINDS,
} from './world';

/**
 * Reads a Tiled JSON map (.tmj) into the core world model.
 *
 * Map conventions (see "Map model" in CLAUDE.md):
 * - Map property `pixelsPerMeter` (float) sets the scale of Tiled pixels.
 * - Optional map property `eco` (bool): an eco-driving route (engine starts
 *   off, eco rules, fuel meter), with optional `fuelTarget` (l/100 km).
 * - Optional map properties `weather` (clear, rain or fog) and `visibility`
 *   (float, m: how far the driver can see; required unless clear).
 * - `lanes` layer: polylines, points in travel order. Properties: `roadId`
 *   (string), `width` (float, m), optional `index` (int, 1 = next to the
 *   center line, counting outwards; default 1). The object name is the lane ID.
 * - `markings` layer: polylines. The object type is the marking type
 *   (solid, dashed, double-solid, stop-line). Optional `width` (float, m).
 * - `junctions` layer: polygons. Property `priority`. Junctions with
 *   priority `signals` take `greenSeconds` and optionally `amberSeconds`,
 *   `redAmberSeconds`, `allRedSeconds` (floats, s) for their signal plan.
 *   Optional `roundabout` (string): the roundabout this junction is an arm of.
 * - `roundabouts` layer (optional): points at each roundabout's centre,
 *   named by its ID, with `islandRadius` (float, m).
 * - `signals` layer (optional): points. Properties `junction` (name of a
 *   signals junction), `group` (phase group), `stopLine` (name of a
 *   stop-line marking) and `facingDeg` (compass direction the light faces,
 *   towards the traffic it controls).
 * - `signs` layer (optional): points. The object type is the sign type
 *   (see SIGN_TYPES). Property `facingDeg`; `stopLine` (required for stop
 *   signs); `value` (int, required for speed signs: the number shown);
 *   optional `text` (a town name).
 * - `zones` layer (optional): polygons whose type is the zone type
 *   (built-up, speed-limit, speed-zone, play-street, no-overtaking).
 *   speed-limit and speed-zone need `limit` (the number on the sign);
 *   speed-limit and no-overtaking may set `directionDeg` (compass travel
 *   direction it applies to). Limits are in
 *   the map property `speedUnit` (kmh or mph), required when any are set.
 * - `vehicles` layer (optional): points on a lane where a vehicle starts.
 *   Properties `lanes` (comma-separated lane names in driving order),
 *   `speed` (desired speed, in `speedUnit`), and either `startSeconds`
 *   (default 0) or `triggerDistance` (m: appears when the player is this
 *   close to the point).
 * - `crossings` layer (optional): two-point polylines from kerb to kerb.
 *   The object type is the crossing type (zebra, signal, junction).
 *   Optional `width` (float, m): depth of the band along the road. A
 *   junction crossing needs `junction` (the junction's name).
 * - `pedestrians` layer (optional): points near a crossing's kerb end.
 *   Properties `crossing` (string, the crossing's name) and
 *   `triggerDistance` (float, m): the pedestrian appears at the kerb when
 *   the car comes this close to the crossing. They start from the kerb end
 *   nearest the point.
 * - `warnings` layer (optional, level 6): points whose type is a warning
 *   lamp kind (oil-pressure), with `triggerDistance` (m): the lamp comes on
 *   when the car is this close to the point.
 * - `obstacles` layer (optional, level 6): points at an obstacle's centre
 *   with `headingDeg` (its long side), `length`, `width` (m) and
 *   `triggerDistance` (m: it appears when the car is this close).
 * - `breakdowns` layer (optional, level 7): points with `triggerDistance`
 *   (m): the engine dies when the car is this close.
 * - Optional map property `daylight` (day or dusk; default day).
 * - `route` layer: a point object named `start` with property `headingDeg`
 *   (compass degrees: 0 = north, 90 = east); optional points `wp1`, `wp2`, ...
 *   (driven in number order) and `finish`. Place each point inside the lane
 *   it refers to, since that sets the driving direction.
 */

/** Painted line width when a marking doesn't set one, m. Visual only. */
/** Striped band depth when a crossing doesn't set one, m. TODO(rules): check the usual zebra depth (R-FGÜ). */
const DEFAULT_CROSSING_WIDTH = 4;

// Signal plan defaults when a junction doesn't set them, s.
// TODO(rules): check against RiLSA (amber is usually 3 s at 50 km/h, red-amber 1 s).
const DEFAULT_AMBER_SECONDS = 3;
const DEFAULT_RED_AMBER_SECONDS = 1;
const DEFAULT_ALL_RED_SECONDS = 2;

/** Compass degrees (0 = north, clockwise) to radians from +x with y pointing south. */
const compassToHeading = (deg: number): number => ((deg - 90) * Math.PI) / 180;

const DEFAULT_MARKING_WIDTH: Record<MarkingType, number> = {
  solid: 0.12,
  dashed: 0.12,
  'double-solid': 0.12,
  'stop-line': 0.5,
};

interface TiledProperty {
  name: string;
  type?: string;
  value: unknown;
}

interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  point?: boolean;
  polyline?: { x: number; y: number }[];
  polygon?: { x: number; y: number }[];
  properties?: TiledProperty[];
}

interface TiledLayer {
  name: string;
  type: string;
  objects?: TiledObject[];
}

export class MapError extends Error {}

function fail(message: string): never {
  throw new MapError(`Map: ${message}`);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function prop(props: TiledProperty[] | undefined, name: string): unknown {
  return props?.find((p) => p.name === name)?.value;
}

function numberProp(props: TiledProperty[] | undefined, name: string, where: string): number {
  const v = prop(props, name);
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${where}: property "${name}" must be a number`);
  return v;
}

function stringProp(props: TiledProperty[] | undefined, name: string, where: string): string {
  const v = prop(props, name);
  if (typeof v !== 'string' || v === '') fail(`${where}: property "${name}" must be a non-empty string`);
  return v;
}

function objectLayer(layers: TiledLayer[], name: string, required: boolean): TiledObject[] {
  const layer = layers.find((l) => l.name === name);
  if (!layer) {
    if (required) fail(`missing object layer "${name}"`);
    return [];
  }
  if (layer.type !== 'objectgroup') fail(`layer "${name}" must be an object layer`);
  return layer.objects ?? [];
}

function objectLabel(layer: string, obj: TiledObject): string {
  return `${layer} object ${obj.name ? `"${obj.name}"` : `#${obj.id}`}`;
}

/** Converts relative Tiled points to absolute world meters. */
function toMeters(obj: TiledObject, pts: { x: number; y: number }[], ppm: number): Vec2[] {
  return pts.map((p) => ({ x: (obj.x + p.x) / ppm, y: (obj.y + p.y) / ppm }));
}

function polylineOf(layer: string, obj: TiledObject, ppm: number): Vec2[] {
  if (!obj.polyline || obj.polyline.length < 2) fail(`${objectLabel(layer, obj)} must be a polyline with 2+ points`);
  return toMeters(obj, obj.polyline, ppm);
}

export function parseTiledMap(raw: unknown): World {
  if (!isObject(raw) || !Array.isArray(raw.layers)) fail('not a Tiled JSON map');
  if (raw.orientation !== 'orthogonal') fail('only orthogonal maps are supported');
  const layers = raw.layers as TiledLayer[];
  const mapProps = raw.properties as TiledProperty[] | undefined;

  const ppm = numberProp(mapProps, 'pixelsPerMeter', 'map');
  if (ppm <= 0) fail('map: "pixelsPerMeter" must be positive');
  const widthPx = Number(raw.width) * Number(raw.tilewidth);
  const heightPx = Number(raw.height) * Number(raw.tileheight);
  if (!(widthPx > 0) || !(heightPx > 0)) fail('map size must be positive');

  const lanes: Lane[] = objectLayer(layers, 'lanes', true).map((obj) => {
    const where = objectLabel('lanes', obj);
    if (!obj.name) fail(`${where}: lanes need a name (the lane ID)`);
    const width = numberProp(obj.properties, 'width', where);
    if (width <= 0) fail(`${where}: width must be positive`);
    const rawIndex = prop(obj.properties, 'index') ?? 1;
    if (typeof rawIndex !== 'number' || !Number.isInteger(rawIndex) || rawIndex < 1) {
      fail(`${where}: index must be a whole number from 1`);
    }
    const kind = prop(obj.properties, 'kind') ?? 'car';
    if (!LANE_KINDS.includes(kind as LaneKind)) fail(`${where}: kind must be one of ${LANE_KINDS.join(', ')}`);
    return {
      id: obj.name,
      roadId: stringProp(obj.properties, 'roadId', where),
      kind: kind as LaneKind,
      points: polylineOf('lanes', obj, ppm),
      width,
      index: rawIndex,
      motorway: prop(obj.properties, 'motorway') === true,
    };
  });

  const markings: Marking[] = objectLayer(layers, 'markings', true).map((obj) => {
    const where = objectLabel('markings', obj);
    const type = obj.type ?? obj.class;
    if (!MARKING_TYPES.includes(type as MarkingType)) {
      fail(`${where}: type must be one of ${MARKING_TYPES.join(', ')} (got "${String(type)}")`);
    }
    const markingType = type as MarkingType;
    const width = prop(obj.properties, 'width');
    return {
      id: obj.name || `marking-${obj.id}`,
      type: markingType,
      points: polylineOf('markings', obj, ppm),
      width: typeof width === 'number' ? width : DEFAULT_MARKING_WIDTH[markingType],
      bikeEdge: prop(obj.properties, 'bikeEdge') === true,
    };
  });

  const junctions: Junction[] = objectLayer(layers, 'junctions', false).map((obj) => {
    const where = objectLabel('junctions', obj);
    if (!obj.polygon || obj.polygon.length < 3) fail(`${where} must be a polygon`);
    const priority = stringProp(obj.properties, 'priority', where);
    if (!JUNCTION_PRIORITIES.includes(priority as JunctionPriority)) {
      fail(`${where}: priority must be one of ${JUNCTION_PRIORITIES.join(', ')}`);
    }
    let signalPlan: SignalPlan | null = null;
    if (priority === 'signals') {
      const seconds = (name: string, fallback?: number): number => {
        const v = prop(obj.properties, name) ?? fallback;
        if (typeof v !== 'number' || !(v >= 0)) fail(`${where}: property "${name}" must be a number of seconds`);
        return v;
      };
      signalPlan = {
        greenSeconds: seconds('greenSeconds'),
        amberSeconds: seconds('amberSeconds', DEFAULT_AMBER_SECONDS),
        redAmberSeconds: seconds('redAmberSeconds', DEFAULT_RED_AMBER_SECONDS),
        allRedSeconds: seconds('allRedSeconds', DEFAULT_ALL_RED_SECONDS),
      };
    }
    const roundaboutId = prop(obj.properties, 'roundabout');
    if (roundaboutId !== undefined && typeof roundaboutId !== 'string') fail(`${where}: "roundabout" must be a roundabout's name`);
    return {
      id: obj.name || `junction-${obj.id}`,
      polygon: toMeters(obj, obj.polygon, ppm),
      priority: priority as JunctionPriority,
      signalPlan,
      roundaboutId: roundaboutId ?? null,
    };
  });

  const roundabouts: Roundabout[] = objectLayer(layers, 'roundabouts', false).map((obj) => {
    const where = objectLabel('roundabouts', obj);
    if (!obj.point || !obj.name) fail(`${where} must be a named point (the centre)`);
    const islandRadius = numberProp(obj.properties, 'islandRadius', where);
    if (!(islandRadius > 0)) fail(`${where}: "islandRadius" must be positive`);
    return { id: obj.name, center: { x: obj.x / ppm, y: obj.y / ppm }, islandRadius };
  });
  for (const j of junctions) {
    if (j.roundaboutId !== null && !roundabouts.some((r) => r.id === j.roundaboutId)) fail(`junction "${j.id}": no roundabout named "${j.roundaboutId}"`);
  }

  const stopLine = (name: unknown, where: string): string => {
    if (typeof name !== 'string' || name === '') fail(`${where}: property "stopLine" must name a stop-line marking`);
    const m = markings.find((mk) => mk.id === name);
    if (!m || m.type !== 'stop-line') fail(`${where}: no stop-line marking named "${name}"`);
    return name;
  };

  const signals: Signal[] = objectLayer(layers, 'signals', false).map((obj) => {
    const where = objectLabel('signals', obj);
    if (!obj.point) fail(`${where} must be a point`);
    if (!obj.name) fail(`${where}: signals need a name`);
    const junctionId = stringProp(obj.properties, 'junction', where);
    if (!junctions.find((j) => j.id === junctionId)?.signalPlan) fail(`${where}: "${junctionId}" is not a signals junction`);
    return {
      id: obj.name,
      position: { x: obj.x / ppm, y: obj.y / ppm },
      facing: compassToHeading(numberProp(obj.properties, 'facingDeg', where)),
      junctionId,
      group: stringProp(obj.properties, 'group', where),
      stopLineId: stopLine(prop(obj.properties, 'stopLine'), where),
    };
  });

  const rawUnit = prop(mapProps, 'speedUnit');
  if (rawUnit !== undefined && rawUnit !== 'kmh' && rawUnit !== 'mph') fail('map: "speedUnit" must be "kmh" or "mph"');
  const speedUnit = rawUnit as SpeedUnit | undefined;
  const speedValue = (props: TiledProperty[] | undefined, where: string, name: string): number => {
    const v = numberProp(props, name, where);
    if (!(v > 0)) fail(`${where}: "${name}" must be positive`);
    return v;
  };

  const signs: Sign[] = objectLayer(layers, 'signs', false).map((obj) => {
    const where = objectLabel('signs', obj);
    if (!obj.point) fail(`${where} must be a point`);
    const type = obj.type ?? obj.class;
    if (!SIGN_TYPES.includes(type as SignType)) fail(`${where}: type must be one of ${SIGN_TYPES.join(', ')} (got "${String(type)}")`);
    const rawStopLine = prop(obj.properties, 'stopLine');
    if (type === 'stop' && rawStopLine === undefined) fail(`${where}: a stop sign needs a "stopLine"`);
    const text = prop(obj.properties, 'text');
    return {
      id: obj.name || `sign-${obj.id}`,
      type: type as SignType,
      position: { x: obj.x / ppm, y: obj.y / ppm },
      facing: compassToHeading(numberProp(obj.properties, 'facingDeg', where)),
      stopLineId: rawStopLine === undefined ? null : stopLine(rawStopLine, where),
      value: SIGNS_WITH_LIMIT.includes(type as SignType) ? speedValue(obj.properties, where, 'value') : null,
      text: typeof text === 'string' && text !== '' ? text : null,
    };
  });

  const zones: Zone[] = objectLayer(layers, 'zones', false).map((obj) => {
    const where = objectLabel('zones', obj);
    if (!obj.polygon || obj.polygon.length < 3) fail(`${where} must be a polygon`);
    const type = obj.type ?? obj.class;
    if (!ZONE_TYPES.includes(type as ZoneType)) fail(`${where}: type must be one of ${ZONE_TYPES.join(', ')} (got "${String(type)}")`);
    let limit: number | null = null;
    if (type === 'speed-limit' || type === 'speed-zone') {
      if (!speedUnit) fail(`map: zones with a limit need the map property "speedUnit"`);
      limit = speedFromDisplay(speedValue(obj.properties, where, 'limit'), speedUnit);
    }
    const dir = prop(obj.properties, 'directionDeg');
    if (dir !== undefined && (typeof dir !== 'number' || (type !== 'speed-limit' && type !== 'no-overtaking'))) {
      fail(`${where}: "directionDeg" must be a number, and only speed-limit and no-overtaking zones take it`);
    }
    return {
      id: obj.name || `zone-${obj.id}`,
      type: type as ZoneType,
      polygon: toMeters(obj, obj.polygon, ppm),
      limit,
      direction: typeof dir === 'number' ? compassToHeading(dir) : null,
    };
  });

  const crossings: Crossing[] = objectLayer(layers, 'crossings', false).map((obj) => {
    const where = objectLabel('crossings', obj);
    if (!obj.name) fail(`${where}: crossings need a name`);
    const type = obj.type ?? obj.class;
    if (!CROSSING_TYPES.includes(type as CrossingType)) {
      fail(`${where}: type must be one of ${CROSSING_TYPES.join(', ')} (got "${String(type)}")`);
    }
    const pts = polylineOf('crossings', obj, ppm);
    if (pts.length !== 2) fail(`${where}: must be a straight line with exactly 2 points, kerb to kerb`);
    const width = prop(obj.properties, 'width') ?? DEFAULT_CROSSING_WIDTH;
    if (typeof width !== 'number' || !(width > 0)) fail(`${where}: width must be a positive number`);
    let junctionId: string | null = null;
    if (type === 'junction') {
      junctionId = stringProp(obj.properties, 'junction', where);
      if (!junctions.some((j) => j.id === junctionId)) fail(`${where}: no junction named "${junctionId}"`);
    }
    return { id: obj.name, type: type as CrossingType, points: [pts[0] as Vec2, pts[1] as Vec2], width, junctionId };
  });

  const pedestrians: PedestrianSpec[] = objectLayer(layers, 'pedestrians', false).map((obj) => {
    const where = objectLabel('pedestrians', obj);
    const id = obj.name || `pedestrian-${obj.id}`;
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (triggerDistance <= 0) fail(`${where}: triggerDistance must be positive`);
    // A point (they appear at the kerb) or a polyline: the walk to the crossing, or a stroller's whole walk.
    const walk = obj.point ? [] : polylineOf('pedestrians', obj, ppm);
    const crossingRaw = prop(obj.properties, 'crossing');
    if (crossingRaw === undefined) {
      if (walk.length < 2) fail(`${where}: a pedestrian without a crossing needs a polyline to walk`);
      return { id, crossingId: null, startEnd: 0, triggerDistance, walkIn: walk, walkOut: [] };
    }
    if (typeof crossingRaw !== 'string') fail(`${where}: "crossing" must be a string`);
    const crossing = crossings.find((c) => c.id === crossingRaw);
    if (!crossing) fail(`${where}: no crossing named "${crossingRaw}"`);
    const p = walk.length > 0 ? (walk[walk.length - 1] as Vec2) : { x: obj.x / ppm, y: obj.y / ppm };
    const startEnd = dist(p, crossing.points[0]) <= dist(p, crossing.points[1]) ? 0 : 1;
    const start = crossing.points[startEnd];
    const end = crossing.points[startEnd === 0 ? 1 : 0];
    // The walk ends at the kerb end; after crossing they go on straight for `walkOut` m.
    const walkIn = walk.length > 0 ? [...walk.slice(0, -1), start] : [];
    const out = prop(obj.properties, 'walkOut') ?? 0;
    if (typeof out !== 'number' || out < 0) fail(`${where}: walkOut must be a number >= 0`);
    const len = dist(start, end);
    const walkOut = out > 0 ? [end, { x: end.x + ((end.x - start.x) / len) * out, y: end.y + ((end.y - start.y) / len) * out }] : [];
    return { id, crossingId: crossing.id, startEnd, triggerDistance, walkIn, walkOut };
  });

  const vehicles: VehicleSpec[] = objectLayer(layers, 'vehicles', false).map((obj) => {
    const where = objectLabel('vehicles', obj);
    if (!obj.point) fail(`${where} must be a point`);
    const laneIds = stringProp(obj.properties, 'lanes', where)
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id !== '');
    for (const id of laneIds) if (!lanes.some((l) => l.id === id)) fail(`${where}: no lane named "${id}"`);
    if (laneIds.length === 0) fail(`${where}: "lanes" must name at least one lane`);
    if (!speedUnit) fail('map: vehicles need the map property "speedUnit"');
    const trigger = prop(obj.properties, 'triggerDistance');
    if (trigger !== undefined && (typeof trigger !== 'number' || !(trigger > 0))) fail(`${where}: triggerDistance must be positive`);
    const startSeconds = prop(obj.properties, 'startSeconds') ?? 0;
    if (typeof startSeconds !== 'number' || startSeconds < 0) fail(`${where}: startSeconds must be a number >= 0`);
    const kind = prop(obj.properties, 'kind') ?? 'car';
    if (!VEHICLE_KINDS.includes(kind as VehicleKind)) fail(`${where}: kind must be one of ${VEHICLE_KINDS.join(', ')}`);
    const parked = prop(obj.properties, 'parked') === true;
    return {
      id: obj.name || `vehicle-${obj.id}`,
      kind: kind as VehicleKind,
      parked,
      hazardLights: prop(obj.properties, 'hazardLights') === true,
      laneIds,
      start: { x: obj.x / ppm, y: obj.y / ppm },
      speed: parked ? 0 : speedFromDisplay(speedValue(obj.properties, where, 'speed'), speedUnit),
      startSeconds,
      triggerDistance: typeof trigger === 'number' ? trigger : null,
    };
  });

  const warningLamps: WarningLampSpec[] = objectLayer(layers, 'warnings', false).map((obj) => {
    const where = objectLabel('warnings', obj);
    const kind = obj.type ?? obj.class;
    if (!obj.point) fail(`${where} must be a point`);
    if (!WARNING_LAMP_KINDS.includes(kind as WarningLampKind)) fail(`${where}: type must be one of ${WARNING_LAMP_KINDS.join(', ')}`);
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (!(triggerDistance > 0)) fail(`${where}: triggerDistance must be positive`);
    return { id: obj.name || `warning-${obj.id}`, kind: kind as WarningLampKind, position: { x: obj.x / ppm, y: obj.y / ppm }, triggerDistance };
  });

  const breakdowns: BreakdownSpec[] = objectLayer(layers, 'breakdowns', false).map((obj) => {
    const where = objectLabel('breakdowns', obj);
    if (!obj.point) fail(`${where} must be a point`);
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (!(triggerDistance > 0)) fail(`${where}: triggerDistance must be positive`);
    return { id: obj.name || `breakdown-${obj.id}`, position: { x: obj.x / ppm, y: obj.y / ppm }, triggerDistance };
  });

  const obstacles: ObstacleSpec[] = objectLayer(layers, 'obstacles', false).map((obj) => {
    const where = objectLabel('obstacles', obj);
    if (!obj.point) fail(`${where} must be a point (its centre)`);
    const length = numberProp(obj.properties, 'length', where);
    const width = numberProp(obj.properties, 'width', where);
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (!(length > 0) || !(width > 0) || !(triggerDistance > 0)) fail(`${where}: length, width and triggerDistance must be positive`);
    return {
      id: obj.name || `obstacle-${obj.id}`,
      position: { x: obj.x / ppm, y: obj.y / ppm },
      heading: compassToHeading(numberProp(obj.properties, 'headingDeg', where)),
      length,
      width,
      triggerDistance,
    };
  });

  const hazards: HazardSpec[] = objectLayer(layers, 'hazards', false).map((obj) => {
    const where = objectLabel('hazards', obj);
    const type = obj.type ?? obj.class;
    if (!HAZARD_TYPES.includes(type as HazardType)) fail(`${where}: type must be one of ${HAZARD_TYPES.join(', ')} (got "${String(type)}")`);
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (!(triggerDistance > 0)) fail(`${where}: triggerDistance must be positive`);
    const base = { id: obj.name || `hazard-${obj.id}`, type: type as HazardType, triggerDistance, childPath: [] as Vec2[], ballRoll: 0, vehicleId: null, side: null };
    if (type === 'door') {
      const vehicleId = stringProp(obj.properties, 'vehicle', where);
      const v = vehicles.find((x) => x.id === vehicleId);
      if (!v || !v.parked) fail(`${where}: "${vehicleId}" is not a parked vehicle`);
      const side = stringProp(obj.properties, 'side', where);
      if (side !== 'left' && side !== 'right') fail(`${where}: side must be left or right`);
      return { ...base, vehicleId, side };
    }
    const childPath = polylineOf('hazards', obj, ppm);
    if (childPath.length < 2) fail(`${where}: needs a polyline: the child's path into the lane`);
    const roll = prop(obj.properties, 'ballRoll') ?? 0;
    if (typeof roll !== 'number' || roll < 0) fail(`${where}: ballRoll must be a number >= 0`);
    return { ...base, childPath, ballRoll: type === 'ball' ? roll : 0 };
  });

  const routeObjects = objectLayer(layers, 'route', true);
  const start = routeObjects.find((o) => o.name === 'start' && o.point);
  if (!start) fail('route layer needs a point object named "start"');
  const headingDeg = numberProp(start.properties, 'headingDeg', 'route start');
  const spawn: Spawn = {
    position: { x: start.x / ppm, y: start.y / ppm },
    heading: compassToHeading(headingDeg),
  };

  const toPoint = (o: TiledObject): Vec2 => ({ x: o.x / ppm, y: o.y / ppm });
  const waypoints = routeObjects
    .filter((o) => o.point && /^wp\d+$/.test(o.name ?? ''))
    .sort((a, b) => Number(a.name?.slice(2)) - Number(b.name?.slice(2)))
    .map(toPoint);
  const finishObj = routeObjects.find((o) => o.point && o.name === 'finish');
  const avoidRaw = prop(start.properties, 'avoid');
  if (avoidRaw !== undefined && typeof avoidRaw !== 'string') fail('route start: "avoid" must be a comma-separated list of junction names');
  const avoidJunctions = (avoidRaw ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
  for (const id of avoidJunctions) if (!junctions.some((j) => j.id === id)) fail(`route start: "avoid" names no junction "${id}"`);
  const route = { waypoints, finish: finishObj ? toPoint(finishObj) : null, avoidJunctions };

  const rawWeather = prop(mapProps, 'weather') ?? 'clear';
  if (!WEATHER_KINDS.includes(rawWeather as WeatherKind)) fail(`map: "weather" must be one of ${WEATHER_KINDS.join(', ')}`);
  const weather: Weather =
    rawWeather === 'clear' ? CLEAR_WEATHER : { kind: rawWeather as WeatherKind, visibility: numberProp(mapProps, 'visibility', 'map') };
  if (!(weather.visibility > 0)) fail('map: "visibility" must be positive');

  const daylightRaw = prop(mapProps, 'daylight') ?? 'day';
  if (!DAYLIGHTS.includes(daylightRaw as Daylight)) fail(`map: "daylight" must be one of ${DAYLIGHTS.join(', ')}`);
  const daylight = daylightRaw as Daylight;
  const ecoRaw = prop(mapProps, 'eco') ?? false;
  if (typeof ecoRaw !== 'boolean') fail('map: "eco" must be true or false');
  const fuelTarget = prop(mapProps, 'fuelTarget');
  if (fuelTarget !== undefined && (typeof fuelTarget !== 'number' || !(fuelTarget > 0))) fail('map: "fuelTarget" must be a positive number (l/100 km)');
  if (fuelTarget !== undefined && !ecoRaw) fail('map: "fuelTarget" needs "eco": true');
  const eco = ecoRaw ? { fuelTarget: fuelTarget ?? null } : null;

  return {
    width: widthPx / ppm,
    height: heightPx / ppm,
    lanes,
    markings,
    junctions,
    roundabouts,
    crossings,
    pedestrians,
    signals,
    signs,
    zones,
    vehicles,
    hazards,
    warningLamps,
    obstacles,
    breakdowns,
    spawn,
    route,
    weather,
    daylight,
    eco,
  };
}
