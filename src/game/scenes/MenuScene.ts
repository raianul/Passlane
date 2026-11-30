import Phaser from 'phaser';
import { t } from '../../i18n';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Title screen. Region select comes in Milestone 12; EU/German is active for now. */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(0x1b1d22);
    this.add
      .text(width / 2, height / 2 - 60, t('menu.title'), { fontFamily: FONT, fontSize: '72px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 10, t('menu.subtitle'), { fontFamily: FONT, fontSize: '22px', color: '#aab0bb' })
      .setOrigin(0.5);
    const start = this.add
      .text(width / 2, height / 2 + 110, t('menu.start'), { fontFamily: FONT, fontSize: '20px', color: '#ffcc00' })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    const go = () => this.scene.start('LevelSelect');
    start.on('pointerdown', go);
    this.input.keyboard?.once('keydown-ENTER', go);
  }
}
