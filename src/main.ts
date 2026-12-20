import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { TitleScene } from './scenes/TitleScene';
import { OutdoorScene } from './scenes/OutdoorScene';
import { UIScene } from './scenes/UIScene';
import { RumahGadangScene } from './scenes/RumahGadangScene';
import { SurauScene } from './scenes/SurauScene';
import { LapauScene } from './scenes/LapauScene';
import { SipakTekongThrowScene } from './scenes/SipakTekongThrowScene';
import { TariGelombangScene } from './scenes/TariGelombangScene';
import { PacuKabauScene } from './scenes/PacuKabauScene';
import { LandikScene } from './scenes/LandikScene';
import { SilekScene } from './scenes/SilekScene';
import { PrologueOverlayScene } from './scenes/PrologueOverlayScene';
import { KoaScene } from './scenes/KoaScene';

// Render Phaser text at 2x resolution so UI and labels stay sharp at 1280x720.
const originalTextFactory = Phaser.GameObjects.GameObjectFactory.prototype.text;
Phaser.GameObjects.GameObjectFactory.prototype.text = function (
  x: number,
  y: number,
  text: string | string[],
  style?: Phaser.Types.GameObjects.Text.TextStyle
): Phaser.GameObjects.Text {
  const nextStyle: Phaser.Types.GameObjects.Text.TextStyle = {
    resolution: 2,
    ...(style ?? {}),
  };
  return originalTextFactory.call(this, x, y, text, nextStyle);
};

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: 1280,
  height: 720,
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
    TitleScene,
    OutdoorScene,
    UIScene,
    RumahGadangScene,
    SurauScene,
    LapauScene,
    SipakTekongThrowScene,
    TariGelombangScene,
    PacuKabauScene,
    LandikScene,
    SilekScene,
    PrologueOverlayScene,
    KoaScene,
  ],
};

export const game = new Phaser.Game(config);
