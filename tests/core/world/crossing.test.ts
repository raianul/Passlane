import { describe, expect, it } from 'vitest';
import { pointInPolygon } from '../../../src/core/geometry';
import { approachTo, crossingFrame } from '../../../src/core/world/crossing';
import type { Crossing } from '../../../src/core/world/world';

// Zebra across a north-south road at y = 50, kerb to kerb x = 46.5 .. 53.5, 4 m deep (y 48 .. 52).
const zebra: Crossing = { id: 'Z', type: 'zebra', width: 4, points: [{ x: 46.5, y: 50 }, { x: 53.5, y: 50 }], junctionId: null };
const frame = crossingFrame(zebra);
const NORTH = -Math.PI / 2;
const SOUTH = Math.PI / 2;

describe('crossingFrame', () => {
  it('builds the striped band around the walking line', () => {
    expect(frame.length).toBeCloseTo(7);
    expect(pointInPolygon({ x: 50, y: 48.5 }, frame.band)).toBe(true);
    expect(pointInPolygon({ x: 50, y: 52.5 }, frame.band)).toBe(false);
    expect(pointInPolygon({ x: 45, y: 50 }, frame.band)).toBe(false);
  });
});

describe('approachTo', () => {
  it('measures from the car front to the near edge of the band', () => {
    // Car center at y = 70, front 2 m ahead at y = 68; band starts at y = 52.
    const a = approachTo(frame, { x: 51.75, y: 70, heading: NORTH, speed: 5 }, 2);
    expect(a?.distance).toBeCloseTo(16);
    expect(a?.closingSpeed).toBeCloseTo(5);
  });

  it('works from the other side too', () => {
    const a = approachTo(frame, { x: 48.25, y: 30, heading: SOUTH, speed: 5 }, 2);
    expect(a?.distance).toBeCloseTo(16);
  });

  it('is null once the car is past the crossing, or beside the road', () => {
    expect(approachTo(frame, { x: 51.75, y: 40, heading: NORTH, speed: 5 }, 2)).toBeNull();
    expect(approachTo(frame, { x: 60, y: 70, heading: NORTH, speed: 5 }, 2)).toBeNull();
  });
});
