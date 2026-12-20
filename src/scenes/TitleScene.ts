import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState, formatGameClock } from '../state/GameState';
import { questState } from '../state/QuestState';
import { socialState } from '../state/SocialState';

interface CloudSprite {
  obj: Phaser.GameObjects.Container;
  speed: number;
}

interface BirdActor {
  gfx: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  speed: number;
  phase: number;
  flapRate: number;
  scale: number;
}

interface WaterSparkle {
  obj: Phaser.GameObjects.Ellipse;
  progress: number;
  speed: number;
  offset: number;
}

const RIVER_PATH: readonly { x: number; y: number }[] = [
  { x: 642, y: 422 },
  { x: 540, y: 462 },
  { x: 552, y: 498 },
  { x: 682, y: 528 },
  { x: 650, y: 564 },
  { x: 468, y: 604 },
  { x: 358, y: 660 },
  { x: 256, y: 720 },
];

export class TitleScene extends Phaser.Scene {
  private clouds: CloudSprite[] = [];
  private birds: BirdActor[] = [];
  private sparkles: WaterSparkle[] = [];
  private activeModal: Phaser.GameObjects.Container | null = null;
  private transitioning = false;
  private elapsedSec = 0;

  constructor() {
    super({ key: 'TitleScene' });
  }

  create(): void {
    this.clouds = [];
    this.birds = [];
    this.sparkles = [];
    this.activeModal = null;
    this.transitioning = false;
    this.elapsedSec = 0;

    if (this.scene.isActive('UIScene')) {
      this.scene.stop('UIScene');
    }

    // 1. Full-bleed Minangkabau illustrated landscape
    this.add.image(640, 360, 'title-bg').setDisplaySize(1280, 720).setDepth(0);

    // 2. Ambient sky clouds, distant birds, and Batang Aia water sparkles
    this.createClouds();
    this.createBirds();
    this.createRiverSparkles();

    // 3. Soft warm sunlight glow behind the floating Gonjong title crest
    const glow = this.add
      .ellipse(660, 146, 580, 210, 0xfff3c8, 0.22)
      .setDepth(5);
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.16, to: 0.28 },
      scaleX: { from: 0.96, to: 1.04 },
      scaleY: { from: 0.96, to: 1.04 },
      duration: 2800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // 4. Illustrated Gonjong + Marawa title crest floating gently in the sky
    const crest = this.add
      .image(660, -140, 'title-crest')
      .setDepth(10);
    this.tweens.add({
      targets: crest,
      y: 142,
      duration: 720,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: crest,
          y: 150,
          duration: 2400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      },
    });

    // 5. Floating wooden arrow menu buttons centered below the title crest
    const hasSave = gameState.hasSavedProgress();
    this.buildFloatingMenu(hasSave);

    // 6. Top-right Day/Clock badge when continuing saved progress
    if (hasSave) {
      this.buildTopRightDayBadge();

      const creditBtn = this.add
        .text(52, 668, 'kredit', {
          fontFamily: 'Georgia, serif',
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#f8f0d4',
          stroke: '#354822',
          strokeThickness: 4,
        })
        .setOrigin(0, 0.5)
        .setDepth(20)
        .setInteractive({ useHandCursor: true });
      creditBtn.on('pointerover', () => {
        creditBtn.setScale(1.08);
        creditBtn.setColor('#ffe28a');
        audioEngine.playTalempongNote(2, undefined, 0.16, 0.08);
      });
      creditBtn.on('pointerout', () => {
        creditBtn.setScale(1);
        creditBtn.setColor('#f8f0d4');
      });
      creditBtn.on('pointerdown', () => {
        this.unlockAudio();
        audioEngine.playTalempongNote(4, undefined, 0.22, 0.14);
        this.openCreditsModal();
      });
    }

    // 7. Audio unlock on first gesture + Bansi Minang ambience
    this.input.once('pointerdown', () => this.unlockAudio());
    audioEngine.startBgm('nagari');

    // 9. Keyboard shortcuts
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (this.activeModal || this.transitioning) return;
      this.unlockAudio();
      audioEngine.playTalempongNote(4, undefined, 0.28, 0.18);
      this.startGame();
    });
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.activeModal || this.transitioning) return;
      this.unlockAudio();
      audioEngine.playTalempongNote(4, undefined, 0.28, 0.18);
      this.startGame();
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.activeModal) {
        this.closeModal();
      }
    });

    this.cameras.main.fadeIn(420, 20, 28, 18);
  }

  private unlockAudio(): void {
    audioEngine.unlock();
    audioEngine.startBgm('nagari');
  }

  private createClouds(): void {
    const specs = [
      { x: 180, y: 118, s: 1.0, speed: 9 },
      { x: 460, y: 74, s: 0.72, speed: 6 },
      { x: 960, y: 102, s: 0.92, speed: 7.5 },
      { x: 1180, y: 190, s: 0.68, speed: 5.5 },
    ];
    for (const sp of specs) {
      const c = this.add.container(sp.x, sp.y).setDepth(2).setAlpha(0.52).setScale(sp.s);
      c.add([
        this.add.ellipse(-34, 8, 64, 30, 0xffffff),
        this.add.ellipse(0, -4, 78, 42, 0xffffff),
        this.add.ellipse(38, 10, 60, 28, 0xffffff),
      ]);
      this.clouds.push({ obj: c, speed: sp.speed });
    }
  }

  private createBirds(): void {
    const specs = [
      { x: 240, y: 195, speed: 22, flapRate: 5.4, scale: 0.85 },
      { x: 274, y: 212, speed: 20, flapRate: 4.8, scale: 0.68 },
      { x: 860, y: 175, speed: 17, flapRate: 5.0, scale: 0.72 },
      { x: 910, y: 162, speed: 18.5, flapRate: 5.8, scale: 0.62 },
    ];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const gfx = this.add.graphics().setDepth(4);
      this.birds.push({
        gfx,
        x: s.x,
        y: s.y,
        speed: s.speed,
        phase: i * 1.4,
        flapRate: s.flapRate,
        scale: s.scale,
      });
    }
  }

  private createRiverSparkles(): void {
    for (let i = 0; i < 10; i++) {
      const el = this.add
        .ellipse(0, 0, 14, 3, 0xe8fbff, 0.55)
        .setDepth(3);
      this.sparkles.push({
        obj: el,
        progress: i / 10,
        speed: 0.032 + (i % 3) * 0.008,
        offset: ((i % 3) - 1) * 10,
      });
    }
  }

  private buildTopRightDayBadge(): void {
    const clockStr = formatGameClock(gameState.minuteOfDay);
    const badge = this.add
      .container(1164, 42)
      .setDepth(20)
      .setAlpha(0);
    const bg = this.add.graphics();
    bg.fillStyle(0x3a281a, 0.94);
    bg.fillRoundedRect(-96, -20, 192, 40, 10);
    bg.lineStyle(3, 0xe8b948, 1);
    bg.strokeRoundedRect(-96, -20, 192, 40, 10);
    const label = this.add
      .text(0, 0, `Hari ${gameState.day}  •  ${clockStr}`, {
        fontFamily: 'monospace',
        fontSize: '16px',
        color: '#f8e6ad',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    badge.add([bg, label]);
    this.tweens.add({
      targets: badge,
      alpha: 1,
      duration: 360,
      delay: 180,
    });
  }

  private buildFloatingMenu(hasSave: boolean): void {
    const centerX = 640;

    interface PlankDef {
      key: string;
      x: number;
      y: number;
      pitch: number;
      delay: number;
      bobDur: number;
      onClick: () => void;
    }

    const planks: PlankDef[] = hasSave
      ? [
          {
            key: 'title-btn-lanjutkan',
            x: centerX,
            y: 348,
            pitch: 5,
            delay: 120,
            bobDur: 2300,
            onClick: () => this.startGame(),
          },
          {
            key: 'title-btn-mulai-baru',
            x: centerX,
            y: 444,
            pitch: 3,
            delay: 220,
            bobDur: 2600,
            onClick: () => this.openResetConfirmModal(),
          },
          {
            key: 'title-btn-pengaturan-bot',
            x: centerX,
            y: 540,
            pitch: 2,
            delay: 320,
            bobDur: 2900,
            onClick: () => this.openSettingsModal(),
          },
        ]
      : [
          {
            key: 'title-btn-main',
            x: centerX,
            y: 348,
            pitch: 5,
            delay: 120,
            bobDur: 2300,
            onClick: () => this.startGame(),
          },
          {
            key: 'title-btn-pengaturan',
            x: centerX,
            y: 444,
            pitch: 3,
            delay: 220,
            bobDur: 2600,
            onClick: () => this.openSettingsModal(),
          },
          {
            key: 'title-btn-kredit',
            x: centerX,
            y: 540,
            pitch: 2,
            delay: 320,
            bobDur: 2900,
            onClick: () => this.openCreditsModal(),
          },
        ];

    const baseScale = 0.96;

    for (const def of planks) {
      const btn = this.add
        .image(def.x, def.y, def.key)
        .setDepth(15)
        .setScale(0)
        .setInteractive({ useHandCursor: true });

      let bobTween: Phaser.Tweens.Tween | null = null;

      this.tweens.add({
        targets: btn,
        scaleX: baseScale,
        scaleY: baseScale,
        duration: 420,
        delay: def.delay,
        ease: 'Back.easeOut',
        onComplete: () => {
          bobTween = this.tweens.add({
            targets: btn,
            y: def.y - 5,
            duration: def.bobDur,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        },
      });

      btn.on('pointerover', () => {
        if (this.activeModal || this.transitioning) return;
        bobTween?.pause();
        this.tweens.add({
          targets: btn,
          scaleX: baseScale * 1.08,
          scaleY: baseScale * 1.08,
          angle: 1.5,
          duration: 120,
          ease: 'Quad.easeOut',
        });
        btn.setTint(0xfff4c2);
        audioEngine.playTalempongNote(def.pitch, undefined, 0.14, 0.08);
      });

      btn.on('pointerout', () => {
        this.tweens.add({
          targets: btn,
          scaleX: baseScale,
          scaleY: baseScale,
          angle: 0,
          duration: 140,
          ease: 'Quad.easeOut',
          onComplete: () => bobTween?.resume(),
        });
        btn.clearTint();
      });

      btn.on('pointerdown', () => {
        if (this.activeModal || this.transitioning) return;
        this.unlockAudio();
        audioEngine.playTalempongNote(def.pitch, undefined, 0.28, 0.18);
        this.tweens.add({
          targets: btn,
          scaleX: baseScale * 0.94,
          scaleY: baseScale * 0.94,
          duration: 70,
          yoyo: true,
          onComplete: def.onClick,
        });
      });
    }
  }

  private createModalShell(
    title: string,
    width: number,
    height: number
  ): { container: Phaser.GameObjects.Container; cx: number; cy: number } {
    this.closeModal();

    const container = this.add.container(0, 0).setDepth(100);
    const backdrop = this.add
      .rectangle(640, 360, 1280, 720, 0x160f0a, 0.58)
      .setInteractive();
    backdrop.on('pointerdown', () => this.closeModal());

    const panel = this.add.graphics();
    const x0 = 640 - width / 2;
    const y0 = 360 - height / 2;
    panel.fillStyle(0x281a12, 0.96);
    panel.fillRoundedRect(x0, y0, width, height, 14);
    panel.lineStyle(4, 0xd9a838, 1);
    panel.strokeRoundedRect(x0, y0, width, height, 14);
    panel.lineStyle(2, 0x5c3e26, 0.9);
    panel.strokeRoundedRect(x0 + 8, y0 + 8, width - 16, height - 16, 10);

    // Block clicks inside panel from closing modal
    const hitPanel = this.add
      .rectangle(640, 360, width, height, 0x000000, 0.001)
      .setInteractive();

    const heading = this.add
      .text(640, y0 + 38, title, {
        fontFamily: 'Georgia, serif',
        fontSize: '26px',
        color: '#f6d46b',
        fontStyle: 'bold',
        stroke: '#160d08',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    const divider = this.add.graphics();
    divider.lineStyle(2, 0xc9962e, 0.55);
    divider.lineBetween(x0 + 36, y0 + 66, x0 + width - 36, y0 + 66);

    const closeBtn = this.makeWoodButton(640, y0 + height - 38, 'TUTUP', 150, 40, 0x5b3b24, () => {
      this.closeModal();
    });

    container.add([backdrop, hitPanel, panel, heading, divider, closeBtn]);
    container.setAlpha(0);
    this.tweens.add({ targets: container, alpha: 1, duration: 140 });

    this.activeModal = container;
    return { container, cx: 640, cy: 360 };
  }

  private makeWoodButton(
    x: number,
    y: number,
    label: string,
    w: number,
    h: number,
    fillHex: number,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    const redraw = (hover: boolean) => {
      bg.clear();
      bg.fillStyle(hover ? fillHex + 0x18120c : fillHex, 1);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
      bg.lineStyle(2, hover ? 0xf8d974 : 0xcfa03a, 1);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    };
    redraw(false);
    const txt = this.add
      .text(0, 0, label, {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#fcf2d6',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const hit = this.add
      .rectangle(0, 0, w, h, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => {
      redraw(true);
      audioEngine.playTalempongNote(3, undefined, 0.12, 0.06);
    });
    hit.on('pointerout', () => redraw(false));
    hit.on('pointerdown', () => {
      this.unlockAudio();
      audioEngine.playTalempongNote(4, undefined, 0.2, 0.12);
      onClick();
    });
    c.add([bg, txt, hit]);
    return c;
  }

  private openSettingsModal(): void {
    const { container, cx, cy } = this.createModalShell('PENGATURAN', 520, 444);

    const soundLabel = this.add
      .text(cx - 196, cy - 108, 'Musik & Efek Suara', {
        fontFamily: 'monospace',
        fontSize: '16px',
        color: '#f2e4c4',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);

    const toggleBtn = this.makeWoodButton(
      cx + 126,
      cy - 108,
      audioEngine.isMuted() ? 'MATI' : 'AKTIF',
      130,
      38,
      audioEngine.isMuted() ? 0x6b2f2a : 0x3b6e35,
      () => {
        audioEngine.toggleMute();
        this.openSettingsModal();
      }
    );

    const controlHeader = this.add
      .text(cx, cy - 50, 'KONTROL PERMAINAN', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#f0c75e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const controlLines = [
      'WASD / Panah  : Jalan keliling nagari',
      'Shift         : Lari cepat',
      'E             : Bicara / Interaksi objek',
      'Space / Esc   : Tutup dialog & panel',
      'Tombol >>     : Percepat waktu +1 jam',
      'Tombol < Menu : Kembali ke Menu Utama',
    ].join('\n');

    const controls = this.add
      .text(cx - 196, cy + 26, controlLines, {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#e6d7b8',
        lineSpacing: 6,
      })
      .setOrigin(0, 0.5);

    container.add([soundLabel, toggleBtn, controlHeader, controls]);

    if (gameState.hasSavedProgress()) {
      const resetBtn = this.makeWoodButton(
        cx,
        cy + 118,
        'HAPUS SAVE & MULAI BARU',
        266,
        38,
        0x7a2f24,
        () => this.openResetConfirmModal()
      );
      container.add(resetBtn);
    }
  }

  private openCreditsModal(): void {
    const { container, cx, cy } = this.createModalShell('KREDIT', 610, 416);

    const body = [
      'GALANGGANG ADAIK: RANAH MINANG',
      '',
      'Terinspirasi oleh kearifan lokal Minangkabau:',
      'Rumah Gadang, Surau, Lapau, Carito Subuh,',
      'Silek, Tari Gelombang, Pacu Kabau, Malandik,',
      'Sipak Tekong, dan permainan Koa.',
      '',
      'Sumber Audio, Musik & Efek Suara:',
      '• YouTube (musik tradisi Minang, bansi, silek, pacu jawi)',
      '• Pixabay (efek suara alam, sungai, angin & ambien)',
      '',
      'Teknologi: Phaser 3 • TypeScript • Vite',
      '© 2026 Tim Pengembang Galanggang Adaik',
    ].join('\n');

    const txt = this.add
      .text(cx, cy + 8, body, {
        fontFamily: 'monospace',
        fontSize: '13.5px',
        color: '#f2e4c4',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);
    container.add(txt);
  }

  private openResetConfirmModal(): void {
    const { container, cx, cy } = this.createModalShell('MULAI BARU?', 470, 250);

    const msg = this.add
      .text(
        cx,
        cy - 18,
        'Progres lama (Hari ' +
          gameState.day +
          ', misi, & relasi NPC)\nakan direset untuk memulai dari Prolog.',
        {
          fontFamily: 'monospace',
          fontSize: '14px',
          color: '#f5e6c4',
          align: 'center',
          lineSpacing: 7,
        }
      )
      .setOrigin(0.5);

    const yesBtn = this.makeWoodButton(cx - 88, cy + 44, 'YA, MULAI', 150, 38, 0x8f3428, () => {
      gameState.reset();
      socialState.resetAll();
      questState.resetAll();
      this.closeModal();
      this.startGame();
    });

    const cancelBtn = this.makeWoodButton(cx + 88, cy + 44, 'BATAL', 130, 38, 0x4b5c34, () => {
      this.closeModal();
    });

    container.add([msg, yesBtn, cancelBtn]);
  }

  private closeModal(): void {
    if (this.activeModal) {
      this.activeModal.destroy();
      this.activeModal = null;
    }
  }

  private startGame(): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.closeModal();

    this.cameras.main.fadeOut(420, 18, 14, 10);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('OutdoorScene');
      this.scene.launch('UIScene');
    });
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    this.elapsedSec += dt;

    // Gentle drifting sky clouds
    for (const c of this.clouds) {
      c.obj.x += c.speed * dt;
      if (c.obj.x > 1380) {
        c.obj.x = -120;
      }
    }

    // Tiny silhouetted birds gliding across the valley
    for (const b of this.birds) {
      b.x += b.speed * dt;
      if (b.x > 1320) {
        b.x = -40;
      }
      const flap = Math.sin(this.elapsedSec * b.flapRate + b.phase) * 4.5 * b.scale;
      const w = 9 * b.scale;
      b.gfx.clear();
      b.gfx.lineStyle(2, 0x3b4d3e, 0.72);
      b.gfx.beginPath();
      b.gfx.moveTo(b.x - w, b.y + flap);
      b.gfx.lineTo(b.x, b.y);
      b.gfx.lineTo(b.x + w, b.y + flap);
      b.gfx.strokePath();
    }

    // Shimmering ripples drifting down the Batang Aia river
    for (const s of this.sparkles) {
      s.progress = (s.progress + s.speed * dt) % 1;
      const segCount = RIVER_PATH.length - 1;
      const scaled = s.progress * segCount;
      const idx = Math.min(segCount - 1, Math.floor(scaled));
      const frac = scaled - idx;
      const p0 = RIVER_PATH[idx];
      const p1 = RIVER_PATH[idx + 1];
      const x = p0.x + (p1.x - p0.x) * frac + s.offset * (0.35 + s.progress * 0.9);
      const y = p0.y + (p1.y - p0.y) * frac;
      s.obj.setPosition(x, y);
      s.obj.setScale(0.45 + s.progress * 0.9, 0.55 + s.progress * 0.5);
      s.obj.setAlpha(Math.sin(s.progress * Math.PI) * 0.52);
    }
  }
}
