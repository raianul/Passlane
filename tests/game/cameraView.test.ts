import { describe, expect, it } from 'vitest';
import { VIEW, stepZoom, symbolScaleFor, targetZoom, visibleAheadMeters } from '../../src/game/render/cameraView';

const kmh = (v: number) => v / 3.6;

describe('camera view', () => {
  it('zooms out with speed, within its limits', () => {
    expect(targetZoom(0)).toBe(VIEW.zoomStill);
    expect(targetZoom(kmh(50))).toBeLessThan(VIEW.zoomStill);
    expect(targetZoom(kmh(150))).toBe(VIEW.zoomFast);
  });

  it('shows enough road ahead to see a car followed at a safe distance', () => {
    // 720 px tall canvas. A 2-second gap at 50 km/h is about 28 m; at 100 km/h about 56 m.
    expect(visibleAheadMeters(targetZoom(0), 720)).toBeGreaterThan(29);
    expect(visibleAheadMeters(targetZoom(kmh(50)), 720)).toBeGreaterThan(38);
    expect(visibleAheadMeters(targetZoom(kmh(100)), 720)).toBeGreaterThan(50);
  });

  it('eases towards the target zoom without jumping or overshooting', () => {
    let z = 0.85;
    const steps: number[] = [];
    for (let i = 0; i < 120; i++) steps.push((z = stepZoom(z, 0.5, 1 / 60)));
    expect(steps[0]).toBeGreaterThan(0.84);
    expect(steps.every((v, i) => i === 0 || v <= (steps[i - 1] as number))).toBe(true);
    expect(z).toBeGreaterThan(0.5);
  });

  it('keeps signs and lights the same size on screen at any zoom', () => {
    for (const speed of [0, kmh(50), kmh(100)]) {
      const zoom = targetZoom(speed);
      expect(symbolScaleFor(zoom) * zoom).toBeCloseTo(VIEW.symbolScale);
    }
  });
});
