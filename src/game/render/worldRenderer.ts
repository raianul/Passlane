import type Phaser from 'phaser';
import { dashPolyline, offsetPolyline, type Vec2 } from '../../core/geometry';
import type { Marking, World } from '../../core/world/world';
import { toPx } from './scale';

const COLORS = {
  sidewalk: 0xcfcabd,
  asphalt: 0x3d4047,
  marking: 0xf2f2f2,
};

/** Sidewalk width beside each road and around junctions, m. */
const SIDEWALK_M = 2.5;
/** Lane strips overlap by this much so no seam shows between lanes, m. */
const SEAM_OVERLAP_M = 0.05;
// Dash pattern for lane lines. Visual only; no rule depends on it.
// TODO(rules): check typical urban dash/gap lengths for Leitlinie (Zeichen 340).
const DASH_M = 3;
const GAP_M = 6;

const toPxPoints = (pts: readonly Vec2[]): Phaser.Math.Vector2[] =>
  pts.map((p) => ({ x: toPx(p.x), y: toPx(p.y) }) as Phaser.Math.Vector2);

/** Polygon covering a band of `halfWidth` either side of a polyline. */
function band(points: readonly Vec2[], halfWidth: number): Vec2[] {
  const left = offsetPolyline(points, -halfWidth);
  const right = offsetPolyline(points, halfWidth);
  return [...left, ...right.reverse()];
}

/** Draws the static world once. Layers: sidewalks, asphalt, markings. */
export function drawWorld(scene: Phaser.Scene, world: World): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();

  g.fillStyle(COLORS.sidewalk);
  for (const lane of world.lanes) g.fillPoints(toPxPoints(band(lane.points, lane.width / 2 + SIDEWALK_M)), true);
  g.lineStyle(toPx(SIDEWALK_M * 2), COLORS.sidewalk);
  for (const j of world.junctions) g.strokePoints(toPxPoints(j.polygon), true);

  g.fillStyle(COLORS.asphalt);
  for (const lane of world.lanes) g.fillPoints(toPxPoints(band(lane.points, lane.width / 2 + SEAM_OVERLAP_M)), true);
  for (const j of world.junctions) g.fillPoints(toPxPoints(j.polygon), true);

  for (const m of world.markings) drawMarking(g, m);
  return g;
}

function drawMarking(g: Phaser.GameObjects.Graphics, m: Marking): void {
  g.lineStyle(Math.max(1, toPx(m.width)), COLORS.marking);
  switch (m.type) {
    case 'solid':
    case 'stop-line':
      g.strokePoints(toPxPoints(m.points));
      break;
    case 'dashed':
      for (const dash of dashPolyline(m.points, DASH_M, GAP_M)) g.strokePoints(toPxPoints(dash));
      break;
    case 'double-solid':
      g.strokePoints(toPxPoints(offsetPolyline(m.points, -m.width)));
      g.strokePoints(toPxPoints(offsetPolyline(m.points, m.width)));
      break;
  }
}
