import Phaser from 'phaser';
import { lerp, lerpAngle } from '../../core/math';
import type { RuleEvent } from '../../core/rules/types';
import type { CarState, Gear } from '../../core/sim/car';
import { createDriveContext, createDriveState, stepDrive, type DriveContext, type DriveState } from '../../core/sim/drive';
import { evaluateRun } from '../../core/progression/passRules';
import { navInstruction } from '../../core/route/navigation';
import { FixedStepper } from '../../core/sim/fixedStep';
import { isIndicatorLit, type IndicatorSide } from '../../core/sim/indicator';
import type { CameraMode } from '../../core/view/camera';
import { averageConsumption, instantConsumption } from '../../core/sim/fuel';
import { DRIVE_UPDATE, type DriveSnapshot, type ResultsData, type RouteRef } from '../events';
import { loadMap } from '../maps';
import { trafficFor } from '../traffic';
import { withTraffic, type TrafficDensity } from '../../core/world/busyTraffic';
import { KeyboardControls } from '../input';
import { activeLevels, activeProgression, activeRegion, activeScoring } from '../region';
import { cameraRotationFor, toPx } from '../render/scale';
import { VIEW, lookAheadMeters, stepZoom, symbolScaleFor, targetZoom } from '../render/cameraView';
import {
  TEX_BRAKE_LIGHTS,
  TEX_HEADLIGHTS,
  TEX_INDICATOR_LEFT,
  TEX_INDICATOR_RIGHT,
  TEX_BUS,
  TEX_BUS_HAZARD,
  TEX_CHILD,
  TEX_CYCLIST,
  TEX_PEDESTRIAN,
  TEX_PLAYER_CAR,
  trafficTexture,
} from '../render/textures';
import type { VehicleState } from '../../core/sim/traffic';
import { hazardActors } from '../../core/events/hazards';
import { createSignalViews, drawSigns, type SignalViews } from '../render/junctionControl';
import { WeatherView } from '../render/weather';
import { HEADLIGHT_DEPTH, createDuskTint, drawFallenTree, drawTunnels, drawWorld } from '../render/worldRenderer';
import { tunnelAt } from '../../core/rules/tunnel';

/** After the run ends, the last moment stays on screen this long before the results, ms. */
const RESULTS_DELAY_MS = 1500;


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
  private pendingIndicator: IndicatorSide | null = null;
  private pendingLights = false;
  private pendingEngine = false;
  private pendingHazards = false;
  private pendingTriangle = false;
  /** The warning triangle, once put out. */
  private triangleSprite: Phaser.GameObjects.Graphics | null = null;
  /** Low beam overlays: the player's car, and other cars when the weather calls for lights. */
  private headlightSprite!: Phaser.GameObjects.Image;
  private weatherView!: WeatherView;
  /** Obstacles (shown once they come down) and the dusk tint, if any. */
  private obstacleGfx: Phaser.GameObjects.Graphics[] = [];
  private duskTint: Phaser.GameObjects.Rectangle | null = null;
  private carSprite!: Phaser.GameObjects.Image;
  /** Overlays drawn with the car's transform: brake lights, left and right indicators. */
  private brakeSprite!: Phaser.GameObjects.Image;
  private indicatorSprites!: Record<IndicatorSide, Phaser.GameObjects.Image>;
  /** Other traffic: body, brake lights and indicators per vehicle, and the state before the last step. */
  private vehicleSprites: {
    body: Phaser.GameObjects.Image;
    /** A cyclist or a bus: no car brake-light or indicator overlays. */
    bike: boolean;
    /** A bus's hazard lights, when they are on. */
    hazard: Phaser.GameObjects.Image | null;
    brake: Phaser.GameObjects.Image;
    ind: Record<IndicatorSide, Phaser.GameObjects.Image>;
    lights: Phaser.GameObjects.Image | null;
  }[] = [];
  private prevVehicles: VehicleState[] = [];
  private pedestrianSprites: Phaser.GameObjects.Image[] = [];
  private hazardGfx!: Phaser.GameObjects.Graphics;
  private childSprites = new Map<string, Phaser.GameObjects.Image>();
  private signalViews!: SignalViews;
  /** Signs and lights: kept the same size on screen when the camera zooms out, so they stay readable. */
  private symbols: (Phaser.GameObjects.Container | Phaser.GameObjects.Graphics)[] = [];
  private resultsScheduled = false;
  /** Camera zoom, eased towards the one for the car's speed. */
  private viewZoom = VIEW.zoomStill;
  private route: RouteRef = { levelIndex: 0, routeIndex: 0 };
  private traffic: TrafficDensity = 'low';

  constructor() {
    super('Drive');
  }

  create(data: RouteRef): void {
    this.route = data;
    const routeDef = data.exam !== undefined ? activeLevels.exam[data.exam] : activeLevels.levels[data.levelIndex]?.routes[data.routeIndex];
    const mapName = data.map ?? routeDef?.map;
    if (!mapName) throw new Error(`No route ${data.routeIndex + 1} in level ${data.levelIndex + 1}`);
    // The scene object is reused when a run restarts: reset per-run fields.
    this.resultsScheduled = false;
    this.viewZoom = VIEW.zoomStill;
    this.stepper.reset();
    this.pendingGear = null;
    this.pendingIndicator = null;
    this.pendingLights = false;
    this.pendingEngine = false;
    this.pendingHazards = false;
    this.pendingTriangle = false;
    this.triangleSprite = null;
    this.cameras.main.setBackgroundColor(0x86a06f);

    this.traffic = trafficFor(data);
    const world = withTraffic(loadMap(mapName), this.traffic, { drivingSide: activeRegion.drivingSide, speedLimits: activeRegion.speedLimits });
    this.ctx = createDriveContext(world, activeRegion, activeScoring);
    this.drive = createDriveState(this.ctx, this.cameraMode);
    this.prevCar = this.drive.car;
    this.prevUpHeading = this.drive.camera.upHeading;

    drawWorld(this, world);
    const signs = drawSigns(this, world.signs, activeRegion.drivingSide);
    this.signalViews = createSignalViews(this, world.signals);
    this.symbols = [...signs, ...this.signalViews.objects];
    this.pedestrianSprites = this.drive.pedestrians.map(() => this.add.image(0, 0, TEX_PEDESTRIAN).setVisible(false));
    this.prevVehicles = this.drive.vehicles;
    const hasTunnels = world.zones.some((z) => z.type === 'tunnel');
    this.vehicleSprites = this.drive.vehicles.map((_, i) => {
      const spec = this.ctx.vehiclePlans[i]?.spec;
      const kind = spec?.kind ?? 'car';
      return {
        body: this.add.image(0, 0, kind === 'bike' ? TEX_CYCLIST : kind === 'bus' ? TEX_BUS : trafficTexture(i)).setVisible(false),
        bike: kind !== 'car',
        lights: kind === 'car' && (this.ctx.lowBeamRequired || hasTunnels) ? this.add.image(0, 0, TEX_HEADLIGHTS).setVisible(false).setDepth(HEADLIGHT_DEPTH) : null,
        hazard: kind === 'bus' && spec?.hazardLights ? this.add.image(0, 0, TEX_BUS_HAZARD).setVisible(false) : null,
        brake: this.add.image(0, 0, TEX_BRAKE_LIGHTS).setVisible(false),
        ind: {
          left: this.add.image(0, 0, TEX_INDICATOR_LEFT).setVisible(false),
          right: this.add.image(0, 0, TEX_INDICATOR_RIGHT).setVisible(false),
        },
      };
    });
    // Hazards: balls and opening doors are drawn each frame; children are sprites.
    this.hazardGfx = this.add.graphics();
    this.childSprites = new Map(this.ctx.world.hazards.filter((h) => h.type !== 'door').map((h) => [h.id, this.add.image(0, 0, TEX_CHILD).setVisible(false)]));
    this.headlightSprite = this.add.image(0, 0, TEX_HEADLIGHTS).setVisible(false).setDepth(HEADLIGHT_DEPTH);
    this.carSprite = this.add.image(0, 0, TEX_PLAYER_CAR);
    this.brakeSprite = this.add.image(0, 0, TEX_BRAKE_LIGHTS).setVisible(false);
    this.indicatorSprites = {
      left: this.add.image(0, 0, TEX_INDICATOR_LEFT).setVisible(false),
      right: this.add.image(0, 0, TEX_INDICATOR_RIGHT).setVisible(false),
    };

    this.obstacleGfx = world.obstacles.map((o) => {
      const g = this.add.graphics({ x: toPx(o.position.x), y: toPx(o.position.y) }).setRotation(o.heading).setVisible(false);
      drawFallenTree(g, o.length, o.width);
      return g;
    });
    drawTunnels(this, world);
    this.duskTint = world.daylight === 'dusk' ? createDuskTint(this) : null;
    this.weatherView = new WeatherView(this, world.weather);
    this.controls = new KeyboardControls(this);
    this.scene.launch('Hud', data);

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
    const frame = this.controls.read(deltaMs / 1000, this.drive.car.speed);
    if (frame.pause && !this.drive.ended) {
      this.scene.pause();
      this.scene.launch('Pause', this.route);
      return;
    }
    if (frame.toggleCamera) this.cameraMode = this.cameraMode === 'car-up' ? 'north-up' : 'car-up';
    if (frame.toggleGear) this.pendingGear = this.drive.car.gear === 'D' ? 'R' : 'D';
    if (frame.indicatorLeft) this.pendingIndicator = 'left';
    if (frame.indicatorRight) this.pendingIndicator = 'right';
    if (frame.toggleLights) this.pendingLights = !this.pendingLights;
    if (frame.toggleEngine) this.pendingEngine = !this.pendingEngine;
    if (frame.toggleHazards) this.pendingHazards = !this.pendingHazards;
    if (frame.placeTriangle) this.pendingTriangle = true;

    const events: RuleEvent[] = [];
    const alpha = this.stepper.advance(deltaMs / 1000, (dt) => {
      const car = {
        steer: frame.steer,
        throttle: frame.throttle,
        brake: frame.brake,
        handbrake: frame.handbrake,
        gearRequest: this.pendingGear,
      };
      const indicatorTap = this.pendingIndicator;
      const lightsTap = this.pendingLights;
      const engineTap = this.pendingEngine;
      const hazardTap = this.pendingHazards;
      const triangleTap = this.pendingTriangle;
      this.pendingTriangle = false;
      this.pendingEngine = false;
      this.pendingHazards = false;
      this.pendingGear = null;
      this.pendingIndicator = null;
      this.pendingLights = false;
      this.prevCar = this.drive.car;
      this.prevVehicles = this.drive.vehicles;
      this.prevUpHeading = this.drive.camera.upHeading;
      const result = stepDrive(this.drive, { car, indicatorTap, lightsTap, engineTap, hazardTap, triangleTap, cameraMode: this.cameraMode }, this.ctx, dt);
      this.drive = result.state;
      events.push(...result.events);
    });

    this.viewZoom = stepZoom(this.viewZoom, targetZoom(this.drive.car.speed), deltaMs / 1000);
    this.render(alpha);
    const snapshot: DriveSnapshot = {
      car: this.drive.car,
      cameraMode: this.cameraMode,
      indicatorLit: this.indicatorLit(),
      lights: this.drive.lights,
      engineOn: this.drive.engineOn,
      warningLamp: this.drive.warningLamp.kind ?? (this.drive.breakdown.phase === 'failed' || this.drive.breakdown.phase === 'stopped' ? 'engine-failure' : null),
      fuel: this.ctx.eco
        ? {
            instant: instantConsumption(this.drive.fuel.rate, this.drive.car.speed),
            perHour: this.drive.fuel.rate * 3600,
            average: averageConsumption(this.drive.fuel),
            target: this.ctx.fuelTarget,
          }
        : null,
      events,
      nav: navInstruction(this.drive.nav, this.drive.car, this.ctx.nav, this.drive.time),
      score: this.drive.score,
      maxScore: this.ctx.maxScore,
    };
    this.game.events.emit(DRIVE_UPDATE, snapshot);
    if (this.drive.ended && !this.resultsScheduled) this.scheduleResults(this.drive.ended);
  }

  /** Holds the final moment briefly, then shows the Results scene. Pass/fail is decided in core. */
  private scheduleResults(ended: NonNullable<DriveState['ended']>): void {
    this.resultsScheduled = true;
    const { score } = this.drive;
    const data: ResultsData = {
      route: this.route,
      ended,
      score,
      maxScore: this.ctx.maxScore,
      fuel: this.ctx.eco ? { average: averageConsumption(this.drive.fuel), target: this.ctx.fuelTarget } : null,
      // Exam practice is judged by the stricter exam rules (CLAUDE.md, Progression).
      result: evaluateRun(score, this.ctx.maxScore, ended === 'arrived', this.route.exam !== undefined ? activeProgression.exam : activeProgression.route, activeProgression.stars),
    };
    this.time.delayedCall(RESULTS_DELAY_MS, () => {
      this.scene.stop('Hud');
      this.scene.start('Results', data);
    });
  }

  /** Draws the state between the last two sim steps. */
  private render(alpha: number): void {
    const car = this.drive.car;
    const x = toPx(lerp(this.prevCar.x, car.x, alpha));
    const y = toPx(lerp(this.prevCar.y, car.y, alpha));
    const heading = lerpAngle(this.prevCar.heading, car.heading, alpha);

    this.headlightSprite.setPosition(x, y).setRotation(heading).setVisible(this.drive.lights);
    this.carSprite.setPosition(x, y).setRotation(heading);
    this.brakeSprite.setPosition(x, y).setRotation(heading).setVisible(car.braking);
    const lit = this.indicatorLit();
    for (const side of ['left', 'right'] as const) {
      this.indicatorSprites[side].setPosition(x, y).setRotation(heading).setVisible(lit === side || lit === 'both');
    }
    this.renderVehicles(alpha);
    this.signalViews.update(this.drive.signalAspects);
    // Pedestrians walk ~2 cm per step, so they are drawn at the latest state without blending.
    this.drive.pedestrians.forEach((ped, i) => {
      const visible = ped.phase === 'walking' || ped.phase === 'waiting' || ped.phase === 'crossing';
      this.pedestrianSprites[i]?.setVisible(visible).setPosition(toPx(ped.position.x), toPx(ped.position.y)).setRotation(ped.heading);
    });

    this.renderHazards();
    this.drive.emergencyStop.phases.forEach((phase, i) => this.obstacleGfx[i]?.setVisible(phase !== 'hidden'));
    this.duskTint?.setPosition(x, y);
    const triangle = this.drive.breakdown.triangle;
    if (triangle && !this.triangleSprite) {
      // A red warning triangle with a white centre, upright on the screen's road as it faces the traffic behind.
      const g = this.add.graphics({ x: toPx(triangle.x), y: toPx(triangle.y) });
      const r = toPx(0.9);
      g.fillStyle(0xd7261e);
      g.fillTriangle(0, -r, r * 0.87, r * 0.5, -r * 0.87, r * 0.5);
      g.fillStyle(0xffffff);
      g.fillTriangle(0, -r * 0.45, r * 0.4, r * 0.24, -r * 0.4, r * 0.24);
      this.triangleSprite = g;
      this.symbols.push(g);
    }
    this.weatherView.update(x, y, this.drive.time);

    const up = lerpAngle(this.prevUpHeading, this.drive.camera.upHeading, alpha);
    const cam = this.cameras.main;
    cam.setRotation(cameraRotationFor(up));
    cam.setZoom(this.viewZoom);
    const symbolScale = symbolScaleFor(this.viewZoom);
    for (const o of this.symbols) o.setScale(symbolScale);
    // People are drawn bigger the same way, so they can be seen (visual only: the rules use their real size).
    for (const p of this.pedestrianSprites) p.setScale(symbolScale);
    const ahead = toPx(lookAheadMeters(this.viewZoom));
    cam.centerOn(x + Math.cos(up) * ahead, y + Math.sin(up) * ahead);
  }

  /** Other traffic, blended between the last two sim steps like the player's car. */
  private renderVehicles(alpha: number): void {
    // Indicators blink with the same rhythm as the player's (1.5 Hz).
    const blinkOn = this.drive.time * this.ctx.indicatorParams.blinkHz * 2 % 2 < 1;
    this.drive.vehicles.forEach((v, i) => {
      const sprites = this.vehicleSprites[i];
      if (!sprites) return;
      const prev = this.prevVehicles[i] ?? v;
      const visible = v.phase === 'driving';
      const vx = toPx(lerp(prev.x, v.x, alpha));
      const vy = toPx(lerp(prev.y, v.y, alpha));
      const h = lerpAngle(prev.heading, v.heading, alpha);
      sprites.body.setVisible(visible).setPosition(vx, vy).setRotation(h);
      sprites.brake.setVisible(visible && !sprites.bike && v.braking).setPosition(vx, vy).setRotation(h);
      for (const side of ['left', 'right'] as const) {
        sprites.ind[side].setVisible(visible && !sprites.bike && blinkOn && v.indicator === side).setPosition(vx, vy).setRotation(h);
      }
      sprites.hazard?.setVisible(visible && blinkOn).setPosition(vx, vy).setRotation(h);
      // Other cars drive with low beam when the weather calls for it, and in tunnels.
      const lit = this.ctx.lowBeamRequired || tunnelAt(this.ctx.world.zones, v) !== null;
      sprites.lights?.setVisible(visible && lit).setPosition(vx, vy).setRotation(h);
    });
  }

  /** Balls, opening doors and children of the scripted hazards. */
  private renderHazards(): void {
    const actors = hazardActors(this.drive.hazards, this.ctx.hazards, this.drive.time);
    const g = this.hazardGfx.clear();
    for (const d of actors.doors) {
      g.fillStyle(0x2b2f36);
      g.fillPoints(d.polygon.map((p) => ({ x: toPx(p.x), y: toPx(p.y) }) as Phaser.Math.Vector2), true);
    }
    for (const b of actors.balls) {
      g.fillStyle(0xffffff);
      g.fillCircle(toPx(b.x), toPx(b.y), toPx(0.35));
      g.fillStyle(0xd9534f);
      g.fillCircle(toPx(b.x), toPx(b.y), toPx(0.22));
    }
    const scale = symbolScaleFor(this.viewZoom);
    for (const [id, sprite] of this.childSprites) {
      const c = actors.children.find((ch) => ch.id === id);
      sprite.setVisible(c !== undefined);
      if (c) sprite.setPosition(toPx(c.position.x), toPx(c.position.y)).setRotation(c.heading).setScale(scale);
    }
  }

  /** What flashes right now: the hazard lights (both sides) override the indicator, as in a real car. */
  private indicatorLit(): IndicatorSide | 'both' | null {
    const { indicator, time, hazardLightsSince } = this.drive;
    if (hazardLightsSince !== null) {
      return isIndicatorLit({ ...indicator, side: 'left', since: hazardLightsSince }, time, this.ctx.indicatorParams) ? 'both' : null;
    }
    return isIndicatorLit(indicator, time, this.ctx.indicatorParams) ? indicator.side : null;
  }
}
