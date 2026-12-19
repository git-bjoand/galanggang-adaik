import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';
import { getActivityDurationMinutes, getEffectiveClockCap } from '../data/timeRules';

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
}

interface WindStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface Spark {
  rect: Phaser.GameObjects.Rectangle;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
}

type GustPhase = 'CALM' | 'WARNING' | 'ACTIVE';

const VIEW_W = 640;
const VIEW_H = 360;

const PLAYER_ANCHOR = { x: 112, y: 344 };
const ENEMY_ANCHOR = { x: 528, y: 344 };

export class LandikScene extends Phaser.Scene {
  private tension = 0; // 0..100 (lose at 100)
  private enemyHp = 100; // 100..0 (win at 0)
  private elapsedSec = 0;

  private spaceDown = false;
  private pointerDown = false;

  private gustPhase: GustPhase = 'CALM';
  private gustTimerSec = 3.2;

  private phase: 'PLAYING' | 'SNAPPING' | 'FINISHED' = 'PLAYING';
  private snapTimerMs = 0;
  private resultWon = false;
  private stateCommitted = false;

  private clouds: Cloud[] = [];
  private windStreaks: WindStreak[] = [];
  private sparks: Spark[] = [];
  private sparkCooldownMs = 0;

  // Visual objects
  private dynamicGraphics!: Phaser.GameObjects.Graphics;
  private playerKite!: Phaser.GameObjects.Image | Phaser.GameObjects.Polygon;
  private enemyKite!: Phaser.GameObjects.Image | Phaser.GameObjects.Polygon;
  private playerKitePos = { x: 248, y: 150 };
  private enemyKitePos = { x: 392, y: 138 };

  private tensionFill!: Phaser.GameObjects.Rectangle;
  private tensionPctText!: Phaser.GameObjects.Text;
  private enemyHpFill!: Phaser.GameObjects.Rectangle;
  private enemyHpPctText!: Phaser.GameObjects.Text;
  private modeBadge!: Phaser.GameObjects.Text;
  private gustBanner!: Phaser.GameObjects.Container;
  private gustBannerText!: Phaser.GameObjects.Text;
  private gustBannerBg!: Phaser.GameObjects.Rectangle;
  private dangerText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'LandikScene' });
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.resetState();
    audioEngine.unlock();
    audioEngine.startBgm('angin');
    this.game.events.emit('ui:set-hud-visible', false);

    this.drawSunsetBackdrop();
    this.dynamicGraphics = this.add.graphics().setDepth(8);
    this.createKites();
    this.createHud();
    this.initAtmosphere();
    this.bindInputs();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audioEngine.setBgmRate(1);
    });
  }

  private resetState(): void {
    this.tension = 0;
    this.enemyHp = 100;
    this.elapsedSec = 0;
    this.spaceDown = false;
    this.pointerDown = false;
    this.gustPhase = 'CALM';
    this.gustTimerSec = 3.2;
    this.phase = 'PLAYING';
    this.snapTimerMs = 0;
    this.resultWon = false;
    this.stateCommitted = false;
    this.clouds = [];
    this.windStreaks = [];
    this.sparks = [];
    this.sparkCooldownMs = 0;
    this.playerKitePos = { x: 248, y: 150 };
    this.enemyKitePos = { x: 392, y: 138 };
  }

  private drawSunsetBackdrop(): void {
    const g = this.add.graphics().setDepth(0);

    // Golden-hour layered pixel sky bands
    const bands = [
      { y: 0, h: 52, color: 0x2c1d42 },
      { y: 52, h: 52, color: 0x5d2a49 },
      { y: 104, h: 52, color: 0x9e3b3f },
      { y: 156, h: 52, color: 0xd46234 },
      { y: 208, h: 52, color: 0xee963b },
      { y: 260, h: 100, color: 0xf7c55f },
    ];
    for (const b of bands) {
      g.fillStyle(b.color, 1);
      g.fillRect(0, b.y, VIEW_W, b.h);
    }

    // Setting sun disk + soft halo
    g.fillStyle(0xffe999, 0.22);
    g.fillCircle(320, 266, 74);
    g.fillStyle(0xffe999, 0.35);
    g.fillCircle(320, 266, 52);
    g.fillStyle(0xfff4c2, 1);
    g.fillCircle(320, 266, 34);

    // Distant Bukit Barisan mountain ridge
    g.fillStyle(0x522536, 0.9);
    g.fillTriangle(-20, 300, 110, 224, 240, 300);
    g.fillTriangle(160, 300, 310, 236, 460, 300);
    g.fillTriangle(380, 300, 540, 218, 670, 300);

    // Silhouette horizon hills + Minang Rumah Gadang Bagonjong
    g.fillStyle(0x1f1116, 1);
    g.fillRect(0, 294, VIEW_W, 66);

    // Left Rumah Gadang silhouette
    g.fillTriangle(168, 294, 184, 244, 216, 294);
    g.fillTriangle(206, 294, 234, 254, 260, 294);
    g.fillRect(184, 276, 118, 22);
    g.fillTriangle(260, 294, 286, 254, 312, 294);
    g.fillTriangle(298, 294, 326, 244, 344, 294);
    // Warm glowing windows in Rumah Gadang silhouette
    g.fillStyle(0xf5c84c, 0.85);
    g.fillRect(216, 286, 8, 8);
    g.fillRect(246, 286, 8, 8);
    g.fillRect(276, 286, 8, 8);

    // Right palm tree & Surau roof silhouette
    g.fillStyle(0x1f1116, 1);
    g.fillTriangle(430, 294, 462, 262, 494, 294);
    g.fillTriangle(442, 270, 462, 248, 482, 270);
    g.fillRect(438, 284, 48, 16);

    // Coconut palms left & right edges with gracefully curved trunks and arching fronds
    const drawPalm = (baseX: number, baseY: number, lean: number) => {
      // Segmented curved trunk
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const tx = Math.round(baseX + lean * t * t * 14);
        const ty = Math.round(baseY - i * 8);
        const w = Math.max(3, 6 - Math.floor(i / 3));
        g.fillStyle(0x1f1116, 1);
        g.fillRect(tx - Math.floor(w / 2), ty - 8, w, 9);
      }
      const topX = Math.round(baseX + lean * 14);
      const topY = baseY - 60;
      // Crown cluster
      g.fillCircle(topX, topY + 2, 4);
      // 6 arching palm fronds with pixel leaflet droplets
      const fronds: Array<{ dx: number; dy: number; droop: number }> = [
        { dx: -28, dy: -6, droop: 14 },
        { dx: -22, dy: -18, droop: 10 },
        { dx: -10, dy: -22, droop: 6 },
        { dx: 12, dy: -22, droop: 6 },
        { dx: 24, dy: -16, droop: 11 },
        { dx: 30, dy: -4, droop: 15 },
      ];
      g.lineStyle(2, 0x1f1116, 1);
      for (const f of fronds) {
        const cx = topX + f.dx * 0.55;
        const cy = topY + f.dy - 6;
        const ex = topX + f.dx;
        const ey = topY + f.dy + f.droop;
        g.beginPath();
        const steps = 8;
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const inv = 1 - u;
          const px = inv * inv * topX + 2 * inv * u * cx + u * u * ex;
          const py = inv * inv * topY + 2 * inv * u * cy + u * u * ey;
          if (s === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
          // Tiny hanging leaflets along outer half of each frond
          if (s >= 2 && s <= 7) {
            g.fillStyle(0x1f1116, 1);
            g.fillRect(Math.round(px), Math.round(py), 2, 4 + (s % 2));
          }
        }
        g.strokePath();
      }
    };

    drawPalm(48, 298, 1);
    drawPalm(588, 298, -1);

    // Two kite flyer silhouettes at anchors
    g.fillStyle(0x12090d, 1);
    g.fillCircle(PLAYER_ANCHOR.x - 4, PLAYER_ANCHOR.y - 16, 5);
    g.fillRect(PLAYER_ANCHOR.x - 9, PLAYER_ANCHOR.y - 11, 10, 14);
    g.fillCircle(ENEMY_ANCHOR.x + 4, ENEMY_ANCHOR.y - 16, 5);
    g.fillRect(ENEMY_ANCHOR.x - 1, ENEMY_ANCHOR.y - 11, 10, 14);
  }

  private createKites(): void {
    if (this.textures.exists('kite-player')) {
      this.playerKite = this.add
        .image(this.playerKitePos.x, this.playerKitePos.y, 'kite-player')
        .setScale(1.45)
        .setDepth(12);
    } else {
      this.playerKite = this.add
        .polygon(this.playerKitePos.x, this.playerKitePos.y, [0, -18, 16, 0, 0, 20, -16, 0], 0xf5c84c)
        .setStrokeStyle(2, 0xb82925)
        .setDepth(12);
    }

    if (this.textures.exists('kite-enemy')) {
      this.enemyKite = this.add
        .image(this.enemyKitePos.x, this.enemyKitePos.y, 'kite-enemy')
        .setScale(1.45)
        .setDepth(12);
    } else {
      this.enemyKite = this.add
        .polygon(this.enemyKitePos.x, this.enemyKitePos.y, [0, -18, 16, 0, 0, 20, -16, 0], 0x4ea8de)
        .setStrokeStyle(2, 0x1b263b)
        .setDepth(12);
    }
  }

  private createHud(): void {
    // Top-left panel: Player Tension Bar
    const g = this.add.graphics().setDepth(20);
    g.fillStyle(0x1b100b, 0.88);
    g.fillRect(12, 10, 212, 46);
    g.lineStyle(2, 0xd9a441, 1);
    g.strokeRect(12, 10, 212, 46);

    // Top-right panel: Opponent String HP
    g.fillStyle(0x1b100b, 0.88);
    g.fillRect(416, 10, 212, 46);
    g.lineStyle(2, 0xd9a441, 1);
    g.strokeRect(416, 10, 212, 46);

    this.add
      .text(22, 16, 'TEGANGAN BENANGMU', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#f5c84c',
      })
      .setDepth(21);

    this.tensionPctText = this.add
      .text(214, 16, '0%', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#7be382',
      })
      .setOrigin(1, 0)
      .setDepth(21);

    this.add.rectangle(118, 40, 190, 12, 0x342116).setStrokeStyle(1, 0xd9a441).setDepth(21);
    this.tensionFill = this.add.rectangle(24, 40, 0, 10, 0x7be382).setOrigin(0, 0.5).setDepth(22);

    this.dangerText = this.add
      .text(118, 64, 'AWAS! HAMPIR PUTUS!', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#ff5c5c',
        stroke: '#160a07',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(24)
      .setVisible(false);

    this.add
      .text(426, 16, 'BENANG LAWAN', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#9ecbff',
      })
      .setDepth(21);

    this.enemyHpPctText = this.add
      .text(618, 16, '100%', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setOrigin(1, 0)
      .setDepth(21);

    this.add.rectangle(522, 40, 190, 12, 0x342116).setStrokeStyle(1, 0xd9a441).setDepth(21);
    this.enemyHpFill = this.add.rectangle(428, 40, 188, 10, 0x58a6ff).setOrigin(0, 0.5).setDepth(22);

    // Center title
    this.add
      .text(VIEW_W / 2, 22, 'MALANDIK', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fff1c1',
        stroke: '#1b0f08',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(21);

    // Wind gust warning banner
    this.gustBanner = this.add.container(VIEW_W / 2, 74).setDepth(26).setVisible(false);
    this.gustBannerBg = this.add
      .rectangle(0, 0, 276, 26, 0x8e1f1c, 0.92)
      .setStrokeStyle(2, 0xffe066);
    this.gustBannerText = this.add
      .text(0, 0, 'ANGIN KENCANG! (TEGANGAN 2x)', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);
    this.gustBanner.add([this.gustBannerBg, this.gustBannerText]);

    // Bottom mode & hint bar
    this.modeBadge = this.add
      .text(VIEW_W / 2, 326, 'ULUR (MENDINGINKAN)', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#7be382',
        stroke: '#160b07',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(24);

    this.add
      .text(VIEW_W / 2, 346, '[TAHAN KLIK KIRI / SPACE] TARIK  •  [LEPAS] ULUR  •  [Esc] Keluar', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#f7ecd2',
        stroke: '#120a07',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(24);
  }

  private initAtmosphere(): void {
    this.clouds = [
      { x: 60, y: 74, w: 68, h: 16, speed: 12 },
      { x: 240, y: 102, w: 84, h: 18, speed: 9 },
      { x: 450, y: 66, w: 72, h: 16, speed: 14 },
      { x: 560, y: 124, w: 58, h: 14, speed: 11 },
    ];
    for (let i = 0; i < 18; i++) {
      this.windStreaks.push({
        x: Phaser.Math.Between(0, VIEW_W),
        y: Phaser.Math.Between(48, 280),
        len: Phaser.Math.Between(24, 58),
        speed: Phaser.Math.Between(240, 420),
        alpha: Phaser.Math.FloatBetween(0.3, 0.8),
      });
    }
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-SPACE', () => {
        if (this.phase === 'FINISHED') {
          this.returnToNagari();
          return;
        }
        audioEngine.unlock();
        this.spaceDown = true;
      });
      kb.on('keyup-SPACE', () => {
        this.spaceDown = false;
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
      if (pointer.leftButtonDown() && this.phase === 'PLAYING') {
        audioEngine.unlock();
        this.pointerDown = true;
      }
    });
    this.input.on('pointerup', () => {
      this.pointerDown = false;
    });
    this.input.on('pointerupoutside', () => {
      this.pointerDown = false;
    });
  }

  private isPulling(): boolean {
    return this.phase === 'PLAYING' && (this.spaceDown || this.pointerDown);
  }

  private spawnClashSpark(x: number, y: number): void {
    for (let i = 0; i < 3; i++) {
      const rect = this.add
        .rectangle(x, y, 3, 3, i % 2 === 0 ? 0xfff4c2 : 0xff9f43)
        .setDepth(16);
      this.sparks.push({
        rect,
        vx: Phaser.Math.Between(-90, 90),
        vy: Phaser.Math.Between(-90, 50),
        lifeMs: 0,
        maxLifeMs: Phaser.Math.Between(160, 280),
      });
    }
  }

  update(_time: number, delta: number): void {
    const dtMs = Math.min(delta, 50);
    const dtSec = dtMs / 1000;
    this.elapsedSec += dtSec;

    this.updateSparks(dtMs, dtSec);
    this.updateCloudsAndWind(dtSec);

    if (this.phase === 'SNAPPING') {
      this.snapTimerMs -= dtMs;
      if (this.resultWon) {
        this.enemyKitePos.x += 120 * dtSec;
        this.enemyKitePos.y -= 95 * dtSec;
        this.enemyKite.angle += 240 * dtSec;
      } else {
        this.playerKitePos.x -= 120 * dtSec;
        this.playerKitePos.y -= 90 * dtSec;
        this.playerKite.angle -= 240 * dtSec;
      }
      this.playerKite.setPosition(Math.round(this.playerKitePos.x), Math.round(this.playerKitePos.y));
      this.enemyKite.setPosition(Math.round(this.enemyKitePos.x), Math.round(this.enemyKitePos.y));
      this.redrawDynamicLayer(false);

      if (this.snapTimerMs <= 0) {
        this.phase = 'FINISHED';
        this.showResultOverlay(this.resultWon);
      }
      return;
    }

    if (this.phase !== 'PLAYING') return;

    // Wind gust state machine
    this.gustTimerSec -= dtSec;
    if (this.gustTimerSec <= 0) {
      if (this.gustPhase === 'CALM') {
        this.gustPhase = 'WARNING';
        this.gustTimerSec = 1.15;
        this.gustBanner.setVisible(true);
        this.gustBannerBg.setFillStyle(0x7d4c14, 0.92);
        this.gustBannerText.setText('AWAS! ANGIN KENCANG DATANG...').setColor('#fff1c1');
      } else if (this.gustPhase === 'WARNING') {
        this.gustPhase = 'ACTIVE';
        this.gustTimerSec = Phaser.Math.FloatBetween(2.4, 3.6);
        audioEngine.sfxWind();
        this.gustBanner.setVisible(true);
        this.gustBannerBg.setFillStyle(0x9e1c1c, 0.95);
        this.gustBannerText.setText('ANGIN KENCANG! (TEGANGAN 2x)').setColor('#ffe066');
      } else {
        this.gustPhase = 'CALM';
        this.gustTimerSec = Phaser.Math.FloatBetween(3.4, 5.2);
        this.gustBanner.setVisible(false);
      }
    }

    if (this.gustPhase === 'ACTIVE') {
      this.gustBanner.setScale(1 + Math.sin(this.elapsedSec * 14) * 0.03);
    } else {
      this.gustBanner.setScale(1);
    }
    // Wind BGM swells slightly during a gust so the audio matches the hazard.
    audioEngine.setBgmRate(this.gustPhase === 'ACTIVE' ? 1.16 : 1);

    const pulling = this.isPulling();
    const gustMult = this.gustPhase === 'ACTIVE' ? 2.0 : 1.0;

    if (pulling) {
      // TARIK: rapidly damages opponent string HP, raises player tension (2x during gust)
      this.enemyHp = Math.max(0, this.enemyHp - 22 * dtSec);
      this.tension = Math.min(100, this.tension + 26 * gustMult * dtSec);

      this.modeBadge.setText(
        this.gustPhase === 'ACTIVE' ? 'TARIK! (BAHAYA ANGIN 2x!)' : 'TARIK! (GESEK BENANG LAWAN)'
      );
      this.modeBadge.setColor(this.gustPhase === 'ACTIVE' ? '#ff6b6b' : '#ffe066');
    } else {
      // ULUR: cools player tension, opponent recovers very slightly
      this.tension = Math.max(0, this.tension - 34 * dtSec);
      this.enemyHp = Math.min(100, this.enemyHp + 3.5 * dtSec);

      this.modeBadge.setText('ULUR (MENDINGINKAN BENANG)');
      this.modeBadge.setColor('#7be382');
    }

    // Dynamic kite movement
    const gustPushX = this.gustPhase === 'ACTIVE' ? -24 : 0;
    const pullCloseness = pulling ? 34 : 0;
    const targetPlayerX = 248 + pullCloseness + Math.sin(this.elapsedSec * 2.5) * 14 + gustPushX * 0.5;
    const targetPlayerY = 148 - (pulling ? 12 : 0) + Math.cos(this.elapsedSec * 3.1) * 10;
    const targetEnemyX = 392 - pullCloseness + Math.cos(this.elapsedSec * 2.2) * 15 + gustPushX;
    const targetEnemyY = 138 + Math.sin(this.elapsedSec * 2.9) * 11;

    this.playerKitePos.x = Phaser.Math.Linear(this.playerKitePos.x, targetPlayerX, 8 * dtSec);
    this.playerKitePos.y = Phaser.Math.Linear(this.playerKitePos.y, targetPlayerY, 8 * dtSec);
    this.enemyKitePos.x = Phaser.Math.Linear(this.enemyKitePos.x, targetEnemyX, 8 * dtSec);
    this.enemyKitePos.y = Phaser.Math.Linear(this.enemyKitePos.y, targetEnemyY, 8 * dtSec);

    const shake = this.tension > 72 ? (Math.random() - 0.5) * 4 : 0;
    this.playerKite.setPosition(
      Math.round(this.playerKitePos.x + shake),
      Math.round(this.playerKitePos.y + shake)
    );
    this.enemyKite.setPosition(Math.round(this.enemyKitePos.x), Math.round(this.enemyKitePos.y));

    this.playerKite.setAngle(
      (pulling ? 14 : -8) + Math.sin(this.elapsedSec * 4) * 6 + (this.gustPhase === 'ACTIVE' ? -10 : 0)
    );
    this.enemyKite.setAngle(
      (pulling ? -14 : 6) + Math.cos(this.elapsedSec * 3.6) * 6 + (this.gustPhase === 'ACTIVE' ? -12 : 0)
    );

    // Friction sparks where strings cross while pulling
    if (pulling) {
      this.sparkCooldownMs -= dtMs;
      if (this.sparkCooldownMs <= 0) {
        this.sparkCooldownMs = 85;
        const clashX = (this.playerKitePos.x + this.enemyKitePos.x) * 0.5;
        const clashY = (this.playerKitePos.y + this.enemyKitePos.y) * 0.5 + 34;
        this.spawnClashSpark(clashX, clashY);
      }
    }

    this.updateMeters();
    this.redrawDynamicLayer(pulling);

    // Win / Lose checks
    if (this.enemyHp <= 0) {
      this.triggerSnapOutcome(true);
    } else if (this.tension >= 100) {
      this.triggerSnapOutcome(false);
    }
  }

  private updateCloudsAndWind(dtSec: number): void {
    const speedBoost = this.gustPhase === 'ACTIVE' ? 3.8 : 1.0;
    for (const c of this.clouds) {
      c.x -= c.speed * speedBoost * dtSec;
      if (c.x + c.w < -10) {
        c.x = VIEW_W + 20;
      }
    }
    if (this.gustPhase === 'ACTIVE') {
      for (const w of this.windStreaks) {
        w.x -= w.speed * dtSec;
        w.y += w.speed * 0.14 * dtSec;
        if (w.x + w.len < 0 || w.y > 290) {
          w.x = VIEW_W + Phaser.Math.Between(10, 90);
          w.y = Phaser.Math.Between(44, 240);
        }
      }
    }
  }

  private updateSparks(dtMs: number, dtSec: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.lifeMs += dtMs;
      if (s.lifeMs >= s.maxLifeMs) {
        s.rect.destroy();
        this.sparks.splice(i, 1);
        continue;
      }
      s.rect.x += s.vx * dtSec;
      s.rect.y += s.vy * dtSec;
      s.rect.setAlpha(1 - s.lifeMs / s.maxLifeMs);
    }
  }

  private updateMeters(): void {
    const tPct = Math.round(this.tension);
    const ePct = Math.round(this.enemyHp);

    this.tensionFill.setSize(Math.round(188 * (this.tension / 100)), 10);
    const tColor = this.tension >= 75 ? 0xff4d4d : this.tension >= 45 ? 0xf5c84c : 0x7be382;
    this.tensionFill.setFillStyle(tColor);
    this.tensionPctText.setText(`${tPct}%`);
    this.tensionPctText.setColor(
      this.tension >= 75 ? '#ff5c5c' : this.tension >= 45 ? '#ffe066' : '#7be382'
    );
    this.dangerText.setVisible(this.tension >= 75 && Math.floor(this.elapsedSec * 8) % 2 === 0);

    this.enemyHpFill.setSize(Math.round(188 * (this.enemyHp / 100)), 10);
    this.enemyHpFill.setFillStyle(this.enemyHp <= 30 ? 0xff8c66 : 0x58a6ff);
    this.enemyHpPctText.setText(`${ePct}%`);
  }

  private redrawDynamicLayer(pulling: boolean): void {
    const g = this.dynamicGraphics;
    g.clear();

    // Soft sunset clouds
    for (const c of this.clouds) {
      g.fillStyle(0xf7b267, 0.35);
      g.fillRoundedRect(Math.round(c.x), Math.round(c.y), c.w, c.h, 6);
      g.fillStyle(0xffd68a, 0.35);
      g.fillRoundedRect(Math.round(c.x + 10), Math.round(c.y - 5), c.w * 0.65, c.h * 0.7, 5);
    }

    // Wind streaks during gust
    if (this.gustPhase === 'ACTIVE') {
      for (const w of this.windStreaks) {
        g.lineStyle(2, 0xfff4c2, w.alpha);
        g.lineBetween(w.x, w.y, w.x + w.len, w.y - w.len * 0.14);
      }
    }

    // Helper to draw curved quadratic bezier kite string
    const drawCurvedString = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      slack: number,
      color: number,
      width: number,
      vibrate: number
    ) => {
      const cx = (x0 + x1) * 0.5 + (Math.random() - 0.5) * vibrate;
      const cy = (y0 + y1) * 0.5 + slack + (Math.random() - 0.5) * vibrate;
      g.lineStyle(width, color, 0.95);
      g.beginPath();
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const px = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
        const py = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    };

    // Draw player string attached cleanly to kite center behind sprite (unless snapped on lose)
    if (!(this.phase !== 'PLAYING' && !this.resultWon)) {
      const playerSlack = pulling ? Math.max(4, 24 - this.tension * 0.22) : 52;
      const playerStringColor =
        this.tension >= 75 ? 0xff4d4d : this.tension >= 45 ? 0xffe066 : 0xfff5db;
      const vib = pulling ? 1 + (this.tension / 100) * 4.5 : 0;
      drawCurvedString(
        PLAYER_ANCHOR.x,
        PLAYER_ANCHOR.y,
        this.playerKitePos.x,
        this.playerKitePos.y,
        playerSlack,
        playerStringColor,
        pulling ? 2 : 1.5,
        vib
      );
    }

    // Draw opponent string attached cleanly to kite center behind sprite (unless snapped on win)
    if (!(this.phase !== 'PLAYING' && this.resultWon)) {
      const enemySlack = pulling ? 16 : 40;
      const enemyStringColor = this.enemyHp <= 30 ? 0xff9f43 : 0xd8ecff;
      drawCurvedString(
        ENEMY_ANCHOR.x,
        ENEMY_ANCHOR.y,
        this.enemyKitePos.x,
        this.enemyKitePos.y,
        enemySlack,
        enemyStringColor,
        1.5,
        pulling ? 2.5 : 0
      );
    }

    // Fluttering kite tails attached cleanly to each kite's rotated bottom tip
    const drawTail = (
      kx: number,
      ky: number,
      angleDeg: number,
      color: number,
      bowColor: number,
      phaseShift: number
    ) => {
      const rad = Phaser.Math.DegToRad(angleDeg);
      const tipDist = 17;
      const startX = kx - Math.sin(rad) * tipDist;
      const startY = ky + Math.cos(rad) * tipDist;
      g.lineStyle(2, color, 0.95);
      g.beginPath();
      g.moveTo(startX, startY);
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 1; i <= 5; i++) {
        const tx = startX + Math.sin(this.elapsedSec * 7 + i * 0.9 + phaseShift) * (3 + i * 1.6);
        const ty = startY + i * 7.5;
        g.lineTo(tx, ty);
        pts.push({ x: tx, y: ty });
      }
      g.strokePath();
      // Small pixel ribbon bows along tail
      g.fillStyle(bowColor, 0.95);
      for (let i = 1; i < pts.length; i += 2) {
        g.fillRect(Math.round(pts[i].x) - 3, Math.round(pts[i].y) - 1, 6, 2);
      }
    };
    drawTail(
      this.playerKitePos.x,
      this.playerKitePos.y,
      this.playerKite.angle,
      0xb82925,
      0xf5c84c,
      0
    );
    drawTail(
      this.enemyKitePos.x,
      this.enemyKitePos.y,
      this.enemyKite.angle,
      0x1d6fa5,
      0xffffff,
      2.2
    );
  }

  private triggerSnapOutcome(won: boolean): void {
    this.phase = 'SNAPPING';
    this.snapTimerMs = 750;
    this.resultWon = won;
    this.spaceDown = false;
    this.pointerDown = false;

    audioEngine.setBgmRate(1);
    audioEngine.sfxSnap();
    this.cameras.main.shake(180, 0.006);

    if (won && !this.stateCommitted) {
      this.stateCommitted = true;
      gameState.recordLandikWin();
      gameState.addMoney(1500);
      gameState.markActivityDone('landik');
      gameState.consumeStamina(10);
      gameState.advanceMinutes(
        getActivityDurationMinutes('landik'),
        getEffectiveClockCap(gameState)
      );
      audioEngine.sfxCoin();
    }
  }

  private showResultOverlay(won: boolean): void {
    const container = this.add.container(0, 0).setDepth(50);
    container.add(this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0b0705, 0.78));

    container.add(
      this.add
        .rectangle(VIEW_W / 2, VIEW_H / 2, 376, 224, 0x22140d, 0.98)
        .setStrokeStyle(3, won ? 0xf5c84c : 0xe05a4f)
    );

    container.add(
      this.add
        .text(VIEW_W / 2, 98, won ? 'LANDIK! BENANG LAWAN PUTUS!' : 'BENANGMU PUTUS!', {
          fontFamily: 'monospace',
          fontSize: '18px',
          fontStyle: 'bold',
          color: won ? '#ffe066' : '#ff7b72',
        })
        .setOrigin(0.5)
    );

    const lines = [
      `Durasi Adu   : ${this.elapsedSec.toFixed(1)} detik`,
      `Benang Lawan : ${Math.round(this.enemyHp)}%`,
      `Teganganmu   : ${Math.round(this.tension)}%`,
      won
        ? 'Hadiah       : +Rp 1.500 & Kemenangan Landik!'
        : 'Tips         : ULUR segera saat ANGIN KENCANG!',
    ];
    container.add(
      this.add
        .text(VIEW_W / 2, 176, lines.join('\n'), {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#f7ecd2',
          align: 'center',
          lineSpacing: 7,
        })
        .setOrigin(0.5)
    );

    const promptText = won
      ? '[E / Space] Kembali ke Nagari'
      : '[R] Adu Lagi   •   [E / Space] Kembali ke Nagari';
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
        getActivityDurationMinutes('landik'),
        getEffectiveClockCap(gameState)
      );
    }
    const summary = this.resultWon
      ? 'Menang Malandik! Benang lawan putus, +Rp 1.500.'
      : 'Benang layangan putus saat Malandik. Coba lagi nanti!';

    audioEngine.sfxInteract();
    audioEngine.startBgm('nagari');
    this.game.events.emit('ui:set-hud-visible', true);
    this.game.events.emit('outdoor:minigame-done', {
      game: 'landik',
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
