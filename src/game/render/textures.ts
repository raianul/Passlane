import type Phaser from 'phaser';
import type { CarParams } from '../../core/sim/car';
import { toPx } from './scale';

export const TEX_PLAYER_CAR = 'car-player';
export const TEX_BRAKE_LIGHTS = 'car-brake-lights';
/** Low beam: two pale cones ahead of the car, in a texture centred on the car like the others. */
export const TEX_HEADLIGHTS = 'car-headlights';
/** How far the drawn low beam reaches ahead of the car, and how wide it gets, m. */
const LOW_BEAM_REACH_M = 11;
const LOW_BEAM_HALF_WIDTH_M = 3.2;
export const TEX_INDICATOR_LEFT = 'car-indicator-left';
export const TEX_INDICATOR_RIGHT = 'car-indicator-right';
export const TEX_PEDESTRIAN = 'pedestrian';
export const TEX_CYCLIST = 'cyclist';
export const TEX_BUS = 'bus';
export const TEX_BUS_HAZARD = 'bus-hazard-lights';
export const TEX_CHILD = 'child';

/** Body and roof colours for other traffic (the player's car is blue). */
const TRAFFIC_COLORS: readonly (readonly [number, number])[] = [
  [0xd8d8d8, 0xeeeeee],
  [0xc0392b, 0xd9594c],
  [0x2e2e33, 0x4a4a52],
  [0x2f8f5b, 0x47a874],
  [0xe0a030, 0xf0bd5a],
];

/** Texture key of the i-th traffic car colour (wraps around). */
export function trafficTexture(i: number): string {
  return `car-traffic-${i % TRAFFIC_COLORS.length}`;
}

/** A car seen from above, pointing to +x. */
function drawCarBody(g: Phaser.GameObjects.Graphics, w: number, h: number, body: number, roof: number): void {
  g.fillStyle(body);
  g.fillRoundedRect(0, 0, w, h, h * 0.3);
  g.fillStyle(roof);
  g.fillRoundedRect(w * 0.3, h * 0.14, w * 0.38, h * 0.72, h * 0.12);
  // Windscreen (front, right side of the texture) and rear window
  g.fillStyle(0x1b2333);
  g.fillRoundedRect(w * 0.68, h * 0.12, w * 0.12, h * 0.76, h * 0.1);
  g.fillRoundedRect(w * 0.16, h * 0.16, w * 0.1, h * 0.68, h * 0.08);
  // Headlights
  g.fillStyle(0xfff3c4);
  g.fillRect(w - 4, h * 0.1, 3, h * 0.2);
  g.fillRect(w - 4, h * 0.7, 3, h * 0.2);
  // Tail lights (dim, always on)
  g.fillStyle(0x8a2020);
  g.fillRect(1, h * 0.1, 3, h * 0.2);
  g.fillRect(1, h * 0.7, 3, h * 0.2);
}

/** A bus seen from above, pointing to +x, and an overlay with its four hazard lights lit. Size in meters. */
export function createBusTextures(scene: Phaser.Scene, length: number, width: number): void {
  const w = Math.round(toPx(length));
  const h = Math.round(toPx(width));
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xf2c12e);
  g.fillRoundedRect(0, 0, w, h, 6);
  g.fillStyle(0xdba912);
  g.fillRect(w * 0.06, h * 0.12, w * 0.88, h * 0.76);
  // Roof hatches and the windscreen at the front (+x).
  g.fillStyle(0x3a3f4a);
  g.fillRect(w * 0.9, h * 0.1, w * 0.07, h * 0.8);
  g.fillStyle(0xc9a10f);
  for (const x of [0.25, 0.5, 0.72]) g.fillRect(w * x, h * 0.3, w * 0.08, h * 0.4);
  g.generateTexture(TEX_BUS, w, h);
  g.clear();
  const lamp = Math.max(6, h * 0.2);
  g.fillStyle(0xffb020);
  for (const [x, y] of [[0, 0], [w - lamp, 0], [0, h - lamp], [w - lamp, h - lamp]] as const) g.fillRect(x, y, lamp, lamp);
  g.generateTexture(TEX_BUS_HAZARD, w, h);
  g.destroy();
}

/** A child seen from above, facing +x: a smaller figure in a bright jacket. `radius` in meters. */
export function createChildTexture(scene: Phaser.Scene, radius: number): void {
  const size = Math.round(toPx(radius * 2));
  const c = size / 2;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0x2f9e44);
  g.fillEllipse(c, c, size * 0.5, size * 0.85);
  g.fillStyle(0xe8b04b);
  g.fillCircle(c + size * 0.04, c, size * 0.2);
  g.generateTexture(TEX_CHILD, size, size);
  g.destroy();
}

/** A cyclist seen from above, riding towards +x: wheels and frame, rider's shoulders and head. Size in meters. */
export function createCyclistTexture(scene: Phaser.Scene, length: number, width: number): void {
  const w = Math.round(toPx(length));
  const h = Math.max(8, Math.round(toPx(width)));
  const g = scene.make.graphics({}, false);
  // Wheels and frame along the middle.
  g.fillStyle(0x222222);
  g.fillRect(0, h / 2 - 1.5, w * 0.32, 3);
  g.fillRect(w * 0.68, h / 2 - 1.5, w * 0.32, 3);
  g.fillStyle(0x2e8b57);
  g.fillRect(w * 0.25, h / 2 - 1, w * 0.5, 2);
  // Handlebar.
  g.fillStyle(0x222222);
  g.fillRect(w * 0.72, h * 0.15, 2, h * 0.7);
  // Rider: shoulders and head (yellow jacket, helmet).
  g.fillStyle(0xf2c12e);
  g.fillEllipse(w * 0.45, h / 2, w * 0.22, h * 0.95);
  g.fillStyle(0x1d5fbf);
  g.fillCircle(w * 0.5, h / 2, h * 0.22);
  g.generateTexture(TEX_CYCLIST, w, h);
  g.destroy();
}

/** A person seen from above, facing +x: shoulders, arms and head. `radius` is the body radius in meters. */
export function createPedestrianTexture(scene: Phaser.Scene, radius: number): void {
  const size = Math.round(toPx(radius * 2));
  const c = size / 2;
  const g = scene.make.graphics({}, false);
  // Shoulders: an ellipse wider across than deep.
  g.fillStyle(0xd9534f);
  g.fillEllipse(c, c, size * 0.55, size * 0.98);
  // Head.
  g.fillStyle(0x6b4a2b);
  g.fillCircle(c + size * 0.04, c, size * 0.2);
  g.generateTexture(TEX_PEDESTRIAN, size, size);
  g.destroy();
}

/**
 * Draws the player car seen from above, pointing to +x (heading 0), and a
 * separate brake-light overlay with the same size so both share a transform.
 */
export function createCarTextures(scene: Phaser.Scene, params: CarParams): void {
  const w = Math.round(toPx(params.length));
  const h = Math.round(toPx(params.width));
  const g = scene.make.graphics({}, false);

  drawCarBody(g, w, h, 0x3b6fd8, 0x5d89e6);
  g.generateTexture(TEX_PLAYER_CAR, w, h);
  g.clear();
  // Other traffic: the same car in other colours.
  TRAFFIC_COLORS.forEach(([body, roof], i) => {
    drawCarBody(g, w, h, body, roof);
    g.generateTexture(trafficTexture(i), w, h);
    g.clear();
  });

  // Brake lights: bright red at the rear, transparent elsewhere.
  g.fillStyle(0xff3030);
  g.fillRect(0, h * 0.06, 5, h * 0.28);
  g.fillRect(0, h * 0.66, 5, h * 0.28);
  g.generateTexture(TEX_BRAKE_LIGHTS, w, h);
  g.clear();

  // Low beam: a pool of light widening ahead of the car and fading out. The texture is centred on the
  // car (so it shares its transform): the car spans `reach` to `reach + w` along x.
  const reach = toPx(LOW_BEAM_REACH_M);
  const half = toPx(LOW_BEAM_HALF_WIDTH_M);
  const bw = w + 2 * reach;
  const bh = half * 2;
  const front = reach + w;
  const steps = 20;
  for (let i = 0; i < steps; i++) {
    // Band i reaches from the bumper to (i + 1) / steps of the way: stacked, they fade towards the end.
    const f = (i + 1) / steps;
    const x1 = front + reach * f;
    const spreadAt = h * 0.45 + (half - h * 0.45) * f;
    g.fillStyle(0xfff3b0, 0.024);
    g.fillPoints(
      [
        { x: front, y: half - h * 0.45 },
        { x: x1, y: half - spreadAt },
        { x: x1, y: half + spreadAt },
        { x: front, y: half + h * 0.45 },
      ] as Phaser.Math.Vector2[],
      true,
    );
  }
  g.fillStyle(0xfffbe0);
  for (const lampY of [h * 0.12, h * 0.88]) g.fillRect(front - 3, half - h / 2 + lampY - 2, 3, 4);
  g.generateTexture(TEX_HEADLIGHTS, bw, bh);
  g.clear();

  // Indicator lamps: amber at the front and rear corners of one side. The car
  // points to +x, so its left side is the top edge of the texture.
  const lamp = Math.max(4, h * 0.22);
  for (const [key, y] of [
    [TEX_INDICATOR_LEFT, 0],
    [TEX_INDICATOR_RIGHT, h - lamp],
  ] as const) {
    g.fillStyle(0xffb020);
    g.fillRect(0, y, lamp, lamp);
    g.fillRect(w - lamp, y, lamp, lamp);
    g.generateTexture(key, w, h);
    g.clear();
  }
  g.destroy();
}
