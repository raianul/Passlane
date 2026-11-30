import Phaser from 'phaser';
import { lerp, lerpAngle } from '../../core/math';
import type { RuleEvent } from '../../core/rules/types';
import type { CarInput, CarState, Gear } from '../../core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveContext, type DriveState } from '../../core/sim/drive';
import { FixedStepper } from '../../core/sim/fixedStep';
import type { CameraMode } from '../../core/view/camera';
import { parseTiledMap } from '../../core/world/tiled';
import testLoopMap from '../../maps/test-loop.tmj?raw';
import { DRIVE_UPDATE, type DriveSnapshot } from '../events';
import { KeyboardControls } from '../input';
import { activeRegion, activeScoring } from '../region';
import { cameraRotationFor, toPx } from '../render/scale';
import { TEX_BRAKE_LIGHTS, TEX_PLAYER_CAR } from '../render/textures';
import { drawWorld } from '../render/worldRenderer';

/** How far ahead of the car the camera looks, m. Puts the car below screen center. */
const LOOK_AHEAD_M = 7;

/**
 * Runs the core drive session at a fixed 60 Hz and draws the result.
 * No game rules are decided here (CLAUDE.md rule 2).
 */
export class DriveScene extends Phaser.Scene {
  private readonly stepper = new FixedStepper();
  private controls!: KeyboardControls;
  private ctx!: DriveContext;
  private drive!: DriveState;
  /** State before the last sim step; rendering blends between it and the current one. */
  private prevCar!: CarState;
  private prevUpHeading = 0;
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

    const world = parseTiledMap(JSON.parse(testLoopMap));
    this.ctx = createDriveContext(world, activeRegion, activeScoring);
    this.drive = createDriveState(this.ctx, this.cameraMode);
    this.prevCar = this.drive.car;
    this.prevUpHeading = this.drive.camera.upHeading;

    drawWorld(this, world);
    this.carSprite = this.add.image(0, 0, TEX_PLAYER_CAR);
    this.brakeSprite = this.add.image(0, 0, TEX_BRAKE_LIGHTS).setVisible(false);

    this.controls = new KeyboardControls(this);
    this.scene.launch('Hud');

    if (import.meta.env.DEV) {
      // Hook for browser checks during development (e.g. zooming out). Not in builds.
      (globalThis as { __passlane?: unknown }).__passlane = {
        car: () => this.drive.car,
        camera: () => this.drive.camera,
        cameraMode: () => this.cameraMode,
        scene: () => this,
      };
    }
    this.render(1);
  }

  override update(_time: number, deltaMs: number): void {
    const frame = this.controls.read();
    if (frame.toggleCamera) this.cameraMode = this.cameraMode === 'car-up' ? 'north-up' : 'car-up';
    if (frame.toggleGear) this.pendingGear = this.drive.car.gear === 'D' ? 'R' : 'D';

    const events: RuleEvent[] = [];
    const alpha = this.stepper.advance(deltaMs / 1000, (dt) => {
      const input: CarInput = {
        steer: frame.steer,
        throttle: frame.throttle,
        brake: frame.brake,
        handbrake: frame.handbrake,
        gearRequest: this.pendingGear,
      };
      this.pendingGear = null;
      this.prevCar = this.drive.car;
      this.prevUpHeading = this.drive.camera.upHeading;
      const result = stepDrive(this.drive, input, this.cameraMode, this.ctx, dt);
      this.drive = result.state;
      events.push(...result.events);
    });

    this.render(alpha);
    const snapshot: DriveSnapshot = { car: this.drive.car, cameraMode: this.cameraMode, events };
    this.game.events.emit(DRIVE_UPDATE, snapshot);
  }

  /** Draws the state between the last two sim steps. */
  private render(alpha: number): void {
    const car = this.drive.car;
    const x = toPx(lerp(this.prevCar.x, car.x, alpha));
    const y = toPx(lerp(this.prevCar.y, car.y, alpha));
    const heading = lerpAngle(this.prevCar.heading, car.heading, alpha);

    this.carSprite.setPosition(x, y).setRotation(heading);
    this.brakeSprite.setPosition(x, y).setRotation(heading).setVisible(car.braking);

    const up = lerpAngle(this.prevUpHeading, this.drive.camera.upHeading, alpha);
    const cam = this.cameras.main;
    cam.setRotation(cameraRotationFor(up));
    cam.centerOn(x + Math.cos(up) * toPx(LOOK_AHEAD_M), y + Math.sin(up) * toPx(LOOK_AHEAD_M));
  }
}
