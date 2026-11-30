import Phaser from 'phaser';
import { t } from '../../i18n';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Pause overlay over a paused Drive scene: Esc resumes, Q quits to the level select. */
export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create(): void {
    const { width, height } = this.scale;
    this.add.rectangle(0, 0, width, height, 0x000000, 0.55).setOrigin(0);
    this.add
      .text(width / 2, height / 2 - 50, t('pause.title'), { fontFamily: FONT, fontSize: '48px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 30, `${t('pause.resume')}     ${t('pause.quit')}`, {
        fontFamily: FONT,
        fontSize: '20px',
        color: '#e8eaee',
      })
      .setOrigin(0.5);
    const keyboard = this.input.keyboard;
    keyboard?.once('keydown-ESC', () => {
      this.scene.resume('Drive');
      this.scene.stop();
    });
    keyboard?.once('keydown-Q', () => {
      this.scene.stop('Hud');
      this.scene.stop('Drive');
      this.scene.start('LevelSelect');
    });
  }
}
