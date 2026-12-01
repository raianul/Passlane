import Phaser from 'phaser';
import { evaluateRun } from '../../core/progression/passRules';
import type { NavInstruction } from '../../core/route/navigation';
import type { ScoreState } from '../../core/scoring/score';
import { navDistanceToDisplay, speedToDisplay } from '../../core/units';
import type { RuleEvent } from '../../core/rules/types';
import type { IndicatorSide } from '../../core/sim/indicator';
import { isStringKey, t } from '../../i18n';
import { DRIVE_UPDATE, type DashboardAlert, type DriveSnapshot, type RouteRef } from '../events';
import { activeLevels, activeProgression, activeRegion } from '../region';
import { trafficFor } from '../traffic';

const PANEL_COLOR = 0x1b1d22;
const PANEL_ALPHA = 0.88;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MARGIN = 24;
const TOAST_MS = 2500;
const NAV_W = 440;
const NAV_H = 92;
const NAV_ICON = 64;


const SCORE_W = 320;
const SCORE_H = 104;
const LOG_W = 340;
const LOG_H = 156;
/** Fault log shows this many of the latest faults. */
const LOG_LINES = 3;

type NavIconKind =
  | 'left'
  | 'right'
  | 'exit-left'
  | 'exit-right'
  | 'merge-left'
  | 'merge-right'
  | 'finish'
  | 'none'
  /** Round the circle the way traffic goes (anticlockwise in right-hand traffic) to exit number n. */
  | `roundabout-${'left' | 'right'}-${number}`;

/** Ordinal words for exit numbers 1 to 6; beyond that the number is shown as is. */
const ORDINAL_KEYS = ['nav.ordinal.1', 'nav.ordinal.2', 'nav.ordinal.3', 'nav.ordinal.4', 'nav.ordinal.5', 'nav.ordinal.6'] as const;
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
  private lampIcon!: Phaser.GameObjects.Graphics;
  /** Fuel meter above the speed panel (eco routes only), made on the first snapshot that has fuel. */
  private fuelPanel: { main: Phaser.GameObjects.Text; sub: Phaser.GameObjects.Text; bar: Phaser.GameObjects.Graphics } | null = null;
  private speedPanelTop = 0;
  /** Pass rules for this run: the route's, or the stricter exam rules. */
  private passRules = activeProgression.route;
  /** Warning lamp panel (level 6), made when a lamp first comes on; above the fuel meter if there is one. */
  private warningPanel: { box: Phaser.GameObjects.Container; icon: Phaser.GameObjects.Graphics; title: Phaser.GameObjects.Text; hint: Phaser.GameObjects.Text; kind: DashboardAlert | null } | null = null;
  private shownLights: boolean | null = null;
  private shownIndicator: IndicatorSide | 'both' | null | undefined = undefined;
  private navIcon!: Phaser.GameObjects.Graphics;
  private navMain!: Phaser.GameObjects.Text;
  private navSub!: Phaser.GameObjects.Text;
  private shownNav = '';
  private scoreText!: Phaser.GameObjects.Text;
  private scoreBar!: Phaser.GameObjects.Graphics;
  private countsText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private logText!: Phaser.GameObjects.Text;
  private shownScore = '';

  constructor() {
    super('Hud');
  }

  create(route: RouteRef): void {
    const { width, height } = this.scale;
    const level = activeLevels.levels[route.levelIndex];
    // The scene object is reused on every run: forget what the last run's (destroyed) objects showed.
    this.shownIndicator = undefined;
    this.shownNav = '';
    this.shownScore = '';
    this.toast = null;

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

    // Controls hint, bottom center, on the very first route only (CLAUDE.md, controls).
    if (route.levelIndex === 0 && route.routeIndex === 0) this.controlsHint(width, height);


    // Score and region badge, top right.
    const sx = width - MARGIN - SCORE_W;
    this.panel(sx, MARGIN, SCORE_W, SCORE_H);
    const regionKey = `hud.region.${activeRegion.id}`;
    const badge = this.add.text(sx + 16, MARGIN + 12, isStringKey(regionKey) ? t(regionKey) : activeRegion.id, {
      fontFamily: FONT,
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#1b1d22',
      backgroundColor: '#ffcc00',
      padding: { x: 8, y: 3 },
    });
    this.passRules = route.exam !== undefined ? activeProgression.exam : activeProgression.route;
    const label = route.exam !== undefined
      ? t('hud.route.exam', { route: route.exam + 1, routes: activeLevels.exam.length })
      : level
      ? t('hud.route.label', {
          level: level.number,
          topic: isStringKey(level.topicKey) ? t(level.topicKey) : level.topicKey,
          route: route.routeIndex + 1,
          routes: level.routes.length,
        })
      : '';
    this.add.text(badge.x + badge.width + 10, MARGIN + 14, label, {
      fontFamily: FONT,
      fontSize: '13px',
      color: '#aab0bb',
    });
    this.scoreText = this.add.text(sx + 16, MARGIN + 38, '', {
      fontFamily: FONT,
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#ffffff',
    });
    this.scoreBar = this.add.graphics({ x: sx + 16, y: MARGIN + SCORE_H - 22 });
    if (trafficFor(route) === 'high') {
      this.add
        .text(sx + SCORE_W - 16, MARGIN + 48, t('hud.traffic.high'), { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: '#ffcc00' })
        .setOrigin(1, 0);
    }

    // Fault log, bottom right.
    const lx = width - MARGIN - LOG_W;
    const ly = height - MARGIN - LOG_H;
    this.panel(lx, ly, LOG_W, LOG_H);
    this.countsText = this.add.text(lx + 16, ly + 12, '', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffffff' });
    this.statusText = this.add.text(lx + 16, ly + 38, '', { fontFamily: FONT, fontSize: '15px', color: '#aab0bb' });
    this.logText = this.add.text(lx + 16, ly + 66, '', {
      fontFamily: FONT,
      fontSize: '14px',
      color: '#e8eaee',
      lineSpacing: 6,
      wordWrap: { width: LOG_W - 32 },
    });

    // Speed, indicators and gear, bottom left.
    const panelW = 356;
    const panelH = 90;
    const px = MARGIN;
    const py = height - MARGIN - panelH;
    this.speedPanelTop = py;
    this.fuelPanel = null;
    this.warningPanel = null;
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
    this.lampIcon = this.add.graphics({ x: px + 252, y: arrowY });
    this.shownLights = null;
    this.drawLights(false);
    this.cameraText = this.add.text(px + 128, py + panelH - 21, '', { fontFamily: FONT, fontSize: '12px', color: '#aab0bb' });

    this.game.events.on(DRIVE_UPDATE, this.onDriveUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(DRIVE_UPDATE, this.onDriveUpdate, this);
    });
  }

  private onDriveUpdate(snapshot: DriveSnapshot): void {
    const speed = Math.round(speedToDisplay(snapshot.car.speed, activeRegion.speedUnit));
    this.speedText.setText(String(speed));
    this.gearText.setText(snapshot.engineOn ? t(`hud.gear.${snapshot.car.gear}`) : t('hud.gear.off'));
    this.gearText.setFontSize(snapshot.engineOn ? 30 : 18);
    this.gearText.setColor(!snapshot.engineOn ? '#8a8f98' : snapshot.car.gear === 'R' ? '#ffb347' : '#ffffff');
    if (snapshot.fuel) this.drawFuel(snapshot.fuel, snapshot.engineOn);
    this.drawWarningLamp(snapshot.warningLamp);
    this.cameraText.setText(t(`hud.camera.${snapshot.cameraMode}`));
    this.drawIndicators(snapshot.indicatorLit);
    this.drawLights(snapshot.lights);
    this.drawNav(snapshot.nav);
    this.drawScore(snapshot.score, snapshot.maxScore);
    for (const event of snapshot.events) this.showToast(event);
  }

  /**
   * Fuel meter (eco routes): consumption right now with a bar (green at or under the route's target,
   * amber over it), and the average so far. With the engine off it says how to start it.
   */
  private drawFuel(fuel: NonNullable<DriveSnapshot['fuel']>, engineOn: boolean): void {
    if (!this.fuelPanel) {
      const w = 356;
      const h = 58;
      const x = MARGIN;
      const y = this.speedPanelTop - 8 - h;
      this.panel(x, y, w, h);
      this.fuelPanel = {
        main: this.add.text(x + 16, y + 9, '', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffffff' }),
        sub: this.add.text(x + 16, y + 33, '', { fontFamily: FONT, fontSize: '13px', color: '#aab0bb' }),
        bar: this.add.graphics({ x: x + 200, y: y + 14 }),
      };
    }
    const { main, sub, bar } = this.fuelPanel;
    const one = (v: number) => v.toFixed(1);
    if (!engineOn) {
      main.setText(t('hud.engine.hint')).setColor('#ffb020');
      bar.clear();
    } else {
      main.setText(fuel.instant !== null ? t('hud.fuel.instant', { value: one(fuel.instant) }) : t('hud.fuel.idle', { value: one(fuel.perHour) })).setColor('#ffffff');
      // The bar runs to twice the target (or 20 l/100 km); standing still it stays empty.
      const full = (fuel.target ?? 10) * 2;
      const share = fuel.instant === null ? 0 : Math.min(1, fuel.instant / full);
      const over = fuel.target !== null && fuel.instant !== null && fuel.instant > fuel.target;
      bar.clear();
      bar.fillStyle(0x2c3039);
      bar.fillRoundedRect(0, 0, 140, 10, 4);
      bar.fillStyle(over ? 0xffb020 : 0x34c759);
      if (share > 0) bar.fillRoundedRect(0, 0, Math.max(8, 140 * share), 10, 4);
      if (fuel.target !== null) {
        bar.fillStyle(0xffffff);
        bar.fillRect(70 - 1, -3, 2, 16);
      }
    }
    const parts = [fuel.average !== null ? t('hud.fuel.average', { value: one(fuel.average) }) : ''];
    if (fuel.target !== null) parts.push(t('hud.fuel.target', { value: one(fuel.target) }));
    sub.setText(parts.filter((p) => p !== '').join('   ·   '));
  }

  /** A red alert: the warning lamp's symbol and what to do. Shown while it lasts. */
  private drawWarningLamp(kind: DashboardAlert | null): void {
    if (kind === null) {
      this.warningPanel?.box.setVisible(false);
      return;
    }
    if (!this.warningPanel) {
      const w = 356;
      const h = 64;
      const x = MARGIN;
      const y = this.speedPanelTop - 8 - h - (this.fuelPanel ? 66 : 0);
      const bg = this.add.graphics();
      bg.fillStyle(0x3a1616, 0.92);
      bg.fillRoundedRect(0, 0, w, h, 10);
      bg.lineStyle(2, 0xff3b30);
      bg.strokeRoundedRect(0, 0, w, h, 10);
      const icon = this.add.graphics({ x: 32, y: h / 2 });
      const title = this.add.text(62, 8, '', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ff6b5e' });
      const hint = this.add.text(62, 29, '', { fontFamily: FONT, fontSize: '12px', color: '#e8eaee', wordWrap: { width: w - 76 } });
      this.warningPanel = { box: this.add.container(x, y, [bg, icon, title, hint]), icon, title, hint, kind: null };
    }
    const panel = this.warningPanel;
    panel.box.setVisible(true);
    if (panel.kind === kind) return;
    panel.kind = kind;
    panel.title.setText(t(`hud.warning.${kind}`));
    panel.hint.setText(t(`hud.warning.hint.${kind}`));
    const g = panel.icon.clear();
    g.fillStyle(0xff3b30);
    if (kind === 'oil-pressure') {
      // Oil can: body, spout and a drip.
      g.fillRect(-14, -4, 18, 10);
      g.fillRect(-10, -9, 6, 5);
      g.fillTriangle(4, -2, 4, 4, 16, -7);
      g.fillCircle(17, 4, 2.5);
    } else {
      // Engine block outline with a warning stroke.
      g.lineStyle(3, 0xff3b30);
      g.strokeRect(-12, -7, 22, 14);
      g.fillRect(-7, -11, 10, 4);
      g.fillRect(10, -3, 5, 6);
      g.fillRect(-16, -3, 4, 6);
    }
  }

  /** Score panel and fault log. Redrawn only when the score changes. */
  private drawScore(score: ScoreState, maxScore: number): void {
    const key = `${score.points}|${score.log.length}|${maxScore}`;
    if (key === this.shownScore) return;
    this.shownScore = key;
    const rules = this.passRules;

    this.scoreText.setText(t('hud.score', { points: score.points, max: maxScore }));
    const result = evaluateRun(score, maxScore, true, rules, activeProgression.stars);
    const barW = SCORE_W - 32;
    const g = this.scoreBar.clear();
    g.fillStyle(0x2c3039);
    g.fillRoundedRect(0, 0, barW, 10, 5);
    g.fillStyle(result.passed ? 0x34c759 : 0xffb020);
    if (result.percent > 0) g.fillRoundedRect(0, 0, Math.max(10, (barW * result.percent) / 100), 10, 5);
    // Pass threshold marker.
    const mx = (barW * rules.minPercent) / 100;
    g.fillStyle(0xffffff);
    g.fillRect(mx - 1, -4, 2, 18);

    this.countsText.setText(
      t('hud.counts', { critical: score.counts.critical, serious: score.counts.serious, maxSerious: rules.maxSerious }),
    );
    const status = result.reasons.includes('critical')
      ? t('hud.status.failed-critical')
      : result.reasons.includes('serious')
        ? t('hud.status.failed-serious')
        : result.reasons.includes('score')
          ? t('hud.status.below', { percent: rules.minPercent })
          : t('hud.status.passing');
    // Before anything is scored there is nothing to be below: just show the pass mark.
    if (score.log.length === 0) this.statusText.setText(t('hud.status.ready', { percent: rules.minPercent })).setColor('#aab0bb');
    else this.statusText.setText(status).setColor(result.passed ? '#34c759' : '#ffb020');

    const faults = score.log.filter((e) => e.severity !== 'reward').slice(-LOG_LINES).reverse();
    this.logText.setText(
      faults.length === 0
        ? t('hud.log.empty')
        : faults.map((e) => `${formatPoints(e.points)}  ${isStringKey(e.messageKey) ? t(e.messageKey) : e.messageKey}`).join('\n'),
    );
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
      case 'exit':
        main = t('nav.exit', { distance: navDistanceToDisplay(nav.distance) });
        sub = nav.rerouted ? t('nav.rerouted') : t(`nav.lane.${nav.side}`);
        icon = `exit-${nav.side}`;
        break;
      case 'merge':
        main = t('nav.merge', { distance: navDistanceToDisplay(nav.distance) });
        sub = nav.rerouted ? t('nav.rerouted') : t('nav.merge.hint');
        icon = `merge-${nav.side}`;
        break;
      case 'roundabout': {
        const ordinalKey = ORDINAL_KEYS[nav.exit - 1];
        const ordinal = ordinalKey ? t(ordinalKey) : String(nav.exit);
        main = nav.inside ? t('nav.roundabout.inside', { ordinal }) : t('nav.roundabout', { distance: navDistanceToDisplay(nav.distance), ordinal });
        sub = nav.rerouted ? t('nav.rerouted') : nav.inside ? t('nav.roundabout.exit-hint') : t('nav.roundabout.hint');
        icon = `roundabout-${nav.drivingSide}-${nav.exit}`;
        break;
      }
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
    if (kind.startsWith('roundabout-')) {
      // The circle, the way in from below, and the way out: exit n lies n quarter turns round the
      // circle the way traffic goes (anticlockwise on screen in right-hand traffic).
      const [, side, n] = kind.split('-');
      const sense = side === 'right' ? -1 : 1;
      const r = 9;
      g.lineStyle(5, 0xffffff);
      g.strokeCircle(0, 0, r);
      g.fillStyle(0x8a8f98);
      g.fillRect(-3, r, 6, 20 - r);
      // Screen angle of the exit: below is 90° (y down); anticlockwise on screen is a decreasing angle.
      const a = Math.PI / 2 + sense * (Number(n) % 4) * (Math.PI / 2);
      const ex = Math.cos(a);
      const ey = Math.sin(a);
      g.lineStyle(6, 0xffffff);
      g.lineBetween(ex * r, ey * r, ex * 15, ey * 15);
      const tip = { x: ex * 21, y: ey * 21 };
      const nx = -ey;
      const ny = ex;
      g.fillStyle(0xffffff);
      g.fillTriangle(tip.x, tip.y, ex * 13 + nx * 7, ey * 13 + ny * 7, ex * 13 - nx * 7, ey * 13 - ny * 7);
      return;
    }
    if (kind.startsWith('exit-') || kind.startsWith('merge-')) {
      // Exit: a straight shaft with a branch leaving towards the side. Merge: a shaft from the side joining a straight one.
      const dir = kind.endsWith('left') ? -1 : 1;
      const exit = kind.startsWith('exit-');
      g.fillStyle(0x8a8f98);
      g.fillRect(exit ? -dir * 6 - 3 : dir * 4 - 3, -18, 6, 36);
      g.fillStyle(0xffffff);
      g.lineStyle(6, 0xffffff);
      if (exit) {
        g.lineBetween(-dir * 6, 18, -dir * 6, 2);
        g.lineBetween(-dir * 6, 2, dir * 8, -10);
        g.fillTriangle(dir * 16, -17, dir * 3, -15, dir * 12, -4);
      } else {
        g.lineBetween(-dir * 10, 18, -dir * 10, 6);
        g.lineBetween(-dir * 10, 6, dir * 4, -6);
        g.fillTriangle(dir * 4, -20, dir * -4, -6, dir * 12, -6);
      }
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
  private drawIndicators(lit: IndicatorSide | 'both' | null): void {
    if (lit === this.shownIndicator) return;
    this.shownIndicator = lit;
    for (const side of ['left', 'right'] as const) {
      const g = this.indicatorArrows[side].clear();
      const on = lit === side || lit === 'both';
      g.fillStyle(on ? 0x5a3f0c : 0x2c3039);
      g.fillRoundedRect(-22, -20, 44, 40, 8);
      g.fillStyle(on ? 0xffb020 : 0x6b7280);
      const dir = side === 'left' ? -1 : 1;
      // Arrow: shaft plus head, pointing left or right.
      g.fillRect(dir === 1 ? -11 : -3, -4, 14, 8);
      g.fillTriangle(dir * 12, 0, dir * 2, -10, dir * 2, 10);
    }
  }

  /** Low-beam tell-tale: a lamp with beams slanting down, green when on. Redrawn only when it changes. */
  private drawLights(on: boolean): void {
    if (on === this.shownLights) return;
    this.shownLights = on;
    const g = this.lampIcon.clear();
    g.fillStyle(on ? 0x163d1f : 0x2c3039);
    g.fillRoundedRect(-22, -20, 44, 40, 8);
    const color = on ? 0x3ddc5a : 0x6b7280;
    // The lamp: a half disc facing right...
    g.fillStyle(color);
    g.slice(-4, 0, 9, Math.PI / 2, (3 * Math.PI) / 2, false);
    g.fillPath();
    g.fillRect(-4, -9, 3, 18);
    // ...and three beams slanting down (dipped).
    g.lineStyle(3, color);
    for (const dy of [-6, 0, 6]) g.lineBetween(3, dy, 14, dy + 4);
  }

  /** Short message under the top edge, e.g. "-30  Crossed a solid line". Fault log comes in Milestone 7. */
  private showToast(event: RuleEvent): void {
    this.toast?.destroy();
    const message = isStringKey(event.messageKey) ? t(event.messageKey) : event.messageKey;
    const text = this.add
      .text(0, 0, `${formatPoints(event.points)}   ${message}`, {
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

  private controlsHint(width: number, height: number): void {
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
  }

  private panel(x: number, y: number, w: number, h: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(PANEL_COLOR, PANEL_ALPHA);
    g.fillRoundedRect(x, y, w, h, 12);
    return g;
  }
}

/** "+10", "−5" (real minus sign), or "" for zero. */
function formatPoints(points: number): string {
  if (points === 0) return '';
  return `${points > 0 ? '+' : '\u2212'}${Math.abs(points)}`;
}
