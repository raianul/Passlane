import { dist, pointAtDistance, pointInPolygon, polylineLength, segmentIntersection, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import { classifyTurn, type Turn } from './graph';
import type { Junction, Lane } from './world';

/**
 * A vehicle's path: its lanes joined by smooth curves through junctions,
 * resampled every STEP meters so "distance along the path" is an index.
 */

/** Sample spacing, m. */
export const PATH_STEP = 0.5;
/** A lane end and the next lane start this close count as joined without a junction, m. */
const JOIN_TOLERANCE = 1;
/** How far past a lane end we look for its junction, m. */
const JUNCTION_REACH = 1;

export interface PathSpan {
  /** Lane ID, or null for a curve through a junction. */
  laneId: string | null;
  /** Junction of a connecting curve. */
  junctionId: string | null;
  /** Start and end along the path, m. */
  s0: number;
  s1: number;
  /** For a junction curve: which way it turns. */
  turn: Turn | null;
}

export interface VehiclePath {
  points: Vec2[];
  /** Heading of the path at each sample, rad. */
  headings: number[];
  length: number;
  spans: PathSpan[];
}

function headingAtEnd(pts: readonly Vec2[]): number {
  const a = pts[pts.length - 2] as Vec2;
  const b = pts[pts.length - 1] as Vec2;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function headingAtStart(pts: readonly Vec2[]): number {
  const a = pts[0] as Vec2;
  const b = pts[1] as Vec2;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function junctionAtEnd(junctions: readonly Junction[], p: Vec2, heading: number): Junction | undefined {
  const probe = { x: p.x + Math.cos(heading) * JUNCTION_REACH, y: p.y + Math.sin(heading) * JUNCTION_REACH };
  return junctions.find((j) => pointInPolygon(probe, j.polygon));
}

/** A cubic curve leaving `p0` along `h0` and arriving at `p3` along `h3`. */
function junctionCurve(p0: Vec2, h0: number, p3: Vec2, h3: number): Vec2[] {
  const k = dist(p0, p3) * 0.4;
  const c1 = { x: p0.x + Math.cos(h0) * k, y: p0.y + Math.sin(h0) * k };
  const c2 = { x: p3.x - Math.cos(h3) * k, y: p3.y - Math.sin(h3) * k };
  const n = 16;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y,
    };
  });
}

/** Builds a path from lanes in driving order. Throws if two consecutive lanes don't meet. */
export function buildVehiclePath(lanes: readonly Lane[], junctions: readonly Junction[], label: string): VehiclePath {
  const pieces: { pts: Vec2[]; laneId: string | null; junctionId: string | null; turn: Turn | null }[] = [];
  lanes.forEach((lane, i) => {
    const prev = lanes[i - 1];
    if (prev) {
      const end = prev.points[prev.points.length - 1] as Vec2;
      const start = lane.points[0] as Vec2;
      const hEnd = headingAtEnd(prev.points);
      const hStart = headingAtStart(lane.points);
      if (dist(end, start) > JOIN_TOLERANCE) {
        const j = junctionAtEnd(junctions, end, hEnd);
        // Both lanes must touch the SAME junction.
        if (!j || junctionAtEnd(junctions, start, hStart + Math.PI)?.id !== j.id) {
          throw new Error(`${label}: lanes "${prev.id}" and "${lane.id}" don't meet at a junction`);
        }
        pieces.push({ pts: junctionCurve(end, hEnd, start, hStart), laneId: null, junctionId: j.id, turn: classifyTurn(hEnd, hStart) });
      }
    }
    pieces.push({ pts: lane.points, laneId: lane.id, junctionId: null, turn: null });
  });

  // Resample every PATH_STEP meters.
  const points: Vec2[] = [];
  const spans: PathSpan[] = [];
  let s0 = 0;
  for (const piece of pieces) {
    const len = polylineLength(piece.pts);
    spans.push({ laneId: piece.laneId, junctionId: piece.junctionId, s0, s1: s0 + len, turn: piece.turn });
    s0 += len;
  }
  const all: Vec2[] = [];
  for (const piece of pieces) all.push(...(all.length ? piece.pts.slice(1) : piece.pts));
  const length = polylineLength(all);
  for (let s = 0; s <= length; s += PATH_STEP) points.push(pointAtDistance(all, s));
  // Central differences (one-sided at the ends).
  const headings = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)] as Vec2;
    const b = points[Math.min(points.length - 1, i + 1)] as Vec2;
    return Math.atan2(b.y - a.y, b.x - a.x);
  });
  return { points, headings, length, spans };
}

/** Position and heading at distance s (clamped to the path). */
export function poseAt(path: VehiclePath, s: number): { x: number; y: number; heading: number } {
  const f = Math.min(Math.max(s / PATH_STEP, 0), path.points.length - 1);
  const i = Math.floor(f);
  const t = f - i;
  const a = path.points[i] as Vec2;
  const b = path.points[Math.min(i + 1, path.points.length - 1)] as Vec2;
  const ha = path.headings[i] as number;
  const hb = path.headings[Math.min(i + 1, path.points.length - 1)] as number;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading: ha + angleDiff(ha, hb) * t };
}

/**
 * Where `p` lies along the path between `sFrom` and `sTo`: distance along it
 * and the sideways offset. Null if it isn't near that stretch.
 */
export function projectOnPath(path: VehiclePath, p: Vec2, sFrom: number, sTo: number): { s: number; lateral: number } | null {
  const i0 = Math.max(0, Math.floor(sFrom / PATH_STEP));
  const i1 = Math.min(path.points.length - 1, Math.ceil(sTo / PATH_STEP));
  let best: { s: number; lateral: number } | null = null;
  for (let i = i0; i <= i1; i++) {
    const q = path.points[i] as Vec2;
    const d = dist(p, q);
    if (!best || d < best.lateral) best = { s: i * PATH_STEP, lateral: d };
  }
  return best;
}

/** Distance along the path where it first crosses `line` heading within 60° of `travelHeading`, or null. */
export function crossingDistance(path: VehiclePath, line: readonly Vec2[], travelHeading: number): number | null {
  const a = line[0] as Vec2;
  const b = line[line.length - 1] as Vec2;
  for (let i = 0; i + 1 < path.points.length; i++) {
    const p = path.points[i] as Vec2;
    const q = path.points[i + 1] as Vec2;
    if (Math.abs(angleDiff(path.headings[i] as number, travelHeading)) > Math.PI / 3) continue;
    const hit = segmentIntersection(p, q, a, b);
    if (hit) return i * PATH_STEP + dist(p, hit);
  }
  return null;
}

/** Distance along the path where it first enters `polygon`, or null. */
export function entryDistance(path: VehiclePath, polygon: readonly Vec2[]): number | null {
  const i = path.points.findIndex((p) => pointInPolygon(p, polygon));
  return i < 0 ? null : i * PATH_STEP;
}
