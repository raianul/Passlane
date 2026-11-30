import type { CarState } from '../core/sim/car';
import type { CameraMode } from '../core/view/camera';

/** Event the Drive scene emits on game.events every frame; the HUD listens. */
export const DRIVE_UPDATE = 'drive:update';

/** Core state the HUD may read (CLAUDE.md rule 7). */
export interface DriveSnapshot {
  car: Readonly<CarState>;
  cameraMode: CameraMode;
}
