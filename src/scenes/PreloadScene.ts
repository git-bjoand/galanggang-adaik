import Phaser from 'phaser';
import { generateProceduralAssets } from '../graphics/ProceduralAssets';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload(): void {
    const { width, height } = this.cameras.main;
    this.cameras.main.setBackgroundColor('#16100e');

    this.add
      .text(width / 2, height / 2 - 36, 'NAGARI PIXEL: RANAH MINANG', {
        fontFamily: 'monospace',
        fontSize: '16px',
        color: '#f2c14e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const statusText = this.add
      .text(width / 2, height / 2 + 26, 'Memuat kampung nagari...', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#e5d5c0',
      })
      .setOrigin(0.5);

    const barW = 240;
    const barH = 12;
    const barX = Math.floor((width - barW) / 2);
    const barY = Math.floor(height / 2 - 4);

    const bgBox = this.add.graphics();
    bgBox.fillStyle(0x2b1e19, 1);
    bgBox.fillRect(barX - 2, barY - 2, barW + 4, barH + 4);
    bgBox.lineStyle(2, 0xd4a024, 1);
    bgBox.strokeRect(barX - 2, barY - 2, barW + 4, barH + 4);

    const fillBar = this.add.graphics();

    this.load.on('progress', (value: number) => {
      fillBar.clear();
      fillBar.fillStyle(0xf2c14e, 1);
      fillBar.fillRect(barX, barY, Math.floor(barW * value), barH);
      statusText.setText(`Memuat aset... ${Math.round(value * 100)}%`);
    });

    this.load.image('outdoor-map', 'assets/outdoor-map.jpg');
    this.load.spritesheet('rizal', 'assets/rizal-sheet.png', {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet('npc-pacu', 'assets/npc-pacu-sheet.png', {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet('flag-indo', 'assets/anim/flag-indo.png', {
      frameWidth: 44,
      frameHeight: 52,
    });
    this.load.spritesheet('marawa-left', 'assets/anim/marawa-left.png', {
      frameWidth: 36,
      frameHeight: 80,
    });
    this.load.spritesheet('marawa-right', 'assets/anim/marawa-right.png', {
      frameWidth: 36,
      frameHeight: 80,
    });
    this.load.spritesheet('waterwheel', 'assets/anim/waterwheel.png', {
      frameWidth: 84,
      frameHeight: 84,
    });
    this.load.spritesheet('waterfall', 'assets/anim/waterfall.png', {
      frameWidth: 44,
      frameHeight: 56,
    });
    this.load.image('occluder-flagpole', 'assets/occluders/occluder-flagpole.png');
    this.load.image('occluder-cart', 'assets/occluders/occluder-cart.png');
    this.load.image('occluder-gapura', 'assets/occluders/occluder-gapura.png');
    this.load.image('occluder-rg-roof', 'assets/occluders/occluder-rg-roof.png');
    this.load.image('occluder-surau-roof', 'assets/occluders/occluder-surau-roof.png');
    this.load.image('occluder-rangkiang', 'assets/occluders/occluder-rangkiang.png');
    this.load.image('occluder-lapau', 'assets/occluders/occluder-lapau.png');
    this.load.json('outdoor-collision', 'assets/maps/outdoor-collision.json');
    this.load.json('tari-beatmap', 'assets/beatmaps/tari-gelombang.json');
  }

  create(): void {
    generateProceduralAssets(this);
    this.createRizalAnimations();
    this.createWorldAnimations();

    this.scene.start('OutdoorScene');
    this.scene.launch('UIScene');
  }

  private createWorldAnimations(): void {
    const specs: Array<{
      key: string;
      sheet: string;
      endFrame: number;
      frameRate: number;
    }> = [
      { key: 'anim-flag-indo', sheet: 'flag-indo', endFrame: 7, frameRate: 8 },
      { key: 'anim-marawa-left', sheet: 'marawa-left', endFrame: 7, frameRate: 7 },
      { key: 'anim-marawa-right', sheet: 'marawa-right', endFrame: 7, frameRate: 7 },
      { key: 'anim-waterwheel', sheet: 'waterwheel', endFrame: 7, frameRate: 8 },
      { key: 'anim-waterfall', sheet: 'waterfall', endFrame: 3, frameRate: 8 },
    ];

    for (const spec of specs) {
      if (!this.anims.exists(spec.key)) {
        this.anims.create({
          key: spec.key,
          frames: this.anims.generateFrameNumbers(spec.sheet, {
            start: 0,
            end: spec.endFrame,
          }),
          frameRate: spec.frameRate,
          repeat: -1,
        });
      }
    }
  }

  private createRizalAnimations(): void {
    // rizal-sheet.png is 6x4 of 32x48:
    // Row 0 (0..5): Down, Row 1 (6..11): Up, Row 2 (12..17): Left, Row 3 (18..23): Right
    const dirs: Array<{ name: string; row: number }> = [
      { name: 'down', row: 0 },
      { name: 'up', row: 1 },
      { name: 'left', row: 2 },
      { name: 'right', row: 3 },
    ];

    for (const { name, row } of dirs) {
      const start = row * 6;
      const end = start + 5;
      const walkKey = `rizal-walk-${name}`;
      const idleKey = `rizal-idle-${name}`;

      if (!this.anims.exists(walkKey)) {
        this.anims.create({
          key: walkKey,
          frames: this.anims.generateFrameNumbers('rizal', { start, end }),
          frameRate: 9,
          repeat: -1,
        });
      }

      if (!this.anims.exists(idleKey)) {
        this.anims.create({
          key: idleKey,
          frames: [{ key: 'rizal', frame: start }],
          frameRate: 1,
          repeat: 0,
        });
      }
    }
  }
}
