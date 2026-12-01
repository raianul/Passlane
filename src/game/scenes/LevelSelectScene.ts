import Phaser from 'phaser';
import {
  bestExamResult,
  isExamUnlocked,
  pickExamRoute,
  isLevelComplete,
  isLevelUnlocked,
  isRouteUnlocked,
  type Progress,
} from '../../core/progression/progress';
import { isStringKey, t } from '../../i18n';
import type { RouteRef } from '../events';
import { activeLevels, activeProgression, activeRegion } from '../region';
import { DEV_UNLOCK_ALL } from '../devFlags';
import { loadProgress, loadTraffic, saveTraffic } from '../save';
import type { TrafficDensity } from '../../core/world/busyTraffic';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const ROW_W = 470;
const ROW_H = 56;
const ROW_GAP = 8;
const LIST_X = 60;
const LIST_Y = 110;
const CARD_X = 600;
const CARD_W = 620;
const CARD_H = 120;
const COLORS = {
  row: 0x262a31,
  rowLocked: 0x1f2227,
  focus: 0xffcc00,
  text: '#ffffff',
  dim: '#6b7280',
  sub: '#aab0bb',
  star: 0xffcc00,
  starOff: 0x3a3f4a,
};

/**
 * Level and route select. Locked levels and routes are shown but can't be
 * started; which ones are unlocked is decided in core (progression/progress).
 * Keys: Up/Down choose a level, Right/Enter go to its routes, Left/Esc back.
 */
export class LevelSelectScene extends Phaser.Scene {
  private progress!: Progress;
  private levelIndex = 0;
  private routeIndex = 0;
  private focus: 'levels' | 'routes' = 'levels';
  private layer!: Phaser.GameObjects.Container;
  private traffic: TrafficDensity = 'low';
  private trafficText!: Phaser.GameObjects.Text;

  constructor() {
    super('LevelSelect');
  }

  // Unlock checks go through these, so the dev switch (?unlockAll) can open everything that is built.
  private levelOpen(i: number): boolean {
    return DEV_UNLOCK_ALL || isLevelUnlocked(activeLevels, this.progress, i);
  }

  private routeOpen(levelIndex: number, routeIndex: number): boolean {
    const exists = routeIndex < (activeLevels.levels[levelIndex]?.routes.length ?? 0);
    return exists && (DEV_UNLOCK_ALL || isRouteUnlocked(activeLevels, this.progress, levelIndex, routeIndex));
  }

  create(data?: Partial<RouteRef>): void {
    this.cameras.main.setBackgroundColor(0x1b1d22);
    this.progress = loadProgress(activeRegion.id);
    this.levelIndex = data?.levelIndex ?? this.lastUnlockedLevel();
    this.routeIndex = data?.routeIndex ?? 0;
    this.focus = 'levels';

    this.add.text(LIST_X, 40, t('levels.title'), { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#ffffff' });
    this.add
      .text(this.scale.width - 60, 52, `${t('levels.help')}     ${t('levels.back')}`, { fontFamily: FONT, fontSize: '14px', color: COLORS.sub })
      .setOrigin(1, 0);
    this.traffic = loadTraffic();
    this.trafficText = this.add
      .text(LIST_X, LIST_Y + (activeLevels.levels.length + 1) * (ROW_H + ROW_GAP) + 6, '', { fontFamily: FONT, fontSize: '16px', color: COLORS.sub })
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.toggleTraffic());
    this.showTraffic();
    this.layer = this.add.container(0, 0);
    this.redraw();

    const kb = this.input.keyboard;
    kb?.on('keydown-T', () => this.toggleTraffic());
    kb?.on('keydown-UP', () => this.move(-1));
    kb?.on('keydown-DOWN', () => this.move(1));
    kb?.on('keydown-RIGHT', () => this.enterRoutes());
    kb?.on('keydown-LEFT', () => this.back());
    kb?.on('keydown-ESC', () => this.back());
    kb?.on('keydown-ENTER', () => (this.focus === 'routes' ? this.startRoute(this.routeIndex) : this.isExamRow() ? this.startExam() : this.enterRoutes()));
  }

  /** The furthest level the player can play, to open the screen there. */
  private lastUnlockedLevel(): number {
    let last = 0;
    activeLevels.levels.forEach((l, i) => {
      if (l.routes.length > 0 && this.levelOpen(i)) last = i;
    });
    return last;
  }

  private move(delta: number): void {
    if (this.focus === 'levels') {
      // The exam row sits after the levels.
      this.levelIndex = Phaser.Math.Clamp(this.levelIndex + delta, 0, activeLevels.levels.length);
      this.routeIndex = 0;
    } else {
      const routes = activeLevels.levels[this.levelIndex]?.routes.length ?? 0;
      this.routeIndex = Phaser.Math.Clamp(this.routeIndex + delta, 0, Math.max(0, routes - 1));
    }
    this.redraw();
  }

  /** Traffic density for every route started from here (exam practice is always high). */
  private toggleTraffic(): void {
    this.traffic = this.traffic === 'low' ? 'high' : 'low';
    saveTraffic(this.traffic);
    this.showTraffic();
  }

  private showTraffic(): void {
    this.trafficText.setText(t('levels.traffic', { density: t(`levels.traffic.${this.traffic}`) }));
    this.trafficText.setColor(this.traffic === 'high' ? '#ffcc00' : COLORS.sub);
  }

  /** The exam row is selected (it sits after the levels). */
  private isExamRow(): boolean {
    return this.levelIndex === activeLevels.levels.length;
  }

  private examOpen(): boolean {
    return activeLevels.exam.length > 0 && (DEV_UNLOCK_ALL || isExamUnlocked(activeLevels, this.progress));
  }

  /** Exam practice: a random route from the pool, judged by the exam rules. */
  private startExam(): void {
    if (!this.examOpen()) return;
    const exam = pickExamRoute(activeLevels, null, Math.random());
    if (exam === null) return;
    const ref: RouteRef = { levelIndex: activeLevels.levels.length, routeIndex: 0, exam };
    this.scene.start('Drive', ref);
  }

  private enterRoutes(): void {
    if (this.focus === 'routes') return;
    if (this.isExamRow()) return this.startExam();
    if (!this.routeOpen(this.levelIndex, 0)) return;
    this.focus = 'routes';
    this.redraw();
  }

  private back(): void {
    if (this.focus === 'routes') {
      this.focus = 'levels';
      this.redraw();
    } else {
      this.scene.start('RegionSelect');
    }
  }

  private startRoute(routeIndex: number): void {
    if (!this.routeOpen(this.levelIndex, routeIndex)) return;
    const ref: RouteRef = { levelIndex: this.levelIndex, routeIndex };
    this.scene.start('Drive', ref);
  }

  private redraw(): void {
    this.layer.removeAll(true);
    const levels = activeLevels.levels;

    levels.forEach((level, i) => {
      const unlocked = this.levelOpen(i);
      const built = level.routes.length > 0;
      const complete = isLevelComplete(activeLevels, this.progress, i);
      const topic = isStringKey(level.topicKey) ? t(level.topicKey) : level.topicKey;
      const status = !built ? t('levels.soon') : !unlocked ? t('levels.locked') : complete ? '✓' : '';
      this.row(i, `${level.number}  ${topic}`, status, unlocked && built, () => {
        this.levelIndex = i;
        this.focus = 'levels';
        this.redraw();
      });
    });
    const examOpen = this.examOpen();
    const examBest = bestExamResult(activeLevels, this.progress);
    const examStatus = !examOpen ? t('levels.locked') : examBest?.passed ? '✓' : '';
    this.row(levels.length, t('levels.exam'), examStatus, examOpen, () => {
      this.levelIndex = levels.length;
      this.focus = 'levels';
      this.redraw();
    });
    if (this.isExamRow()) this.drawExamCard(examOpen, examBest);

    this.drawRoutes();
  }

  private row(i: number, label: string, status: string, playable: boolean, onClick: () => void): void {
    const y = LIST_Y + i * (ROW_H + ROW_GAP);
    const selected = i === this.levelIndex;
    const bg = this.add
      .rectangle(LIST_X, y, ROW_W, ROW_H, playable ? COLORS.row : COLORS.rowLocked)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', onClick);
    if (selected) bg.setStrokeStyle(3, this.focus === 'levels' ? COLORS.focus : 0x6b7280);
    const text = this.add.text(LIST_X + 18, y + ROW_H / 2, label, {
      fontFamily: FONT,
      fontSize: '18px',
      fontStyle: 'bold',
      color: playable ? COLORS.text : COLORS.dim,
    });
    text.setOrigin(0, 0.5);
    const right = this.add
      .text(LIST_X + ROW_W - 18, y + ROW_H / 2, status, { fontFamily: FONT, fontSize: '15px', color: status === '✓' ? '#34c759' : COLORS.dim })
      .setOrigin(1, 0.5);
    this.layer.add([bg, text, right]);
  }

  /** What exam practice is, its pass rules and the best result so far. */
  private drawExamCard(open: boolean, best: ReturnType<typeof bestExamResult>): void {
    const rules = activeProgression.exam;
    const card = this.add
      .rectangle(CARD_X, LIST_Y, CARD_W, CARD_H + 60, open ? COLORS.row : COLORS.rowLocked)
      .setOrigin(0)
      .setInteractive({ useHandCursor: open })
      .on('pointerdown', () => this.startExam());
    card.setStrokeStyle(3, open ? COLORS.focus : 0x6b7280);
    const title = this.add.text(CARD_X + 24, LIST_Y + 22, t('levels.exam'), { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: open ? COLORS.text : COLORS.dim });
    const lines = [
      `${t('levels.exam.about')} ${t('levels.exam.traffic')}`,
      rules.maxSerious === 0 ? t('levels.exam.rules-none', { percent: rules.minPercent }) : t('levels.exam.rules', { percent: rules.minPercent, serious: rules.maxSerious }),
      open ? (best ? t('levels.best', { percent: Math.round(best.bestPercent) }) : t('levels.exam.start')) : t('levels.exam.locked'),
    ];
    const sub = this.add.text(CARD_X + 24, LIST_Y + 60, lines.join('\n'), { fontFamily: FONT, fontSize: '16px', color: COLORS.sub, lineSpacing: 8, wordWrap: { width: CARD_W - 48 } });
    this.layer.add([card, title, sub]);
  }

  private drawRoutes(): void {
    const level = activeLevels.levels[this.levelIndex];
    if (!level || level.routes.length === 0) return;
    level.routes.forEach((route, k) => {
      const y = LIST_Y + k * (CARD_H + 16);
      const unlocked = this.routeOpen(this.levelIndex, k);
      const best = this.progress.routes[route.id];
      const selected = this.focus === 'routes' && k === this.routeIndex;
      const card = this.add
        .rectangle(CARD_X, y, CARD_W, CARD_H, unlocked ? COLORS.row : COLORS.rowLocked)
        .setOrigin(0)
        .setInteractive({ useHandCursor: unlocked })
        .on('pointerdown', () => this.startRoute(k));
      if (selected) card.setStrokeStyle(3, COLORS.focus);
      const title = this.add.text(CARD_X + 24, y + 22, t('levels.route', { route: k + 1 }), {
        fontFamily: FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: unlocked ? COLORS.text : COLORS.dim,
      });
      const sub = this.add.text(
        CARD_X + 24,
        y + 62,
        !unlocked ? t('levels.locked') : best ? t('levels.best', { percent: Math.round(best.bestPercent) }) : '',
        { fontFamily: FONT, fontSize: '16px', color: COLORS.sub },
      );
      const stars = this.add.graphics();
      for (let s = 0; s < 3; s++) {
        stars.fillStyle(s < (best?.bestStars ?? 0) ? COLORS.star : COLORS.starOff);
        const cx = CARD_X + CARD_W - 120 + s * 40;
        const cy = y + CARD_H / 2;
        const pts = Array.from({ length: 10 }, (_, j) => {
          const a = -Math.PI / 2 + (j * Math.PI) / 5;
          const r = j % 2 === 0 ? 15 : 7;
          return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r } as Phaser.Math.Vector2;
        });
        stars.fillPoints(pts, true);
      }
      this.layer.add([card, title, sub, stars]);
    });
  }
}
