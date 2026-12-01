import Phaser from 'phaser';
import { DEFAULT_CAR_PARAMS } from '../../core/sim/car';
import { DEFAULT_PEDESTRIAN_PARAMS } from '../../core/sim/pedestrian';
import { DEV_MAP } from '../devFlags';
import { DEFAULT_TRAFFIC_PARAMS } from '../../core/sim/traffic';
import { createBusTextures, createCarTextures, createChildTexture, createCyclistTexture, createPedestrianTexture } from '../render/textures';

/** Creates generated textures, then opens the menu. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    createCarTextures(this, DEFAULT_CAR_PARAMS);
    createPedestrianTexture(this, DEFAULT_PEDESTRIAN_PARAMS.radius);
    createCyclistTexture(this, DEFAULT_TRAFFIC_PARAMS.bike.length, DEFAULT_TRAFFIC_PARAMS.bike.width);
    createBusTextures(this, DEFAULT_TRAFFIC_PARAMS.bus.length, DEFAULT_TRAFFIC_PARAMS.bus.width);
    createChildTexture(this, DEFAULT_PEDESTRIAN_PARAMS.radius * 0.85);
    // Dev: ?map=<name> drives that map straight away.
    if (DEV_MAP) this.scene.start('Drive', { levelIndex: 0, routeIndex: 0, map: DEV_MAP });
    else this.scene.start('Menu');
  }
}
