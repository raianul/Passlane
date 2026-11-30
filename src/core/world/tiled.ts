import type { Vec2 } from '../geometry';
import { dist } from '../geometry';
import {
  CROSSING_TYPES,
  JUNCTION_PRIORITIES,
  MARKING_TYPES,
  type Crossing,
  type CrossingType,
  type Junction,
  type JunctionPriority,
  type Lane,
  type Marking,
  type MarkingType,
  type PedestrianSpec,
  type Spawn,
  type World,
} from './world';

/**
 * Reads a Tiled JSON map (.tmj) into the core world model.
 *
 * Map conventions (see "Map model" in CLAUDE.md):
 * - Map property `pixelsPerMeter` (float) sets the scale of Tiled pixels.
 * - `lanes` layer: polylines, points in travel order. Properties: `roadId`
 *   (string), `width` (float, m), optional `index` (int, 1 = next to the
 *   center line, counting outwards; default 1). The object name is the lane ID.
 * - `markings` layer: polylines. The object type is the marking type
 *   (solid, dashed, double-solid, stop-line). Optional `width` (float, m).
 * - `junctions` layer: polygons. Property `priority`.
 * - `crossings` layer (optional): two-point polylines from kerb to kerb.
 *   The object type is the crossing type (zebra, signal). Optional `width`
 *   (float, m): depth of the striped band along the road.
 * - `pedestrians` layer (optional): points near a crossing's kerb end.
 *   Properties `crossing` (string, the crossing's name) and
 *   `triggerDistance` (float, m): the pedestrian appears at the kerb when
 *   the car comes this close to the crossing. They start from the kerb end
 *   nearest the point.
 * - `route` layer: a point object named `start` with property `headingDeg`
 *   (compass degrees: 0 = north, 90 = east); optional points `wp1`, `wp2`, ...
 *   (driven in number order) and `finish`. Place each point inside the lane
 *   it refers to, since that sets the driving direction.
 */

/** Painted line width when a marking doesn't set one, m. Visual only. */
/** Striped band depth when a crossing doesn't set one, m. TODO(rules): check the usual zebra depth (R-FGÜ). */
const DEFAULT_CROSSING_WIDTH = 4;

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
    return {
      id: obj.name,
      roadId: stringProp(obj.properties, 'roadId', where),
      points: polylineOf('lanes', obj, ppm),
      width,
      index: rawIndex,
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
    };
  });

  const junctions: Junction[] = objectLayer(layers, 'junctions', false).map((obj) => {
    const where = objectLabel('junctions', obj);
    if (!obj.polygon || obj.polygon.length < 3) fail(`${where} must be a polygon`);
    const priority = stringProp(obj.properties, 'priority', where);
    if (!JUNCTION_PRIORITIES.includes(priority as JunctionPriority)) {
      fail(`${where}: priority must be one of ${JUNCTION_PRIORITIES.join(', ')}`);
    }
    return {
      id: obj.name || `junction-${obj.id}`,
      polygon: toMeters(obj, obj.polygon, ppm),
      priority: priority as JunctionPriority,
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
    return { id: obj.name, type: type as CrossingType, points: [pts[0] as Vec2, pts[1] as Vec2], width };
  });

  const pedestrians: PedestrianSpec[] = objectLayer(layers, 'pedestrians', false).map((obj) => {
    const where = objectLabel('pedestrians', obj);
    if (!obj.point) fail(`${where} must be a point`);
    const crossingId = stringProp(obj.properties, 'crossing', where);
    const crossing = crossings.find((c) => c.id === crossingId);
    if (!crossing) fail(`${where}: no crossing named "${crossingId}"`);
    const triggerDistance = numberProp(obj.properties, 'triggerDistance', where);
    if (triggerDistance <= 0) fail(`${where}: triggerDistance must be positive`);
    const p = { x: obj.x / ppm, y: obj.y / ppm };
    const startEnd = dist(p, crossing.points[0]) <= dist(p, crossing.points[1]) ? 0 : 1;
    return { id: obj.name || `pedestrian-${obj.id}`, crossingId, startEnd, triggerDistance };
  });

  const routeObjects = objectLayer(layers, 'route', true);
  const start = routeObjects.find((o) => o.name === 'start' && o.point);
  if (!start) fail('route layer needs a point object named "start"');
  const headingDeg = numberProp(start.properties, 'headingDeg', 'route start');
  const spawn: Spawn = {
    position: { x: start.x / ppm, y: start.y / ppm },
    // Compass degrees (0 = north, clockwise) to radians from +x (y south).
    heading: ((headingDeg - 90) * Math.PI) / 180,
  };

  const toPoint = (o: TiledObject): Vec2 => ({ x: o.x / ppm, y: o.y / ppm });
  const waypoints = routeObjects
    .filter((o) => o.point && /^wp\d+$/.test(o.name ?? ''))
    .sort((a, b) => Number(a.name?.slice(2)) - Number(b.name?.slice(2)))
    .map(toPoint);
  const finishObj = routeObjects.find((o) => o.point && o.name === 'finish');
  const route = { waypoints, finish: finishObj ? toPoint(finishObj) : null };

  return { width: widthPx / ppm, height: heightPx / ppm, lanes, markings, junctions, crossings, pedestrians, spawn, route };
}
