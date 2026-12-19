import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';
import { getActivityDurationMinutes, getEffectiveClockCap } from '../data/timeRules';

interface BeatmapNote {
  timeMs: number;
  lane: 0 | 1 | 2 | 3;
  pitch: number;
  accent?: boolean;
}

interface TariBeatmap {
  bpm: number;
  durationMs: number;
  notes: BeatmapNote[];
}

interface ActiveNote {
  data: BeatmapNote;
  sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
  hit: boolean;
  missed: boolean;
  audioScheduled: boolean;
}

type LaneIndex = 0 | 1 | 2 | 3;
type PoseType = 'IDLE' | 'LEFT' | 'DOWN' | 'UP' | 'RIGHT' | 'MISS';
type HitQuality = 'PERFECT' | 'GOOD' | 'NONE';

const VIEW_W = 640;
const VIEW_H = 360;

// Dedicated 64x64 6-frame Tari Gelombang spritesheet frame indices:
// tari-rizal-sheet : 0=IDLE, 1=LEFT, 2=DOWN, 3=UP, 4=RIGHT, 5=MISS (stumble)
// tari-penari-sheet: 0=IDLE, 1=LEFT, 2=DOWN, 3=UP, 4=RIGHT, 5=CELEBRATE
const TARI_RIZAL_KEY = 'tari-rizal-sheet';
const TARI_PENARI_KEY = 'tari-penari-sheet';

const TARI_POSE_FRAME: Record<PoseType, number> = {
  IDLE: 0,
  LEFT: 1,
  DOWN: 2,
  UP: 3,
  RIGHT: 4,
  MISS: 5,
};

const PENARI_CELEBRATE_FRAME = 5;

const DANCER_LAYOUT = {
  uniRahmi: { x: 96, y: 298, scale: 1.48 },
  rizal: { x: 196, y: 314, scale: 1.62 },
  nisa: { x: 296, y: 298, scale: 1.48 },
} as const;

const RAHMI_MISS_QUIPS = [
  'Fokus, Ijal!',
  'Jaga irama!',
  'Langkahnya!',
  'Ayo, ulang!',
] as const;

const RAHMI_CHEER_QUIPS = [
  'Rancak, Ijal!',
  'Kompak!',
  'Mantap geraknyo!',
] as const;

const LANE_X = [428, 480, 532, 584] as const;
const RECEPTOR_Y = 68;
const SPAWN_Y = 348;
const SCROLL_SPEED_PX_PER_MS = 0.25; // ~1120ms travel from bottom to receptor
const LEAD_IN_MS = 1800;

const PERFECT_MS = 50;
const GOOD_MS = 110;
const MISS_PRESS_MS = 165;
// Typical browser audio output latency; the game clock is pulled slightly
// behind the audio element's currentTime so arrows line up with what is heard.
const AUDIO_OUTPUT_LATENCY_MS = 40;

const LANE_KEYS = ['A / ←', 'S / ↓', 'W / ↑', 'D / →'] as const;
const LANE_TEXTURES = ['arrow-left', 'arrow-down', 'arrow-up', 'arrow-right'] as const;
const LANE_COLORS = [0xe85d54, 0x4ea8de, 0x52c46b, 0xf5c84c] as const;
const POSE_LABELS: Record<LaneIndex, string> = {
  0: 'GELEK KIRI',
  1: 'KUDA-KUDA',
  2: 'ANGKAT TANGAN',
  3: 'GELEK KANAN',
};

// Emergency chart used only if the JSON beatmap cannot be loaded. Timestamps
// follow the same 95 BPM / 8th-note grid measured from tariGelombang.mp3.
const FALLBACK_BEATMAP: TariBeatmap = {
  bpm: 95,
  durationMs: 41000,
  notes: Array.from({ length: 64 }, (_, i) => {
    const pattern: LaneIndex[] = [0, 2, 3, 1];
    const lane = pattern[i % pattern.length];
    return {
      timeMs: 568 + i * 631.6,
      lane,
      pitch: [0, 2, 3, 5][lane],
      accent: i % 4 === 0,
    };
  }),
};

export class TariGelombangScene extends Phaser.Scene {
  private beatmap: TariBeatmap = FALLBACK_BEATMAP;
  private notes: ActiveNote[] = [];

  private songTimeMs = -LEAD_IN_MS;
  private nextGandangTimeMs = 0;
  private trackState: 'COUNTDOWN' | 'WAITING_TRACK' | 'TRACK' | 'FALLBACK' = 'COUNTDOWN';
  private trackWaitMs = 0;
  private lastPulseIdx = -1;

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfectCount = 0;
  private goodCount = 0;
  private missCount = 0;

  private finished = false;
  private stateCommitted = false;
  private resultWon = false;

  // Visual elements
  private receptors: Phaser.GameObjects.Container[] = [];
  private receptorGlows: Phaser.GameObjects.Rectangle[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private accuracyText!: Phaser.GameObjects.Text;
  private judgeText!: Phaser.GameObjects.Text;
  private poseText!: Phaser.GameObjects.Text;
  private countdownText!: Phaser.GameObjects.Text;
  private progressFill!: Phaser.GameObjects.Rectangle;

  private playerSprite?: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle;
  private companionSprites: Array<Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle> = [];
  private dancerPoseGraphics!: Phaser.GameObjects.Graphics;
  private stageGlowGraphics!: Phaser.GameObjects.Graphics;
  private rahmiReactionText!: Phaser.GameObjects.Text;
  private rahmiMissIndex = 0;
  private rahmiCheerIndex = 0;
  private usingTariRizalSheet = false;
  private usingTariPenariSheet = false;
  private currentPose: PoseType = 'IDLE';
  private lastHitQuality: HitQuality = 'NONE';
  private poseTimerMs = 0;
  private wobbleTimerMs = 0;
  private celebrationTimerMs = 0;
  private beatPulse = 0;

  private resultContainer?: Phaser.GameObjects.Container;

  constructor() {
    super({ key: 'TariGelombangScene' });
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.resetState();
    audioEngine.unlock();
    audioEngine.stopBgm();
    this.game.events.emit('ui:set-hud-visible', false);

    const cached = this.cache.json.get('tari-beatmap') as TariBeatmap | undefined;
    if (cached && Array.isArray(cached.notes) && cached.notes.length > 0) {
      this.beatmap = {
        bpm: cached.bpm || 95,
        durationMs: cached.durationMs || 41000,
        notes: [...cached.notes].sort((a, b) => a.timeMs - b.timeMs),
      };
    } else {
      this.beatmap = FALLBACK_BEATMAP;
    }

    this.drawStageBackground();
    this.createDancers();
    this.createHighwayAndReceptors();
    this.createHud();
    this.spawnNoteObjects();
    this.bindInputs();

    this.nextGandangTimeMs = 0;
    this.trackState = 'COUNTDOWN';
    this.trackWaitMs = 0;
    this.lastPulseIdx = -1;
  }

  private resetState(): void {
    this.notes = [];
    this.receptors = [];
    this.receptorGlows = [];
    this.companionSprites = [];
    this.resultContainer = undefined;

    this.songTimeMs = -LEAD_IN_MS;
    this.nextGandangTimeMs = 0;
    this.trackState = 'COUNTDOWN';
    this.trackWaitMs = 0;
    this.lastPulseIdx = -1;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfectCount = 0;
    this.goodCount = 0;
    this.missCount = 0;

    this.finished = false;
    this.stateCommitted = false;
    this.resultWon = false;

    this.currentPose = 'IDLE';
    this.lastHitQuality = 'NONE';
    this.poseTimerMs = 0;
    this.wobbleTimerMs = 0;
    this.celebrationTimerMs = 0;
    this.beatPulse = 0;
    this.rahmiMissIndex = 0;
    this.rahmiCheerIndex = 0;
    this.usingTariRizalSheet = false;
    this.usingTariPenariSheet = false;
  }

  private drawStageBackground(): void {
    const g = this.add.graphics();

    // Opaque full-viewport base so OutdoorScene never bleeds through any gap
    g.fillStyle(0x160d09, 1);
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    // Warm evening sky behind Rumah Gadang
    g.fillStyle(0x211429, 1);
    g.fillRect(0, 0, VIEW_W, 95);
    g.fillStyle(0x3a1f32, 1);
    g.fillRect(0, 50, VIEW_W, 55);
    g.fillStyle(0x5c2c2b, 1);
    g.fillRect(0, 88, VIEW_W, 44);

    // Evening hillside & garden foliage flanking Rumah Gadang (x:0..392, y:122..228)
    g.fillStyle(0x232d22, 1);
    g.fillRect(0, 122, 392, 106);
    g.fillStyle(0x192319, 1);
    g.fillCircle(10, 168, 22);
    g.fillCircle(24, 198, 24);
    g.fillCircle(376, 168, 24);
    g.fillCircle(384, 200, 22);
    g.fillStyle(0x2d3f29, 1);
    g.fillCircle(6, 186, 16);
    g.fillCircle(378, 186, 16);

    // Subtle stars
    g.fillStyle(0xfff1c1, 0.75);
    const stars = [
      [28, 22], [74, 34], [122, 18], [186, 28], [244, 16], [312, 32], [358, 20],
    ];
    for (const [sx, sy] of stars) {
      g.fillRect(sx, sy, 2, 2);
    }

    // Zoomed-in Rumah Gadang Bagonjong silhouette on left stage (x: 0..390)
    // Spired curved roof horns (gonjong)
    g.fillStyle(0x160f14, 1);
    // Left gonjong
    g.fillTriangle(20, 128, 42, 46, 98, 128);
    // Inner left gonjong
    g.fillTriangle(84, 128, 128, 56, 174, 128);
    // Center ridge
    g.fillRect(46, 108, 294, 24);
    // Inner right gonjong
    g.fillTriangle(212, 128, 258, 56, 302, 128);
    // Right gonjong
    g.fillTriangle(288, 128, 344, 46, 368, 128);

    // Gold trim along roof edge
    g.fillStyle(0xd9a441, 1);
    g.fillRect(30, 126, 328, 4);
    g.fillStyle(0xb82925, 1);
    g.fillRect(30, 130, 328, 5);

    // Carved dark wooden facade of Rumah Gadang
    g.fillStyle(0x3b2216, 1);
    g.fillRect(28, 135, 332, 105);

    // Traditional Minang wall panels (red, black, gold woodcarving blocks)
    for (let i = 0; i < 6; i++) {
      const px = 40 + i * 52;
      g.fillStyle(0x26140c, 1);
      g.fillRect(px, 146, 44, 58);
      g.lineStyle(2, 0xd9a441, 0.9);
      g.strokeRect(px + 2, 148, 40, 54);
      // Inner carved diamond motif (Pucuak Rabuang / Itiak Pulang Patang)
      g.fillStyle(0xb82925, 1);
      g.fillRect(px + 14, 160, 16, 28);
      g.fillStyle(0xf5c84c, 1);
      g.fillRect(px + 18, 166, 8, 16);
    }

    // Glowing lanterns hanging from eaves
    const lanternXs = [62, 194, 326];
    for (const lx of lanternXs) {
      g.fillStyle(0xffd36e, 0.18);
      g.fillCircle(lx, 146, 22);
      g.fillStyle(0xf5c84c, 1);
      g.fillRect(lx - 5, 138, 10, 14);
      g.fillStyle(0xfff4c2, 1);
      g.fillRect(lx - 3, 140, 6, 10);
      g.fillStyle(0x2b170e, 1);
      g.fillRect(lx - 6, 136, 12, 3);
      g.fillRect(lx - 6, 151, 12, 3);
    }

    // Wooden verandah balustrade
    g.fillStyle(0x52301e, 1);
    g.fillRect(0, 224, 392, 14);
    g.fillStyle(0xd9a441, 1);
    g.fillRect(0, 222, 392, 2);

    // Dance courtyard stage floor
    g.fillStyle(0x6b472b, 1);
    g.fillRect(0, 238, 392, 122);
    g.fillStyle(0x593a22, 1);
    for (let y = 248; y < 360; y += 16) {
      g.fillRect(0, y, 392, 2);
    }

    // Minang crimson & gold songket dance carpet
    g.fillStyle(0x8e1f1c, 1);
    g.fillRect(28, 250, 336, 86);
    g.lineStyle(3, 0xf5c84c, 1);
    g.strokeRect(32, 254, 328, 78);
    g.lineStyle(1, 0x26140c, 0.8);
    g.strokeRect(38, 260, 316, 66);

    // Right side backdrop behind highway
    g.fillStyle(0x160d09, 1);
    g.fillRect(392, 0, VIEW_W - 392, VIEW_H);
  }

  private createDancers(): void {
    // Dynamic stage lantern/spotlight glow & combo floor aura under dancers
    this.stageGlowGraphics = this.add.graphics().setDepth(4);

    // Stage shadows grounded cleanly on the songket carpet
    const shadowG = this.add.graphics().setDepth(5);
    shadowG.fillStyle(0x140a06, 0.58);
    shadowG.fillEllipse(DANCER_LAYOUT.uniRahmi.x, DANCER_LAYOUT.uniRahmi.y + 1, 52, 13);
    shadowG.fillEllipse(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y + 1, 62, 15);
    shadowG.fillEllipse(DANCER_LAYOUT.nisa.x, DANCER_LAYOUT.nisa.y + 1, 52, 13);

    this.usingTariPenariSheet = this.textures.exists(TARI_PENARI_KEY);
    this.usingTariRizalSheet = this.textures.exists(TARI_RIZAL_KEY);

    // Flanking Tari Gelombang dancers in traditional formation:
    // Left: Uni Rahmi (coach), Right: Nisa (partner)
    const companionSpecs = [
      { ...DANCER_LAYOUT.uniRahmi, fallbackKey: 'uni_rahmi', label: 'Uni Rahmi' },
      { ...DANCER_LAYOUT.nisa, fallbackKey: 'nisa', label: 'Nisa' },
    ];

    for (const spec of companionSpecs) {
      if (this.usingTariPenariSheet) {
        const sp = this.add
          .sprite(spec.x, spec.y, TARI_PENARI_KEY, TARI_POSE_FRAME.IDLE)
          .setScale(spec.scale)
          .setOrigin(0.5, 0.96)
          .setDepth(8);
        this.companionSprites.push(sp);
      } else if (this.textures.exists(spec.fallbackKey)) {
        const sp = this.add
          .sprite(spec.x, spec.y - 28, spec.fallbackKey, 24)
          .setScale(2.15)
          .setOrigin(0.5, 0.72)
          .setDepth(8);
        if (this.anims.exists(`${spec.fallbackKey}-idle`)) {
          sp.anims.play(`${spec.fallbackKey}-idle`, true);
        }
        this.companionSprites.push(sp);
      } else {
        const rect = this.add.rectangle(spec.x, spec.y - 30, 28, 46, 0xd9a441).setDepth(8);
        this.companionSprites.push(rect);
      }

      // Subtle dancer role label along carpet edge
      this.add
        .text(spec.x, spec.y + 12, spec.label, {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: '#f0d8a8',
          stroke: '#1c0f09',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(9);
    }

    // Center-stage lead dancer: Rizal in traditional Baju Taluak Balango + Deta + Galembong
    if (this.usingTariRizalSheet) {
      this.playerSprite = this.add
        .sprite(
          DANCER_LAYOUT.rizal.x,
          DANCER_LAYOUT.rizal.y,
          TARI_RIZAL_KEY,
          TARI_POSE_FRAME.IDLE
        )
        .setScale(DANCER_LAYOUT.rizal.scale)
        .setOrigin(0.5, 0.96)
        .setDepth(10);
    } else if (this.textures.exists('rizal')) {
      this.playerSprite = this.add
        .sprite(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y - 36, 'rizal', 0)
        .setScale(2.35)
        .setOrigin(0.5, 0.75)
        .setDepth(10);
    } else {
      this.playerSprite = this.add
        .rectangle(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y - 36, 32, 52, 0xf5c84c)
        .setDepth(10);
    }

    // Dynamic Tari Gelombang pose ribbons/scarves & Silek wave accents
    this.dancerPoseGraphics = this.add.graphics().setDepth(15);

    // Uni Rahmi coaching reaction callout above her Suntiang headdress
    this.rahmiReactionText = this.add
      .text(DANCER_LAYOUT.uniRahmi.x, 186, '', {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#ffe082',
        backgroundColor: '#24120bcc',
        padding: { x: 4, y: 2 },
        stroke: '#120805',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(24);

    this.poseText = this.add
      .text(DANCER_LAYOUT.rizal.x, 330, 'SIAP MENARI', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f5c84c',
        stroke: '#1e100a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);
  }

  private createHighwayAndReceptors(): void {
    const g = this.add.graphics();
    // Highway frame
    g.fillStyle(0x1f130d, 0.96);
    g.fillRect(398, 16, 224, 328);
    g.lineStyle(2, 0xd9a441, 1);
    g.strokeRect(398, 16, 224, 328);

    // Lane dividers
    g.lineStyle(1, 0x5c3c24, 0.65);
    for (let i = 1; i < 4; i++) {
      const lx = 398 + i * 56;
      g.lineBetween(lx, 18, lx, 342);
    }

    // Receptor target band
    g.fillStyle(0x3a2417, 0.85);
    g.fillRect(400, RECEPTOR_Y - 20, 220, 40);
    g.lineStyle(2, 0xf5c84c, 0.75);
    g.lineBetween(400, RECEPTOR_Y - 20, 620, RECEPTOR_Y - 20);
    g.lineBetween(400, RECEPTOR_Y + 20, 620, RECEPTOR_Y + 20);

    for (let lane = 0; lane < 4; lane++) {
      const x = LANE_X[lane];
      const container = this.add.container(x, RECEPTOR_Y);

      const glow = this.add
        .rectangle(0, 0, 44, 36, LANE_COLORS[lane], 0.14)
        .setStrokeStyle(2, LANE_COLORS[lane], 0.85);
      container.add(glow);
      this.receptorGlows.push(glow);

      const texKey = LANE_TEXTURES[lane];
      if (this.textures.exists(texKey)) {
        const icon = this.add.image(0, 0, texKey).setScale(1.15).setAlpha(0.55);
        container.add(icon);
      } else {
        const fallback = this.add
          .text(0, 0, ['←', '↓', '↑', '→'][lane], {
            fontFamily: 'monospace',
            fontSize: '18px',
            fontStyle: 'bold',
            color: '#f7ecd2',
          })
          .setOrigin(0.5);
        container.add(fallback);
      }

      this.add
        .text(x, 30, LANE_KEYS[lane], {
          fontFamily: 'monospace',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#f7ecd2',
          stroke: '#120a07',
          strokeThickness: 2,
        })
        .setOrigin(0.5);

      this.receptors.push(container);
    }
  }

  private createHud(): void {
    // Top-left header box
    const hudBg = this.add.graphics();
    hudBg.fillStyle(0x1b100b, 0.88);
    hudBg.fillRect(10, 10, 372, 46);
    hudBg.lineStyle(2, 0xd9a441, 1);
    hudBg.strokeRect(10, 10, 372, 46);

    this.add.text(20, 16, 'TARI GELOMBANG', {
      fontFamily: 'monospace',
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#f5c84c',
    });

    this.scoreText = this.add.text(20, 34, 'SKOR: 0', {
      fontFamily: 'monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#f7ecd2',
    });

    this.comboText = this.add.text(154, 34, 'COMBO: 0', {
      fontFamily: 'monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#7be382',
    });

    this.accuracyText = this.add.text(276, 34, 'AKURASI: 100%', {
      fontFamily: 'monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#7be382',
    });

    // Song progress bar inside header
    this.add.rectangle(264, 22, 108, 6, 0x3b2418).setOrigin(0, 0.5);
    this.progressFill = this.add.rectangle(264, 22, 0, 6, 0xf5c84c).setOrigin(0, 0.5);

    // Floating judgment popup over dancers
    this.judgeText = this.add
      .text(196, 154, '', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#f5c84c',
        stroke: '#160b07',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(25);

    // Lead-in countdown banner (above dancers' heads)
    this.countdownText = this.add
      .text(196, 152, 'BERSIAP...', {
        fontFamily: 'monospace',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#fff1c1',
        stroke: '#1b0f09',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(30);

    // Bottom hint strip
    this.add
      .text(196, 348, '[A/S/W/D atau Panah] Ikuti Irama • Target >= 65% • [Esc] Keluar', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#e5d4b3',
        stroke: '#120a07',
        strokeThickness: 2,
      })
      .setOrigin(0.5);
  }

  private spawnNoteObjects(): void {
    for (const noteData of this.beatmap.notes) {
      const texKey = LANE_TEXTURES[noteData.lane];
      let visual: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;

      if (this.textures.exists(texKey)) {
        visual = this.add
          .image(LANE_X[noteData.lane], SPAWN_Y + 60, texKey)
          .setScale(1.25)
          .setDepth(12)
          .setVisible(false);
      } else {
        const g = this.add.graphics().setDepth(12);
        g.fillStyle(LANE_COLORS[noteData.lane], 1);
        g.fillRoundedRect(-14, -14, 28, 28, 4);
        g.setPosition(LANE_X[noteData.lane], SPAWN_Y + 60);
        g.setVisible(false);
        visual = g;
      }

      this.notes.push({
        data: noteData,
        sprite: visual,
        hit: false,
        missed: false,
        audioScheduled: false,
      });
    }
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    const handleLane = (lane: LaneIndex) => {
      if (this.finished) return;
      audioEngine.unlock();
      this.onLanePressed(lane);
    };

    kb.on('keydown-A', () => handleLane(0));
    kb.on('keydown-LEFT', () => handleLane(0));
    kb.on('keydown-S', () => handleLane(1));
    kb.on('keydown-DOWN', () => handleLane(1));
    kb.on('keydown-W', () => handleLane(2));
    kb.on('keydown-UP', () => handleLane(2));
    kb.on('keydown-D', () => handleLane(3));
    kb.on('keydown-RIGHT', () => handleLane(3));

    kb.on('keydown-ESC', () => {
      if (this.finished) {
        this.returnToNagari();
      } else {
        this.cancelToNagari();
      }
    });

    kb.on('keydown-E', () => {
      if (this.finished) this.returnToNagari();
    });
    kb.on('keydown-SPACE', () => {
      if (this.finished) this.returnToNagari();
    });
    kb.on('keydown-R', () => {
      if (this.finished && !this.resultWon) {
        audioEngine.sfxInteract();
        this.scene.restart();
      }
    });
  }

  private onLanePressed(lane: LaneIndex): void {
    // Visual receptor pulse
    const rec = this.receptors[lane];
    const glow = this.receptorGlows[lane];
    if (rec && glow) {
      glow.setFillStyle(LANE_COLORS[lane], 0.65);
      this.tweens.killTweensOf(rec);
      rec.setScale(1.16);
      this.tweens.add({
        targets: rec,
        scaleX: 1,
        scaleY: 1,
        duration: 110,
        ease: 'Quad.easeOut',
        onComplete: () => {
          glow.setFillStyle(LANE_COLORS[lane], 0.14);
        },
      });
    }

    // Trigger dancer pose immediately
    const poseMap: Record<LaneIndex, PoseType> = {
      0: 'LEFT',
      1: 'DOWN',
      2: 'UP',
      3: 'RIGHT',
    };

    // Find closest unhit/unmissed note in this lane
    let bestNote: ActiveNote | null = null;
    let bestAbsDiff = Number.POSITIVE_INFINITY;

    for (const n of this.notes) {
      if (n.hit || n.missed || n.data.lane !== lane) continue;
      const diff = Math.abs(n.data.timeMs - this.songTimeMs);
      if (diff < bestAbsDiff) {
        bestAbsDiff = diff;
        bestNote = n;
      }
    }

    if (!bestNote || bestAbsDiff > MISS_PRESS_MS) {
      this.triggerDancerPose(poseMap[lane], POSE_LABELS[lane], 'NONE');
      return;
    }

    if (bestAbsDiff <= PERFECT_MS) {
      bestNote.hit = true;
      bestNote.sprite.setVisible(false);
      this.perfectCount += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += 100;
      audioEngine.sfxRhythmHit('PERFECT');
      this.showJudgment('PERFECT! +100', '#ffe066');
      this.spawnHitBurst(LANE_X[lane], RECEPTOR_Y, 0xffe066);
      this.triggerDancerPose(poseMap[lane], POSE_LABELS[lane], 'PERFECT');
      this.spawnStageGoldenGlow(true);
      if (this.combo > 0 && this.combo % 6 === 0) {
        this.triggerCompanionCelebrate();
      }
    } else if (bestAbsDiff <= GOOD_MS) {
      bestNote.hit = true;
      bestNote.sprite.setVisible(false);
      this.goodCount += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += 50;
      audioEngine.sfxRhythmHit('GOOD');
      this.showJudgment('GOOD +50', '#7be382');
      this.spawnHitBurst(LANE_X[lane], RECEPTOR_Y, 0x7be382);
      this.triggerDancerPose(poseMap[lane], POSE_LABELS[lane], 'GOOD');
      this.spawnStageGoldenGlow(false);
    } else {
      bestNote.missed = true;
      bestNote.sprite.setVisible(false);
      this.registerMiss();
    }

    this.updateHudText();
  }

  private registerMiss(): void {
    this.missCount += 1;
    this.combo = 0;
    audioEngine.sfxRhythmHit('MISS');
    this.showJudgment('MISS', '#ff6b6b');
    this.triggerDancerPose('MISS', 'GOYAH!', 'NONE');
    this.triggerRahmiMissReaction();
    this.wobbleTimerMs = 360;
    this.updateHudText();
  }

  private getDancerBasePos(which: 'rizal' | 'uniRahmi' | 'nisa'): { x: number; y: number; scale: number } {
    if (which === 'rizal') {
      return this.usingTariRizalSheet
        ? DANCER_LAYOUT.rizal
        : { x: DANCER_LAYOUT.rizal.x, y: DANCER_LAYOUT.rizal.y - 36, scale: 2.35 };
    }
    const spec = which === 'uniRahmi' ? DANCER_LAYOUT.uniRahmi : DANCER_LAYOUT.nisa;
    return this.usingTariPenariSheet
      ? spec
      : { x: spec.x, y: spec.y - 28, scale: 2.15 };
  }

  private setDancerFrame(
    sp: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle | undefined,
    frame: number,
    isTariSheet: boolean,
    pose: PoseType
  ): void {
    if (!(sp instanceof Phaser.GameObjects.Sprite)) return;
    if (isTariSheet) {
      sp.setFrame(frame);
    } else if (sp.texture.frameTotal >= 24) {
      sp.anims.stop();
      const fallbackFrame = pose === 'LEFT' ? 12 : pose === 'RIGHT' ? 18 : 0;
      sp.setFrame(fallbackFrame);
    }
  }

  private triggerDancerPose(pose: PoseType, label: string, hitQuality: HitQuality = 'NONE'): void {
    this.currentPose = pose;
    this.lastHitQuality = hitQuality;
    this.poseTimerMs = pose === 'MISS' ? 360 : 300;
    this.poseText.setText(label);
    this.poseText.setColor(
      pose === 'MISS' ? '#ff6b6b' : hitQuality === 'PERFECT' ? '#ffe066' : '#f5c84c'
    );

    const snapBoost = hitQuality === 'PERFECT' ? 1.07 : hitQuality === 'GOOD' ? 1.03 : 1.0;

    const applySpritePose = (
      sp: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle | undefined,
      base: { x: number; y: number; scale: number },
      isPlayer: boolean,
      isTariSheet: boolean
    ) => {
      if (!sp) return;
      this.tweens.killTweensOf(sp);

      let dx = 0;
      let dy = 0;
      let angle = 0;
      let sx = base.scale * snapBoost;
      let sy = base.scale * snapBoost;

      switch (pose) {
        case 'LEFT':
          dx = isTariSheet ? -7 : -10;
          dy = -2;
          angle = isTariSheet ? -4 : -9;
          break;
        case 'RIGHT':
          dx = isTariSheet ? 7 : 10;
          dy = -2;
          angle = isTariSheet ? 4 : 9;
          break;
        case 'UP':
          dx = 0;
          dy = isTariSheet ? -9 : -12;
          sx = base.scale * 0.96 * snapBoost;
          sy = base.scale * 1.06 * snapBoost;
          break;
        case 'DOWN':
          dx = 0;
          dy = isTariSheet ? 5 : 8;
          sx = base.scale * 1.07 * snapBoost;
          sy = base.scale * 0.93 * snapBoost;
          break;
        case 'MISS':
          if (isPlayer) {
            dx = 6;
            dy = 2;
            angle = 8;
          }
          break;
        default:
          break;
      }

      const targetFrame =
        !isPlayer && this.celebrationTimerMs > 0
          ? PENARI_CELEBRATE_FRAME
          : TARI_POSE_FRAME[pose];
      this.setDancerFrame(sp, targetFrame, isTariSheet, pose);

      if (sp instanceof Phaser.GameObjects.Sprite) {
        if (pose === 'MISS' && isPlayer) {
          sp.setTint(0xff9e9e);
        } else if (hitQuality === 'PERFECT') {
          sp.setTint(0xfff4c2);
        } else {
          sp.clearTint();
        }
      }

      sp.setPosition(base.x + dx, base.y + dy);
      sp.setAngle(angle);
      sp.setScale(sx, sy);

      this.tweens.add({
        targets: sp,
        x: base.x,
        y: base.y,
        angle: 0,
        scaleX: base.scale,
        scaleY: base.scale,
        duration: pose === 'MISS' ? 300 : 230,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (sp instanceof Phaser.GameObjects.Sprite && this.poseTimerMs <= 0) {
            sp.clearTint();
          }
        },
      });
    };

    applySpritePose(this.playerSprite, this.getDancerBasePos('rizal'), true, this.usingTariRizalSheet);
    if (pose !== 'MISS') {
      applySpritePose(
        this.companionSprites[0],
        this.getDancerBasePos('uniRahmi'),
        false,
        this.usingTariPenariSheet
      );
      applySpritePose(
        this.companionSprites[1],
        this.getDancerBasePos('nisa'),
        false,
        this.usingTariPenariSheet
      );
    }
  }

  private triggerRahmiMissReaction(): void {
    const rahmi = this.companionSprites[0];
    const base = this.getDancerBasePos('uniRahmi');
    const quip = RAHMI_MISS_QUIPS[this.rahmiMissIndex % RAHMI_MISS_QUIPS.length];
    this.rahmiMissIndex += 1;

    if (rahmi) {
      this.tweens.killTweensOf(rahmi);
      // Uni Rahmi leans slightly toward Rizal in coach-scold stance
      this.setDancerFrame(rahmi, TARI_POSE_FRAME.DOWN, this.usingTariPenariSheet, 'DOWN');
      if (rahmi instanceof Phaser.GameObjects.Sprite) {
        rahmi.setTint(0xffd2b8);
      }
      rahmi.setPosition(base.x + 4, base.y - 2).setAngle(4);
      this.tweens.add({
        targets: rahmi,
        x: base.x,
        y: base.y,
        angle: 0,
        duration: 280,
        ease: 'Quad.easeOut',
        onComplete: () => {
          if (rahmi instanceof Phaser.GameObjects.Sprite) {
            rahmi.clearTint();
          }
        },
      });
    }

    this.showRahmiBubble(quip, '#ff9f87');
  }

  private triggerCompanionCelebrate(): void {
    this.celebrationTimerMs = 520;
    const quip = RAHMI_CHEER_QUIPS[this.rahmiCheerIndex % RAHMI_CHEER_QUIPS.length];
    this.rahmiCheerIndex += 1;

    for (let i = 0; i < this.companionSprites.length; i++) {
      const sp = this.companionSprites[i];
      const base = this.getDancerBasePos(i === 0 ? 'uniRahmi' : 'nisa');
      if (!sp) continue;
      this.setDancerFrame(sp, PENARI_CELEBRATE_FRAME, this.usingTariPenariSheet, 'UP');
      this.tweens.killTweensOf(sp);
      sp.setPosition(base.x, base.y - 7);
      this.tweens.add({
        targets: sp,
        y: base.y,
        duration: 320,
        ease: 'Bounce.easeOut',
      });
    }

    this.showRahmiBubble(quip, '#ffe066');
  }

  private showRahmiBubble(text: string, color: string): void {
    if (!this.rahmiReactionText) return;
    this.tweens.killTweensOf(this.rahmiReactionText);
    this.rahmiReactionText
      .setText(text)
      .setColor(color)
      .setPosition(DANCER_LAYOUT.uniRahmi.x, 190)
      .setAlpha(1)
      .setScale(1.06);
    this.tweens.add({
      targets: this.rahmiReactionText,
      y: 180,
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      delay: 320,
      duration: 420,
      ease: 'Quad.easeOut',
    });
  }

  private spawnStageGoldenGlow(isPerfect: boolean): void {
    const color = isPerfect ? 0xffe066 : 0x7be382;
    const ring = this.add
      .ellipse(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y - 2, 48, 12, color, isPerfect ? 0.36 : 0.22)
      .setStrokeStyle(2, color, isPerfect ? 0.95 : 0.7)
      .setDepth(6);
    this.tweens.add({
      targets: ring,
      scaleX: isPerfect ? 1.85 : 1.45,
      scaleY: isPerfect ? 1.75 : 1.35,
      alpha: 0,
      duration: isPerfect ? 320 : 240,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });

    if (!isPerfect) return;

    // Golden songket sparkles around all 3 dancers on PERFECT
    const centers = [
      { x: DANCER_LAYOUT.rizal.x, y: DANCER_LAYOUT.rizal.y - 46, count: 6, radius: 34 },
      { x: DANCER_LAYOUT.uniRahmi.x, y: DANCER_LAYOUT.uniRahmi.y - 42, count: 3, radius: 24 },
      { x: DANCER_LAYOUT.nisa.x, y: DANCER_LAYOUT.nisa.y - 42, count: 3, radius: 24 },
    ];
    for (const c of centers) {
      for (let i = 0; i < c.count; i++) {
        const ang = (Math.PI * 2 * i) / c.count + (Math.random() - 0.5) * 0.4;
        const p = this.add.rectangle(c.x, c.y, 3, 3, i % 2 === 0 ? 0xffe066 : 0xfff7cc).setDepth(16);
        this.tweens.add({
          targets: p,
          x: c.x + Math.cos(ang) * c.radius,
          y: c.y + Math.sin(ang) * (c.radius * 0.75) - 10,
          alpha: 0,
          duration: 280,
          ease: 'Quad.easeOut',
          onComplete: () => p.destroy(),
        });
      }
    }
  }

  private drawDancerPoseEffects(): void {
    // 1. Dynamic beat-pulsed warm lantern glow & combo carpet aura
    const sg = this.stageGlowGraphics;
    sg.clear();
    const lanternAlpha = 0.08 + this.beatPulse * 0.1;
    for (const lx of [62, 194, 326]) {
      sg.fillStyle(0xffd36e, lanternAlpha);
      sg.fillCircle(lx, 146, 30 + this.beatPulse * 8);
    }

    // Subtle warm spotlight under dancers; intensifies into golden songket aura at high combo
    const comboBoost = Phaser.Math.Clamp(this.combo / 16, 0, 1);
    const spotAlpha = 0.1 + this.beatPulse * 0.08 + comboBoost * 0.14;
    sg.fillStyle(0xf5c84c, spotAlpha);
    sg.fillEllipse(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y, 76 + this.beatPulse * 8, 20);
    sg.fillEllipse(DANCER_LAYOUT.uniRahmi.x, DANCER_LAYOUT.uniRahmi.y, 60 + this.beatPulse * 6, 16);
    sg.fillEllipse(DANCER_LAYOUT.nisa.x, DANCER_LAYOUT.nisa.y, 60 + this.beatPulse * 6, 16);

    if (this.combo >= 5) {
      sg.lineStyle(1.5, 0xffe066, 0.25 + comboBoost * 0.45);
      sg.strokeEllipse(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y, 72 + this.beatPulse * 10, 19);
    }

    // 2. Directional Tari Gelombang golden wave arcs
    const g = this.dancerPoseGraphics;
    g.clear();

    if (this.poseTimerMs <= 0 || this.currentPose === 'IDLE') return;
    const alpha = Phaser.Math.Clamp(this.poseTimerMs / 300, 0, 1);

    const drawWaveForDancer = (cx: number, footY: number, radius: number) => {
      const midY = footY - 42;
      if (this.currentPose === 'MISS') {
        g.lineStyle(2, 0xff5a5a, alpha);
        g.strokeCircle(cx, midY - 14, radius * 0.65);
        return;
      }

      const waveColor = this.lastHitQuality === 'PERFECT' ? 0xffe67a : 0xf5c84c;
      const lineW = this.lastHitQuality === 'PERFECT' ? 3 : 2;
      g.lineStyle(lineW, waveColor, alpha * 0.9);
      if (this.currentPose === 'LEFT') {
        g.beginPath();
        g.arc(cx - 12, midY, radius, Phaser.Math.DegToRad(120), Phaser.Math.DegToRad(245));
        g.strokePath();
      } else if (this.currentPose === 'RIGHT') {
        g.beginPath();
        g.arc(cx + 12, midY, radius, Phaser.Math.DegToRad(-65), Phaser.Math.DegToRad(60));
        g.strokePath();
      } else if (this.currentPose === 'UP') {
        g.beginPath();
        g.arc(cx, midY - 22, radius, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340));
        g.strokePath();
      } else if (this.currentPose === 'DOWN') {
        g.lineStyle(lineW, 0x4ea8de, alpha * 0.9);
        g.strokeEllipse(cx, footY, radius * 2.2, 13);
      }
    };

    drawWaveForDancer(DANCER_LAYOUT.rizal.x, DANCER_LAYOUT.rizal.y, 28);
    if (this.currentPose !== 'MISS') {
      drawWaveForDancer(DANCER_LAYOUT.uniRahmi.x, DANCER_LAYOUT.uniRahmi.y, 22);
      drawWaveForDancer(DANCER_LAYOUT.nisa.x, DANCER_LAYOUT.nisa.y, 22);
    }
  }

  private spawnHitBurst(x: number, y: number, color: number): void {
    for (let i = 0; i < 6; i++) {
      const p = this.add.rectangle(x, y, 4, 4, color).setDepth(20);
      const angle = (Math.PI * 2 * i) / 6;
      this.tweens.add({
        targets: p,
        x: x + Math.cos(angle) * 22,
        y: y + Math.sin(angle) * 22,
        alpha: 0,
        duration: 210,
        onComplete: () => p.destroy(),
      });
    }
  }

  private showJudgment(label: string, color: string): void {
    this.judgeText.setText(label).setColor(color).setAlpha(1).setScale(1.18);
    this.tweens.killTweensOf(this.judgeText);
    this.tweens.add({
      targets: this.judgeText,
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      duration: 460,
      ease: 'Quad.easeOut',
    });
  }

  private computeAccuracy(): number {
    const judged = this.perfectCount + this.goodCount + this.missCount;
    if (judged === 0) return 100;
    const weighted = this.perfectCount * 1.0 + this.goodCount * 0.8;
    return Math.round((weighted / judged) * 100);
  }

  private updateHudText(): void {
    const acc = this.computeAccuracy();
    this.scoreText.setText(`SKOR: ${this.score}`);
    this.comboText.setText(`COMBO: ${this.combo}`);
    this.accuracyText.setText(`AKURASI: ${acc}%`);
    this.accuracyText.setColor(acc >= 65 ? '#7be382' : '#ff8c66');
  }

  update(_time: number, delta: number): void {
    if (this.finished) return;

    const clampedDelta = Math.min(delta, 50);

    // ------------------------------------------------------------------
    // 1. Clock: lock the arrow timeline to the real MP3 playback position.
    //    The beatmap timestamps are measured from the start of the audio
    //    file, so songTimeMs === audio.currentTime * 1000 while the track
    //    plays. A synth fallback keeps the game playable if the asset
    //    cannot be played (missing file / blocked autoplay).
    // ------------------------------------------------------------------
    if (this.trackState === 'COUNTDOWN') {
      this.songTimeMs += clampedDelta;
      if (this.songTimeMs >= 0) {
        this.songTimeMs = 0;
        audioEngine.startBgm('tari');
        this.trackState = 'WAITING_TRACK';
        this.trackWaitMs = 0;
      }
    } else if (this.trackState === 'WAITING_TRACK') {
      this.trackWaitMs += clampedDelta;
      const playbackMs = audioEngine.getBgmPlaybackMs();
      if (playbackMs !== null && playbackMs > 0) {
        this.trackState = 'TRACK';
        this.songTimeMs = Math.max(0, playbackMs - AUDIO_OUTPUT_LATENCY_MS);
      } else if (
        playbackMs === null ||
        (this.trackWaitMs >= 1500 && !audioEngine.isBgmPlaying()) ||
        this.trackWaitMs >= 8000
      ) {
        // Real track unavailable, blocked by autoplay or never started:
        // fall back to synthesized talempong + gandang so the mini-game
        // still works.
        audioEngine.stopBgm();
        this.trackState = 'FALLBACK';
        this.songTimeMs = 0;
        this.nextGandangTimeMs = 0;
      }
    } else if (this.trackState === 'TRACK') {
      const playbackMs = audioEngine.getBgmPlaybackMs();
      if (playbackMs === null) {
        this.trackState = 'FALLBACK';
      } else if (!audioEngine.isBgmPlaying()) {
        // Audio paused / suspended mid-song (browser throttling, blocked
        // autoplay, device change). Give it a moment, then fall back to the
        // synth so the chart never freezes in place.
        this.trackWaitMs += clampedDelta;
        if (this.trackWaitMs >= 1200) {
          audioEngine.stopBgm();
          this.trackState = 'FALLBACK';
          this.nextGandangTimeMs = this.songTimeMs;
        }
      } else {
        this.trackWaitMs = 0;
        // Advance smoothly between audio clock samples, then gently pull
        // the local clock toward the true playback position.
        const heardMs = Math.max(0, playbackMs - AUDIO_OUTPUT_LATENCY_MS);
        this.songTimeMs += clampedDelta;
        const drift = heardMs - this.songTimeMs;
        if (Math.abs(drift) > 45) {
          this.songTimeMs = heardMs;
        } else {
          this.songTimeMs += drift * 0.12;
        }
      }
    } else {
      // FALLBACK: synthesized accompaniment drives the timeline.
      this.songTimeMs += clampedDelta;
    }

    const ctxNow = audioEngine.getContextTime();
    const useSynthAccompaniment = this.trackState === 'FALLBACK';

    // Update countdown text during lead-in
    if (this.trackState === 'COUNTDOWN') {
      const secLeft = Math.ceil(Math.abs(this.songTimeMs) / 600);
      if (secLeft >= 3) this.countdownText.setText('3');
      else if (secLeft === 2) this.countdownText.setText('2');
      else this.countdownText.setText('1');
      this.countdownText.setVisible(true);
    } else if (this.songTimeMs < 420) {
      this.countdownText.setText('TARI!').setColor('#ffe066').setVisible(true);
    } else {
      this.countdownText.setVisible(false);
    }

    // Schedule synthesized Gandang / Talempong only when the MP3 is not
    // available (with the real track the music itself is the metronome).
    const lookaheadMs = 150;
    const beatMs = 60000 / Math.max(60, this.beatmap.bpm);
    const halfBeatMs = beatMs / 2;

    if (useSynthAccompaniment) {
      if (this.songTimeMs >= -lookaheadMs && this.nextGandangTimeMs <= this.beatmap.durationMs) {
        while (this.nextGandangTimeMs <= this.songTimeMs + lookaheadMs) {
          const beatIndex = Math.round(this.nextGandangTimeMs / halfBeatMs);
          const accent = beatIndex % 4 === 0;
          const delaySec = Math.max(0, (this.nextGandangTimeMs - this.songTimeMs) / 1000);
          const when = ctxNow > 0 ? ctxNow + delaySec : undefined;
          audioEngine.playGandangBeat(accent, when);
          this.beatPulse = accent ? 1 : 0.45;
          this.nextGandangTimeMs += halfBeatMs;
        }
      }
    }

    // Update scrolling notes & (fallback only) schedule Talempong melody
    let allResolved = true;
    for (const note of this.notes) {
      if (useSynthAccompaniment && !note.audioScheduled && note.data.timeMs <= this.songTimeMs + lookaheadMs) {
        note.audioScheduled = true;
        const delaySec = Math.max(0, (note.data.timeMs - this.songTimeMs) / 1000);
        const when = ctxNow > 0 ? ctxNow + delaySec : undefined;
        audioEngine.playTalempongNote(note.data.pitch, when, 0.28);
      }

      if (note.hit || note.missed) continue;
      allResolved = false;

      const timeUntilHit = note.data.timeMs - this.songTimeMs;
      if (timeUntilHit < -GOOD_MS) {
        note.missed = true;
        note.sprite.setVisible(false);
        this.registerMiss();
        continue;
      }

      const y = RECEPTOR_Y + timeUntilHit * SCROLL_SPEED_PX_PER_MS;
      if (y <= SPAWN_Y + 24 && y >= RECEPTOR_Y - 36) {
        note.sprite.setVisible(true);
        note.sprite.setPosition(LANE_X[note.data.lane], Math.round(y));
      } else {
        note.sprite.setVisible(false);
      }
    }

    // Progress bar
    const progress = Phaser.Math.Clamp(this.songTimeMs / this.beatmap.durationMs, 0, 1);
    this.progressFill.setSize(Math.round(108 * progress), 6);

    // Subtle idle beat bounce + celebration & pose decay
    if (this.celebrationTimerMs > 0) {
      this.celebrationTimerMs = Math.max(0, this.celebrationTimerMs - clampedDelta);
      if (this.celebrationTimerMs === 0 && this.currentPose === 'IDLE') {
        for (const sp of this.companionSprites) {
          this.setDancerFrame(sp, TARI_POSE_FRAME.IDLE, this.usingTariPenariSheet, 'IDLE');
        }
      }
    }

    if (this.poseTimerMs > 0) {
      this.poseTimerMs = Math.max(0, this.poseTimerMs - clampedDelta);
      if (this.poseTimerMs === 0) {
        this.currentPose = 'IDLE';
        this.lastHitQuality = 'NONE';
        this.poseText.setText('IKUTI IRAMA').setColor('#d8c7a0');
        this.setDancerFrame(this.playerSprite, TARI_POSE_FRAME.IDLE, this.usingTariRizalSheet, 'IDLE');
        if (this.playerSprite instanceof Phaser.GameObjects.Sprite) {
          this.playerSprite.clearTint();
        }
        if (this.celebrationTimerMs === 0) {
          for (const sp of this.companionSprites) {
            this.setDancerFrame(sp, TARI_POSE_FRAME.IDLE, this.usingTariPenariSheet, 'IDLE');
            if (sp instanceof Phaser.GameObjects.Sprite) {
              sp.clearTint();
            }
          }
        }
      }
    }
    this.drawDancerPoseEffects();

    if (this.wobbleTimerMs > 0 && this.playerSprite) {
      this.wobbleTimerMs = Math.max(0, this.wobbleTimerMs - clampedDelta);
      const base = this.getDancerBasePos('rizal');
      this.playerSprite.x = base.x + Math.sin(this.wobbleTimerMs * 0.09) * 5;
      if (this.wobbleTimerMs === 0) {
        this.playerSprite.x = base.x;
      }
    }

    // Beat pulse driven by the music clock so the dancers bounce on every beat
    // (both with the real MP3 and with the synthesized fallback).
    if (this.songTimeMs >= 0) {
      const pulseIdx = Math.floor(this.songTimeMs / beatMs);
      if (pulseIdx !== this.lastPulseIdx) {
        this.lastPulseIdx = pulseIdx;
        const isDownbeat = pulseIdx % 4 === 0;
        this.beatPulse = isDownbeat ? 1 : 0.45;
        if (!useSynthAccompaniment && this.trackState === 'TRACK') {
          // Subtle receptor shimmer on the beat to make the rhythm readable.
          for (let lane = 0; lane < this.receptors.length; lane++) {
            const rec = this.receptors[lane];
            if (!rec) continue;
            this.tweens.killTweensOf(rec);
            rec.setScale(isDownbeat ? 1.1 : 1.05);
            this.tweens.add({
              targets: rec,
              scaleX: 1,
              scaleY: 1,
              duration: 140,
              ease: 'Quad.easeOut',
            });
          }
        }
      }
    }

    // Apply subtle IDLE beat bounce to grounded dancers when no active pose tween is running
    if (this.currentPose === 'IDLE' && this.wobbleTimerMs === 0) {
      const dip = this.beatPulse;
      const applyIdleBeatBounce = (
        sp: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle | undefined,
        base: { x: number; y: number; scale: number }
      ) => {
        if (!sp || this.tweens.isTweening(sp)) return;
        sp.setPosition(base.x, base.y + dip * 1.5);
        sp.setScale(base.scale * (1 + dip * 0.03), base.scale * (1 - dip * 0.035));
      };
      applyIdleBeatBounce(this.playerSprite, this.getDancerBasePos('rizal'));
      applyIdleBeatBounce(this.companionSprites[0], this.getDancerBasePos('uniRahmi'));
      applyIdleBeatBounce(this.companionSprites[1], this.getDancerBasePos('nisa'));
    }

    if (this.beatPulse > 0) {
      this.beatPulse = Math.max(0, this.beatPulse - clampedDelta * 0.005);
    }

    // Finish condition
    if (this.songTimeMs >= this.beatmap.durationMs + 700 || (allResolved && this.songTimeMs > 1000)) {
      this.finishGame();
    }
  }

  private finishGame(): void {
    if (this.finished) return;
    this.finished = true;
    // The chart ends before the MP3 does — cut the track so the result
    // overlay is not drowned by the rest of the song.
    audioEngine.stopBgm();

    const accuracy = this.computeAccuracy();
    const won = accuracy >= 65;
    this.resultWon = won;

    // Set celebratory or sheepish finale poses behind the result card
    this.setDancerFrame(
      this.playerSprite,
      won ? TARI_POSE_FRAME.UP : TARI_POSE_FRAME.MISS,
      this.usingTariRizalSheet,
      won ? 'UP' : 'MISS'
    );
    if (this.playerSprite instanceof Phaser.GameObjects.Sprite) {
      this.playerSprite.clearTint();
    }
    for (const sp of this.companionSprites) {
      this.setDancerFrame(
        sp,
        won ? PENARI_CELEBRATE_FRAME : TARI_POSE_FRAME.IDLE,
        this.usingTariPenariSheet,
        won ? 'UP' : 'IDLE'
      );
      if (sp instanceof Phaser.GameObjects.Sprite) {
        sp.clearTint();
      }
    }

    if (won && !this.stateCommitted) {
      this.stateCommitted = true;
      gameState.recordTariScore(this.score);
      gameState.addMoney(1500);
      gameState.markActivityDone('tari_gelombang');
      gameState.consumeStamina(10);
      gameState.advanceMinutes(
        getActivityDurationMinutes('tari_gelombang'),
        getEffectiveClockCap(gameState)
      );
      audioEngine.sfxCoin();
    }

    this.showResultOverlay(won, accuracy);
  }

  private showResultOverlay(won: boolean, accuracy: number): void {
    const container = this.add.container(0, 0).setDepth(50);
    const dimmer = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0b0705, 0.78);
    container.add(dimmer);

    const card = this.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, 380, 232, 0x22140d, 0.98)
      .setStrokeStyle(3, won ? 0xf5c84c : 0xe05a4f);
    container.add(card);

    const title = this.add
      .text(VIEW_W / 2, 92, won ? 'TARI GELOMBANG BERHASIL!' : 'KURANG KOMPAK!', {
        fontFamily: 'monospace',
        fontSize: '18px',
        fontStyle: 'bold',
        color: won ? '#ffe066' : '#ff7b72',
      })
      .setOrigin(0.5);
    container.add(title);

    const lines = [
      `Skor Akhir   : ${this.score}`,
      `Akurasi      : ${accuracy}% (Target >= 65%)`,
      `Combo Maks   : ${this.maxCombo}`,
      `Perfect/Good/Miss : ${this.perfectCount} / ${this.goodCount} / ${this.missCount}`,
      won ? 'Hadiah       : +Rp 1.500 & Rekor Tercatat!' : 'Tips         : Ikuti irama lagu Tari Gelombang!',
    ];

    const body = this.add
      .text(VIEW_W / 2, 174, lines.join('\n'), {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#f7ecd2',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);
    container.add(body);

    const promptText = won
      ? '[E / Space] Kembali ke Nagari'
      : '[R] Coba Lagi   •   [E / Space] Kembali ke Nagari';
    const prompt = this.add
      .text(VIEW_W / 2, 268, promptText, {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);
    container.add(prompt);

    this.tweens.add({
      targets: prompt,
      alpha: 0.45,
      duration: 550,
      yoyo: true,
      repeat: -1,
    });

    this.resultContainer = container;
    void this.resultContainer;
  }

  private returnToNagari(): void {
    if (!this.stateCommitted) {
      this.stateCommitted = true;
      gameState.consumeStamina(5);
      gameState.advanceMinutes(
        getActivityDurationMinutes('tari_gelombang'),
        getEffectiveClockCap(gameState)
      );
    }
    const accuracy = this.computeAccuracy();
    const summary = this.resultWon
      ? `Tari Gelombang selesai! Skor ${this.score} (${accuracy}%), +Rp 1.500.`
      : `Latihan Tari Gelombang selesai (${accuracy}%). Coba lagi nanti!`;

    audioEngine.sfxInteract();
    audioEngine.startBgm('nagari');
    this.game.events.emit('ui:set-hud-visible', true);
    this.game.events.emit('outdoor:minigame-done', {
      game: 'tari_gelombang',
      won: this.resultWon,
      summary,
    });
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }

  private cancelToNagari(): void {
    audioEngine.sfxInteract();
    audioEngine.startBgm('nagari');
    this.game.events.emit('ui:set-hud-visible', true);
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }
}
