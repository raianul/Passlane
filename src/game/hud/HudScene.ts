import Phaser from 'phaser';
import { speedToDisplay } from '../../core/units';
import { t } from '../../i18n';
import { DRIVE_UPDATE, type DriveSnapshot } from '../events';
import { activeRegion } from '../region';

const PANEL_COLOR = 0x1b1d22;
const PANEL_ALPHA = 0.88;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MARGIN = 24;

/**
 * Screen-space overlay above the Drive scene. It never rotates with the
 * world camera and only reads core state from DRIVE_UPDATE (CLAUDE.md rule 7).
 */
export class HudScene extends Phaser.Scene {
  private speedText!: Phaser.GameObjects.Text;
  private unitText!: Phaser.GameObjects.Text;
  private gearText!: Phaser.GameObjects.Text;
  private cameraText!: Phaser.GameObjects.Text;

  constructor() {
    super('Hud');
  }

  create(): void {
    const { width, height } = this.scale;

    // Controls hint, top left.
    const hint = this.add.text(MARGIN + 16, MARGIN + 12, t('hud.controls'), {
      fontFamily: FONT,
      fontSize: '15px',
      color: '#e8eaee',
      lineSpacing: 6,
    });
    this.panel(MARGIN, MARGIN, hint.width + 32, hint.height + 24).setDepth(-1);

    // Camera mode, top right.
    this.cameraText = this.add
      .text(width - MARGIN - 16, MARGIN + 12, '', { fontFamily: FONT, fontSize: '15px', color: '#e8eaee' })
      .setOrigin(1, 0);
    this.panel(width - MARGIN - 220, MARGIN, 220, 44).setDepth(-1);

    // Speed and gear, bottom left.
    const panelW = 230;
    const panelH = 90;
    const px = MARGIN;
    const py = height - MARGIN - panelH;
    this.panel(px, py, panelW, panelH);
    this.speedText = this.add.text(px + 20, py + 14, '0', {
      fontFamily: FONT,
      fontSize: '48px',
      fontStyle: 'bold',
      color: '#ffffff',
    });
    this.unitText = this.add.text(px + 20, py + 64, t(`hud.unit.${activeRegion.speedUnit}`), {
      fontFamily: FONT,
      fontSize: '14px',
      color: '#aab0bb',
    });
    this.gearText = this.add
      .text(px + panelW - 24, py + panelH / 2, '', {
        fontFamily: FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#2c3039',
        padding: { x: 14, y: 6 },
      })
      .setOrigin(1, 0.5);

    this.game.events.on(DRIVE_UPDATE, this.onDriveUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(DRIVE_UPDATE, this.onDriveUpdate, this);
    });
  }

  private onDriveUpdate(snapshot: DriveSnapshot): void {
    const speed = Math.round(speedToDisplay(snapshot.car.speed, activeRegion.speedUnit));
    this.speedText.setText(String(speed));
    this.gearText.setText(t(`hud.gear.${snapshot.car.gear}`));
    this.gearText.setColor(snapshot.car.gear === 'R' ? '#ffb347' : '#ffffff');
    this.cameraText.setText(t(`hud.camera.${snapshot.cameraMode}`));
  }

  private panel(x: number, y: number, w: number, h: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(PANEL_COLOR, PANEL_ALPHA);
    g.fillRoundedRect(x, y, w, h, 12);
    return g;
  }
}
