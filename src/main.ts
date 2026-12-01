import Phaser from 'phaser';
import { HudScene } from './game/hud/HudScene';
import { BootScene } from './game/scenes/BootScene';
import { DriveScene } from './game/scenes/DriveScene';
import { LevelSelectScene } from './game/scenes/LevelSelectScene';
import { MenuScene } from './game/scenes/MenuScene';
import { PauseScene } from './game/scenes/PauseScene';
import { RegionSelectScene } from './game/scenes/RegionSelectScene';
import { ResultsScene } from './game/scenes/ResultsScene';
import { TrafficSelectScene } from './game/scenes/TrafficSelectScene';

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
  scene: [BootScene, MenuScene, RegionSelectScene, TrafficSelectScene, LevelSelectScene, DriveScene, HudScene, PauseScene, ResultsScene],
});
