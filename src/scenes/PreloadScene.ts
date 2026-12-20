import Phaser from 'phaser';
import firstHarvestVoiceUrl from '../../assets/audio/sfx/satoAngParid(sopan) .mp3?url';
import { generateProceduralAssets } from '../graphics/ProceduralAssets';
import { CHARACTER_IDS } from '../data/characters';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    const width = 640;
    const height = 360;
    this.cameras.main.setBackgroundColor('#16100e');

    this.add
      .text(width / 2, height / 2 - 36, 'GALANGGANG ADAIK: RANAH MINANG', {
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

    this.load.image('outdoor-map', 'assets/outdoor-map.png');
    this.load.image('outdoor-map-clean', 'assets/outdoor-map.jpg');
    this.load.image('interior-rumah-gadang', 'assets/maps/interior-rumah-gadang.jpg');
    this.load.image('interior-surau', 'assets/maps/interior-surau.png');
    this.load.image('interior-lapau', 'assets/maps/interior-lapau.png');
    this.load.image('lapau-koa-tabletop', 'assets/maps/lapau-koa-tabletop.png');
    this.load.image('koa-mak-sati-seated', 'assets/maps/koa-mak-sati-seated.png');
    this.load.image('koa-uda-hendra-seated', 'assets/maps/koa-uda-hendra-seated.png');
    this.load.image('mukena-white', 'assets/maps/mukena-white.png');
    this.load.image('mukena-cream', 'assets/maps/mukena-cream.png');
    this.load.image('mukena-sage', 'assets/maps/mukena-sage.png');
    this.load.audio('sfx-edi-godok', 'assets/audio/sfx/ediGodok.mp3');
    this.load.audio('sfx-first-harvest-voice', firstHarvestVoiceUrl);
    this.load.audio('ambient-water', 'assets/audio/bgm/suaraAir.mp3');
    this.load.image('dialog-rizal-neutral', 'assets/dialog/rizal/neutral.png');
    for (const id of CHARACTER_IDS) {
      this.load.spritesheet(id, `assets/characters/${id}-sheet.png`, {
        frameWidth: 32,
        frameHeight: 48,
      });
    }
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
    this.load.spritesheet('tari-rizal-sheet', 'assets/tari/tari-rizal-sheet.png', {
      frameWidth: 64,
      frameHeight: 64,
    });
    this.load.spritesheet('silek-rizal', 'assets/silat/rizal-silat-sheet.png', {
      frameWidth: 96,
      frameHeight: 112,
    });
    this.load.spritesheet('silek-mak-sati', 'assets/silat/mak-sati-silat-sheet.png', {
      frameWidth: 96,
      frameHeight: 112,
    });
    this.load.spritesheet('tari-penari-sheet', 'assets/tari/tari-penari-sheet.png', {
      frameWidth: 64,
      frameHeight: 64,
    });
    this.load.image('occluder-flagpole', 'assets/occluders/occluder-flagpole.png');
    this.load.image('occluder-cart', 'assets/occluders/occluder-cart.png');
    this.load.image('occluder-gapura', 'assets/occluders/occluder-gapura.png');
    this.load.image('occluder-rg-roof', 'assets/occluders/occluder-rg-roof.png');
    this.load.image('occluder-surau-roof', 'assets/occluders/occluder-surau-roof.png');
    this.load.image('occluder-rangkiang', 'assets/occluders/occluder-rangkiang.png');
    this.load.image('occluder-lapau', 'assets/occluders/occluder-lapau.png');
    this.load.image('occluder-tree-plaza', 'assets/occluders/occluder-tree-plaza.png');
    this.load.image('occluder-bamboo-left', 'assets/occluders/occluder-bamboo-left.png');
    this.load.image('occluder-bamboo-right', 'assets/occluders/occluder-bamboo-right.png');
    this.load.image('occluder-coconut-well', 'assets/occluders/occluder-coconut-well.png');
    this.load.json('outdoor-collision', 'assets/maps/outdoor-collision.json');
    this.load.json('tari-beatmap', 'assets/beatmaps/tari-gelombang.json');
    for (const heroId of [
      'hero_hatta',
      'hero_bonjol',
      'hero_rasuna',
      'hero_rohana',
      'hero_agus_salim',
      'hero_sjahrir',
    ]) {
      this.load.image(`culture-${heroId}`, `assets/heroes/${heroId}.jpg`);
    }
    for (const cid of ['pakaian_adat', 'carano_sirih', 'alat_musik', 'tonggak_tuo']) {
      this.load.image(`culture-${cid}`, `assets/culture/${cid}.jpg`);
    }
    this.load.spritesheet('prolog-dodi', 'assets/prolog/dodi-sheet.png', {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet('prolog-siti', 'assets/prolog/siti-sheet.png', {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet('prolog-sedan', 'assets/prolog/mobil-sedan-sheet.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.image('prolog-dodi-portrait', 'assets/prolog/dodi-portrait.png');
    this.load.image('prolog-dodi-portrait-stern', 'assets/prolog/dodi-portrait-stern.png');
    this.load.image('prolog-siti-portrait', 'assets/prolog/siti-portrait.png');
    this.load.image('prolog-portrait-rizal-thinking', 'assets/dialog/rizal/thinking.png');
    this.load.image('prolog-portrait-datuak', 'assets/dialog/datuak_rajo_mudo/explaining.png');
    this.load.image('prolog-portrait-anduang', 'assets/dialog/anduang_ros/happy.png');
    for (let i = 0; i < 9; i++) {
      this.load.image(`koa_${i}`, `assets/koa/koa_${i}.png`);
    }
    this.load.image('title-bg', 'assets/title/title-bg.jpg');
    this.load.image('title-crest', 'assets/title/title-crest.png');
    this.load.image('title-btn-main', 'assets/title/btn-main.png');
    this.load.image('title-btn-lanjutkan', 'assets/title/btn-lanjutkan.png');
    this.load.image('title-btn-mulai-baru', 'assets/title/btn-mulai-baru.png');
    this.load.image('title-btn-pengaturan', 'assets/title/btn-pengaturan.png');
    this.load.image('title-btn-pengaturan-bot', 'assets/title/btn-pengaturan-bot.png');
    this.load.image('title-btn-kredit', 'assets/title/btn-kredit.png');
  }

  create(): void {
    generateProceduralAssets(this);
    this.createCharacterAnimations();
    this.createPrologAnimations();
    this.createWorldAnimations();

    this.scene.start('TitleScene');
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

  private createCharacterAnimations(): void {
    // Each character sheet is 6x5 of 32x48:
    // Row 0 (0..5): Walk Down, Row 1 (6..11): Walk Up,
    // Row 2 (12..17): Walk Left, Row 3 (18..23): Walk Right,
    // Row 4 (24..29): Idle (6 frames)
    const walkDirs: Array<{ name: string; row: number }> = [
      { name: 'down', row: 0 },
      { name: 'up', row: 1 },
      { name: 'left', row: 2 },
      { name: 'right', row: 3 },
    ];

    for (const id of CHARACTER_IDS) {
      for (const { name, row } of walkDirs) {
        const start = row * 6;
        const end = start + 5;
        const walkKey = `${id}-walk-${name}`;
        if (!this.anims.exists(walkKey)) {
          this.anims.create({
            key: walkKey,
            frames: this.anims.generateFrameNumbers(id, { start, end }),
            frameRate: 9,
            repeat: -1,
          });
        }

        if (name !== 'down') {
          const idleDirKey = `${id}-idle-${name}`;
          if (!this.anims.exists(idleDirKey)) {
            this.anims.create({
              key: idleDirKey,
              frames: [{ key: id, frame: start }],
              frameRate: 1,
              repeat: 0,
            });
          }
        }
      }

      for (const idleKey of [`${id}-idle`, `${id}-idle-down`]) {
        if (!this.anims.exists(idleKey)) {
          this.anims.create({
            key: idleKey,
            frames: this.anims.generateFrameNumbers(id, { start: 24, end: 29 }),
            frameRate: 5,
            repeat: -1,
          });
        }
      }
    }
  }

  private createPrologAnimations(): void {
    const walkDirs: Array<{ name: string; row: number }> = [
      { name: 'down', row: 0 },
      { name: 'up', row: 1 },
      { name: 'left', row: 2 },
      { name: 'right', row: 3 },
    ];

    for (const key of ['prolog-dodi', 'prolog-siti']) {
      for (const { name, row } of walkDirs) {
        const start = row * 6;
        const walkKey = `${key}-walk-${name}`;
        if (!this.anims.exists(walkKey)) {
          this.anims.create({
            key: walkKey,
            frames: this.anims.generateFrameNumbers(key, { start, end: start + 5 }),
            frameRate: 8,
            repeat: -1,
          });
        }
        const idleKey = `${key}-idle-${name}`;
        if (!this.anims.exists(idleKey)) {
          this.anims.create({
            key: idleKey,
            frames: [{ key, frame: start }],
            frameRate: 1,
            repeat: 0,
          });
        }
      }
    }

    for (const { name, row } of walkDirs) {
      const start = row * 4;
      const carKey = `prolog-sedan-${name}`;
      if (!this.anims.exists(carKey)) {
        this.anims.create({
          key: carKey,
          frames: this.anims.generateFrameNumbers('prolog-sedan', { start, end: start + 3 }),
          frameRate: 8,
          repeat: -1,
        });
      }
    }
  }
}
