import type Phaser from 'phaser';
import { dashPolyline, offsetPolyline, pointAtDistance, polylineLength, type Vec2 } from '../../core/geometry';
import { drawBicycle } from './junctionControl';
import { crossingFrame } from '../../core/world/crossing';
import type { Crossing, Marking, World } from '../../core/world/world';
import { toPx } from './scale';

const COLORS = {
  sidewalk: 0xcfcabd,
  /** Paved strip beside a motorway lane (no pavement there). */
  shoulder: 0x8a8d92,
  asphalt: 0x3d4047,
  marking: 0xf2f2f2,
};

/** Broad edge line between a motorway's carriageway and its hard shoulder, m. Visual only. */
const SHOULDER_EDGE_M = 0.3;

function nearPolyline(p: Vec2, points: readonly Vec2[], within: number): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Vec2;
    const b = points[i + 1] as Vec2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) <= within) return true;
  }
  return false;
}

/** Planted middle of a roundabout island, and the paved kerb strip round it, m. Visual only. */
const ISLAND_GREEN = 0x5f8f4e;
const ISLAND_KERB_M = 1;
/** Sidewalk width beside each road and around junctions, m. Must match FOOTWAY_WIDTH in scripts/roads/builder.ts. */
const SIDEWALK_M = 2.5;
/** Paved strip beside motorway lanes instead of a pavement, m. Visual only. */
const SHOULDER_M = 0.6;
/** Lane strips overlap by this much so no seam shows between lanes, m. */
const SEAM_OVERLAP_M = 0.05;
// Dash pattern for lane lines. Visual only; no rule depends on it.
// TODO(rules): check typical urban dash/gap lengths for Leitlinie (Zeichen 340).
const DASH_M = 3;
const GAP_M = 6;
// Zebra stripes and gaps across the road. Visual only.
// TODO(rules): check the standard stripe and gap widths for Zeichen 293.
const ZEBRA_STRIPE_M = 0.5;
const ZEBRA_GAP_M = 0.5;
// Short dashes for the edge of a Schutzstreifen (Zeichen 340). Visual only.
// TODO(rules): check the standard dash and gap for Schutzstreifen.
const BIKE_DASH_M = 1;
const BIKE_GAP_M = 1;
/** Spacing of bicycle pictograms on bike lanes, m. Visual only. */
const BIKE_PICTOGRAM_EVERY_M = 50;

const toPxPoints = (pts: readonly Vec2[]): Phaser.Math.Vector2[] =>
  pts.map((p) => ({ x: toPx(p.x), y: toPx(p.y) }) as Phaser.Math.Vector2);

/** Polygon covering a band of `halfWidth` either side of a polyline. */
function band(points: readonly Vec2[], halfWidth: number): Vec2[] {
  const left = offsetPolyline(points, -halfWidth);
  const right = offsetPolyline(points, halfWidth);
  return [...left, ...right.reverse()];
}

/** Draws the static world once. Layers: sidewalks, asphalt, markings. */
/** Depth of the tunnel roofs: over the cars (dimming them), under headlights. */
export const TUNNEL_DEPTH = 1;
/** Dusk: a blue-grey dimming over everything but the headlights. */
export const DUSK_DEPTH = 1.5;
export const HEADLIGHT_DEPTH = 2;

/** A dusk tint that follows the camera (move it with the car each frame). */
export function createDuskTint(scene: Phaser.Scene): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(0, 0, toPx(4000), toPx(4000), 0x1d2440, 0.45).setDepth(DUSK_DEPTH);
}

/** A fallen tree across the lane: the trunk, with the crown spilling over the kerb end. Drawn at its centre, rotated to its heading. */
export function drawFallenTree(g: Phaser.GameObjects.Graphics, length: number, width: number): void {
  const l = toPx(length);
  const w = toPx(width);
  g.fillStyle(0x3f6b2a);
  g.fillCircle(l * 0.55, 0, w * 1.4);
  g.fillCircle(l * 0.4, -w * 0.6, w * 0.9);
  g.fillCircle(l * 0.4, w * 0.6, w * 0.9);
  g.fillStyle(0x6b4a2b);
  g.fillRect(-l / 2, -w * 0.25, l, w * 0.5);
  g.fillStyle(0x4f3520);
  g.fillCircle(-l / 2, 0, w * 0.28);
}

/**
 * Tunnels seen from above: a dark, see-through roof over the road, with the
 * walls drawn along it. Drawn over the traffic, so cars inside look dark and
 * their headlights (drawn above it) stand out.
 */
export function drawTunnels(scene: Phaser.Scene, world: World): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(TUNNEL_DEPTH);
  for (const z of world.zones) {
    if (z.type !== 'tunnel') continue;
    g.fillStyle(0x15171b, 0.62);
    g.fillPoints(toPxPoints(z.polygon), true);
    g.lineStyle(toPx(1.2), 0x7a7f87, 1);
    g.strokePoints(toPxPoints(z.polygon), true);
  }
  return g;
}

export function drawWorld(scene: Phaser.Scene, world: World): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();

  // Pavements beside town and country roads; motorways have a narrow paved shoulder and the verge instead.
  g.fillStyle(COLORS.sidewalk);
  for (const lane of world.lanes) if (!lane.motorway) g.fillPoints(toPxPoints(band(lane.points, lane.width / 2 + SIDEWALK_M)), true);
  g.fillStyle(COLORS.shoulder);
  for (const lane of world.lanes) if (lane.motorway) g.fillPoints(toPxPoints(band(lane.points, lane.width / 2 + SHOULDER_M)), true);
  g.lineStyle(toPx(SIDEWALK_M * 2), COLORS.sidewalk);
  for (const j of world.junctions) g.strokePoints(toPxPoints(j.polygon), true);

  g.fillStyle(COLORS.asphalt);
  for (const lane of world.lanes) g.fillPoints(toPxPoints(band(lane.points, lane.width / 2 + SEAM_OVERLAP_M)), true);
  for (const j of world.junctions) g.fillPoints(toPxPoints(j.polygon), true);

  // Roundabout islands: a kerb round a planted middle (not to be driven over, StVO §9a Abs. 2).
  for (const r of world.roundabouts) {
    g.fillStyle(COLORS.sidewalk);
    g.fillCircle(toPx(r.center.x), toPx(r.center.y), toPx(r.islandRadius));
    g.fillStyle(ISLAND_GREEN);
    g.fillCircle(toPx(r.center.x), toPx(r.center.y), toPx(Math.max(0, r.islandRadius - ISLAND_KERB_M)));
  }

  for (const m of world.markings) drawMarking(g, m);
  // Hard shoulders: a broad solid edge line between them and the carriageway (drawn only: pulling onto
  // the shoulder in a breakdown is allowed, so no rule reads it as a solid line).
  g.lineStyle(toPx(SHOULDER_EDGE_M), COLORS.marking);
  for (const lane of world.lanes) {
    if (lane.kind !== 'shoulder') continue;
    const mid = pointAtDistance(lane.points, polylineLength(lane.points) / 2);
    const side = [-1, 1].find((d) => {
      const probe = offsetPolyline([mid, pointAtDistance(lane.points, polylineLength(lane.points) / 2 + 1)], d * (lane.width / 2 + 1))[0] as Vec2;
      return world.lanes.some((l) => l.kind === 'car' && polylineLength(l.points) > 0 && nearPolyline(probe, l.points, l.width / 2));
    });
    if (side !== undefined) g.strokePoints(toPxPoints(offsetPolyline(lane.points, side * (lane.width / 2))), false);
  }
  // Bicycle pictograms along bike lanes, lying along the lane (wheels one behind the other).
  for (const lane of world.lanes) {
    if (lane.kind !== 'cycle-lane' && lane.kind !== 'protective-strip') continue;
    const total = polylineLength(lane.points);
    for (let d = 15; d < total - 5; d += BIKE_PICTOGRAM_EVERY_M) {
      const p = pointAtDistance(lane.points, d);
      const q = pointAtDistance(lane.points, d + 1);
      const sub = scene.add.graphics({ x: toPx(p.x), y: toPx(p.y) }).setRotation(Math.atan2(q.y - p.y, q.x - p.x));
      drawBicycle(sub, 0, 0, toPx(lane.width * 0.6), COLORS.marking);
    }
  }
  g.fillStyle(COLORS.marking);
  for (const c of world.crossings) if (c.type === 'zebra') drawZebra(g, c);
  return g;
}

/** White bars running with the traffic, spaced across the road from kerb to kerb, centered. */
function drawZebra(g: Phaser.GameObjects.Graphics, crossing: Crossing): void {
  const f = crossingFrame(crossing);
  const [a] = crossing.points;
  const pitch = ZEBRA_STRIPE_M + ZEBRA_GAP_M;
  const count = Math.max(1, Math.floor((f.length + ZEBRA_GAP_M) / pitch));
  const first = (f.length - (count * pitch - ZEBRA_GAP_M)) / 2;
  const h = crossing.width / 2;
  for (let i = 0; i < count; i++) {
    const s0 = first + i * pitch;
    const s1 = s0 + ZEBRA_STRIPE_M;
    const p = (s: number, d: number): Vec2 => ({
      x: a.x + f.across.x * s + f.along.x * d,
      y: a.y + f.across.y * s + f.along.y * d,
    });
    g.fillPoints(toPxPoints([p(s0, -h), p(s1, -h), p(s1, h), p(s0, h)]), true);
  }
}

function drawMarking(g: Phaser.GameObjects.Graphics, m: Marking): void {
  g.lineStyle(Math.max(1, toPx(m.width)), COLORS.marking);
  switch (m.type) {
    case 'solid':
    case 'stop-line':
      g.strokePoints(toPxPoints(m.points));
      break;
    case 'dashed':
      // A Schutzstreifen edge has short dashes; a lane line long ones.
      for (const dash of m.bikeEdge ? dashPolyline(m.points, BIKE_DASH_M, BIKE_GAP_M) : dashPolyline(m.points, DASH_M, GAP_M)) {
        g.strokePoints(toPxPoints(dash));
      }
      break;
    case 'double-solid':
      g.strokePoints(toPxPoints(offsetPolyline(m.points, -m.width)));
      g.strokePoints(toPxPoints(offsetPolyline(m.points, m.width)));
      break;
  }
}
