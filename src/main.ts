import Phaser from 'phaser';
import { HudScene } from './game/hud/HudScene';
import { BootScene } from './game/scenes/BootScene';
import { DriveScene } from './game/scenes/DriveScene';
import { ResultsScene } from './game/scenes/ResultsScene';

/** 16:9 canvas, scaled to fit the window (CLAUDE.md, visual reference). */
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#1b1d22',
  antialias: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, DriveScene, HudScene, ResultsScene],
});
