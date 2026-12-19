import Phaser from 'phaser';
import { getDayAtmosphere, type DayAtmosphereState } from '../data/dayAtmosphere';

export { getDayAtmosphere, type DayAtmosphereState };

export class DayAtmosphereOverlay {
  private rect: Phaser.GameObjects.Rectangle;
  private intensityScale: number;

  constructor(
    scene: Phaser.Scene,
    opts?: { depth?: number; intensityScale?: number; width?: number; height?: number }
  ) {
    this.intensityScale = opts?.intensityScale ?? 1.0;
    this.rect = scene.add
      .rectangle(0, 0, opts?.width ?? 1280, opts?.height ?? 720, 0x000000, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(opts?.depth ?? 9000);
  }

  apply(minuteOfDay: number): DayAtmosphereState {
    const state = getDayAtmosphere(minuteOfDay);
    this.rect.setFillStyle(state.color, Math.max(0, state.alpha * this.intensityScale));
    return state;
  }

  destroy(): void {
    this.rect.destroy();
  }
}
