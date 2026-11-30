/** 2D geometry helpers in world meters (x east, y south). Pure functions. */

export interface Vec2 {
  x: number;
  y: number;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Heading of the direction from a to b (radians from +x, clockwise on screen). */
export function headingOf(a: Vec2, b: Vec2): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export interface SegmentProjection {
  /** Closest point on the segment. */
  point: Vec2;
  /** 0 at a, 1 at b. */
  t: number;
  distance: number;
}

export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2): SegmentProjection {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  const raw = lenSq === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const t = Math.min(1, Math.max(0, raw));
  const point = { x: a.x + dx * t, y: a.y + dy * t };
  return { point, t, distance: dist(p, point) };
}

export interface PolylineProjection extends SegmentProjection {
  /** Index of the segment (points[i] to points[i + 1]). */
  segment: number;
  /** Heading of that segment. */
  heading: number;
}

/** Closest point on a polyline. Returns null for fewer than 2 points. */
export function projectOnPolyline(p: Vec2, points: readonly Vec2[]): PolylineProjection | null {
  let best: PolylineProjection | null = null;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Vec2;
    const b = points[i + 1] as Vec2;
    const proj = projectOnSegment(p, a, b);
    if (!best || proj.distance < best.distance) {
      best = { ...proj, segment: i, heading: headingOf(a, b) };
    }
  }
  return best;
}

/** Intersection point of segments p1-p2 and q1-q2, or null if they don't cross. */
export function segmentIntersection(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): Vec2 | null {
  const rx = p2.x - p1.x;
  const ry = p2.y - p1.y;
  const sx = q2.x - q1.x;
  const sy = q2.y - q1.y;
  const denom = rx * sy - ry * sx;
  if (denom === 0) return null; // parallel or collinear: treated as no crossing
  const qpx = q1.x - p1.x;
  const qpy = q1.y - p1.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + rx * t, y: p1.y + ry * t };
}

/** Even-odd point-in-polygon test. The polygon is implicitly closed. */
export function pointInPolygon(p: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i] as Vec2;
    const b = polygon[j] as Vec2;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function polylineLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 0; i + 1 < points.length; i++) total += dist(points[i] as Vec2, points[i + 1] as Vec2);
  return total;
}

/** Distance from the polyline start to a projected point, measured along the polyline. */
export function distanceAlong(points: readonly Vec2[], proj: PolylineProjection): number {
  let s = 0;
  for (let i = 0; i < proj.segment; i++) s += dist(points[i] as Vec2, points[i + 1] as Vec2);
  return s + dist(points[proj.segment] as Vec2, points[proj.segment + 1] as Vec2) * proj.t;
}

/** The point `s` meters along a polyline, clamped to its ends. */
export function pointAtDistance(points: readonly Vec2[], s: number): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  let remaining = Math.max(0, s);
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Vec2;
    const b = points[i + 1] as Vec2;
    const len = dist(a, b);
    if (remaining <= len && len > 0) {
      const t = remaining / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= len;
  }
  return { ...(points[points.length - 1] as Vec2) };
}

/**
 * Direction of a polyline around a projected point, averaged over `window`
 * meters. On a curve drawn as short straight pieces this changes smoothly
 * instead of jumping at every corner.
 */
export function smoothHeadingAt(points: readonly Vec2[], proj: PolylineProjection, window: number): number {
  const s = distanceAlong(points, proj);
  const total = polylineLength(points);
  const half = Math.min(window / 2, total / 2);
  const from = Math.min(Math.max(0, s - half), total - 2 * half);
  return headingOf(pointAtDistance(points, from), pointAtDistance(points, from + 2 * half));
}

/**
 * Offsets a polyline sideways by `d` meters. Positive d goes to the RIGHT of
 * the travel direction (as seen from above, with y pointing south).
 * Corners use a miter join, limited so sharp corners don't spike.
 */
export function offsetPolyline(points: readonly Vec2[], d: number): Vec2[] {
  const n = points.length;
  if (n < 2) return points.map((p) => ({ ...p }));
  const normals: Vec2[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const h = headingOf(points[i] as Vec2, points[i + 1] as Vec2);
    normals.push({ x: -Math.sin(h), y: Math.cos(h) });
  }
  return points.map((p, i) => {
    const prev = normals[Math.max(0, i - 1)] as Vec2;
    const next = normals[Math.min(normals.length - 1, i)] as Vec2;
    let mx = prev.x + next.x;
    let my = prev.y + next.y;
    const len = Math.hypot(mx, my);
    if (len < 1e-9) {
      mx = next.x;
      my = next.y;
    } else {
      mx /= len;
      my /= len;
    }
    // Miter length 1/cos(half angle), capped at 2x for sharp corners.
    const cosHalf = mx * next.x + my * next.y;
    const scale = Math.min(2, 1 / Math.max(cosHalf, 1e-6));
    return { x: p.x + mx * d * scale, y: p.y + my * d * scale };
  });
}

/** Splits a polyline into dash polylines of `dash` meters separated by `gap` meters. */
export function dashPolyline(points: readonly Vec2[], dash: number, gap: number): Vec2[][] {
  const dashes: Vec2[][] = [];
  let drawing = true;
  let remaining = dash;
  let current: Vec2[] = points.length > 0 ? [{ ...(points[0] as Vec2) }] : [];

  for (let i = 0; i + 1 < points.length; i++) {
    let a = points[i] as Vec2;
    const b = points[i + 1] as Vec2;
    let segLeft = dist(a, b);
    while (segLeft > 0) {
      const step = Math.min(segLeft, remaining);
      const t = step / segLeft;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (drawing) current.push(p);
      a = p;
      segLeft -= step;
      remaining -= step;
      if (remaining <= 1e-9) {
        if (drawing && current.length > 1) dashes.push(current);
        drawing = !drawing;
        remaining = drawing ? dash : gap;
        current = drawing ? [{ ...p }] : [];
      }
    }
  }
  if (drawing && current.length > 1) dashes.push(current);
  return dashes;
}
