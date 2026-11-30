import Phaser from 'phaser';
import { lerp, lerpAngle } from '../../core/math';
import {
  DEFAULT_CAR_PARAMS,
  createCar,
  stepCar,
  type CarInput,
  type CarState,
  type Gear,
} from '../../core/sim/car';
import { FixedStepper } from '../../core/sim/fixedStep';
import {
  DEFAULT_CAMERA_PARAMS,
  NORTH,
  createCamera,
  nearestCardinal,
  stepCamera,
  type CameraMode,
  type CameraState,
} from '../../core/view/camera';
import { DRIVE_UPDATE, type DriveSnapshot } from '../events';
import { KeyboardControls } from '../input';
import { drawPracticeYard } from '../render/practiceYard';
import { cameraRotationFor, toPx } from '../render/scale';
import { TEX_BRAKE_LIGHTS, TEX_PLAYER_CAR } from '../render/textures';

/** How far ahead of the car the camera looks, m. Puts the car below screen center. */
const LOOK_AHEAD_M = 7;

/**
 * Runs the simulation at a fixed 60 Hz and draws the result.
 * No game rules are decided here (CLAUDE.md rule 2).
 */
export class DriveScene extends Phaser.Scene {
  private readonly stepper = new FixedStepper();
  private controls!: KeyboardControls;
  private car!: CarState;
  private prevCar!: CarState;
  private camera!: CameraState;
  private cameraMode: CameraMode = 'car-up';
  /** Held until the next sim step consumes it, so a key press is never lost. */
  private pendingGear: Gear | null = null;
  private carSprite!: Phaser.GameObjects.Image;
  private brakeSprite!: Phaser.GameObjects.Image;

  constructor() {
    super('Drive');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x86a06f);
    drawPracticeYard(this);

    this.car = createCar(0, 0, NORTH);
    this.prevCar = this.car;
    this.camera = createCamera(this.cameraMode, this.car.heading);

    this.carSprite = this.add.image(0, 0, TEX_PLAYER_CAR);
    this.brakeSprite = this.add.image(0, 0, TEX_BRAKE_LIGHTS).setVisible(false);

    this.controls = new KeyboardControls(this);
    this.scene.launch('Hud');

    if (import.meta.env.DEV) {
      // Read-only hook for browser checks during development. Not in builds.
      (globalThis as { __d2h?: unknown }).__d2h = {
        car: () => this.car,
        camera: () => this.camera,
        cameraMode: () => this.cameraMode,
      };
    }
    this.render(1);
  }

  override update(_time: number, deltaMs: number): void {
    const frame = this.controls.read();
    if (frame.toggleCamera) this.cameraMode = this.cameraMode === 'car-up' ? 'north-up' : 'car-up';
    if (frame.toggleGear) this.pendingGear = this.car.gear === 'D' ? 'R' : 'D';

    const alpha = this.stepper.advance(deltaMs / 1000, (dt) => {
      const input: CarInput = {
        steer: frame.steer,
        throttle: frame.throttle,
        brake: frame.brake,
        handbrake: frame.handbrake,
        gearRequest: this.pendingGear,
      };
      this.pendingGear = null;
      this.prevCar = this.car;
      this.car = stepCar(this.car, input, DEFAULT_CAR_PARAMS, dt);
      this.camera = stepCamera(
        this.camera,
        {
          mode: this.cameraMode,
          carHeading: this.car.heading,
          // TODO(milestone-2): use the lane direction from the map.
          roadHeading: nearestCardinal(this.car.heading),
          frozen: this.car.gear === 'R',
        },
        DEFAULT_CAMERA_PARAMS,
        dt,
      );
    });

    this.render(alpha);
    const snapshot: DriveSnapshot = { car: this.car, cameraMode: this.cameraMode };
    this.game.events.emit(DRIVE_UPDATE, snapshot);
  }

  /** Draws the state between the last two sim steps. */
  private render(alpha: number): void {
    const x = toPx(lerp(this.prevCar.x, this.car.x, alpha));
    const y = toPx(lerp(this.prevCar.y, this.car.y, alpha));
    const heading = lerpAngle(this.prevCar.heading, this.car.heading, alpha);

    this.carSprite.setPosition(x, y).setRotation(heading);
    this.brakeSprite.setPosition(x, y).setRotation(heading).setVisible(this.car.braking);

    const up = this.camera.upHeading;
    const cam = this.cameras.main;
    cam.setRotation(cameraRotationFor(up));
    cam.centerOn(x + Math.cos(up) * toPx(LOOK_AHEAD_M), y + Math.sin(up) * toPx(LOOK_AHEAD_M));
  }
}
