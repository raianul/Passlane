import type { DrivingSide } from '../../core/region';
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
  /** The drawn lights, to keep their size on screen when the camera zooms. */
  objects: Phaser.GameObjects.Graphics[];
}

export function createSignalViews(scene: Phaser.Scene, signals: readonly Signal[]): SignalViews {
  const views = signals.map((s) => ({
    id: s.id,
    g: scene.add.graphics({ x: toPx(s.position.x), y: toPx(s.position.y) }).setRotation(rotationFor(s.facing)),
    shown: null as Aspect | null,
  }));
  return {
    objects: views.map((v) => v.g),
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

/**
 * Draws every sign as one container (shape and text) at its post, so the
 * scene can keep signs the same size on screen however far the camera zooms out.
 */
/** Draws the signs. `drivingSide` sets which lane ends on a lane-end sign. */
export function drawSigns(scene: Phaser.Scene, signs: readonly Sign[], drivingSide: DrivingSide): Phaser.GameObjects.Container[] {
  return signs.map((sign) => {
    const x = toPx(sign.position.x);
    const y = toPx(sign.position.y);
    const container = scene.add.container(x, y).setRotation(rotationFor(sign.facing));
    const g = scene.add.graphics();
    container.add(g);
    const s = toPx(SIGN_M) / 2;
    /** Text on the sign face at (dx, dy) in the sign's own frame. Sign faces are sign art, not UI text. */
    const label = (text: string, dx: number, dy: number, size: number, color: string): void => {
      container.add(
        scene.add
          .text(dx, dy, text, {
            fontFamily: 'Arial, Helvetica, sans-serif',
            fontSize: `${Math.max(6, Math.round(size))}px`,
            fontStyle: 'bold',
            color,
          })
          .setOrigin(0.5)
          // Sharp when the sign is scaled up for a zoomed-out view.
          .setResolution(3),
      );
    };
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
        label('STOP', 0, 0, s * 0.62, '#ffffff');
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
      case 'priority-junction': {
        // Zeichen 301: white triangle pointing up, red border, a thick black arrow-like bar crossed by a thin one.
        g.fillStyle(0xc8102e);
        g.fillTriangle(-s, s * 0.8, s, s * 0.8, 0, -s);
        g.fillStyle(0xffffff);
        g.fillTriangle(-s * 0.62, s * 0.58, s * 0.62, s * 0.58, 0, -s * 0.5);
        g.fillStyle(0x111111);
        g.fillTriangle(-s * 0.16, -s * 0.1, s * 0.16, -s * 0.1, 0, -s * 0.38);
        g.fillRect(-s * 0.09, -s * 0.12, s * 0.18, s * 0.62);
        g.fillRect(-s * 0.3, s * 0.08, s * 0.6, s * 0.07);
        break;
      }
      case 'priority-road-end': {
        // Zeichen 307: the priority road diamond, greyed and struck through.
        g.fillStyle(0xffffff);
        g.fillPoints([{ x: 0, y: -s }, { x: s, y: 0 }, { x: 0, y: s }, { x: -s, y: 0 }] as Phaser.Math.Vector2[], true);
        g.fillStyle(0xd8d0a0);
        const e = s * 0.7;
        g.fillPoints([{ x: 0, y: -e }, { x: e, y: 0 }, { x: 0, y: e }, { x: -e, y: 0 }] as Phaser.Math.Vector2[], true);
        strike(g, s * 0.8);
        break;
      }
      case 'route-number':
        // Zeichen 401: yellow panel with a black border and the road number.
        g.fillStyle(0xf6c300);
        g.fillRect(-s * 1.1, -s * 0.6, s * 2.2, s * 1.2);
        g.lineStyle(2, 0x111111);
        g.strokeRect(-s * 1.1, -s * 0.6, s * 2.2, s * 1.2);
        label(sign.text ?? '', 0, 0, s * 0.7, '#111111');
        break;
      case 'bike-path': {
        // Zeichen 237: blue disc with a white bicycle.
        g.fillStyle(0xffffff);
        g.fillCircle(0, 0, s);
        g.fillStyle(0x1d5fbf);
        g.fillCircle(0, 0, s * 0.9);
        drawBicycle(g, 0, 0, s * 0.75, 0xffffff);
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
      case 'speed-limit':
      case 'speed-limit-end':
        // Zeichen 274: white disc, red ring, the limit. Zeichen 278 (end): grey, struck through.
        drawLimitDisc(g, 0, 0, s, sign.type === 'speed-limit');
        label(String(sign.value ?? ''), 0, 0, s * 0.8, sign.type === 'speed-limit' ? '#111111' : '#777777');
        if (sign.type === 'speed-limit-end') strike(g, s * 0.75);
        break;
      case 'speed-zone':
      case 'speed-zone-end': {
        // Zeichen 274.1 / 274.2: white panel with the limit disc and "ZONE"; the end sign is grey and struck through.
        const active = sign.type === 'speed-zone';
        g.fillStyle(0xffffff);
        g.fillRect(-s * 0.85, -s * 1.15, s * 1.7, s * 2.3);
        g.lineStyle(2, 0x333333);
        g.strokeRect(-s * 0.85, -s * 1.15, s * 1.7, s * 2.3);
        drawLimitDisc(g, 0, -s * 0.3, s * 0.65, active);
        label(String(sign.value ?? ''), 0, -s * 0.3, s * 0.55, active ? '#111111' : '#777777');
        label('ZONE', 0, s * 0.72, s * 0.38, active ? '#111111' : '#777777');
        if (!active) strike(g, s);
        break;
      }
      case 'town':
      case 'town-end':
        // Zeichen 310 / 311: yellow panel with the town name; the back (end) is struck through in red.
        g.fillStyle(0xf6c300);
        g.fillRect(-s * 1.3, -s * 0.7, s * 2.6, s * 1.4);
        g.lineStyle(2, 0x111111);
        g.strokeRect(-s * 1.3, -s * 0.7, s * 2.6, s * 1.4);
        label(sign.text ?? '', 0, 0, s * 0.45, '#111111');
        if (sign.type === 'town-end') {
          g.lineStyle(s * 0.16, 0xc8102e);
          g.lineBetween(-s * 1.2, s * 0.6, s * 1.2, -s * 0.6);
        }
        break;
      case 'tunnel': {
        // Zeichen 327: blue square, a white tunnel portal (an arch over a dark opening) and the road into it.
        g.fillStyle(0xffffff);
        g.fillRect(-s, -s, s * 2, s * 2);
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 0.9, -s * 0.9, s * 1.8, s * 1.8);
        g.fillStyle(0xffffff);
        g.fillCircle(0, s * 0.1, s * 0.62);
        g.fillRect(-s * 0.62, s * 0.1, s * 1.24, s * 0.6);
        g.fillStyle(0x111111);
        g.fillCircle(0, s * 0.15, s * 0.42);
        g.fillRect(-s * 0.42, s * 0.15, s * 0.84, s * 0.55);
        g.fillStyle(0xffffff);
        g.fillTriangle(-s * 0.08, s * 0.7, s * 0.08, s * 0.7, 0, s * 0.25);
        break;
      }
      case 'environmental-zone':
      case 'environmental-zone-end': {
        // Zeichen 270.1 / 270.2: white panel, a red ring with "Umwelt" and "ZONE" below; the end sign is
        // greyed and struck through. Sign art (German text), not UI text.
        const active = sign.type === 'environmental-zone';
        g.fillStyle(0xffffff);
        g.fillRect(-s * 1.1, -s * 1.25, s * 2.2, s * 2.5);
        g.lineStyle(2, 0x111111);
        g.strokeRect(-s * 1.1, -s * 1.25, s * 2.2, s * 2.5);
        g.lineStyle(s * 0.14, active ? 0xc8102e : 0x777777);
        g.strokeCircle(0, -s * 0.35, s * 0.7);
        label('Umwelt', 0, -s * 0.35, s * 0.27, active ? '#111111' : '#777777');
        label('ZONE', 0, s * 0.78, s * 0.42, active ? '#111111' : '#777777');
        if (!active) strike(g, s);
        break;
      }
      case 'play-street':
      case 'play-street-end':
        // Zeichen 325.1 / 325.2: blue panel with a house and a ball (simplified); the end sign is struck through.
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 1.2, -s * 0.8, s * 2.4, s * 1.6);
        g.fillStyle(0xffffff);
        g.fillTriangle(-s * 0.9, -s * 0.1, -s * 0.45, -s * 0.55, 0, -s * 0.1);
        g.fillRect(-s * 0.8, -s * 0.1, s * 0.7, s * 0.6);
        g.fillCircle(s * 0.6, s * 0.3, s * 0.22);
        if (sign.type === 'play-street-end') {
          g.lineStyle(s * 0.16, 0xc8102e);
          g.lineBetween(-s * 1.1, s * 0.7, s * 1.1, -s * 0.7);
        }
        break;
      case 'one-way':
        // Zeichen 220: blue panel with a white arrow pointing the allowed way (ahead for the traffic it faces).
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 0.6, -s * 1.2, s * 1.2, s * 2.4);
        g.fillStyle(0xffffff);
        g.fillRect(-s * 0.16, -s * 0.35, s * 0.32, s * 1.3);
        g.fillTriangle(-s * 0.45, -s * 0.3, s * 0.45, -s * 0.3, 0, -s * 1.0);
        break;
      case 'no-entry':
        // Zeichen 267: red disc with a white bar.
        g.fillStyle(0xffffff);
        g.fillCircle(0, 0, s);
        g.fillStyle(0xc8102e);
        g.fillCircle(0, 0, s * 0.92);
        g.fillStyle(0xffffff);
        g.fillRect(-s * 0.65, -s * 0.17, s * 1.3, s * 0.34);
        break;
      case 'no-overtaking':
      case 'no-overtaking-end': {
        // Zeichen 276: white disc, red ring, a red and a black car side by side. Zeichen 280 (end): grey, struck through.
        const active = sign.type === 'no-overtaking';
        drawLimitDisc(g, 0, 0, s, active);
        g.fillStyle(active ? 0xc8102e : 0x999999);
        g.fillRect(-s * 0.48, -s * 0.38, s * 0.34, s * 0.72);
        g.fillStyle(active ? 0x111111 : 0x777777);
        g.fillRect(s * 0.14, -s * 0.38, s * 0.34, s * 0.72);
        if (!active) strike(g, s);
        break;
      }
      case 'motorway':
      case 'motorway-end': {
        // Zeichen 330.1 / 330.2: blue square, white motorway pictogram (two carriageways under a bridge);
        // the end sign is struck through in red.
        g.fillStyle(0xffffff);
        g.fillRect(-s, -s, s * 2, s * 2);
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 0.9, -s * 0.9, s * 1.8, s * 1.8);
        g.fillStyle(0xffffff);
        g.fillRect(-s * 0.7, -s * 0.45, s * 1.4, s * 0.16);
        g.fillTriangle(-s * 0.55, s * 0.75, -s * 0.12, s * 0.75, -s * 0.2, -s * 0.25);
        g.fillTriangle(s * 0.55, s * 0.75, s * 0.12, s * 0.75, s * 0.2, -s * 0.25);
        g.fillStyle(0x1d5fbf);
        g.fillTriangle(-s * 0.42, s * 0.75, -s * 0.22, s * 0.75, -s * 0.24, -s * 0.05);
        g.fillTriangle(s * 0.42, s * 0.75, s * 0.22, s * 0.75, s * 0.24, -s * 0.05);
        if (sign.type === 'motorway-end') {
          g.lineStyle(s * 0.16, 0xc8102e);
          g.lineBetween(-s * 0.9, s * 0.9, s * 0.9, -s * 0.9);
        }
        break;
      }
      case 'exit':
        // Zeichen 333: blue panel, "Ausfahrt" and an arrow to the upper right.
        g.fillStyle(0xffffff);
        g.fillRect(-s * 1.4, -s * 0.75, s * 2.8, s * 1.5);
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 1.3, -s * 0.65, s * 2.6, s * 1.3);
        label(sign.text ?? '', -s * 0.25, 0, s * 0.42, '#ffffff');
        g.lineStyle(s * 0.14, 0xffffff);
        g.lineBetween(s * 0.75, s * 0.35, s * 1.1, -s * 0.2);
        g.fillStyle(0xffffff);
        g.fillTriangle(s * 0.95, -s * 0.35, s * 1.2, -s * 0.45, s * 1.18, -s * 0.12);
        break;
      case 'lane-end': {
        // Zeichen 531: blue panel, two lanes going on and the one on the driving side narrowing into them;
        // the distance below.
        const out = drivingSide === 'right' ? 1 : -1;
        g.fillStyle(0xffffff);
        g.fillRect(-s * 1.0, -s * 1.3, s * 2.0, s * 2.6);
        g.fillStyle(0x1d5fbf);
        g.fillRect(-s * 0.9, -s * 1.2, s * 1.8, s * 2.4);
        g.fillStyle(0xffffff);
        // The two lanes that go on (the one away from the driving side, then the middle one)...
        g.fillRect(-out * s * 0.55 - s * 0.12, -s * 1.0, s * 0.24, s * 1.45);
        g.fillRect(-s * 0.12, -s * 1.0, s * 0.24, s * 1.45);
        // ...and the ending lane: straight, then slanting in to end beside the middle one.
        g.fillRect(out * s * 0.55 - s * 0.12, -s * 0.05, s * 0.24, s * 0.5);
        g.fillTriangle(out * s * 0.67, -s * 0.05, out * s * 0.43, -s * 0.05, out * s * 0.18, -s * 0.6);
        label(sign.text ?? '', 0, s * 0.82, s * 0.42, '#ffffff');
        break;
      }
      case 'roundabout': {
        // Zeichen 215: blue disc, three white arrows chasing each other round the circle, the way
        // traffic goes (anticlockwise in right-hand traffic).
        g.fillStyle(0xffffff);
        g.fillCircle(0, 0, s);
        g.fillStyle(0x1d5fbf);
        g.fillCircle(0, 0, s * 0.9);
        const sense = drivingSide === 'right' ? -1 : 1;
        const r = s * 0.5;
        g.lineStyle(s * 0.16, 0xffffff);
        g.fillStyle(0xffffff);
        for (let k = 0; k < 3; k++) {
          const a0 = (k * 2 * Math.PI) / 3;
          const a1 = a0 + sense * (Math.PI / 2.2);
          g.beginPath();
          g.arc(0, 0, r, Math.min(a0, a1), Math.max(a0, a1));
          g.strokePath();
          // Arrowhead at the end of the arc, pointing on round the circle.
          const tx = -Math.sin(a1) * sense;
          const ty = Math.cos(a1) * sense;
          const px = Math.cos(a1) * r;
          const py = Math.sin(a1) * r;
          const ox = Math.cos(a1) * s * 0.17;
          const oy = Math.sin(a1) * s * 0.17;
          g.fillTriangle(px + ox, py + oy, px - ox, py - oy, px + tx * s * 0.25, py + ty * s * 0.25);
        }
        break;
      }
    }
    return container;
  });
}

/** Round speed sign: white disc with a red ring (active) or a thin grey ring (end of limit). */
function drawLimitDisc(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, active: boolean): void {
  g.fillStyle(0xffffff);
  g.fillCircle(cx, cy, r);
  g.lineStyle(active ? r * 0.2 : r * 0.06, active ? 0xc8102e : 0x777777);
  g.strokeCircle(cx, cy, active ? r * 0.88 : r * 0.96);
}

/** A simple bicycle pictogram centred on (cx, cy), `size` wide, upright in the drawing's frame. */
export function drawBicycle(g: Phaser.GameObjects.Graphics, cx: number, cy: number, size: number, color: number): void {
  const r = size * 0.24;
  const lw = Math.max(1, size * 0.08);
  g.lineStyle(lw, color);
  g.strokeCircle(cx - size * 0.3, cy + size * 0.15, r);
  g.strokeCircle(cx + size * 0.3, cy + size * 0.15, r);
  g.lineBetween(cx - size * 0.3, cy + size * 0.15, cx, cy - size * 0.05);
  g.lineBetween(cx, cy - size * 0.05, cx + size * 0.3, cy + size * 0.15);
  g.lineBetween(cx - size * 0.05, cy - size * 0.2, cx, cy - size * 0.05);
  g.lineBetween(cx + size * 0.18, cy - size * 0.22, cx + size * 0.3, cy + size * 0.15);
}

/** The diagonal stripes of an end-of-restriction sign. */
function strike(g: Phaser.GameObjects.Graphics, r: number): void {
  g.lineStyle(Math.max(1.5, r * 0.08), 0x333333);
  for (const off of [-0.25, 0, 0.25]) g.lineBetween(-r * 0.7 + off * r, r * 0.7 + off * r, r * 0.7 + off * r, -r * 0.7 + off * r);
}
