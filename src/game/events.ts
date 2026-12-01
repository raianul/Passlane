import type { NavInstruction } from '../core/route/navigation';
import type { RunResult } from '../core/progression/passRules';
import type { RuleEvent } from '../core/rules/types';
import type { RunEnd, ScoreState } from '../core/scoring/score';
import type { CarState } from '../core/sim/car';
import type { IndicatorSide } from '../core/sim/indicator';
import type { CameraMode } from '../core/view/camera';
import type { WarningLampKind } from '../core/world/world';

/** What the dashboard alert panel can show. */
export type DashboardAlert = WarningLampKind | 'engine-failure';

/** Event the Drive scene emits on game.events every frame; the HUD listens. */
export const DRIVE_UPDATE = 'drive:update';

/** Core state the HUD may read (CLAUDE.md rule 7). */
export interface DriveSnapshot {
  car: Readonly<CarState>;
  cameraMode: CameraMode;
  /** Which indicator is lit right now (already accounts for blinking); `both` while the hazard lights flash. */
  indicatorLit: IndicatorSide | 'both' | null;
  /** Low beam on. */
  lights: boolean;
  /** The engine is running. */
  engineOn: boolean;
  /** A red alert on the dashboard: a warning lamp (level 6) or the engine failing (level 7), or null. */
  warningLamp: DashboardAlert | null;
  /** Fuel meter, on eco routes only (level 5): consumption now (l/100 km, or l/h when standing), the average and the target. */
  fuel: { instant: number | null; perHour: number; average: number | null; target: number | null } | null;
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
  /** Exam practice: index into the exam route pool (levelIndex/routeIndex are then unused). */
  exam?: number;
}

/** What the Drive scene hands the Results scene when a run ends. */
export interface ResultsData {
  route: RouteRef;
  ended: RunEnd;
  result: RunResult;
  score: ScoreState;
  maxScore: number;
  /** Average fuel use on an eco route, l/100 km, and its target; null elsewhere. */
  fuel: { average: number | null; target: number | null } | null;
}
