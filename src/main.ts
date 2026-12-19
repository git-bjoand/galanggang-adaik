import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { OutdoorScene } from './scenes/OutdoorScene';
import { UIScene } from './scenes/UIScene';
import { RumahGadangScene } from './scenes/RumahGadangScene';
import { SurauScene } from './scenes/SurauScene';
import { SipakTekongThrowScene } from './scenes/SipakTekongThrowScene';
import { TariGelombangScene } from './scenes/TariGelombangScene';
import { PacuKabauScene } from './scenes/PacuKabauScene';
import { LandikScene } from './scenes/LandikScene';
import { SilekScene } from './scenes/SilekScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: 640,
  height: 360,
  backgroundColor: '#0e0b0a',
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [
    BootScene,
    PreloadScene,
    OutdoorScene,
    UIScene,
    RumahGadangScene,
    SurauScene,
    SipakTekongThrowScene,
    TariGelombangScene,
    PacuKabauScene,
    LandikScene,
    SilekScene,
  ],
};

export const game = new Phaser.Game(config);
