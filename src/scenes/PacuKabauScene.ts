import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';
import { getActivityDurationMinutes, getEffectiveClockCap } from '../data/timeRules';

interface TrackObject {
  z: number;
  lat: number; // -0.78 .. 0.78 across sawah track
  kind: 'bog' | 'boost';
  hitByPlayer: boolean;
  hitByRival: boolean;
}

interface MudParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface LensDrop {
  x: number;
  y: number;
  r: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
}

const VIEW_W = 640;
const VIEW_H = 360;
const HORIZON_Y = 126;
const TRACK_BOTTOM_Y = 316;
const RACE_DISTANCE = 2600;
const VIEW_DEPTH = 380; // visible world units ahead of player

const TOP_HALF_W = 42;
const BOT_HALF_W = 294;

const MAX_PLAYER_SPEED = 390;
const BASE_TAP_BOOST = 76;
const MAX_RIVAL_SPEED = 330;

export class PacuKabauScene extends Phaser.Scene {
  private phase: 'COUNTDOWN' | 'RACING' | 'FINISHED' = 'COUNTDOWN';
  private countdownTimerMs = 2700;
  private lastCountdownStep = 4;
  private elapsedSec = 0;

  // Player state (Rizal behind his pair of racing buffaloes)
  private playerZ = 0;
  private playerSpeed = 0;
  private playerLat = -0.32; // -1 (left) .. 1 (right)
  private playerLatVel = 0;
  private kabauStamina = 100;
  private playerGallopPhase = 0;
  private whipAnimTimer = 0;
  private bogSlowTimer = 0;
  private boostTimer = 0;
  private lastTapSec = -10;
  private playerFinishSec: number | null = null;

  // Single Rival: Pak Darman (Mak Darman) ONLY
  private rivalZ = 0;
  private rivalSpeed = 0;
  private rivalLat = 0.34;
  private rivalTargetLat = 0.34;
  private rivalGallopPhase = 1.6;
  private rivalTapTimerMs = 150;
  private rivalWhipAnimTimer = 0;
  private rivalBogSlowTimer = 0;
  private rivalFinishSec: number | null = null;

  private lastBuffaloSfxAt = 0;
  private lastRivalWhipAt = -10;
  private playerPlacement = 2;
  private stateCommitted = false;
  private resultWon = false;

  private trackObjects: TrackObject[] = [];
  private mudParticles: MudParticle[] = [];
  private lensDrops: LensDrop[] = [];
  private clouds: Cloud[] = [];

  // Input keys
  private keyLeft?: Phaser.Input.Keyboard.Key;
  private keyRight?: Phaser.Input.Keyboard.Key;
  private keyA?: Phaser.Input.Keyboard.Key;
  private keyD?: Phaser.Input.Keyboard.Key;

  // Rendering layers
  private skyGraphics!: Phaser.GameObjects.Graphics;
  private trackGraphics!: Phaser.GameObjects.Graphics;
  private actorGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;

  // HUD elements
  private rankText!: Phaser.GameObjects.Text;
  private gapText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private speedFill!: Phaser.GameObjects.Rectangle;
  private staminaFill!: Phaser.GameObjects.Rectangle;
  private playerDot!: Phaser.GameObjects.Arc;
  private rivalDot!: Phaser.GameObjects.Arc;
  private countdownText!: Phaser.GameObjects.Text;
  private bannerHintText!: Phaser.GameObjects.Text;
  private calloutText!: Phaser.GameObjects.Text;
  private rivalRearBadge!: Phaser.GameObjects.Container;
  private rivalRearLabel!: Phaser.GameObjects.Text;
  private rivalWorldTag!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'PacuKabauScene' });
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.resetState();
    audioEngine.unlock();
    audioEngine.startBgm('pacu');
    this.game.events.emit('ui:set-hud-visible', false);

    // Opaque base
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x1b120b, 1).setDepth(-1);

    this.skyGraphics = this.add.graphics().setDepth(1);
    this.trackGraphics = this.add.graphics().setDepth(4);
    this.actorGraphics = this.add.graphics().setDepth(10);
    this.fxGraphics = this.add.graphics().setDepth(16);

    this.generateTrackObjects();
    this.initClouds();
    this.createHud();
    this.bindInputs();

    this.renderFrame();
  }

  private resetState(): void {
    this.phase = 'COUNTDOWN';
    this.countdownTimerMs = 2700;
    this.lastCountdownStep = 4;
    this.elapsedSec = 0;

    this.playerZ = 0;
    this.playerSpeed = 0;
    this.playerLat = -0.34;
    this.playerLatVel = 0;
    this.kabauStamina = 100;
    this.playerGallopPhase = 0;
    this.whipAnimTimer = 0;
    this.bogSlowTimer = 0;
    this.boostTimer = 0;
    this.lastTapSec = -10;
    this.playerFinishSec = null;

    this.rivalZ = 0;
    this.rivalSpeed = 0;
    this.rivalLat = 0.34;
    this.rivalTargetLat = 0.34;
    this.rivalGallopPhase = 1.6;
    this.rivalTapTimerMs = 150;
    this.rivalWhipAnimTimer = 0;
    this.rivalBogSlowTimer = 0;
    this.rivalFinishSec = null;

    this.lastBuffaloSfxAt = 0;
    this.lastRivalWhipAt = -10;
    this.playerPlacement = 2;
    this.stateCommitted = false;
    this.resultWon = false;

    this.trackObjects = [];
    this.mudParticles = [];
    this.lensDrops = [];
    this.clouds = [];
  }

  private initClouds(): void {
    this.clouds = [
      { x: 52, y: 50, w: 68, h: 12, speed: 6 },
      { x: 240, y: 44, w: 86, h: 14, speed: 4.5 },
      { x: 460, y: 56, w: 72, h: 12, speed: 7 },
    ];
  }

  private generateTrackObjects(): void {
    const laneSlots = [-0.62, 0, 0.62];
    for (let z = 230; z < RACE_DISTANCE - 140; z += 145) {
      const bogSlot = laneSlots[Phaser.Math.Between(0, 2)];
      this.trackObjects.push({
        z: z + Phaser.Math.Between(-18, 18),
        lat: bogSlot,
        kind: 'bog',
        hitByPlayer: false,
        hitByRival: false,
      });

      // Place a wet speed-boost strip in another lane every ~2 cycles
      if (Math.floor(z / 145) % 2 === 0) {
        const otherSlots = laneSlots.filter((s) => s !== bogSlot);
        const boostSlot = otherSlots[Phaser.Math.Between(0, otherSlots.length - 1)];
        this.trackObjects.push({
          z: z + Phaser.Math.Between(36, 72),
          lat: boostSlot,
          kind: 'boost',
          hitByPlayer: false,
          hitByRival: false,
        });
      }
    }
  }

  private createHud(): void {
    // Top bar
    const topBar = this.add.graphics().setDepth(22);
    topBar.fillStyle(0x1b120b, 1);
    topBar.fillRect(0, 0, VIEW_W, 34);
    topBar.lineStyle(2, 0xd9a441, 1);
    topBar.lineBetween(0, 34, VIEW_W, 34);

    this.add
      .text(12, 10, 'PACU KABAU — 1v1 vs PAK DARMAN', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f5c84c',
      })
      .setDepth(23);

    this.rankText = this.add
      .text(356, 10, 'POSISI: -/2', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setDepth(23);

    this.gapText = this.add
      .text(456, 10, 'SEJAJAR', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#d8c7a0',
      })
      .setDepth(23);

    this.timerText = this.add
      .text(628, 10, '0.00 dtk', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setOrigin(1, 0)
      .setDepth(23);

    // Floating world nametag above Pak Darman when visible ahead
    this.rivalWorldTag = this.add
      .text(0, 0, 'PAK DARMAN', {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#ffcf99',
        stroke: '#1b0f08',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(15)
      .setVisible(false);

    // Rear-view badge when Pak Darman is behind Rizal
    this.rivalRearBadge = this.add.container(VIEW_W - 76, 300).setDepth(20).setVisible(false);
    const rearBg = this.add
      .rectangle(0, 0, 126, 20, 0x26150c, 0.9)
      .setStrokeStyle(1, 0xe08d4f);
    this.rivalRearLabel = this.add
      .text(0, 0, 'PAK DARMAN -0m ▼', {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#ffcf99',
      })
      .setOrigin(0.5);
    this.rivalRearBadge.add([rearBg, this.rivalRearLabel]);

    // Bottom HUD bar
    const botBar = this.add.graphics().setDepth(22);
    botBar.fillStyle(0x1b120b, 1);
    botBar.fillRect(0, TRACK_BOTTOM_Y, VIEW_W, VIEW_H - TRACK_BOTTOM_Y);
    botBar.lineStyle(2, 0xd9a441, 1);
    botBar.lineBetween(0, TRACK_BOTTOM_Y, VIEW_W, TRACK_BOTTOM_Y);

    // Progress minimap (x: 16..236)
    this.add
      .text(16, 321, 'START', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#d8c7a0',
      })
      .setDepth(23);
    this.add
      .text(236, 321, 'FINISH', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#ffe066',
      })
      .setOrigin(1, 0)
      .setDepth(23);
    this.add.rectangle(126, 342, 220, 8, 0x4b3321).setStrokeStyle(1, 0xd9a441).setDepth(23);

    this.rivalDot = this.add
      .circle(16, 342, 4, 0xe87b48)
      .setStrokeStyle(1, 0x160d08)
      .setDepth(24);
    this.playerDot = this.add
      .circle(16, 342, 5, 0xffe066)
      .setStrokeStyle(1, 0x160d08)
      .setDepth(25);

    // Speed gauge
    this.add
      .text(254, 321, 'KECEPATAN', {
        fontFamily: 'monospace',
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setDepth(23);
    this.add.rectangle(306, 342, 104, 10, 0x342116).setStrokeStyle(1, 0xd9a441).setDepth(23);
    this.speedFill = this.add.rectangle(255, 342, 0, 8, 0x7be382).setOrigin(0, 0.5).setDepth(24);

    // Buffalo Stamina gauge
    this.add
      .text(372, 321, 'TENAGA KABAU', {
        fontFamily: 'monospace',
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#b9e3ff',
      })
      .setDepth(23);
    this.add.rectangle(424, 342, 104, 10, 0x26211c).setStrokeStyle(1, 0x8cc8e8).setDepth(23);
    this.staminaFill = this.add
      .rectangle(373, 342, 102, 8, 0x6cd4ff)
      .setOrigin(0, 0.5)
      .setDepth(24);

    // Controls hint
    this.add
      .text(560, 338, '[A/D] Belok • [SPASI/KLIK] Pacu\n[ESC] Keluar', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#e6d5b2',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(23);

    // Countdown center overlay
    this.countdownText = this.add
      .text(VIEW_W / 2, 168, '3', {
        fontFamily: 'monospace',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#1b0f08',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(35);

    this.bannerHintText = this.add
      .text(VIEW_W / 2, 104, 'TAP [SPASI / KLIK] PACU • [A / D] HINDARI LUMPUR DALAM!', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fff4c8',
        stroke: '#1b0f08',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(30);

    this.calloutText = this.add
      .text(VIEW_W / 2, 144, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#7be382',
        stroke: '#1b0f08',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(31)
      .setAlpha(0);
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.keyLeft = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
      this.keyRight = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);

      kb.on('keydown-SPACE', (ev: KeyboardEvent) => {
        if (this.phase === 'FINISHED') {
          this.returnToNagari();
          return;
        }
        if (ev.repeat) return;
        this.whipBoostPlayer();
      });

      kb.on('keydown-E', () => {
        if (this.phase === 'FINISHED') this.returnToNagari();
      });

      kb.on('keydown-R', () => {
        if (this.phase === 'FINISHED' && !this.resultWon) {
          audioEngine.sfxInteract();
          this.scene.restart();
        }
      });

      kb.on('keydown-ESC', () => {
        if (this.phase === 'FINISHED') {
          this.returnToNagari();
        } else {
          this.cancelToNagari();
        }
      });
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown() && this.phase === 'RACING') {
        this.whipBoostPlayer();
      }
    });
  }

  private showCallout(msg: string, color: string): void {
    this.tweens.killTweensOf(this.calloutText);
    this.calloutText.setText(msg).setColor(color).setAlpha(1).setY(148);
    this.tweens.add({
      targets: this.calloutText,
      y: 126,
      alpha: 0,
      duration: 620,
      ease: 'Quad.easeOut',
    });
  }

  private whipBoostPlayer(): void {
    if (this.phase !== 'RACING' || this.playerFinishSec !== null) return;
    audioEngine.unlock();

    const interval = this.elapsedSec - this.lastTapSec;
    this.lastTapSec = this.elapsedSec;
    this.whipAnimTimer = 0.22;

    // Rhythmic tapping (0.16..0.34s) rewards slightly cleaner boost with less stamina drain
    const rhythmicBonus = interval >= 0.16 && interval <= 0.36 ? 1.14 : 1.0;
    const staminaFactor = this.kabauStamina > 12 ? 1.0 : 0.48;
    const boostCap = this.boostTimer > 0 ? MAX_PLAYER_SPEED * 1.14 : MAX_PLAYER_SPEED;
    const bogCap = this.bogSlowTimer > 0 ? MAX_PLAYER_SPEED * 0.62 : boostCap;

    this.playerSpeed = Math.min(
      bogCap,
      this.playerSpeed + BASE_TAP_BOOST * rhythmicBonus * staminaFactor
    );
    this.kabauStamina = Math.max(0, this.kabauStamina - (rhythmicBonus > 1 ? 8.5 : 12));

    // Whip crack SFX (pooled mp3, synth buffalo fallback)
    if (!audioEngine.playSfxFile('whip')) {
      const now = this.time.now;
      if (now - this.lastBuffaloSfxAt > 240) {
        audioEngine.sfxBuffalo();
        this.lastBuffaloSfxAt = now;
      }
    }

    // Rooster-tail mud spray from both buffalo hooves
    const centerX = VIEW_W / 2 + this.playerLat * 116;
    this.spawnMudBurst(centerX - 36, 286, 6, -1);
    this.spawnMudBurst(centerX + 36, 286, 6, 1);

    if (Math.random() < 0.28) {
      this.spawnLensDrop();
    }
  }

  private spawnMudBurst(x: number, y: number, count: number, biasX = 0): void {
    const colors = [0x3d2514, 0x5c3a20, 0x7a5230, 0x9c7246];
    for (let i = 0; i < count; i++) {
      this.mudParticles.push({
        x: x + Phaser.Math.Between(-12, 12),
        y: y + Phaser.Math.Between(-6, 6),
        vx: biasX * Phaser.Math.Between(35, 115) + Phaser.Math.Between(-45, 45),
        vy: -Phaser.Math.Between(70, 170),
        size: Phaser.Math.Between(3, 6),
        color: colors[i % colors.length],
        lifeMs: 0,
        maxLifeMs: Phaser.Math.Between(240, 440),
      });
    }
  }

  private spawnLensDrop(): void {
    if (this.lensDrops.length >= 6) return;
    const edge = Math.random() < 0.5;
    const x = edge
      ? Phaser.Math.Between(18, 125)
      : Phaser.Math.Between(VIEW_W - 125, VIEW_W - 18);
    const y = Phaser.Math.Between(52, 240);
    this.lensDrops.push({
      x,
      y,
      r: Phaser.Math.Between(3, 6),
      lifeMs: 0,
      maxLifeMs: Phaser.Math.Between(900, 1500),
    });
  }

  // Project world depth (relZ: 0..VIEW_DEPTH) and lateral offset (-1..1) into screen coordinates
  private project(relZ: number, lat: number): { x: number; y: number; scale: number; halfW: number } {
    const clampedZ = Math.max(0, Math.min(VIEW_DEPTH, relZ));
    // Perspective depth curve: t=1 at camera (relZ=0), t=0 at horizon (relZ=VIEW_DEPTH)
    const k = 90;
    const raw = k / (clampedZ + k);
    const minRaw = k / (VIEW_DEPTH + k);
    const t = (raw - minRaw) / (1 - minRaw); // 0 (horizon) .. 1 (bottom)

    const vpX = VIEW_W / 2 - this.playerLat * 28;
    const y = HORIZON_Y + t * (TRACK_BOTTOM_Y - HORIZON_Y);
    const halfW = TOP_HALF_W + t * (BOT_HALF_W - TOP_HALF_W);
    // Lateral offset shifts relative to camera center smoothly
    const x = vpX + (lat - this.playerLat * t * 0.35) * halfW;
    const scale = 0.16 + t * 0.92;
    return { x, y, scale, halfW };
  }

  update(_time: number, delta: number): void {
    const dtMs = Math.min(delta, 50);
    const dtSec = dtMs / 1000;

    this.updateClouds(dtSec);
    this.updateParticles(dtMs, dtSec);

    if (this.phase === 'COUNTDOWN') {
      this.countdownTimerMs -= dtMs;
      const step = Math.ceil(this.countdownTimerMs / 800);
      if (step !== this.lastCountdownStep && step > 0) {
        this.lastCountdownStep = step;
        this.countdownText.setText(String(step));
        audioEngine.playTalempongNote(step, undefined, 0.2);
      }
      if (this.countdownTimerMs <= 0) {
        this.phase = 'RACING';
        this.countdownText.setText('PACU!').setColor('#7be382');
        audioEngine.sfxBuffalo();
        this.tweens.add({
          targets: this.countdownText,
          alpha: 0,
          scaleX: 1.35,
          scaleY: 1.35,
          duration: 500,
        });
      }
      this.renderFrame();
      return;
    }

    if (this.phase !== 'RACING') {
      this.renderFrame();
      return;
    }

    this.elapsedSec += dtSec;
    this.timerText.setText(`${this.elapsedSec.toFixed(2)} dtk`);

    if (this.elapsedSec > 3.2) {
      this.bannerHintText.setVisible(false);
    }

    // Timers
    if (this.whipAnimTimer > 0) this.whipAnimTimer = Math.max(0, this.whipAnimTimer - dtSec);
    if (this.rivalWhipAnimTimer > 0) {
      this.rivalWhipAnimTimer = Math.max(0, this.rivalWhipAnimTimer - dtSec);
    }
    if (this.bogSlowTimer > 0) this.bogSlowTimer = Math.max(0, this.bogSlowTimer - dtSec);
    if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dtSec);
    if (this.rivalBogSlowTimer > 0) {
      this.rivalBogSlowTimer = Math.max(0, this.rivalBogSlowTimer - dtSec);
    }

    // Player lateral steering (A/D or Left/Right)
    const steerLeft = Boolean(this.keyLeft?.isDown || this.keyA?.isDown);
    const steerRight = Boolean(this.keyRight?.isDown || this.keyD?.isDown);
    const steerInput = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);
    const targetLatVel = steerInput * 1.45;
    this.playerLatVel = Phaser.Math.Linear(this.playerLatVel, targetLatVel, 9 * dtSec);
    this.playerLat = Phaser.Math.Clamp(this.playerLat + this.playerLatVel * dtSec, -0.78, 0.78);

    // Buffalo stamina regenerates naturally (faster when coasting briefly)
    const regenRate = this.elapsedSec - this.lastTapSec > 0.28 ? 36 : 15;
    this.kabauStamina = Math.min(100, this.kabauStamina + regenRate * dtSec);

    // Player drag & speed
    const dragFactor = Math.pow(this.bogSlowTimer > 0 ? 0.915 : 0.964, dtMs / 16.6667);
    this.playerSpeed *= dragFactor;
    if (this.boostTimer > 0) {
      this.playerSpeed = Math.max(this.playerSpeed, 290);
    }
    if (this.playerSpeed < 0.5) this.playerSpeed = 0;

    this.playerZ += this.playerSpeed * dtSec;
    this.playerGallopPhase += (this.playerSpeed * 0.055 + 1.2) * dtSec * 3.0;

    // Passive hoof mud spray at speed
    if (this.playerSpeed > 130 && Math.random() < 0.35) {
      const cx = VIEW_W / 2 + this.playerLat * 116;
      this.spawnMudBurst(cx + (Math.random() < 0.5 ? -34 : 34), 292, 1, Math.random() < 0.5 ? -1 : 1);
    }

    // Rival AI (Pak Darman — competitive 1v1 farmer veteran)
    if (this.rivalFinishSec === null) {
      // Look ahead for bogs and steer cleanly around most of them
      const upcomingBog = this.trackObjects.find(
        (obj) =>
          obj.kind === 'bog' &&
          obj.z > this.rivalZ + 12 &&
          obj.z < this.rivalZ + 125 &&
          Math.abs(obj.lat - this.rivalLat) < 0.34
      );
      if (upcomingBog) {
        this.rivalTargetLat = upcomingBog.lat > 0 ? -0.52 : 0.52;
      } else {
        // Stay naturally in a contrasting lane to Rizal for clear side-by-side drama
        const preferred = this.playerLat < 0 ? 0.36 : -0.36;
        this.rivalTargetLat = Phaser.Math.Linear(this.rivalTargetLat, preferred, 0.8 * dtSec);
      }
      this.rivalLat = Phaser.Math.Linear(this.rivalLat, this.rivalTargetLat, 2.4 * dtSec);

      // Competitive pacing with mild rubberband so the 1v1 feels tense to the finish
      this.rivalTapTimerMs -= dtMs;
      if (this.rivalTapTimerMs <= 0) {
        const diff = this.playerZ - this.rivalZ;
        const catchupBonus = Phaser.Math.Clamp(diff * 0.09, -18, 28);
        const surge = Math.sin(this.elapsedSec * 1.55) * 22;
        this.rivalTapTimerMs = Math.max(150, 212 + surge - catchupBonus + Phaser.Math.Between(-16, 20));
        const rivalCap = this.rivalBogSlowTimer > 0 ? MAX_RIVAL_SPEED * 0.68 : MAX_RIVAL_SPEED;
        this.rivalSpeed = Math.min(rivalCap, this.rivalSpeed + 68);
        this.rivalWhipAnimTimer = 0.18;

        const relZ = this.rivalZ - this.playerZ;
        if (relZ > -20 && relZ < 240 && this.elapsedSec >= this.lastRivalWhipAt + 0.5) {
          this.lastRivalWhipAt = this.elapsedSec;
          audioEngine.playSfxFile('whip', 0.32);
        }
      }
    }

    const rivalDrag = Math.pow(this.rivalBogSlowTimer > 0 ? 0.92 : 0.964, dtMs / 16.6667);
    this.rivalSpeed *= rivalDrag;
    this.rivalZ += this.rivalSpeed * dtSec;
    this.rivalGallopPhase += (this.rivalSpeed * 0.055 + 1.2) * dtSec * 3.0;

    // Check hazards & boosts
    this.checkTrackCollisions();

    // Finish checks
    if (this.rivalFinishSec === null && this.rivalZ >= RACE_DISTANCE) {
      this.rivalFinishSec = this.elapsedSec;
    }
    if (this.playerFinishSec === null && this.playerZ >= RACE_DISTANCE) {
      this.playerFinishSec = this.elapsedSec;
      this.handlePlayerFinish();
    }

    this.updateHud();
    this.renderFrame();
  }

  private checkTrackCollisions(): void {
    for (const obj of this.trackObjects) {
      // Player check
      if (!obj.hitByPlayer && Math.abs(obj.z - this.playerZ) < 22 && Math.abs(obj.lat - this.playerLat) < 0.31) {
        obj.hitByPlayer = true;
        if (obj.kind === 'bog') {
          this.bogSlowTimer = 0.65;
          this.playerSpeed *= 0.68;
          this.cameras.main.shake(150, 0.008);
          audioEngine.sfxCanMiss();
          this.showCallout('LUMPUR DALAM! BELOK [A/D]!', '#ff8c66');
          const cx = VIEW_W / 2 + this.playerLat * 116;
          this.spawnMudBurst(cx, 278, 12, 0);
          this.spawnLensDrop();
          this.spawnLensDrop();
        } else {
          this.boostTimer = 0.75;
          this.playerSpeed = Math.min(MAX_PLAYER_SPEED * 1.14, this.playerSpeed + 95);
          this.kabauStamina = Math.min(100, this.kabauStamina + 20);
          audioEngine.sfxWater();
          this.showCallout('JALUR AIR LICIN! +LAJU!', '#7be382');
        }
      }

      // Rival check
      if (!obj.hitByRival && Math.abs(obj.z - this.rivalZ) < 20 && Math.abs(obj.lat - this.rivalLat) < 0.25) {
        obj.hitByRival = true;
        if (obj.kind === 'bog') {
          this.rivalBogSlowTimer = 0.55;
          this.rivalSpeed *= 0.72;
        } else {
          this.rivalSpeed = Math.min(MAX_RIVAL_SPEED * 1.08, this.rivalSpeed + 52);
        }
      }
    }
  }

  private updateClouds(dtSec: number): void {
    for (const c of this.clouds) {
      c.x -= c.speed * dtSec;
      if (c.x + c.w < -16) {
        c.x = VIEW_W + 24;
      }
    }
  }

  private updateParticles(dtMs: number, dtSec: number): void {
    for (let i = this.mudParticles.length - 1; i >= 0; i--) {
      const p = this.mudParticles[i];
      p.lifeMs += dtMs;
      if (p.lifeMs >= p.maxLifeMs) {
        this.mudParticles.splice(i, 1);
        continue;
      }
      p.vy += 380 * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
    }

    for (let i = this.lensDrops.length - 1; i >= 0; i--) {
      const d = this.lensDrops[i];
      d.lifeMs += dtMs;
      d.y += 12 * dtSec;
      if (d.lifeMs >= d.maxLifeMs) {
        this.lensDrops.splice(i, 1);
      }
    }
  }

  private updateHud(): void {
    // Minimap dots (x: 16..236)
    const pPct = Phaser.Math.Clamp(this.playerZ / RACE_DISTANCE, 0, 1);
    const rPct = Phaser.Math.Clamp(this.rivalZ / RACE_DISTANCE, 0, 1);
    this.playerDot.setPosition(Math.round(16 + pPct * 220), 342);
    this.rivalDot.setPosition(Math.round(16 + rPct * 220), 342);

    // Speed & stamina gauges
    const speedPct = Phaser.Math.Clamp(this.playerSpeed / MAX_PLAYER_SPEED, 0, 1);
    this.speedFill.setSize(Math.round(102 * speedPct), 8);
    this.speedFill.setFillStyle(
      this.boostTimer > 0 ? 0x6ef7b2 : speedPct > 0.7 ? 0xffe066 : speedPct > 0.35 ? 0x7be382 : 0xe07a5f
    );

    const stamPct = Phaser.Math.Clamp(this.kabauStamina / 100, 0, 1);
    this.staminaFill.setSize(Math.round(102 * stamPct), 8);
    this.staminaFill.setFillStyle(stamPct > 0.35 ? 0x6cd4ff : 0xff7b6b);

    // Rank & gap vs Pak Darman
    if (this.phase === 'COUNTDOWN') {
      this.rankText.setText('POSISI: -/2').setColor('#ffe066');
      this.gapText.setText('SIAP...').setColor('#d8c7a0');
    } else {
      const lead = this.playerZ >= this.rivalZ;
      this.rankText.setText(lead ? 'POSISI: 1/2' : 'POSISI: 2/2');
      this.rankText.setColor(lead ? '#7be382' : '#ff8c66');

      const meters = Math.round((this.playerZ - this.rivalZ) / 8);
      if (meters === 0) {
        this.gapText.setText('SEJAJAR').setColor('#ffe066');
      } else if (meters > 0) {
        this.gapText.setText(`+${meters}m DEPAN`).setColor('#7be382');
      } else {
        this.gapText.setText(`${meters}m BELAKANG`).setColor('#ff9b6a');
      }
    }
  }

  private renderFrame(): void {
    this.drawSkyAndHorizon();
    this.drawPerspectiveSawah();
    this.drawActors();
    this.drawFx();
  }

  private drawSkyAndHorizon(): void {
    const g = this.skyGraphics;
    g.clear();

    // Warm late-afternoon Minangkabau sky bands
    g.fillStyle(0x5292bf, 1);
    g.fillRect(0, 34, VIEW_W, 24);
    g.fillStyle(0x7cb4d4, 1);
    g.fillRect(0, 58, VIEW_W, 24);
    g.fillStyle(0xc8cfbe, 1);
    g.fillRect(0, 82, VIEW_W, 20);
    g.fillStyle(0xf1c784, 1);
    g.fillRect(0, 102, VIEW_W, HORIZON_Y - 102);

    // Warm low afternoon sun glow
    const sunX = 485 - this.playerLat * 14;
    g.fillStyle(0xffe9a6, 0.26);
    g.fillCircle(sunX, 102, 42);
    g.fillStyle(0xfff4c9, 0.85);
    g.fillCircle(sunX, 102, 18);

    // Drifting golden clouds
    for (const c of this.clouds) {
      g.fillStyle(0xfff2d6, 0.72);
      g.fillRoundedRect(Math.round(c.x), Math.round(c.y), c.w, c.h, 5);
      g.fillStyle(0xffe1aa, 0.55);
      g.fillRoundedRect(Math.round(c.x + 12), Math.round(c.y - 4), c.w * 0.58, c.h * 0.7, 4);
    }

    // Parallax Bukit Barisan far ridge
    const farShift = -this.playerLat * 12;
    g.fillStyle(0x5f7d7a, 1);
    g.beginPath();
    g.moveTo(-20, HORIZON_Y);
    g.lineTo(-20, HORIZON_Y - 22);
    g.lineTo(76 + farShift, HORIZON_Y - 46);
    g.lineTo(174 + farShift, HORIZON_Y - 28);
    g.lineTo(278 + farShift, HORIZON_Y - 52);
    g.lineTo(392 + farShift, HORIZON_Y - 30);
    g.lineTo(506 + farShift, HORIZON_Y - 48);
    g.lineTo(604 + farShift, HORIZON_Y - 26);
    g.lineTo(VIEW_W + 20, HORIZON_Y - 32);
    g.lineTo(VIEW_W + 20, HORIZON_Y);
    g.closePath();
    g.fillPath();

    // Closer lush emerald foothills
    const midShift = -this.playerLat * 20;
    g.fillStyle(0x3f6e44, 1);
    g.beginPath();
    g.moveTo(-20, HORIZON_Y);
    g.lineTo(-20, HORIZON_Y - 14);
    g.lineTo(95 + midShift, HORIZON_Y - 24);
    g.lineTo(215 + midShift, HORIZON_Y - 14);
    g.lineTo(328 + midShift, HORIZON_Y - 22);
    g.lineTo(448 + midShift, HORIZON_Y - 16);
    g.lineTo(568 + midShift, HORIZON_Y - 26);
    g.lineTo(VIEW_W + 20, HORIZON_Y - 14);
    g.lineTo(VIEW_W + 20, HORIZON_Y);
    g.closePath();
    g.fillPath();

    // Distant Rumah Gadang gonjong silhouette on left-center ridge
    const rgX = Math.round(212 + midShift);
    const rgY = HORIZON_Y - 8;
    g.fillStyle(0x283828, 1);
    g.fillRect(rgX - 20, rgY - 6, 40, 10);
    g.beginPath();
    g.moveTo(rgX - 24, rgY - 5);
    g.lineTo(rgX - 30, rgY - 21);
    g.lineTo(rgX - 16, rgY - 11);
    g.lineTo(rgX - 8, rgY - 19);
    g.lineTo(rgX, rgY - 11);
    g.lineTo(rgX + 8, rgY - 19);
    g.lineTo(rgX + 16, rgY - 11);
    g.lineTo(rgX + 30, rgY - 21);
    g.lineTo(rgX + 24, rgY - 5);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xf5c84c, 0.85);
    g.fillRect(rgX - 11, rgY - 3, 4, 3);
    g.fillRect(rgX - 2, rgY - 3, 4, 3);
    g.fillRect(rgX + 7, rgY - 3, 4, 3);

    // Distant palm silhouettes along ridge
    const drawHorizonPalm = (px: number, h: number, lean: number) => {
      g.fillStyle(0x29442a, 1);
      g.fillRect(px - 1, HORIZON_Y - h, 3, h);
      const tx = px + lean;
      const ty = HORIZON_Y - h;
      g.lineStyle(2, 0x29442a, 1);
      g.lineBetween(tx, ty, tx - 11, ty - 3);
      g.lineBetween(tx, ty, tx - 9, ty + 5);
      g.lineBetween(tx, ty, tx + 11, ty - 2);
      g.lineBetween(tx, ty, tx + 9, ty + 5);
      g.lineBetween(tx, ty, tx + lean, ty - 8);
    };
    drawHorizonPalm(Math.round(84 + midShift), 34, 3);
    drawHorizonPalm(Math.round(118 + midShift), 26, -2);
    drawHorizonPalm(Math.round(528 + midShift), 36, -3);
    drawHorizonPalm(Math.round(564 + midShift), 28, 2);
  }

  private drawPerspectiveSawah(): void {
    const g = this.trackGraphics;
    g.clear();

    // Terraced flooded paddy fields (sawah berundak) background flanking the mud race track
    g.fillStyle(0x4b873c, 1);
    g.fillRect(0, HORIZON_Y, VIEW_W, TRACK_BOTTOM_Y - HORIZON_Y);

    // Horizontal scrolling sawah depth strips (pseudo-3D perspective!)
    const stripCount = 26;
    const stripWorldLen = 28;
    for (let i = stripCount - 1; i >= 0; i--) {
      const zNear = (i / stripCount) * VIEW_DEPTH;
      const zFar = ((i + 1) / stripCount) * VIEW_DEPTH;
      const pNear = this.project(zNear, 0);
      const pFar = this.project(zFar, 0);

      const worldBand = Math.floor((this.playerZ + zNear) / stripWorldLen);
      const isAlt = worldBand % 2 === 0;

      // Flanking terraced rice paddy strips (left & right of bunds)
      const grassCol = isAlt ? 0x569641 : 0x4b8739;
      g.fillStyle(grassCol, 1);
      g.fillRect(0, Math.floor(pFar.y), VIEW_W, Math.ceil(pNear.y - pFar.y) + 1);

      // Subtle flooded rice terrace water sheen on outer sawah
      if (isAlt && pNear.y - pFar.y > 2) {
        g.fillStyle(0x88b88c, 0.32);
        const sheenH = Math.max(1, (pNear.y - pFar.y) * 0.32);
        g.fillRect(0, pFar.y + 1, Math.max(0, pFar.x - pFar.halfW - 14), sheenH);
        const rightStart = pFar.x + pFar.halfW + 14;
        g.fillRect(rightStart, pFar.y + 1, Math.max(0, VIEW_W - rightStart), sheenH);
      }

      // Raised green-muddy pematang (sawah bunds) framing left & right edges of track
      const bundWFar = Math.max(6, pFar.halfW * 0.14);
      const bundWNear = Math.max(8, pNear.halfW * 0.14);

      const leftOuterFar = pFar.x - pFar.halfW - bundWFar;
      const leftInnerFar = pFar.x - pFar.halfW;
      const leftOuterNear = pNear.x - pNear.halfW - bundWNear;
      const leftInnerNear = pNear.x - pNear.halfW;

      const rightInnerFar = pFar.x + pFar.halfW;
      const rightOuterFar = pFar.x + pFar.halfW + bundWFar;
      const rightInnerNear = pNear.x + pNear.halfW;
      const rightOuterNear = pNear.x + pNear.halfW + bundWNear;

      g.fillStyle(isAlt ? 0x3b6e2e : 0x335f27, 1);
      g.fillPoints(
        [
          new Phaser.Geom.Point(leftOuterFar, pFar.y),
          new Phaser.Geom.Point(leftInnerFar, pFar.y),
          new Phaser.Geom.Point(leftInnerNear, pNear.y),
          new Phaser.Geom.Point(leftOuterNear, pNear.y),
        ],
        true
      );
      g.fillPoints(
        [
          new Phaser.Geom.Point(rightInnerFar, pFar.y),
          new Phaser.Geom.Point(rightOuterFar, pFar.y),
          new Phaser.Geom.Point(rightOuterNear, pNear.y),
          new Phaser.Geom.Point(rightInnerNear, pNear.y),
        ],
        true
      );

      // Muddy flooded Pacu Jawi sawah basin strip
      const mudColor = isAlt ? 0x624329 : 0x563922;
      g.fillStyle(mudColor, 1);
      g.fillPoints(
        [
          new Phaser.Geom.Point(leftInnerFar, pFar.y),
          new Phaser.Geom.Point(rightInnerFar, pFar.y),
          new Phaser.Geom.Point(rightInnerNear, pNear.y + 1),
          new Phaser.Geom.Point(leftInnerNear, pNear.y + 1),
        ],
        true
      );

      // Water reflections & churned mud ripple streaks inside the sawah lane
      if (pNear.y - pFar.y > 1.8) {
        g.fillStyle(isAlt ? 0x846241 : 0x452b18, 0.45);
        const rippleY = (pFar.y + pNear.y) * 0.5;
        const rw = pNear.halfW * 0.26;
        const offset = ((worldBand * 37) % 100) / 100 - 0.5;
        g.fillRect(pNear.x + offset * pNear.halfW * 0.9 - rw * 0.5, rippleY, rw, Math.max(1.5, (pNear.y - pFar.y) * 0.22));
      }
    }

    // Converging muddy lane divider ruts (3 steering lanes)
    const pTopLeft = this.project(VIEW_DEPTH, -0.33);
    const pBotLeft = this.project(0, -0.33);
    const pTopRight = this.project(VIEW_DEPTH, 0.33);
    const pBotRight = this.project(0, 0.33);

    g.lineStyle(1.5, 0x7e5d3c, 0.45);
    g.lineBetween(pTopLeft.x, pTopLeft.y, pBotLeft.x, pBotLeft.y);
    g.lineBetween(pTopRight.x, pTopRight.y, pBotRight.x, pBotRight.y);

    // Side bamboo posts, coconut palms, & fluttering Minang Marawa flags rushing past!
    const postSpacing = 64;
    const firstPost = Math.ceil(this.playerZ / postSpacing) * postSpacing;
    for (let wz = firstPost + VIEW_DEPTH; wz >= firstPost; wz -= postSpacing) {
      const relZ = wz - this.playerZ;
      if (relZ < 4 || relZ > VIEW_DEPTH) continue;
      const idx = Math.round(wz / postSpacing);

      for (const side of [-1, 1] as const) {
        const edgeP = this.project(relZ, side * 1.07);
        const s = edgeP.scale;
        const poleH = 38 * s;

        // Bamboo post / Marawa flagpole
        g.fillStyle(0x4a2f1a, 1);
        g.fillRect(edgeP.x - 1.5 * s, edgeP.y - poleH, Math.max(1.5, 3 * s), poleH);

        // Fluttering Marawa pennant (black, gold, red) every 2nd post
        if (idx % 2 === 0) {
          const wave = Math.sin(this.elapsedSec * 7 + idx) * 2.5 * s;
          const fw = 15 * s;
          const fh = Math.max(1.5, 3.6 * s);
          const dir = side < 0 ? -1 : 1;
          g.fillStyle(0x1b1716, 1);
          g.fillRect(dir > 0 ? edgeP.x : edgeP.x - fw, edgeP.y - poleH + wave * 0.2, fw, fh);
          g.fillStyle(0xf5c84c, 1);
          g.fillRect(dir > 0 ? edgeP.x : edgeP.x - fw * 0.88, edgeP.y - poleH + fh + wave * 0.3, fw * 0.88, fh);
          g.fillStyle(0xb82925, 1);
          g.fillRect(dir > 0 ? edgeP.x : edgeP.x - fw * 0.72, edgeP.y - poleH + fh * 2 + wave * 0.4, fw * 0.72, fh);
        }

        // Occasional roadside bamboo clump / palm tree beyond the pematang
        if ((idx + (side > 0 ? 1 : 0)) % 3 === 0) {
          const treeP = this.project(relZ, side * 1.32);
          const ts = treeP.scale;
          g.fillStyle(0x2d5426, 1);
          g.fillCircle(treeP.x, treeP.y - 16 * ts, 14 * ts);
          g.fillStyle(0x3f7533, 1);
          g.fillCircle(treeP.x - 6 * ts, treeP.y - 20 * ts, 10 * ts);
          g.fillCircle(treeP.x + 6 * ts, treeP.y - 18 * ts, 9 * ts);
        }
      }
    }

    // Track hazards (deep mud bogs) & speed boosts (shimmering water streaks), far to near
    const visibleObjs = this.trackObjects
      .filter((o) => o.z > this.playerZ + 6 && o.z < this.playerZ + VIEW_DEPTH)
      .sort((a, b) => b.z - a.z);

    for (const obj of visibleObjs) {
      const relZ = obj.z - this.playerZ;
      const p = this.project(relZ, obj.lat);
      const s = p.scale;
      if (obj.kind === 'bog') {
        // Deep churning mud bog + protruding wet stones
        const rx = 34 * s;
        const ry = 10 * s;
        g.fillStyle(0x2b180c, 0.92);
        g.fillEllipse(p.x, p.y, rx * 2, ry * 2);
        g.fillStyle(0x3f2412, 0.95);
        g.fillEllipse(p.x - 4 * s, p.y - 1 * s, rx * 1.35, ry * 1.2);
        // Dark rock/clump sticking out
        g.fillStyle(0x52463c, 1);
        g.fillEllipse(p.x - 8 * s, p.y - 3 * s, 12 * s, 7 * s);
        g.fillEllipse(p.x + 10 * s, p.y - 2 * s, 9 * s, 6 * s);
        // Warning rim ripple
        g.lineStyle(Math.max(1, 1.8 * s), 0xe07a5f, 0.72);
        g.strokeEllipse(p.x, p.y, rx * 2.15, ry * 2.15);
      } else {
        // Smooth glistening wet speed-boost channel
        const rx = 28 * s;
        const ry = 12 * s;
        g.fillStyle(0x63b8d9, 0.52);
        g.fillEllipse(p.x, p.y, rx * 2, ry * 2);
        g.fillStyle(0xc8f4ff, 0.75);
        g.fillEllipse(p.x, p.y - 1 * s, rx * 1.15, ry * 0.7);
        // Forward chevron shimmer
        g.lineStyle(Math.max(1, 2 * s), 0xffe88a, 0.85);
        g.lineBetween(p.x - 10 * s, p.y + 3 * s, p.x, p.y - 4 * s);
        g.lineBetween(p.x, p.y - 4 * s, p.x + 10 * s, p.y + 3 * s);
      }
    }

    // Finish line Marawa ceremonial arch when within visible distance
    const finishRelZ = RACE_DISTANCE - this.playerZ;
    if (finishRelZ > 2 && finishRelZ < VIEW_DEPTH) {
      const pL = this.project(finishRelZ, -1.04);
      const pR = this.project(finishRelZ, 1.04);
      const s = pL.scale;
      const archH = 74 * s;

      // Checkered mud-water tape line across sawah
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const x0 = Phaser.Math.Linear(pL.x, pR.x, i / segs);
        const x1 = Phaser.Math.Linear(pL.x, pR.x, (i + 1) / segs);
        g.fillStyle(i % 2 === 0 ? 0xffffff : 0x1b1411, 0.92);
        g.fillRect(x0, pL.y - 3 * s, Math.max(1, x1 - x0), Math.max(2, 6 * s));
      }

      // Twin bamboo arch towers
      g.fillStyle(0x4f2e17, 1);
      g.fillRect(pL.x - 4 * s, pL.y - archH, Math.max(2, 8 * s), archH);
      g.fillRect(pR.x - 4 * s, pR.y - archH, Math.max(2, 8 * s), archH);

      // Ceremonial Minang banner overhead (black-gold-red Marawa bar)
      const topY = pL.y - archH;
      const barH = Math.max(3, 14 * s);
      g.fillStyle(0x1b1716, 1);
      g.fillRect(pL.x, topY, pR.x - pL.x, barH * 0.35);
      g.fillStyle(0xf5c84c, 1);
      g.fillRect(pL.x, topY + barH * 0.35, pR.x - pL.x, barH * 0.35);
      g.fillStyle(0xb82925, 1);
      g.fillRect(pL.x, topY + barH * 0.7, pR.x - pL.x, barH * 0.35);
    }
  }

  private drawActors(): void {
    const g = this.actorGraphics;
    g.clear();

    // 1. Draw Rival: Pak Darman in true perspective if ahead or alongside
    const relZ = this.rivalZ - this.playerZ;
    if (relZ >= -24 && relZ <= VIEW_DEPTH - 8) {
      const clampedZ = Math.max(0, relZ);
      const p = this.project(clampedZ, this.rivalLat);
      const bob = Math.sin(this.rivalGallopPhase) * 3.5 * p.scale;
      this.drawBuffaloPairBehind(
        g,
        p.x,
        p.y + bob,
        p.scale * 0.92,
        0x7a5940,
        0x5b402c,
        0x3a2619,
        true,
        this.rivalGallopPhase,
        this.rivalWhipAnimTimer,
        0
      );

      this.rivalWorldTag
        .setVisible(true)
        .setPosition(Math.round(p.x), Math.round(p.y - 46 * p.scale + bob))
        .setFontSize(`${Math.max(8, Math.round(10 * Math.min(1.15, p.scale + 0.25)))}px`);
      this.rivalRearBadge.setVisible(false);
    } else {
      this.rivalWorldTag.setVisible(false);
      if (relZ < -24) {
        const behindM = Math.max(1, Math.round(Math.abs(relZ) / 8));
        this.rivalRearLabel.setText(`PAK DARMAN -${behindM}m ▼`);
        this.rivalRearBadge.setVisible(true);
      } else {
        this.rivalRearBadge.setVisible(false);
      }
    }

    // 2. Draw Player Foreground POV: Directly behind Rizal's pair of racing buffaloes!
    const playerScreenX = VIEW_W / 2 + this.playerLat * 116;
    const gallopBob = this.playerSpeed > 15 ? Math.sin(this.playerGallopPhase) * 4.5 : Math.sin(this.elapsedSec * 3) * 1.2;
    const sway = this.playerLatVel * 8;
    const playerBaseY = 304 + gallopBob;

    this.drawBuffaloPairBehind(
      g,
      playerScreenX,
      playerBaseY,
      1.18,
      0x5d6772,
      0x414952,
      0x272c33,
      false,
      this.playerGallopPhase,
      this.whipAnimTimer,
      sway
    );
  }

  /**
   * Draws a racing pair of Minangkabau buffaloes (sepasang kabau) + wooden yoke (kalang)
   * + jockey crouched behind holding tails/whip, viewed directly from BEHIND!
   */
  private drawBuffaloPairBehind(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    baseY: number,
    scale: number,
    hiCol: number,
    midCol: number,
    darkCol: number,
    isDarman: boolean,
    gallopPhase: number,
    whipTimer: number,
    sway: number
  ): void {
    const s = scale;
    const ox = cx + sway * 0.4;

    // Churning muddy water wake underneath both buffaloes
    g.fillStyle(0x3a2414, 0.65);
    g.fillEllipse(ox, baseY + 4 * s, 128 * s, 20 * s);
    g.fillStyle(0x9a7852, 0.55);
    const splashPulse = Math.abs(Math.sin(gallopPhase)) * 7 * s;
    g.fillEllipse(ox - 34 * s, baseY + 4 * s, 36 * s + splashPulse, 9 * s);
    g.fillEllipse(ox + 34 * s, baseY + 4 * s, 36 * s + splashPulse, 9 * s);

    // Draw Left & Right Buffaloes from behind
    const offsets = [-31 * s, 31 * s];
    for (let i = 0; i < 2; i++) {
      const bx = ox + offsets[i] + sway * 0.25;
      const stride = Math.sin(gallopPhase + i * Math.PI) * 3.8 * s;
      const by = baseY - 22 * s + stride;

      // Sweeping curved buffalo horns peeking forward above shoulders
      g.lineStyle(Math.max(1.5, 4 * s), 0xede2cb, 1);
      g.beginPath();
      g.moveTo(bx - 12 * s, by - 21 * s);
      g.lineTo(bx - 24 * s, by - 28 * s);
      g.lineTo(bx - 21 * s, by - 36 * s);
      g.strokePath();
      g.beginPath();
      g.moveTo(bx + 12 * s, by - 21 * s);
      g.lineTo(bx + 24 * s, by - 28 * s);
      g.lineTo(bx + 21 * s, by - 36 * s);
      g.strokePath();

      // Ears flicking out
      g.fillStyle(darkCol, 1);
      g.fillEllipse(bx - 16 * s, by - 18 * s, 9 * s, 4 * s);
      g.fillEllipse(bx + 16 * s, by - 18 * s, 9 * s, 4 * s);

      // Powerful striding hind legs submerged in mud
      g.fillStyle(darkCol, 1);
      g.fillRoundedRect(bx - 17 * s, by + 6 * s, 11 * s, 21 * s, 3 * s);
      g.fillRoundedRect(bx + 6 * s, by + 6 * s, 11 * s, 21 * s, 3 * s);

      // Broad muscular buffalo back & rump (outline + shaded volume)
      g.fillStyle(0x1b120d, 1);
      g.fillEllipse(bx, by - 1 * s, 44 * s, 38 * s);
      g.fillStyle(midCol, 1);
      g.fillEllipse(bx, by - 1 * s, 40 * s, 34 * s);
      // Wet glistening top ridge highlight
      g.fillStyle(hiCol, 0.9);
      g.fillEllipse(bx, by - 9 * s, 28 * s, 14 * s);
      // Spine ridge line
      g.fillStyle(darkCol, 0.75);
      g.fillRect(bx - 1.5 * s, by - 18 * s, 3 * s, 22 * s);
      // Muddy lower flanks
      g.fillStyle(0x52351e, 0.82);
      g.fillEllipse(bx, by + 11 * s, 36 * s, 10 * s);

      // Swishing buffalo tail (the jockey grabs onto these!)
      const tailSwing = Math.sin(gallopPhase * 1.4 + i) * 4 * s;
      g.lineStyle(Math.max(1.5, 3 * s), 0x1e1510, 1);
      g.lineBetween(bx, by + 6 * s, bx + tailSwing, by + 19 * s);
    }

    // Wooden yoke (kalang) & bamboo crossbar connecting both buffaloes
    g.fillStyle(0x2b180c, 1);
    g.fillRect(ox - 48 * s, baseY - 37 * s, 96 * s, 7 * s);
    g.fillStyle(0xb07538, 1);
    g.fillRect(ox - 46 * s, baseY - 36 * s, 92 * s, 5 * s);
    g.fillStyle(0xd9a25f, 1);
    g.fillRect(ox - 44 * s, baseY - 36 * s, 88 * s, 2 * s);
    // Rope lashings
    g.fillStyle(0xead6b0, 1);
    g.fillRect(ox - 32 * s, baseY - 37 * s, 4 * s, 7 * s);
    g.fillRect(ox + 28 * s, baseY - 37 * s, 4 * s, 7 * s);

    // Jockey crouched directly behind between the two buffaloes!
    const jx = ox + sway * 0.55;
    const jy = baseY - 12 * s;

    if (isDarman) {
      // Pak Darman from behind: weathered dark vest + iconic conical straw tuduang hat!
      // Arms reaching out to both buffalo tails
      g.lineStyle(Math.max(1.5, 4.5 * s), 0xc58d5d, 1);
      g.lineBetween(jx - 8 * s, jy - 10 * s, ox - 28 * s, baseY - 6 * s);
      g.lineBetween(jx + 8 * s, jy - 10 * s, ox + 28 * s, baseY - 6 * s);

      // Torso (maroon/brown farmer shirt)
      g.fillStyle(0x1b120d, 1);
      g.fillRoundedRect(jx - 13 * s, jy - 15 * s, 26 * s, 24 * s, 5 * s);
      g.fillStyle(0x7c3322, 1);
      g.fillRoundedRect(jx - 11 * s, jy - 13 * s, 22 * s, 20 * s, 4 * s);
      g.fillStyle(0xd49a45, 0.85);
      g.fillRect(jx - 11 * s, jy + 2 * s, 22 * s, 3 * s);

      // Conical farmer tuduang straw hat
      g.fillStyle(0x2b1a0e, 1);
      g.fillTriangle(jx - 18 * s, jy - 19 * s, jx, jy - 37 * s, jx + 18 * s, jy - 19 * s);
      g.fillStyle(0xd6a756, 1);
      g.fillTriangle(jx - 15 * s, jy - 20 * s, jx, jy - 34 * s, jx + 15 * s, jy - 20 * s);
      g.fillStyle(0xb82925, 1);
      g.fillRect(jx - 12 * s, jy - 21 * s, 24 * s, 2.5 * s);

      // Rival whip arc when cracking
      if (whipTimer > 0) {
        g.lineStyle(Math.max(1.5, 2.5 * s), 0xffe49c, 0.9);
        g.lineBetween(jx + 10 * s, jy - 16 * s, ox + 28 * s, baseY - 46 * s);
      }
    } else {
      // Player POV (Rizal crouched directly behind, holding tails & cracking bamboo whip!)
      // Left forearm gripping left buffalo tail/rope
      g.lineStyle(Math.max(2, 6.5 * s), 0x2b180e, 1);
      g.lineBetween(jx - 13 * s, jy - 4 * s, ox - 29 * s, baseY - 12 * s);
      g.lineStyle(Math.max(2, 4.5 * s), 0xd8a373, 1);
      g.lineBetween(jx - 13 * s, jy - 4 * s, ox - 29 * s, baseY - 12 * s);

      // Right forearm holding bamboo whip (lifts & snaps forward on whipTimer!)
      const whipLift = whipTimer > 0 ? Math.sin((whipTimer / 0.22) * Math.PI) : 0;
      const rHandX = ox + 27 * s - whipLift * 8 * s;
      const rHandY = baseY - 13 * s - whipLift * 18 * s;
      g.lineStyle(Math.max(2, 6.5 * s), 0x2b180e, 1);
      g.lineBetween(jx + 13 * s, jy - 4 * s, rHandX, rHandY);
      g.lineStyle(Math.max(2, 4.5 * s), 0xd8a373, 1);
      g.lineBetween(jx + 13 * s, jy - 4 * s, rHandX, rHandY);

      // Bamboo whip rod + crack flash!
      const whipTipX = rHandX + 10 * s - whipLift * 36 * s;
      const whipTipY = rHandY - 26 * s - whipLift * 16 * s;
      g.lineStyle(2.5 * s, 0xd8a24a, 1);
      g.lineBetween(rHandX, rHandY, whipTipX, whipTipY);
      if (whipTimer > 0.08) {
        // Motion crack swoosh & bright gold snap spark
        g.lineStyle(2 * s, 0xfff3b0, 0.88);
        g.beginPath();
        g.moveTo(whipTipX + 26 * s, whipTipY + 12 * s);
        g.lineTo(whipTipX, whipTipY);
        g.lineTo(whipTipX - 10 * s, whipTipY + 10 * s);
        g.strokePath();
        g.fillStyle(0xfff7cc, 0.95);
        g.fillCircle(whipTipX, whipTipY, 4.5 * s);
      }

      // Rizal's shoulders & torso (crouched POV foreground — dark obsidian/red Minang vest & songket trim)
      g.fillStyle(0x1b120d, 1);
      g.fillRoundedRect(jx - 18 * s, jy - 12 * s, 36 * s, 26 * s, 7 * s);
      g.fillStyle(0x28303d, 1);
      g.fillRoundedRect(jx - 16 * s, jy - 10 * s, 32 * s, 23 * s, 6 * s);
      // Crimson-gold diagonal Minang songket sash across Rizal's back
      g.lineStyle(4 * s, 0xb82925, 1);
      g.lineBetween(jx - 12 * s, jy - 8 * s, jx + 12 * s, jy + 10 * s);
      g.lineStyle(1.5 * s, 0xf5c84c, 1);
      g.lineBetween(jx - 12 * s, jy - 8 * s, jx + 12 * s, jy + 10 * s);

      // Rizal's head from behind (dark wavy hair + crimson/gold deta headband)
      g.fillStyle(0x1b120d, 1);
      g.fillCircle(jx, jy - 19 * s, 11 * s);
      g.fillStyle(0x2c221e, 1);
      g.fillCircle(jx, jy - 20 * s, 9.5 * s);
      // Minang deta headband with fluttering knot tails
      g.fillStyle(0xb82925, 1);
      g.fillRect(jx - 10 * s, jy - 22 * s, 20 * s, 3.5 * s);
      g.fillStyle(0xf5c84c, 1);
      g.fillRect(jx - 10 * s, jy - 20 * s, 20 * s, 1.5 * s);
      const ribbonWave = Math.sin(this.elapsedSec * 14) * 3 * s;
      g.lineStyle(2 * s, 0xb82925, 1);
      g.lineBetween(jx + 7 * s, jy - 20 * s, jx + 14 * s + ribbonWave, jy - 14 * s);
    }
  }

  private drawFx(): void {
    const g = this.fxGraphics;
    g.clear();

    // Flying mud splash droplets
    for (const p of this.mudParticles) {
      const alpha = Math.max(0, 1 - p.lifeMs / p.maxLifeMs);
      g.fillStyle(p.color, alpha);
      g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    // Mud splatters on camera lens edges
    for (const d of this.lensDrops) {
      const alpha = Math.max(0, 0.7 * (1 - d.lifeMs / d.maxLifeMs));
      g.fillStyle(0x4d311a, alpha);
      g.fillCircle(d.x, d.y, d.r);
      g.fillStyle(0x754e2d, alpha * 0.7);
      g.fillCircle(d.x - 1, d.y - 1, d.r * 0.5);
    }

    // Speed lines at top-speed / water boost!
    if (this.phase === 'RACING' && (this.playerSpeed > 315 || this.boostTimer > 0)) {
      const intensity = this.boostTimer > 0 ? 0.55 : 0.3;
      g.lineStyle(1.5, this.boostTimer > 0 ? 0xfff1a8 : 0xffffff, intensity);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const angle = (0.35 + (i % 3) * 0.28) * side;
        const sx = VIEW_W / 2 + side * (220 + ((Math.floor(this.elapsedSec * 40) + i * 29) % 70));
        const sy = 150 + (i % 3) * 52;
        g.lineBetween(sx, sy, sx + Math.cos(angle) * side * 36, sy + 18);
      }
    }
  }

  private handlePlayerFinish(): void {
    this.phase = 'FINISHED';
    const rivalAlreadyFinished = this.rivalFinishSec !== null;
    this.playerPlacement = rivalAlreadyFinished ? 2 : 1;
    const won = this.playerPlacement === 1;
    this.resultWon = won;

    const cleanSec = Number(this.elapsedSec.toFixed(2));
    if (won && !this.stateCommitted) {
      this.stateCommitted = true;
      gameState.recordPacuTime(cleanSec);
      gameState.addMoney(2000);
      gameState.markActivityDone('pacu_kabau');
      gameState.consumeStamina(10);
      gameState.advanceMinutes(
        getActivityDurationMinutes('pacu_kabau'),
        getEffectiveClockCap(gameState)
      );
      audioEngine.sfxCoin();
    } else {
      audioEngine.sfxBuffalo();
    }

    this.showResultOverlay(won, cleanSec);
  }

  private showResultOverlay(won: boolean, timeSec: number): void {
    const container = this.add.container(0, 0).setDepth(50);
    container.add(this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0b0705, 0.78));

    container.add(
      this.add
        .rectangle(VIEW_W / 2, VIEW_H / 2, 392, 226, 0x22140d, 0.98)
        .setStrokeStyle(3, won ? 0xf5c84c : 0xe05a4f)
    );

    const headline = won
      ? 'MENANG PACU KABAU vs PAK DARMAN!'
      : 'KALAH TIPIS DARI PAK DARMAN';
    container.add(
      this.add
        .text(VIEW_W / 2, 98, headline, {
          fontFamily: 'monospace',
          fontSize: '16px',
          fontStyle: 'bold',
          color: won ? '#ffe066' : '#ff9966',
        })
        .setOrigin(0.5)
    );

    const lines = [
      `Hasil Duel   : ${won ? 'JUARA 1 (1v1 vs Pak Darman)' : 'Posisi #2 dari 2'}`,
      `Catatan Waktu: ${timeSec.toFixed(2)} detik`,
      won
        ? 'Hadiah       : +Rp 2.000 & Rekor Waktu!'
        : 'Tips         : Hindari lumpur dalam [A/D] & pacu berirama!',
    ];
    container.add(
      this.add
        .text(VIEW_W / 2, 174, lines.join('\n'), {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#f7ecd2',
          align: 'center',
          lineSpacing: 9,
        })
        .setOrigin(0.5)
    );

    const promptText = won
      ? '[E / Space] Kembali ke Nagari'
      : '[R] Balap Lagi   •   [E / Space] Kembali ke Nagari';
    const prompt = this.add
      .text(VIEW_W / 2, 260, promptText, {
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
  }

  private returnToNagari(): void {
    if (!this.stateCommitted) {
      this.stateCommitted = true;
      gameState.consumeStamina(5);
      gameState.advanceMinutes(
        getActivityDurationMinutes('pacu_kabau'),
        getEffectiveClockCap(gameState)
      );
    }
    const cleanSec = this.elapsedSec.toFixed(2);
    const summary = this.resultWon
      ? `Menang Pacu Kabau 1v1 melawan Pak Darman (${cleanSec} dtk)! +Rp 2.000.`
      : `Pacu Kabau selesai di belakang Pak Darman (${cleanSec} dtk).`;

    audioEngine.sfxInteract();
    audioEngine.startBgm('nagari');
    this.game.events.emit('ui:set-hud-visible', true);
    this.game.events.emit('outdoor:minigame-done', {
      game: 'pacu_kabau',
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
