import { describe, expect, it } from 'vitest';
import {
  dashPolyline,
  offsetPolyline,
  pointInPolygon,
  polylineLength,
  projectOnPolyline,
  segmentIntersection,
} from '../../src/core/geometry';

const P = (x: number, y: number) => ({ x, y });

describe('projectOnPolyline', () => {
  it('finds the closest point and the segment heading', () => {
    const proj = projectOnPolyline(P(5, 2), [P(0, 0), P(10, 0), P(10, 10)]);
    expect(proj?.point).toEqual(P(5, 0));
    expect(proj?.distance).toBeCloseTo(2);
    expect(proj?.heading).toBeCloseTo(0);
  });

  it('returns null for a single point', () => {
    expect(projectOnPolyline(P(0, 0), [P(1, 1)])).toBeNull();
  });
});

describe('segmentIntersection', () => {
  it('finds a crossing', () => {
    expect(segmentIntersection(P(0, -1), P(0, 1), P(-1, 0), P(1, 0))).toEqual(P(0, 0));
  });

  it('returns null when segments miss or are parallel', () => {
    expect(segmentIntersection(P(0, 1), P(0, 2), P(-1, 0), P(1, 0))).toBeNull();
    expect(segmentIntersection(P(0, 0), P(1, 0), P(0, 1), P(1, 1))).toBeNull();
  });
});

describe('pointInPolygon', () => {
  const square = [P(0, 0), P(10, 0), P(10, 10), P(0, 10)];
  it('detects inside and outside', () => {
    expect(pointInPolygon(P(5, 5), square)).toBe(true);
    expect(pointInPolygon(P(15, 5), square)).toBe(false);
  });
});

describe('offsetPolyline', () => {
  it('offsets to the right of travel (south when heading east)', () => {
    const out = offsetPolyline([P(0, 0), P(10, 0)], 2);
    expect(out[0]?.y).toBeCloseTo(2);
    expect(out[1]?.y).toBeCloseTo(2);
  });

  it('keeps the offset distance at a right-angle corner (miter)', () => {
    // East then south: right side is the inside of the corner.
    const out = offsetPolyline([P(0, 0), P(10, 0), P(10, 10)], 1);
    expect(out[1]?.x).toBeCloseTo(9);
    expect(out[1]?.y).toBeCloseTo(1);
  });
});

describe('dashPolyline', () => {
  it('splits a line into dashes and gaps', () => {
    const dashes = dashPolyline([P(0, 0), P(20, 0)], 3, 6);
    // Dashes at 0-3, 9-12, 18-20.
    expect(dashes).toHaveLength(3);
    expect(polylineLength(dashes[0] ?? [])).toBeCloseTo(3);
    expect(dashes[1]?.[0]?.x).toBeCloseTo(9);
    expect(polylineLength(dashes[2] ?? [])).toBeCloseTo(2);
  });

  it('carries dashes around corners', () => {
    const dashes = dashPolyline([P(0, 0), P(2, 0), P(2, 2)], 3, 6);
    expect(dashes).toHaveLength(1);
    expect(polylineLength(dashes[0] ?? [])).toBeCloseTo(3);
  });
});
