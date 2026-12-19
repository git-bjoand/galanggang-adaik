import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';
import { getActivityDurationMinutes, getEffectiveClockCap } from '../data/timeRules';

interface Racer {
  id: 'player' | 'npc1' | 'npc2';
  name: string;
  charId: string;
  lane: number;
  laneY: number;
  worldX: number;
  velocity: number;
  finishTimeSec: number | null;
  sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  jockey?: Phaser.GameObjects.Sprite;
  badge: Phaser.GameObjects.Text;
  dot: Phaser.GameObjects.Arc;
  bobPhase: number;
  npcTapTimerMs: number;
  npcBaseIntervalMs: number;
  npcSurgePhase: number;
}

interface MudParticle {
  rect: Phaser.GameObjects.Rectangle;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
}

const VIEW_W = 640;
const VIEW_H = 360;
const RACE_DISTANCE = 2400;
const START_SCREEN_X = 96;
const LANE_YS = [156, 220, 284] as const;

const PLAYER_BOOST = 90;
const MAX_VELOCITY = 440;

export class PacuKabauScene extends Phaser.Scene {
  private racers: Racer[] = [];
  private mudParticles: MudParticle[] = [];

  private phase: 'COUNTDOWN' | 'RACING' | 'FINISHED' = 'COUNTDOWN';
  private countdownTimerMs = 2700;
  private lastCountdownStep = 4;
  private elapsedSec = 0;
  private cameraX = 0;
  private lastBuffaloSfxAt = 0;
  private lastBotWhipAt = -10;

  private playerPlacement = 3;
  private stateCommitted = false;
  private resultWon = false;

  // Dynamic backdrop & UI
  private trackGraphics!: Phaser.GameObjects.Graphics;
  private backdropGraphics!: Phaser.GameObjects.Graphics;
  private timerText!: Phaser.GameObjects.Text;
  private rankText!: Phaser.GameObjects.Text;
  private speedFill!: Phaser.GameObjects.Rectangle;
  private countdownText!: Phaser.GameObjects.Text;
  private tapFlashText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'PacuKabauScene' });
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.resetState();
    audioEngine.unlock();
    audioEngine.startBgm('pacu');
    this.game.events.emit('ui:set-hud-visible', false);

    this.backdropGraphics = this.add.graphics().setDepth(0);
    this.trackGraphics = this.add.graphics().setDepth(2);

    this.createHud();
    this.createRacers();
    this.bindInputs();

    this.redrawScrollingWorld();
    this.updateRacerVisuals();
  }

  private resetState(): void {
    this.racers = [];
    this.mudParticles = [];
    this.phase = 'COUNTDOWN';
    this.countdownTimerMs = 2700;
    this.lastCountdownStep = 4;
    this.elapsedSec = 0;
    this.cameraX = 0;
    this.lastBuffaloSfxAt = 0;
    this.lastBotWhipAt = -10;
    this.playerPlacement = 3;
    this.stateCommitted = false;
    this.resultWon = false;
  }

  private createHud(): void {
    // Opaque full-viewport base so OutdoorScene never bleeds through HUD bars
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x1b120b, 1).setDepth(-1);

    // Top bar
    const topBar = this.add.graphics().setDepth(20);
    topBar.fillStyle(0x1b120b, 1);
    topBar.fillRect(0, 0, VIEW_W, 34);
    topBar.lineStyle(2, 0xd9a441, 1);
    topBar.lineBetween(0, 34, VIEW_W, 34);

    this.add
      .text(14, 9, 'PACU KABAU - LINTASAN SAWAH', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f5c84c',
      })
      .setDepth(21);

    this.rankText = this.add
      .text(390, 9, 'POSISI: -/3', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setDepth(21);

    this.timerText = this.add
      .text(520, 9, '0.00 dtk', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setDepth(21);

    // Bottom HUD bar with minimap & speed bar
    const botBar = this.add.graphics().setDepth(20);
    botBar.fillStyle(0x1b120b, 1);
    botBar.fillRect(0, 316, VIEW_W, 44);
    botBar.lineStyle(2, 0xd9a441, 1);
    botBar.lineBetween(0, 316, VIEW_W, 316);

    // Minimap track line (x: 24..324)
    this.add
      .text(24, 321, 'START', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#d8c7a0',
      })
      .setDepth(21);
    this.add
      .text(292, 321, 'FINISH', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffe066',
      })
      .setDepth(21);
    this.add.rectangle(174, 342, 300, 8, 0x4b3321).setStrokeStyle(1, 0xd9a441).setDepth(21);

    // Speed gauge
    this.add
      .text(350, 322, 'KECEPATAN', {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setDepth(21);
    this.add.rectangle(410, 342, 120, 10, 0x342116).setStrokeStyle(1, 0xd9a441).setDepth(21);
    this.speedFill = this.add.rectangle(351, 342, 0, 8, 0x7be382).setOrigin(0, 0.5).setDepth(22);

    this.add
      .text(558, 336, '[KLIK/SPACE] PACU!\n[Esc] Keluar', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#e6d5b2',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(21);

    // Center countdown overlay
    this.countdownText = this.add
      .text(VIEW_W / 2, 165, '3', {
        fontFamily: 'monospace',
        fontSize: '42px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#1b0f08',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(35);

    this.tapFlashText = this.add
      .text(VIEW_W / 2, 108, 'SPAM KLIK KIRI ATAU SPACE!', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fff3c4',
        stroke: '#1b0f08',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(30);
  }

  private createRacers(): void {
    const configs: Array<{
      id: 'player' | 'npc1' | 'npc2';
      name: string;
      charId: string;
      tex: string;
      lane: number;
      dotColor: number;
      badgeColor: string;
      npcInterval: number;
      surgePhase: number;
    }> = [
      {
        id: 'npc1',
        name: 'Rehan',
        charId: 'rehan',
        tex: 'kabau-npc1',
        lane: 0,
        dotColor: 0xe85d54,
        badgeColor: '#ffb3ae',
        npcInterval: 192,
        surgePhase: 0.4,
      },
      {
        id: 'player',
        name: 'Rizal',
        charId: 'rizal',
        tex: 'kabau-player',
        lane: 1,
        dotColor: 0xffe066,
        badgeColor: '#ffe066',
        npcInterval: 9999,
        surgePhase: 0,
      },
      {
        id: 'npc2',
        name: 'Farel',
        charId: 'farel',
        tex: 'kabau-npc2',
        lane: 2,
        dotColor: 0x58a6ff,
        badgeColor: '#9ecbff',
        npcInterval: 204,
        surgePhase: 2.1,
      },
    ];

    for (const cfg of configs) {
      const y = LANE_YS[cfg.lane];
      let sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
      if (this.textures.exists(cfg.tex)) {
        sprite = this.add.image(START_SCREEN_X, y, cfg.tex).setScale(1.18).setDepth(10 + cfg.lane);
      } else {
        sprite = this.add
          .rectangle(START_SCREEN_X, y, 54, 28, cfg.dotColor)
          .setStrokeStyle(2, 0x1a0f09)
          .setDepth(10 + cfg.lane);
      }

      const jockey = this.textures.exists(cfg.charId)
        ? this.add
            .sprite(START_SCREEN_X - 20, y + 7, cfg.charId, 18)
            .setOrigin(0.5, 1)
            .setScale(0.95)
            .setDepth(10 + cfg.lane + 0.2)
        : undefined;

      const badge = this.add
        .text(START_SCREEN_X, y - 36, cfg.name, {
          fontFamily: 'monospace',
          fontSize: '10px',
          fontStyle: 'bold',
          color: cfg.badgeColor,
          stroke: '#160d08',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(15);

      const dot = this.add
        .circle(24, 342, cfg.id === 'player' ? 5 : 4, cfg.dotColor)
        .setStrokeStyle(1, 0x160d08)
        .setDepth(cfg.id === 'player' ? 24 : 23);

      this.racers.push({
        id: cfg.id,
        name: cfg.name,
        charId: cfg.charId,
        lane: cfg.lane,
        laneY: y,
        worldX: 0,
        velocity: 0,
        finishTimeSec: null,
        sprite,
        jockey,
        badge,
        dot,
        bobPhase: cfg.lane * 1.4,
        npcTapTimerMs: 120 + cfg.lane * 40,
        npcBaseIntervalMs: cfg.npcInterval,
        npcSurgePhase: cfg.surgePhase,
      });
    }
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-SPACE', (ev: KeyboardEvent) => {
        if (this.phase === 'FINISHED') {
          this.returnToNagari();
          return;
        }
        if (ev.repeat) return;
        this.boostPlayer();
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
      if (pointer.leftButtonDown()) {
        if (this.phase === 'RACING') {
          this.boostPlayer();
        }
      }
    });
  }

  private boostPlayer(): void {
    if (this.phase !== 'RACING') return;
    audioEngine.unlock();

    const player = this.racers.find((r) => r.id === 'player');
    if (!player || player.finishTimeSec !== null) return;

    player.velocity = Math.min(MAX_VELOCITY, player.velocity + PLAYER_BOOST);
    this.spawnMudSplash(player.sprite.x - 22, player.laneY + 12, 5);

    // Whip crack on every player tap (mp3, pooled so spam overlaps cleanly).
    // Falls back to the synth buffalo grunt only if the mp3 cannot play.
    if (!audioEngine.playSfxFile('whip')) {
      const now = this.time.now;
      if (now - this.lastBuffaloSfxAt > 240) {
        audioEngine.sfxBuffalo();
        this.lastBuffaloSfxAt = now;
      }
    }

    // Visual gallop punch
    this.tweens.killTweensOf(player.sprite);
    player.sprite.setScale(1.28, 1.08);
    this.tweens.add({
      targets: player.sprite,
      scaleX: 1.18,
      scaleY: 1.18,
      duration: 95,
      ease: 'Quad.easeOut',
    });
  }

  private spawnMudSplash(x: number, y: number, count: number): void {
    const colors = [0x3d2817, 0x5c3e24, 0x735133, 0x876340];
    for (let i = 0; i < count; i++) {
      const size = Phaser.Math.Between(3, 5);
      const rect = this.add
        .rectangle(
          x + Phaser.Math.Between(-6, 6),
          y + Phaser.Math.Between(-4, 6),
          size,
          size,
          colors[i % colors.length]
        )
        .setDepth(14);
      this.mudParticles.push({
        rect,
        vx: -Phaser.Math.Between(45, 130),
        vy: -Phaser.Math.Between(55, 125),
        lifeMs: 0,
        maxLifeMs: Phaser.Math.Between(240, 420),
      });
    }
  }

  private redrawScrollingWorld(): void {
    const bg = this.backdropGraphics;
    bg.clear();

    // Sky
    bg.fillStyle(0x78b7d9, 1);
    bg.fillRect(0, 34, VIEW_W, 56);
    bg.fillStyle(0xa8d5eb, 1);
    bg.fillRect(0, 68, VIEW_W, 24);

    // Layered Parallax Bukit Barisan hills (varied peaks & rounded ridges)
    const farSpan = 420;
    const farOffset = -(this.cameraX * 0.1) % farSpan;
    bg.fillStyle(0x618d8a, 1);
    for (let x = farOffset - farSpan; x < VIEW_W + farSpan; x += farSpan) {
      bg.fillEllipse(x + 70, 96, 180, 66);
      bg.fillEllipse(x + 195, 96, 220, 88);
      bg.fillEllipse(x + 335, 96, 170, 58);
    }

    const nearSpan = 360;
    const hillOffset = -(this.cameraX * 0.22) % nearSpan;
    bg.fillStyle(0x457b4c, 1);
    for (let x = hillOffset - nearSpan; x < VIEW_W + nearSpan; x += nearSpan) {
      bg.fillEllipse(x + 65, 98, 170, 48);
      bg.fillEllipse(x + 210, 98, 210, 62);
      bg.fillEllipse(x + 320, 98, 140, 42);
      // Distant Rumah Gadang roof silhouette nestled on ridge
      const rgX = Math.round(x + 188);
      bg.fillStyle(0x2d4f34, 1);
      bg.fillTriangle(rgX, 82, rgX + 8, 66, rgX + 18, 82);
      bg.fillRect(rgX + 8, 76, 26, 10);
      bg.fillTriangle(rgX + 24, 82, rgX + 34, 66, rgX + 42, 82);
      bg.fillStyle(0x457b4c, 1);
    }

    // Lush sawah embankment + fluttering Minang Marawa flags
    bg.fillStyle(0x5da045, 1);
    bg.fillRect(0, 90, VIEW_W, 34);
    bg.fillStyle(0x4a8235, 1);
    bg.fillRect(0, 114, VIEW_W, 10);

    const flagOffset = -(this.cameraX * 0.65) % 96;
    for (let x = flagOffset - 96; x < VIEW_W + 96; x += 96) {
      // Flagpole
      bg.fillStyle(0x3a2415, 1);
      bg.fillRect(Math.round(x), 72, 2, 42);
      // Marawa tri-color pennant (black, gold, red)
      bg.fillStyle(0x1b1716, 1);
      bg.fillRect(Math.round(x) + 2, 74, 16, 4);
      bg.fillStyle(0xf5c84c, 1);
      bg.fillRect(Math.round(x) + 2, 78, 14, 4);
      bg.fillStyle(0xb82925, 1);
      bg.fillRect(Math.round(x) + 2, 82, 11, 4);
    }

    // Muddy Sawah Track (3 lanes)
    const tg = this.trackGraphics;
    tg.clear();

    const laneColors = [0x593d26, 0x64452b, 0x553a24];
    for (let i = 0; i < 3; i++) {
      tg.fillStyle(laneColors[i], 1);
      tg.fillRect(0, 124 + i * 64, VIEW_W, 64);
    }

    // Bamboo lane dividers
    tg.fillStyle(0x8c7040, 1);
    tg.fillRect(0, 122, VIEW_W, 4);
    tg.fillRect(0, 187, VIEW_W, 3);
    tg.fillRect(0, 251, VIEW_W, 3);
    tg.fillRect(0, 314, VIEW_W, 3);

    // Scrolling organic mud streaks, hoof ruts & varied water sheen
    const mudSpan = 240;
    const mudScroll = -(this.cameraX % mudSpan);
    for (let x = mudScroll - mudSpan; x < VIEW_W + mudSpan; x += mudSpan) {
      // Darker mud ruts & puddles at varied positions per lane
      tg.fillStyle(0x452d1a, 0.72);
      tg.fillRect(Math.round(x + 14), 146, 46, 5);
      tg.fillRect(Math.round(x + 128), 166, 38, 6);
      tg.fillEllipse(Math.round(x + 196), 152, 26, 7);

      tg.fillRect(Math.round(x + 48), 210, 58, 5);
      tg.fillEllipse(Math.round(x + 154), 232, 34, 8);
      tg.fillRect(Math.round(x + 206), 216, 28, 4);

      tg.fillEllipse(Math.round(x + 30), 292, 30, 8);
      tg.fillRect(Math.round(x + 96), 274, 52, 5);
      tg.fillRect(Math.round(x + 178), 294, 42, 6);

      // Subtle lighter wet mud highlights
      tg.fillStyle(0x78563a, 0.45);
      tg.fillRect(Math.round(x + 68), 156, 22, 2);
      tg.fillRect(Math.round(x + 16), 226, 26, 2);
      tg.fillRect(Math.round(x + 144), 282, 24, 2);
    }

    // Distance stakes every 400px
    for (let dist = 400; dist < RACE_DISTANCE; dist += 400) {
      const sx = Math.round(START_SCREEN_X + (dist - this.cameraX));
      if (sx < -20 || sx > VIEW_W + 20) continue;
      tg.fillStyle(0xf5c84c, 0.45);
      tg.fillRect(sx, 126, 2, 188);
    }

    // Start line
    const startX = Math.round(START_SCREEN_X - this.cameraX);
    if (startX > -20 && startX < VIEW_W + 20) {
      tg.fillStyle(0xf7ecd2, 0.85);
      tg.fillRect(startX, 124, 4, 192);
    }

    // Finish line checkered banner
    const finishX = Math.round(START_SCREEN_X + (RACE_DISTANCE - this.cameraX));
    if (finishX > -30 && finishX < VIEW_W + 30) {
      for (let row = 0; row < 24; row++) {
        tg.fillStyle(row % 2 === 0 ? 0xffffff : 0x1a1412, 1);
        tg.fillRect(finishX, 124 + row * 8, 8, 8);
        tg.fillStyle(row % 2 === 1 ? 0xffffff : 0x1a1412, 1);
        tg.fillRect(finishX + 8, 124 + row * 8, 8, 8);
      }
      // Festive arch posts
      tg.fillStyle(0xb82925, 1);
      tg.fillRect(finishX - 2, 100, 20, 24);
      tg.fillStyle(0xf5c84c, 1);
      tg.fillRect(finishX, 104, 16, 6);
    }
  }

  private updateRacerVisuals(): void {
    const player = this.racers.find((r) => r.id === 'player');
    if (player) {
      this.cameraX = Phaser.Math.Clamp(player.worldX - 80, 0, RACE_DISTANCE - 430);
    }

    for (const r of this.racers) {
      const screenX = Math.round(START_SCREEN_X + (r.worldX - this.cameraX));
      const bobY = r.velocity > 15 ? Math.sin(r.bobPhase) * 3 : 0;
      r.sprite.setPosition(screenX, Math.round(r.laneY + bobY));
      if (r.jockey) {
        r.jockey.setPosition(screenX - 20, Math.round(r.laneY + 7 + bobY));
        r.jockey.setAngle(r.velocity > 40 ? 6 : 0);
      }
      r.badge.setPosition(screenX, Math.round(r.laneY - 36 + bobY));

      const pct = Phaser.Math.Clamp(r.worldX / RACE_DISTANCE, 0, 1);
      r.dot.setPosition(Math.round(24 + pct * 300), 342);
    }

    // Rank calculation (avoid misleading 2/3 while tied at start during countdown)
    if (this.phase === 'COUNTDOWN') {
      this.rankText.setText('POSISI: -/3');
      this.rankText.setColor('#ffe066');
    } else {
      const sorted = [...this.racers].sort((a, b) => {
        if (a.finishTimeSec !== null && b.finishTimeSec !== null) {
          return a.finishTimeSec - b.finishTimeSec;
        }
        if (a.finishTimeSec !== null) return -1;
        if (b.finishTimeSec !== null) return 1;
        if (b.worldX !== a.worldX) return b.worldX - a.worldX;
        return a.id === 'player' ? -1 : b.id === 'player' ? 1 : 0;
      });
      const rank = sorted.findIndex((r) => r.id === 'player') + 1;
      this.rankText.setText(`POSISI: ${rank}/3`);
      this.rankText.setColor(rank === 1 ? '#7be382' : rank === 2 ? '#ffe066' : '#ff8c66');
    }

    if (player) {
      const speedPct = Phaser.Math.Clamp(player.velocity / MAX_VELOCITY, 0, 1);
      this.speedFill.setSize(Math.round(118 * speedPct), 8);
      this.speedFill.setFillStyle(speedPct > 0.65 ? 0xffe066 : speedPct > 0.3 ? 0x7be382 : 0xe07a5f);
    }
  }

  update(_time: number, delta: number): void {
    const dtMs = Math.min(delta, 50);
    const dtSec = dtMs / 1000;

    this.updateMudParticles(dtMs, dtSec);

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
          scaleX: 1.3,
          scaleY: 1.3,
          duration: 500,
        });
      }
      return;
    }

    if (this.phase !== 'RACING') return;

    this.elapsedSec += dtSec;
    this.timerText.setText(`${this.elapsedSec.toFixed(2)} dtk`);

    if (this.elapsedSec > 2.2) {
      this.tapFlashText.setVisible(false);
    }

    const dragFactor = Math.pow(0.96, dtMs / 16.6667);

    for (const r of this.racers) {
      if (r.id !== 'player' && r.finishTimeSec === null) {
        // Competitive NPC simulated spam taps with natural rhythm & slight surge
        r.npcTapTimerMs -= dtMs;
        if (r.npcTapTimerMs <= 0) {
          const surge = Math.sin(this.elapsedSec * 1.6 + r.npcSurgePhase) * 26;
          r.npcTapTimerMs = Math.max(135, r.npcBaseIntervalMs + surge + Phaser.Math.Between(-18, 22));
          r.velocity = Math.min(MAX_VELOCITY * 0.85, r.velocity + 74);
          if (r.sprite.x > -20 && r.sprite.x < VIEW_W + 20) {
            this.spawnMudSplash(r.sprite.x - 20, r.laneY + 12, 2);
            // Bot whip crack — quieter and rate-limited so two bots don't flood the mix
            if (this.elapsedSec >= this.lastBotWhipAt + 0.35) {
              this.lastBotWhipAt = this.elapsedSec;
              audioEngine.playSfxFile('whip', 0.35);
            }
          }
        }
      }

      // Frame-rate independent mud drag
      r.velocity *= dragFactor;
      if (r.velocity < 0.5) r.velocity = 0;

      r.worldX += r.velocity * dtSec;
      r.bobPhase += (r.velocity * 0.045) * dtSec * 3.5;

      if (r.finishTimeSec === null && r.worldX >= RACE_DISTANCE) {
        r.finishTimeSec = this.elapsedSec;
        if (r.id === 'player') {
          this.handlePlayerFinish();
        }
      }
    }

    this.redrawScrollingWorld();
    this.updateRacerVisuals();
  }

  private updateMudParticles(dtMs: number, dtSec: number): void {
    for (let i = this.mudParticles.length - 1; i >= 0; i--) {
      const p = this.mudParticles[i];
      p.lifeMs += dtMs;
      if (p.lifeMs >= p.maxLifeMs) {
        p.rect.destroy();
        this.mudParticles.splice(i, 1);
        continue;
      }
      p.vy += 320 * dtSec;
      p.rect.x += p.vx * dtSec;
      p.rect.y += p.vy * dtSec;
      p.rect.setAlpha(1 - p.lifeMs / p.maxLifeMs);
    }
  }

  private handlePlayerFinish(): void {
    this.phase = 'FINISHED';
    const finishedBefore = this.racers.filter(
      (r) => r.id !== 'player' && r.finishTimeSec !== null
    ).length;
    this.playerPlacement = finishedBefore + 1;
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
        .rectangle(VIEW_W / 2, VIEW_H / 2, 376, 224, 0x22140d, 0.98)
        .setStrokeStyle(3, won ? 0xf5c84c : 0xe05a4f)
    );

    const headline = won
      ? 'JUARA 1 PACU KABAU!'
      : `FINISH POSISI KE-${this.playerPlacement}`;
    container.add(
      this.add
        .text(VIEW_W / 2, 96, headline, {
          fontFamily: 'monospace',
          fontSize: '19px',
          fontStyle: 'bold',
          color: won ? '#ffe066' : '#ff9966',
        })
        .setOrigin(0.5)
    );

    const lines = [
      `Posisi Akhir : #${this.playerPlacement} dari 3`,
      `Catatan Waktu: ${timeSec.toFixed(2)} detik`,
      won
        ? 'Hadiah       : +Rp 2.000 & Rekor Waktu!'
        : 'Tips         : Spam Klik Kiri / Space lebih cepat!',
    ];
    container.add(
      this.add
        .text(VIEW_W / 2, 174, lines.join('\n'), {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#f7ecd2',
          align: 'center',
          lineSpacing: 8,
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
      ? `Juara 1 Pacu Kabau (${cleanSec} dtk)! +Rp 2.000.`
      : `Pacu Kabau selesai di posisi #${this.playerPlacement} (${cleanSec} dtk).`;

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
