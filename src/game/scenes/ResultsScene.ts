import Phaser from 'phaser';
import { nextRoute, pickExamRoute, recordRun } from '../../core/progression/progress';
import { isStringKey, t } from '../../i18n';
import type { ResultsData, RouteRef } from '../events';
import { activeLevels, activeProgression, activeRegion } from '../region';
import { loadProgress, saveProgress } from '../save';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Most faults listed; the rest are summed up in one line. */
const MAX_LISTED = 6;
const SEVERITY_COLORS = { minor: '#ffb020', serious: '#ff6b5e', critical: '#ff3b30' } as const;

/**
 * End of a run: pass or fail, stars, and the fault log with a short
 * explanation of each mistake. Shows what core decided; decides nothing.
 */
export class ResultsScene extends Phaser.Scene {
  constructor() {
    super('Results');
  }

  create(data: ResultsData): void {
    const { width, height } = this.scale;
    const { result, score, maxScore } = data;
    this.cameras.main.setBackgroundColor(0x1b1d22);
    const cx = width / 2;

    this.add
      .text(cx, 70, t(result.passed ? 'results.passed' : 'results.failed'), {
        fontFamily: FONT,
        fontSize: '52px',
        fontStyle: 'bold',
        color: result.passed ? '#34c759' : '#ff6b5e',
      })
      .setOrigin(0.5);

    this.drawStars(cx, 140, result.stars, activeProgression.stars.length);

    this.add
      .text(cx, 190, t('results.score', { percent: Math.round(result.percent), points: score.points, max: maxScore }), {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#e8eaee',
      })
      .setOrigin(0.5);

    // Fuel use on an eco route (level 5), in the reasons line's place when there are no reasons.
    const fuel = this.fuelLine(data);
    if (fuel) {
      this.add
        .text(cx, result.reasons.length ? 256 : 228, fuel, { fontFamily: FONT, fontSize: '16px', color: '#aab0bb', align: 'center' })
        .setOrigin(0.5);
    }

    const reasons = result.reasons.map((r) =>
      r === 'serious'
        ? t('results.reason.serious', { max: activeProgression.route.maxSerious })
        : r === 'score'
          ? t('results.reason.score', { percent: activeProgression.route.minPercent })
          : t(`results.reason.${r}`),
    );
    this.add
      .text(cx, 228, reasons.join('  '), { fontFamily: FONT, fontSize: '16px', color: '#ffb020', align: 'center' })
      .setOrigin(0.5);

    // Fault log with explanations.
    const faults = score.log.filter((e) => e.severity !== 'reward');
    const left = cx - 420;
    let y = 272;
    this.add.text(left, y, t(faults.length ? 'results.faults' : 'results.no-faults'), {
      fontFamily: FONT,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffffff',
    });
    y += 38;
    for (const e of faults.slice(0, MAX_LISTED)) {
      const message = isStringKey(e.messageKey) ? t(e.messageKey) : e.messageKey;
      const whyKey = `why.${e.ruleId}`;
      const pts = e.points === 0 ? '' : `−${Math.abs(e.points)}  `;
      this.add.text(left, y, `${pts}${message}`, {
        fontFamily: FONT,
        fontSize: '17px',
        fontStyle: 'bold',
        color: SEVERITY_COLORS[e.severity as keyof typeof SEVERITY_COLORS] ?? '#ffffff',
      });
      if (isStringKey(whyKey)) {
        this.add.text(left + 16, y + 22, t(whyKey), {
          fontFamily: FONT,
          fontSize: '14px',
          color: '#aab0bb',
          wordWrap: { width: 820 },
        });
      }
      y += 50;
    }
    if (faults.length > MAX_LISTED) {
      this.add.text(left, y, `+ ${faults.length - MAX_LISTED}`, { fontFamily: FONT, fontSize: '15px', color: '#aab0bb' });
    }

    // Save the run (best result kept), then offer the next route if this one unlocked it.
    // A dev map run (?map=) is not a level route: don't save it.
    const exam = data.route.exam;
    const routeDef = data.route.map
      ? undefined
      : exam !== undefined
        ? activeLevels.exam[exam]
        : activeLevels.levels[data.route.levelIndex]?.routes[data.route.routeIndex];
    let progress = loadProgress(activeRegion.id);
    if (routeDef) {
      progress = recordRun(progress, routeDef.id, result);
      saveProgress(activeRegion.id, progress);
    }
    // Exam practice: Enter drives another exam route (picked at random), R the same one again.
    const nextExam = exam !== undefined ? pickExamRoute(activeLevels, exam, Math.random()) : null;
    const next =
      nextExam !== null
        ? { levelIndex: data.route.levelIndex, routeIndex: 0, exam: nextExam }
        : result.passed && routeDef
          ? nextRoute(activeLevels, progress, data.route.levelIndex, data.route.routeIndex)
          : null;
    const enterGoesTo: RouteRef = next ?? data.route;
    const help = [
      nextExam !== null ? t('results.next-exam') : next ? t('results.next') : t('results.again'),
      ...(next ? [t('results.retry-key')] : []),
      t('results.levels'),
    ];
    this.add
      .text(cx, height - 40, help.join('      '), { fontFamily: FONT, fontSize: '18px', color: '#e8eaee' })
      .setOrigin(0.5);

    // Key 'down' events, not JustDown (CLAUDE.md, controls).
    const keyboard = this.input.keyboard;
    keyboard?.once('keydown-ENTER', () => this.scene.start('Drive', enterGoesTo));
    keyboard?.once('keydown-R', () => this.scene.start('Drive', data.route));
    keyboard?.once('keydown-ESC', () => this.scene.start('LevelSelect', data.route));
  }

  private fuelLine(data: ResultsData): string | null {
    const avg = data.fuel?.average;
    if (avg === undefined || avg === null) return null;
    const value = avg.toFixed(1);
    const target = data.fuel?.target;
    return target === undefined || target === null ? t('results.fuel', { value }) : t('results.fuel.target', { value, target: target.toFixed(1) });
  }

  private drawStars(cx: number, cy: number, earned: number, total: number): void {
    const g = this.add.graphics();
    const r = 22;
    const gap = 64;
    for (let i = 0; i < total; i++) {
      const x = cx + (i - (total - 1) / 2) * gap;
      g.fillStyle(i < earned ? 0xffcc00 : 0x3a3f4a);
      const pts = Array.from({ length: 10 }, (_, k) => {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const rr = k % 2 === 0 ? r : r * 0.45;
        return { x: x + Math.cos(a) * rr, y: cy + Math.sin(a) * rr } as Phaser.Math.Vector2;
      });
      g.fillPoints(pts, true);
    }
  }
}
