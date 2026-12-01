import Phaser from 'phaser';
import type { RegionEntry } from '../../core/regionCatalog';
import { isStringKey, t } from '../../i18n';
import { activeRegion, regionCatalog, selectRegion } from '../region';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const CARD_W = 440;
const CARD_H = 280;
const CARD_GAP = 40;
const CARD_Y = 200;
const COLORS = {
  card: 0x262a31,
  cardSoon: 0x1f2227,
  focus: 0xffcc00,
  text: '#ffffff',
  dim: '#6b7280',
  sub: '#aab0bb',
  soon: '#ffcc00',
};

/**
 * Region select (CLAUDE.md: the player picks a region at the start). Every
 * region from regions.json is shown; only available ones can be chosen.
 * Keys: Left/Right choose, Enter plays the region, Esc back to the title.
 */
export class RegionSelectScene extends Phaser.Scene {
  private index = 0;
  private layer!: Phaser.GameObjects.Container;

  constructor() {
    super('RegionSelect');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x1b1d22);
    // Start on the region played last (the active one).
    this.index = Math.max(0, regionCatalog.findIndex((r) => r.id === activeRegion.id));
    const { width } = this.scale;
    this.add.text(width / 2, 70, t('regions.title'), { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: COLORS.text }).setOrigin(0.5);
    this.add.text(width / 2, 120, t('regions.subtitle'), { fontFamily: FONT, fontSize: '18px', color: COLORS.sub }).setOrigin(0.5);
    this.add
      .text(width / 2, 640, `${t('regions.help')}     ${t('regions.back')}`, { fontFamily: FONT, fontSize: '15px', color: COLORS.sub })
      .setOrigin(0.5);
    this.layer = this.add.container(0, 0);
    this.redraw();

    const kb = this.input.keyboard;
    kb?.on('keydown-LEFT', () => this.move(-1));
    kb?.on('keydown-RIGHT', () => this.move(1));
    kb?.on('keydown-ENTER', () => this.choose(this.index));
    kb?.on('keydown-ESC', () => this.scene.start('Menu'));
  }

  private move(delta: number): void {
    this.index = Phaser.Math.Clamp(this.index + delta, 0, regionCatalog.length - 1);
    this.redraw();
  }

  private choose(i: number): void {
    const entry = regionCatalog[i];
    if (!entry || entry.status !== 'available') return;
    selectRegion(entry.id);
    this.scene.start('TrafficSelect');
  }

  private redraw(): void {
    this.layer.removeAll(true);
    const total = regionCatalog.length * CARD_W + (regionCatalog.length - 1) * CARD_GAP;
    const x0 = (this.scale.width - total) / 2;
    regionCatalog.forEach((entry, i) => this.card(entry, i, x0 + i * (CARD_W + CARD_GAP)));
  }

  private card(entry: RegionEntry, i: number, x: number): void {
    const open = entry.status === 'available';
    const text = (key: string) => (isStringKey(key) ? t(key) : entry.id);
    const bg = this.add
      .rectangle(x, CARD_Y, CARD_W, CARD_H, open ? COLORS.card : COLORS.cardSoon)
      .setOrigin(0)
      .setInteractive({ useHandCursor: open })
      .on('pointerdown', () => {
        this.index = i;
        if (open) this.choose(i);
        else this.redraw();
      });
    if (i === this.index) bg.setStrokeStyle(3, open ? COLORS.focus : 0x6b7280);
    const name = this.add.text(x + 32, CARD_Y + 36, text(entry.nameKey), {
      fontFamily: FONT,
      fontSize: '30px',
      fontStyle: 'bold',
      color: open ? COLORS.text : COLORS.dim,
    });
    const detail = this.add.text(x + 32, CARD_Y + 96, text(entry.detailKey), {
      fontFamily: FONT,
      fontSize: '17px',
      color: open ? COLORS.sub : COLORS.dim,
      lineSpacing: 8,
      wordWrap: { width: CARD_W - 64 },
    });
    const status = this.add.text(x + 32, CARD_Y + CARD_H - 52, open ? t('regions.play') : t('regions.soon'), {
      fontFamily: FONT,
      fontSize: '17px',
      fontStyle: 'bold',
      color: open ? COLORS.soon : COLORS.dim,
    });
    this.layer.add([bg, name, detail, status]);
  }
}
