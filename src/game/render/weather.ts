import type Phaser from 'phaser';
import type { Weather } from '../../core/world/world';
import { toPx } from './scale';

/**
 * Fog and rain over the map. Drawn only: the rules read the visibility from
 * the world model (core), not from this.
 *
 * Fog and the haze of heavy rain are a veil around the car: clear close by,
 * thick at the visibility distance and solid beyond it. The veil is a radial
 * gradient image centred on the car, framed by solid bands so it covers the
 * view at any zoom. Rain adds a darker tint and short streaks.
 */

/** Above everything in the drive scene (the HUD is its own scene). */
const DEPTH = 100;
const TEX_VEIL = 'weather-veil';
/** The veil image reaches this many times the visibility from the car. */
const VEIL_REACH = 1.6;
/** Size of the band around the veil image, m: wider than any view. */
const BAND_M = 3000;
const STREAKS = 450;

interface Look {
  rgb: readonly [number, number, number];
  /** Opacity right at the car (rain dims everything). */
  near: number;
  /** Opacity at the visibility distance, and beyond the veil. */
  atVisibility: number;
  beyond: number;
}

const LOOKS: Record<'fog' | 'rain', Look> = {
  fog: { rgb: [214, 219, 224], near: 0, atVisibility: 0.94, beyond: 1 },
  rain: { rgb: [96, 108, 126], near: 0.28, atVisibility: 0.62, beyond: 0.8 },
};

export class WeatherView {
  private readonly veil: Phaser.GameObjects.Container | null = null;
  private readonly streaks: Phaser.GameObjects.Graphics | null = null;
  private readonly reach: number;

  constructor(scene: Phaser.Scene, weather: Weather) {
    this.reach = weather.visibility * VEIL_REACH;
    if (weather.kind === 'clear') return;
    const look = LOOKS[weather.kind];
    const rgba = (alpha: number) => `rgba(${look.rgb.join(', ')}, ${alpha})`;
    const key = `${TEX_VEIL}-${weather.kind}-${weather.visibility}`;
    const size = 1024;
    if (!scene.textures.exists(key)) {
      const tex = scene.textures.createCanvas(key, size, size);
      if (tex) {
        const c = tex.getContext();
        const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        const at = 1 / VEIL_REACH;
        g.addColorStop(0, rgba(look.near));
        g.addColorStop(at * 0.3, rgba(look.near));
        g.addColorStop(at * 0.65, rgba(look.near + (look.atVisibility - look.near) * 0.45));
        g.addColorStop(at, rgba(look.atVisibility));
        g.addColorStop(1, rgba(look.beyond));
        c.fillStyle = g;
        c.fillRect(0, 0, size, size);
        tex.refresh();
      }
    }
    const r = toPx(this.reach);
    const band = toPx(BAND_M);
    const image = scene.add.image(0, 0, key).setDisplaySize(r * 2, r * 2);
    const frame = scene.add.graphics();
    frame.fillStyle((look.rgb[0] << 16) | (look.rgb[1] << 8) | look.rgb[2], look.beyond);
    // Top and bottom bands span the full width; left and right fill the sides of the image.
    frame.fillRect(-r - band, -r - band, 2 * (r + band), band);
    frame.fillRect(-r - band, r, 2 * (r + band), band);
    frame.fillRect(-r - band, -r, band, 2 * r);
    frame.fillRect(r, -r, band, 2 * r);
    this.veil = scene.add.container(0, 0, [image, frame]).setDepth(DEPTH);
    if (weather.kind === 'rain') this.streaks = scene.add.graphics().setDepth(DEPTH + 1);
  }

  /** Follows the car (position in px) and moves the rain; `time` is sim time, s. */
  update(x: number, y: number, time: number): void {
    this.veil?.setPosition(x, y);
    const g = this.streaks;
    if (!g) return;
    g.clear();
    // New drops every 1/20 s, scattered around the car (a cheap deterministic hash, no state).
    const tick = Math.floor(time * 20);
    const area = toPx(Math.min(this.reach, 90));
    const len = toPx(1.4);
    g.lineStyle(Math.max(1, toPx(0.08)), 0xe4ecf7, 0.55);
    for (let i = 0; i < STREAKS; i++) {
      const a = hash(tick * 7919 + i * 104729);
      const b = hash(tick * 3571 + i * 15485863);
      const px = x + (a * 2 - 1) * area;
      const py = y + (b * 2 - 1) * area;
      g.lineBetween(px, py, px + len * 0.35, py + len);
    }
  }
}

/** A number in [0, 1) from an integer. */
function hash(n: number): number {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}
