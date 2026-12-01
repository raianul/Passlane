import type { NavInstruction } from '../core/route/navigation';
import type { RunResult } from '../core/progression/passRules';
import type { RuleEvent } from '../core/rules/types';
import type { RunEnd, ScoreState } from '../core/scoring/score';
import type { CarState } from '../core/sim/car';
import type { IndicatorSide } from '../core/sim/indicator';
import type { CameraMode } from '../core/view/camera';

/** Event the Drive scene emits on game.events every frame; the HUD listens. */
export const DRIVE_UPDATE = 'drive:update';

/** Core state the HUD may read (CLAUDE.md rule 7). */
export interface DriveSnapshot {
  car: Readonly<CarState>;
  cameraMode: CameraMode;
  /** Which indicator is lit right now (already accounts for blinking). */
  indicatorLit: IndicatorSide | null;
  /** Low beam on. */
  lights: boolean;
  /** Rule events from the sim steps run this frame (usually none). */
  events: readonly RuleEvent[];
  /** What the navigation panel should say. */
  nav: NavInstruction;
  score: ScoreState;
  /** The route's maximum score. */
  maxScore: number;
}

/** Which route to drive: indexes into the region's levels.json. */
export interface RouteRef {
  levelIndex: number;
  routeIndex: number;
  /** Dev only (?map=): drive this map instead of the route's. Not saved. */
  map?: string;
}

/** What the Drive scene hands the Results scene when a run ends. */
export interface ResultsData {
  route: RouteRef;
  ended: RunEnd;
  result: RunResult;
  score: ScoreState;
  maxScore: number;
}
