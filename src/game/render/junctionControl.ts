import type Phaser from 'phaser';
import type { Aspect } from '../../core/world/signals';
import type { Sign, Signal } from '../../core/world/world';
import { toPx } from './scale';

/**
 * Draws traffic lights and signs, seen from above and turned so the face
 * reads upright for the traffic it controls (in the car-up view that
 * traffic drives towards the top of the screen).
 * TODO: real sign sprites belong in src/regions/<region>/signs/ (CLAUDE.md);
 * these are drawn placeholders.
 */

/** Texture "up" (-y) must point along the controlled traffic's travel (facing + PI). */
const rotationFor = (facing: number): number => facing - Math.PI / 2;

const LAMP_COLORS = { red: 0xff3b30, amber: 0xffb020, green: 0x34c759, off: 0x2a2d33 };
/** Size of the drawn signs and lights, m. Larger than real so they read from above. */
const SIGN_M = 1.4;
const LIGHT_W_M = 0.6;
const LIGHT_H_M = 1.6;

export interface SignalViews {
  /** Redraws the lamps of lights whose aspect changed. */
  update(aspects: ReadonlyMap<string, Aspect>): void;
}

export function createSignalViews(scene: Phaser.Scene, signals: readonly Signal[]): SignalViews {
  const views = signals.map((s) => ({
    id: s.id,
    g: scene.add.graphics({ x: toPx(s.position.x), y: toPx(s.position.y) }).setRotation(rotationFor(s.facing)),
    shown: null as Aspect | null,
  }));
  return {
    update(aspects) {
      for (const v of views) {
        const aspect = aspects.get(v.id) ?? 'red';
        if (aspect === v.shown) continue;
        v.shown = aspect;
        drawLight(v.g, aspect);
      }
    },
  };
}

function drawLight(g: Phaser.GameObjects.Graphics, aspect: Aspect): void {
  const w = toPx(LIGHT_W_M);
  const h = toPx(LIGHT_H_M);
  const r = w * 0.32;
  g.clear();
  g.fillStyle(0x15171b);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, w * 0.25);
  const lit = {
    red: aspect === 'red' || aspect === 'red-amber',
    amber: aspect === 'amber' || aspect === 'red-amber',
    green: aspect === 'green',
  };
  // Red on top, amber in the middle, green at the bottom (StVO §37 Abs. 2).
  (['red', 'amber', 'green'] as const).forEach((lamp, i) => {
    g.fillStyle(lit[lamp] ? LAMP_COLORS[lamp] : LAMP_COLORS.off);
    g.fillCircle(0, -h / 3 + (i * h) / 3, r);
  });
}

export function drawSigns(scene: Phaser.Scene, signs: readonly Sign[]): void {
  for (const sign of signs) {
    const x = toPx(sign.position.x);
    const y = toPx(sign.position.y);
    const g = scene.add.graphics({ x, y }).setRotation(rotationFor(sign.facing));
    const s = toPx(SIGN_M) / 2;
    switch (sign.type) {
      case 'stop': {
        // Zeichen 206: red octagon, white border, "STOP".
        const oct = (radius: number) =>
          Array.from({ length: 8 }, (_, i) => {
            const a = (Math.PI / 8) * (2 * i + 1);
            return { x: Math.cos(a) * radius, y: Math.sin(a) * radius } as Phaser.Math.Vector2;
          });
        g.fillStyle(0xffffff);
        g.fillPoints(oct(s), true);
        g.fillStyle(0xc8102e);
        g.fillPoints(oct(s * 0.86), true);
        scene.add
          .text(x, y, 'STOP', {
            fontFamily: 'Arial, Helvetica, sans-serif',
            fontSize: `${Math.round(s * 0.62)}px`,
            fontStyle: 'bold',
            color: '#ffffff',
          })
          .setOrigin(0.5)
          .setRotation(rotationFor(sign.facing));
        break;
      }
      case 'give-way': {
        // Zeichen 205: white triangle pointing down, red border.
        g.fillStyle(0xc8102e);
        g.fillTriangle(-s, -s * 0.8, s, -s * 0.8, 0, s);
        g.fillStyle(0xffffff);
        g.fillTriangle(-s * 0.62, -s * 0.58, s * 0.62, -s * 0.58, 0, s * 0.5);
        break;
      }
      case 'priority-road': {
        // Zeichen 306: yellow diamond with a white border.
        g.fillStyle(0xffffff);
        g.fillPoints([{ x: 0, y: -s }, { x: s, y: 0 }, { x: 0, y: s }, { x: -s, y: 0 }] as Phaser.Math.Vector2[], true);
        g.fillStyle(0xf6c300);
        const k = s * 0.7;
        g.fillPoints([{ x: 0, y: -k }, { x: k, y: 0 }, { x: 0, y: k }, { x: -k, y: 0 }] as Phaser.Math.Vector2[], true);
        break;
      }
    }
  }
}
