import Phaser from 'phaser';
import { TRAFFIC_DENSITIES, type TrafficDensity } from '../../core/world/busyTraffic';
import { t } from '../../i18n';
import { loadTraffic, saveTraffic } from '../save';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const CARD_W = 440;
const CARD_H = 280;
const CARD_GAP = 40;
const CARD_Y = 200;
const COLORS = {
  card: 0x262a31,
  focus: 0xffcc00,
  text: '#ffffff',
  sub: '#aab0bb',
  pick: '#ffcc00',
};

/**
 * Traffic select, after the region: how busy the roads are on every route
 * (low: the routes as authored; high: busy traffic, see busyTraffic.ts).
 * Remembered for next time. Exam practice always runs in high traffic.
 * Keys: Left/Right choose, Enter continues to the levels, Esc back to the regions.
 */
export class TrafficSelectScene extends Phaser.Scene {
  private index = 0;
  private layer!: Phaser.GameObjects.Container;

  constructor() {
    super('TrafficSelect');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x1b1d22);
    // Start on the choice made last time.
    this.index = Math.max(0, TRAFFIC_DENSITIES.indexOf(loadTraffic()));
    const { width } = this.scale;
    this.add.text(width / 2, 70, t('traffic.title'), { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: COLORS.text }).setOrigin(0.5);
    this.add.text(width / 2, 120, t('traffic.subtitle'), { fontFamily: FONT, fontSize: '18px', color: COLORS.sub }).setOrigin(0.5);
    this.add
      .text(width / 2, 640, `${t('traffic.help')}     ${t('traffic.back')}`, { fontFamily: FONT, fontSize: '15px', color: COLORS.sub })
      .setOrigin(0.5);
    this.layer = this.add.container(0, 0);
    this.redraw();

    const kb = this.input.keyboard;
    kb?.on('keydown-LEFT', () => this.move(-1));
    kb?.on('keydown-RIGHT', () => this.move(1));
    kb?.on('keydown-ENTER', () => this.choose(this.index));
    kb?.on('keydown-ESC', () => this.scene.start('RegionSelect'));
  }

  private move(delta: number): void {
    this.index = Phaser.Math.Clamp(this.index + delta, 0, TRAFFIC_DENSITIES.length - 1);
    this.redraw();
  }

  private choose(i: number): void {
    const density = TRAFFIC_DENSITIES[i];
    if (!density) return;
    saveTraffic(density);
    this.scene.start('LevelSelect');
  }

  private redraw(): void {
    this.layer.removeAll(true);
    const total = TRAFFIC_DENSITIES.length * CARD_W + (TRAFFIC_DENSITIES.length - 1) * CARD_GAP;
    const x0 = (this.scale.width - total) / 2;
    TRAFFIC_DENSITIES.forEach((density, i) => this.card(density, i, x0 + i * (CARD_W + CARD_GAP)));
  }

  private card(density: TrafficDensity, i: number, x: number): void {
    const bg = this.add
      .rectangle(x, CARD_Y, CARD_W, CARD_H, COLORS.card)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.choose(i));
    if (i === this.index) bg.setStrokeStyle(3, COLORS.focus);
    const name = this.add.text(x + 32, CARD_Y + 36, t(`traffic.${density}.name`), { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: COLORS.text });
    const detail = this.add.text(x + 32, CARD_Y + 96, t(`traffic.${density}.detail`), {
      fontFamily: FONT,
      fontSize: '17px',
      color: COLORS.sub,
      lineSpacing: 8,
      wordWrap: { width: CARD_W - 64 },
    });
    const pick = this.add.text(x + 32, CARD_Y + CARD_H - 52, t('traffic.pick'), { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: COLORS.pick });
    this.layer.add([bg, name, detail, pick]);
  }
}
