import { PIXELS_PER_METER } from './scale';

/**
 * How much road the top-down view shows. The view zooms out as the car gets
 * faster and keeps the car below the screen centre, so a car or cyclist
 * followed at a safe distance stays in sight. Visual only (no rule depends
 * on it); tuned by playtesting. The HUD is a separate scene and never zooms.
 */
export const VIEW = {
  /** Zoom when standing still, and from `fastSpeed` on. */
  zoomStill: 0.85,
  zoomFast: 0.5,
  /** m/s (100 km/h). */
  fastSpeed: 27.8,
  /** The zoom follows its target with this time constant, s (no jumps when braking). */
  zoomSeconds: 1.2,
  /** The car sits this far below the screen centre, px. */
  carBelowCenterPx: 170,
  /**
   * Signs and lights keep one size on screen whatever the zoom: this many
   * times their drawn size at zoom 1, so they stay readable when zoomed out.
   */
  symbolScale: 1.4,
};

/** Scale for signs and lights at this zoom: a fixed size on screen. */
export function symbolScaleFor(zoom: number): number {
  return VIEW.symbolScale / zoom;
}

/** Zoom for a speed (m/s): from `zoomStill` standing to `zoomFast` at `fastSpeed`. */
export function targetZoom(speed: number): number {
  const t = Math.min(1, Math.max(0, speed / VIEW.fastSpeed));
  return VIEW.zoomStill + (VIEW.zoomFast - VIEW.zoomStill) * t;
}

/** Moves the zoom towards its target, smoothly. */
export function stepZoom(current: number, target: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-dt / VIEW.zoomSeconds));
}

/** How far ahead of the car the camera centre lies at this zoom, m. */
export function lookAheadMeters(zoom: number): number {
  return VIEW.carBelowCenterPx / (PIXELS_PER_METER * zoom);
}

/** Road visible ahead of the car at this zoom on a screen this many px tall, m. */
export function visibleAheadMeters(zoom: number, screenHeightPx: number): number {
  return (screenHeightPx / 2 + VIEW.carBelowCenterPx) / (PIXELS_PER_METER * zoom);
}
