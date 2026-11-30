/**
 * The ONE place where internal speeds (m/s) are converted for display.
 * (Meters to pixels lives in src/game/render/scale.ts.)
 */

export type SpeedUnit = 'kmh' | 'mph';

const MS_TO_KMH = 3.6;
const MS_TO_MPH = 2.236936;

/** Converts a speed in m/s to the region's display unit. Sign is dropped. */
export function speedToDisplay(metersPerSecond: number, unit: SpeedUnit): number {
  const abs = Math.abs(metersPerSecond);
  return unit === 'kmh' ? abs * MS_TO_KMH : abs * MS_TO_MPH;
}

/** Converts a speed in the region's display unit to m/s (for limits from config). */
export function speedFromDisplay(value: number, unit: SpeedUnit): number {
  return unit === 'kmh' ? value / MS_TO_KMH : value / MS_TO_MPH;
}

/**
 * A navigation distance (m) as the panel shows it, rounded the way sat-navs
 * do: to 5 m when close, 10 m mid-range, 50 m far out. Meters for now; mph
 * regions (US, later) will need their own unit here.
 */
export function navDistanceToDisplay(meters: number): number {
  const m = Math.max(0, meters);
  if (m < 50) return Math.round(m / 5) * 5;
  if (m < 200) return Math.round(m / 10) * 10;
  return Math.round(m / 50) * 50;
}
