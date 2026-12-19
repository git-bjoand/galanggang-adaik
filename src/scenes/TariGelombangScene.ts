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

const VIEW_W = 640;
const VIEW_H = 360;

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
  private currentPose: PoseType = 'IDLE';
  private poseTimerMs = 0;
  private wobbleTimerMs = 0;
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
    this.poseTimerMs = 0;
    this.wobbleTimerMs = 0;
    this.beatPulse = 0;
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
    // Stage shadows under dancers
    const shadowG = this.add.graphics();
    shadowG.fillStyle(0x140a06, 0.55);
    shadowG.fillEllipse(96, 298, 48, 14);
    shadowG.fillEllipse(196, 308, 60, 16);
    shadowG.fillEllipse(296, 298, 48, 14);

    // Companion dancers (left: Uni Rahmi, right: Nisa)
    const companionPositions = [
      { x: 96, y: 264, key: 'uni_rahmi' },
      { x: 296, y: 264, key: 'nisa' },
    ];
    for (const pos of companionPositions) {
      if (this.textures.exists(pos.key)) {
        const sp = this.add.sprite(pos.x, pos.y, pos.key, 24).setScale(2.15).setOrigin(0.5, 0.72);
        if (this.anims.exists(`${pos.key}-idle`)) {
          sp.anims.play(`${pos.key}-idle`, true);
        }
        this.companionSprites.push(sp);
      } else {
        const rect = this.add.rectangle(pos.x, pos.y, 28, 46, 0xd9a441);
        this.companionSprites.push(rect);
      }
    }

    // Center dancer: Player (Rizal) facing camera
    if (this.textures.exists('rizal')) {
      this.playerSprite = this.add.sprite(196, 272, 'rizal', 0).setScale(2.35).setOrigin(0.5, 0.75);
    } else {
      this.playerSprite = this.add.rectangle(196, 272, 32, 52, 0xf5c84c);
    }

    // Dynamic Tari Gelombang pose ribbons/scarves & Silek wave accents
    this.dancerPoseGraphics = this.add.graphics().setDepth(15);

    this.poseText = this.add
      .text(196, 326, 'SIAP MENARI', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f5c84c',
        stroke: '#1e100a',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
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
    this.triggerDancerPose(poseMap[lane], POSE_LABELS[lane]);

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
    this.triggerDancerPose('MISS', 'GOYAH!');
    this.wobbleTimerMs = 360;
    this.updateHudText();
  }

  private triggerDancerPose(pose: PoseType, label: string): void {
    this.currentPose = pose;
    this.poseTimerMs = 280;
    this.poseText.setText(label);
    this.poseText.setColor(pose === 'MISS' ? '#ff6b6b' : '#f5c84c');

    const applySpritePose = (
      sp: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle | undefined,
      baseX: number,
      baseY: number,
      baseScale: number,
      isPlayer: boolean
    ) => {
      if (!sp) return;
      this.tweens.killTweensOf(sp);

      let dx = 0;
      let dy = 0;
      let angle = 0;
      let sx = baseScale;
      let sy = baseScale;

      switch (pose) {
        case 'LEFT':
          dx = -10;
          dy = -3;
          angle = -9;
          break;
        case 'RIGHT':
          dx = 10;
          dy = -3;
          angle = 9;
          break;
        case 'UP':
          dx = 0;
          dy = -12;
          sx = baseScale * 0.94;
          sy = baseScale * 1.1;
          break;
        case 'DOWN':
          dx = 0;
          dy = 8;
          sx = baseScale * 1.12;
          sy = baseScale * 0.88;
          break;
        case 'MISS':
          if (isPlayer) {
            dx = 6;
            angle = 12;
          }
          break;
        default:
          break;
      }

      if (sp instanceof Phaser.GameObjects.Sprite && sp.texture.frameTotal >= 24) {
        // Character sheets (6x5): 0=down, 6=up, 12=left, 18=right, 24..29=idle
        sp.anims.stop();
        const desiredFrame =
          pose === 'LEFT' ? 12 : pose === 'RIGHT' ? 18 : 0;
        sp.setFrame(desiredFrame);
      }

      sp.setPosition(baseX + dx, baseY + dy);
      sp.setAngle(angle);
      sp.setScale(sx, sy);

      this.tweens.add({
        targets: sp,
        x: baseX,
        y: baseY,
        angle: 0,
        scaleX: baseScale,
        scaleY: baseScale,
        duration: 240,
        ease: 'Back.easeOut',
      });
    };

    applySpritePose(this.playerSprite, 196, 272, 2.35, true);
    if (pose !== 'MISS') {
      applySpritePose(this.companionSprites[0], 96, 264, 2.15, false);
      applySpritePose(this.companionSprites[1], 296, 264, 2.15, false);
    }
  }

  private drawDancerPoseEffects(): void {
    const g = this.dancerPoseGraphics;
    g.clear();

    if (this.poseTimerMs <= 0 || this.currentPose === 'IDLE') return;
    const alpha = Phaser.Math.Clamp(this.poseTimerMs / 280, 0, 1);

    const drawWaveForDancer = (cx: number, cy: number, radius: number) => {
      if (this.currentPose === 'MISS') {
        g.lineStyle(2, 0xff5a5a, alpha);
        g.strokeCircle(cx, cy - 26, radius * 0.7);
        return;
      }

      g.lineStyle(3, 0xf5c84c, alpha * 0.9);
      if (this.currentPose === 'LEFT') {
        g.beginPath();
        g.arc(cx - 12, cy - 18, radius, Phaser.Math.DegToRad(120), Phaser.Math.DegToRad(245));
        g.strokePath();
      } else if (this.currentPose === 'RIGHT') {
        g.beginPath();
        g.arc(cx + 12, cy - 18, radius, Phaser.Math.DegToRad(-65), Phaser.Math.DegToRad(60));
        g.strokePath();
      } else if (this.currentPose === 'UP') {
        g.beginPath();
        g.arc(cx, cy - 34, radius, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340));
        g.strokePath();
      } else if (this.currentPose === 'DOWN') {
        g.lineStyle(3, 0x4ea8de, alpha * 0.9);
        g.strokeEllipse(cx, cy + 26, radius * 2.1, 14);
      }
    };

    drawWaveForDancer(196, 272, 28);
    if (this.currentPose !== 'MISS') {
      drawWaveForDancer(96, 264, 22);
      drawWaveForDancer(296, 264, 22);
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

    // Subtle idle beat bounce + wobble decay
    if (this.poseTimerMs > 0) {
      this.poseTimerMs = Math.max(0, this.poseTimerMs - clampedDelta);
      if (this.poseTimerMs === 0) {
        this.currentPose = 'IDLE';
        this.poseText.setText('IKUTI IRAMA').setColor('#d8c7a0');
        if (this.playerSprite instanceof Phaser.GameObjects.Sprite) {
          this.playerSprite.setFrame(0);
        }
      }
    }
    this.drawDancerPoseEffects();

    if (this.wobbleTimerMs > 0 && this.playerSprite) {
      this.wobbleTimerMs = Math.max(0, this.wobbleTimerMs - clampedDelta);
      this.playerSprite.x = 196 + Math.sin(this.wobbleTimerMs * 0.09) * 5;
      if (this.wobbleTimerMs === 0) {
        this.playerSprite.x = 196;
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
