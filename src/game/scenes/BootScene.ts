import Phaser from 'phaser';
import { DEFAULT_CAR_PARAMS } from '../../core/sim/car';
import { createCarTextures } from '../render/textures';

/** Creates generated textures, then starts driving. Menus come in later milestones. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    createCarTextures(this, DEFAULT_CAR_PARAMS);
    this.scene.start('Drive');
  }
}
