import { describe, expect, it } from 'vitest';
import { aspectAt, showsRed, signalTimings } from '../../../src/core/world/signals';
import { distanceToStopLine } from '../../../src/core/world/stopLine';
import { parseTiledMap } from '../../../src/core/world/tiled';
import testLoop from '../../../src/maps/test-loop.tmj?raw';

const plan = { greenSeconds: 10, amberSeconds: 3, redAmberSeconds: 1, allRedSeconds: 2 };

describe('aspectAt', () => {
  it('runs red-amber, green, amber, red for the first group (StVO §37 sequence)', () => {
    // Two groups: slot 16 s, cycle 32 s.
    expect(aspectAt(plan, 0, 2, 0.5)).toBe('red-amber');
    expect(aspectAt(plan, 0, 2, 5)).toBe('green');
    expect(aspectAt(plan, 0, 2, 12)).toBe('amber');
    expect(aspectAt(plan, 0, 2, 15)).toBe('red'); // all-red
    expect(aspectAt(plan, 0, 2, 25)).toBe('red'); // the other group's slot
    expect(aspectAt(plan, 0, 2, 32.5)).toBe('red-amber'); // next cycle
  });

  it('gives the second group green only while the first shows red', () => {
    for (let t = 0; t < 64; t += 0.25) {
      const a = aspectAt(plan, 0, 2, t);
      const b = aspectAt(plan, 1, 2, t);
      expect(a === 'green' && b === 'green').toBe(false);
      if (a === 'green' || a === 'amber') expect(showsRed(b)).toBe(true);
    }
    expect(aspectAt(plan, 1, 2, 20)).toBe('green');
  });
});

describe('signalTimings (test-loop map)', () => {
  it('puts the loop and the cross street in different groups of the top junction', () => {
    const world = parseTiledMap(JSON.parse(testLoop));
    const timings = signalTimings(world);
    expect(timings.get('sig-R2-top')?.index).toBe(0); // group A
    expect(timings.get('sig-R1-top')?.index).toBe(0);
    expect(timings.get('sig-R3-top')?.index).toBe(1); // group B
    expect(timings.get('sig-R3-top')?.groupCount).toBe(2);
  });
});

describe('distanceToStopLine', () => {
  // Stop line across a northbound lane at y = 50, from x = 50 to 53.5.
  const line = [{ x: 50, y: 50 }, { x: 53.5, y: 50 }];
  const NORTH = -Math.PI / 2;

  it('is positive before the line, negative past it', () => {
    expect(distanceToStopLine(line, NORTH, { x: 51.75, y: 60 }, NORTH)).toBeCloseTo(10);
    expect(distanceToStopLine(line, NORTH, { x: 51.75, y: 48 }, NORTH)).toBeCloseTo(-2);
  });

  it('is null beside the line or for a car pointing another way', () => {
    expect(distanceToStopLine(line, NORTH, { x: 46, y: 60 }, NORTH)).toBeNull();
    expect(distanceToStopLine(line, NORTH, { x: 51.75, y: 60 }, Math.PI / 2)).toBeNull();
  });
});
