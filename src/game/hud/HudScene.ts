import Phaser from 'phaser';
import type { NavInstruction } from '../../core/route/navigation';
import { navDistanceToDisplay, speedToDisplay } from '../../core/units';
import type { RuleEvent } from '../../core/rules/types';
import type { IndicatorSide } from '../../core/sim/indicator';
import { isStringKey, t } from '../../i18n';
import { DRIVE_UPDATE, type DriveSnapshot } from '../events';
import { activeRegion } from '../region';

const PANEL_COLOR = 0x1b1d22;
const PANEL_ALPHA = 0.88;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MARGIN = 24;
const TOAST_MS = 2500;
const NAV_W = 440;
const NAV_H = 92;
const NAV_ICON = 64;

type NavIconKind = 'left' | 'right' | 'finish' | 'none';
const SEVERITY_COLORS: Record<RuleEvent['severity'], number> = {
  reward: 0x2f7d4f,
  minor: 0xb7791f,
  serious: 0xc0392b,
  critical: 0x8e1b1b,
};

/**
 * Screen-space overlay above the Drive scene. It never rotates with the
 * world camera and only reads core state from DRIVE_UPDATE (CLAUDE.md rule 7).
 */
export class HudScene extends Phaser.Scene {
  private speedText!: Phaser.GameObjects.Text;
  private unitText!: Phaser.GameObjects.Text;
  private gearText!: Phaser.GameObjects.Text;
  private cameraText!: Phaser.GameObjects.Text;
  private toast: Phaser.GameObjects.Container | null = null;
  private indicatorArrows!: Record<IndicatorSide, Phaser.GameObjects.Graphics>;
  private shownIndicator: IndicatorSide | null | undefined = undefined;
  private navIcon!: Phaser.GameObjects.Graphics;
  private navMain!: Phaser.GameObjects.Text;
  private navSub!: Phaser.GameObjects.Text;
  private shownNav = '';

  constructor() {
    super('Hud');
  }

  create(): void {
    const { width, height } = this.scale;

    // Navigation, top left.
    this.panel(MARGIN, MARGIN, NAV_W, NAV_H);
    this.navIcon = this.add.graphics({ x: MARGIN + 14 + NAV_ICON / 2, y: MARGIN + NAV_H / 2 });
    this.navMain = this.add.text(MARGIN + NAV_ICON + 30, MARGIN + 16, '', {
      fontFamily: FONT,
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffffff',
      wordWrap: { width: NAV_W - NAV_ICON - 44 },
    });
    this.navSub = this.add.text(MARGIN + NAV_ICON + 30, MARGIN + NAV_H - 34, '', {
      fontFamily: FONT,
      fontSize: '15px',
      color: '#ffb020',
    });

    // Controls hint, bottom center. TODO(M8): show it on the first route only.
    const hint = this.add
      .text(width / 2, height - MARGIN - 12, t('hud.controls'), {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#e8eaee',
        lineSpacing: 5,
        align: 'center',
      })
      .setOrigin(0.5, 1);
    this.panel(hint.x - hint.width / 2 - 16, hint.y - hint.height - 12, hint.width + 32, hint.height + 24).setDepth(-1);

    // Camera mode, top right.
    this.cameraText = this.add
      .text(width - MARGIN - 16, MARGIN + 12, '', { fontFamily: FONT, fontSize: '15px', color: '#e8eaee' })
      .setOrigin(1, 0);
    this.panel(width - MARGIN - 220, MARGIN, 220, 44).setDepth(-1);

    // Speed, indicators and gear, bottom left.
    const panelW = 330;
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
    const arrowY = py + panelH / 2;
    this.indicatorArrows = {
      left: this.add.graphics({ x: px + 150, y: arrowY }),
      right: this.add.graphics({ x: px + 205, y: arrowY }),
    };
    this.drawIndicators(null);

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
    this.drawIndicators(snapshot.indicatorLit);
    this.drawNav(snapshot.nav);
    for (const event of snapshot.events) this.showToast(event);
  }

  /** Navigation panel: icon, instruction, and a lane hint or reroute notice. Redrawn only when its text changes. */
  private drawNav(nav: NavInstruction): void {
    let main = '';
    let sub = '';
    let icon: NavIconKind = 'none';
    switch (nav.kind) {
      case 'turn':
        main = t(`nav.turn.${nav.turn}`, { distance: navDistanceToDisplay(nav.distance) });
        sub = nav.rerouted ? t('nav.rerouted') : nav.laneHint ? t(`nav.lane.${nav.laneHint}`) : '';
        icon = nav.turn;
        break;
      case 'finish':
        main = t('nav.finish', { distance: navDistanceToDisplay(nav.distance) });
        sub = nav.rerouted ? t('nav.rerouted') : '';
        icon = 'finish';
        break;
      case 'arrived':
        main = t('nav.arrived');
        icon = 'finish';
        break;
      case 'none':
        break;
    }
    const key = `${icon}|${main}|${sub}`;
    if (key === this.shownNav) return;
    this.shownNav = key;
    this.navMain.setText(main);
    this.navSub.setText(sub);
    this.drawNavIcon(icon);
  }

  private drawNavIcon(kind: NavIconKind): void {
    const g = this.navIcon.clear();
    if (kind === 'none') return;
    const h = NAV_ICON / 2;
    g.fillStyle(0x2c3039);
    g.fillRoundedRect(-h, -h, NAV_ICON, NAV_ICON, 10);
    g.fillStyle(0xffffff);
    if (kind === 'finish') {
      // Chequered flag on a pole.
      g.fillRect(-14, -18, 3, 36);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          if ((row + col) % 2 === 0) g.fillRect(-11 + col * 7, -18 + row * 7, 7, 7);
        }
      }
      g.lineStyle(1.5, 0xffffff);
      g.strokeRect(-11, -18, 28, 21);
      return;
    }
    // Turn arrow, drawn for a right turn and mirrored for a left one: a shaft
    // coming up from below, bending towards the turn, with the head at the end.
    const dir = kind === 'left' ? -1 : 1;
    const rect = (x0: number, x1: number, y: number, hgt: number) =>
      g.fillRect(Math.min(dir * x0, dir * x1), y, Math.abs(x1 - x0), hgt);
    rect(-11, -4, -8, 26);
    rect(-11, 6, -8, 7);
    g.fillTriangle(dir * 18, -4.5, dir * 6, -16, dir * 6, 7);
  }

  /** Two arrow buttons; the lit one glows amber. Redrawn only when the lit side changes. */
  private drawIndicators(lit: IndicatorSide | null): void {
    if (lit === this.shownIndicator) return;
    this.shownIndicator = lit;
    for (const side of ['left', 'right'] as const) {
      const g = this.indicatorArrows[side].clear();
      const on = lit === side;
      g.fillStyle(on ? 0x5a3f0c : 0x2c3039);
      g.fillRoundedRect(-22, -20, 44, 40, 8);
      g.fillStyle(on ? 0xffb020 : 0x6b7280);
      const dir = side === 'left' ? -1 : 1;
      // Arrow: shaft plus head, pointing left or right.
      g.fillRect(dir === 1 ? -11 : -3, -4, 14, 8);
      g.fillTriangle(dir * 12, 0, dir * 2, -10, dir * 2, 10);
    }
  }

  /** Short message under the top edge, e.g. "-30  Crossed a solid line". Fault log comes in Milestone 7. */
  private showToast(event: RuleEvent): void {
    this.toast?.destroy();
    const message = isStringKey(event.messageKey) ? t(event.messageKey) : event.messageKey;
    const sign = event.points > 0 ? '+' : event.points < 0 ? '\u2212' : '';
    const text = this.add
      .text(0, 0, `${sign}${Math.abs(event.points)}   ${message}`, {
        fontFamily: FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const bg = this.add.graphics();
    bg.fillStyle(SEVERITY_COLORS[event.severity], 0.95);
    bg.fillRoundedRect(-text.width / 2 - 20, -text.height / 2 - 10, text.width + 40, text.height + 20, 20);
    const toast = this.add.container(this.scale.width / 2, 130, [bg, text]);
    this.toast = toast;
    this.tweens.add({
      targets: toast,
      alpha: 0,
      delay: TOAST_MS,
      duration: 400,
      onComplete: () => {
        toast.destroy();
        if (this.toast === toast) this.toast = null;
      },
    });
  }

  private panel(x: number, y: number, w: number, h: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(PANEL_COLOR, PANEL_ALPHA);
    g.fillRoundedRect(x, y, w, h, 12);
    return g;
  }
}
