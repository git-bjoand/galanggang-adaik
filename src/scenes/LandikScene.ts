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

// Foreground POV anchor (Rizal's wooden spool hand bottom-left) & Diki's rival string bottom-right
const SPOOL_ANCHOR = { x: 162, y: 312 };
const ENEMY_ANCHOR = { x: 564, y: 348 };

export class LandikScene extends Phaser.Scene {
  private tension = 0; // 0..100 (lose at 100)
  private enemyHp = 100; // 100..0 (win at 0)
  private elapsedSec = 0;
  private spoolSpin = 0;
  private pullBlend = 0; // 0 (ulur) .. 1 (tarik) for smooth foreground hand brace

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
  private povHandsGraphics!: Phaser.GameObjects.Graphics;
  private playerKite!: Phaser.GameObjects.Image | Phaser.GameObjects.Polygon;
  private enemyKite!: Phaser.GameObjects.Image | Phaser.GameObjects.Polygon;
  private playerKitePos = { x: 256, y: 146 };
  private enemyKitePos = { x: 386, y: 132 };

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
    this.povHandsGraphics = this.add.graphics().setDepth(17);
    this.createHud();
    this.initAtmosphere();
    this.bindInputs();

    this.redrawDynamicLayer(false);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audioEngine.setBgmRate(1);
    });
  }

  private resetState(): void {
    this.tension = 0;
    this.enemyHp = 100;
    this.elapsedSec = 0;
    this.spoolSpin = 0;
    this.pullBlend = 0;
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
    this.playerKitePos = { x: 256, y: 146 };
    this.enemyKitePos = { x: 386, y: 132 };
  }

  private drawSunsetBackdrop(): void {
    const g = this.add.graphics().setDepth(0);

    // Rich golden-hour Minangkabau upward sky bands
    const bands = [
      { y: 0, h: 48, color: 0x261a3d },
      { y: 48, h: 50, color: 0x562849 },
      { y: 98, h: 54, color: 0x993a40 },
      { y: 152, h: 52, color: 0xd15f34 },
      { y: 204, h: 54, color: 0xee953a },
      { y: 258, h: 102, color: 0xf7c55f },
    ];
    for (const b of bands) {
      g.fillStyle(b.color, 1);
      g.fillRect(0, b.y, VIEW_W, b.h);
    }

    // Soft radiant sunbeams fanning skyward behind Bukit Barisan
    g.fillStyle(0xffe79e, 0.08);
    g.fillTriangle(320, 286, 80, 0, 200, 0);
    g.fillTriangle(320, 286, 280, 0, 390, 0);
    g.fillTriangle(320, 286, 480, 0, 600, 0);

    // Setting sun disk + warm layered halo
    g.fillStyle(0xffe999, 0.2);
    g.fillCircle(320, 282, 82);
    g.fillStyle(0xffe999, 0.34);
    g.fillCircle(320, 282, 54);
    g.fillStyle(0xfff4c2, 1);
    g.fillCircle(320, 282, 32);

    // Distant Bukit Barisan mountain ridge (low horizon for expansive skyward gaze)
    g.fillStyle(0x522536, 0.92);
    g.fillTriangle(-20, 316, 108, 242, 240, 316);
    g.fillTriangle(164, 316, 314, 250, 466, 316);
    g.fillTriangle(382, 316, 542, 236, 670, 316);

    // Silhouette Nagari horizon ground strip
    g.fillStyle(0x1b0f14, 1);
    g.fillRect(0, 306, VIEW_W, 54);

    // Sculpted Rumah Gadang Bagonjong silhouette on lower-center-left horizon
    const rgX = 258;
    const rgY = 308;
    g.fillStyle(0x1b0f14, 1);
    g.fillRect(rgX - 54, rgY - 22, 108, 24);
    g.beginPath();
    g.moveTo(rgX - 64, rgY - 20);
    g.lineTo(rgX - 78, rgY - 56);
    g.lineTo(rgX - 50, rgY - 34);
    g.lineTo(rgX - 32, rgY - 30);
    g.lineTo(rgX - 22, rgY - 48);
    g.lineTo(rgX - 10, rgY - 31);
    g.lineTo(rgX, rgY - 29);
    g.lineTo(rgX + 10, rgY - 31);
    g.lineTo(rgX + 22, rgY - 48);
    g.lineTo(rgX + 32, rgY - 30);
    g.lineTo(rgX + 50, rgY - 34);
    g.lineTo(rgX + 78, rgY - 56);
    g.lineTo(rgX + 64, rgY - 20);
    g.closePath();
    g.fillPath();
    // Warm glowing windows in Rumah Gadang
    g.fillStyle(0xf5c84c, 0.88);
    g.fillRect(rgX - 36, rgY - 14, 7, 7);
    g.fillRect(rgX - 12, rgY - 14, 7, 7);
    g.fillRect(rgX + 12, rgY - 14, 7, 7);
    g.fillRect(rgX + 34, rgY - 14, 7, 7);

    // Surau tiered roof silhouette on lower-right horizon
    g.fillStyle(0x1b0f14, 1);
    g.fillTriangle(422, 308, 456, 276, 490, 308);
    g.fillTriangle(434, 284, 456, 260, 478, 284);
    g.fillRect(432, 296, 48, 16);
    g.fillStyle(0xf5c84c, 0.78);
    g.fillRect(446, 299, 5, 5);
    g.fillRect(461, 299, 5, 5);

    // Coconut palms framing left & right edges with curved trunks & arching fronds
    const drawPalm = (baseX: number, baseY: number, lean: number) => {
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const tx = Math.round(baseX + lean * t * t * 15);
        const ty = Math.round(baseY - i * 8);
        const w = Math.max(3, 6 - Math.floor(i / 3));
        g.fillStyle(0x1b0f14, 1);
        g.fillRect(tx - Math.floor(w / 2), ty - 8, w, 9);
      }
      const topX = Math.round(baseX + lean * 15);
      const topY = baseY - 60;
      g.fillCircle(topX, topY + 2, 4);
      const fronds: Array<{ dx: number; dy: number; droop: number }> = [
        { dx: -28, dy: -6, droop: 14 },
        { dx: -22, dy: -18, droop: 10 },
        { dx: -10, dy: -22, droop: 6 },
        { dx: 12, dy: -22, droop: 6 },
        { dx: 24, dy: -16, droop: 11 },
        { dx: 30, dy: -4, droop: 15 },
      ];
      g.lineStyle(2, 0x1b0f14, 1);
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
          if (s >= 2 && s <= 7) {
            g.fillStyle(0x1b0f14, 1);
            g.fillRect(Math.round(px), Math.round(py), 2, 4 + (s % 2));
          }
        }
        g.strokePath();
      }
    };
    drawPalm(42, 310, 1);
    drawPalm(596, 310, -1);

    // Distant Diki rival flyer silhouette in the lower-right field corner
    g.fillStyle(0x12090d, 1);
    g.fillCircle(ENEMY_ANCHOR.x + 8, ENEMY_ANCHOR.y - 16, 5);
    g.fillRect(ENEMY_ANCHOR.x + 3, ENEMY_ANCHOR.y - 11, 10, 14);
    g.lineStyle(2, 0x12090d, 1);
    g.lineBetween(ENEMY_ANCHOR.x + 4, ENEMY_ANCHOR.y - 8, ENEMY_ANCHOR.x - 4, ENEMY_ANCHOR.y - 14);
    this.add
      .text(ENEMY_ANCHOR.x + 8, ENEMY_ANCHOR.y - 28, 'DIKI', {
        fontFamily: 'monospace',
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#9ecbff',
        stroke: '#12090d',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(5);
  }

  private createKites(): void {
    if (this.textures.exists('kite-player')) {
      this.playerKite = this.add
        .image(this.playerKitePos.x, this.playerKitePos.y, 'kite-player')
        .setScale(1.48)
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
        .setScale(1.42)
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

    // Top-right panel: Diki String HP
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
      .text(426, 16, 'BENANG DIKI', {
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

    // Bottom mode & hint bar (shifted slightly right of foreground spool hands so nothing overlaps!)
    this.modeBadge = this.add
      .text(VIEW_W / 2 + 34, 326, 'ULUR (MENDINGINKAN)', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#7be382',
        stroke: '#160b07',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(24);

    this.add
      .text(VIEW_W / 2 + 34, 346, '[TAHAN KLIK / SPACE] TARIK • [LEPAS] ULUR • [ESC] Keluar', {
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
      { x: 60, y: 74, w: 72, h: 16, speed: 12 },
      { x: 240, y: 102, w: 88, h: 18, speed: 9 },
      { x: 450, y: 66, w: 76, h: 16, speed: 14 },
      { x: 560, y: 124, w: 62, h: 14, speed: 11 },
    ];
    for (let i = 0; i < 24; i++) {
      this.windStreaks.push({
        x: Phaser.Math.Between(0, VIEW_W),
        y: Phaser.Math.Between(44, 286),
        len: Phaser.Math.Between(28, 68),
        speed: Phaser.Math.Between(260, 460),
        alpha: Phaser.Math.FloatBetween(0.28, 0.85),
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
    for (let i = 0; i < 4; i++) {
      const rect = this.add
        .rectangle(x, y, i === 0 ? 4 : 3, i === 0 ? 4 : 3, i % 2 === 0 ? 0xfff7cc : 0xff9f43)
        .setDepth(16);
      this.sparks.push({
        rect,
        vx: Phaser.Math.Between(-110, 110),
        vy: Phaser.Math.Between(-105, 55),
        lifeMs: 0,
        maxLifeMs: Phaser.Math.Between(160, 290),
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
        this.enemyKitePos.x += 126 * dtSec;
        this.enemyKitePos.y -= 98 * dtSec;
        this.enemyKite.angle += 260 * dtSec;
      } else {
        this.playerKitePos.x -= 126 * dtSec;
        this.playerKitePos.y -= 92 * dtSec;
        this.playerKite.angle -= 260 * dtSec;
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

    // Animate foreground spool spin & hand pull brace
    this.pullBlend = Phaser.Math.Linear(this.pullBlend, pulling ? 1 : 0, 10 * dtSec);
    this.spoolSpin += (pulling ? -11.5 : 5.5) * dtSec;

    if (pulling) {
      // TARIK: rapidly damages Diki's string HP, raises player tension (2x during gust)
      this.enemyHp = Math.max(0, this.enemyHp - 22 * dtSec);
      this.tension = Math.min(100, this.tension + 26 * gustMult * dtSec);

      this.modeBadge.setText(
        this.gustPhase === 'ACTIVE' ? 'TARIK! (BAHAYA ANGIN 2x!)' : 'TARIK! (GESEK BENANG DIKI)'
      );
      this.modeBadge.setColor(this.gustPhase === 'ACTIVE' ? '#ff6b6b' : '#ffe066');
    } else {
      // ULUR: cools player tension, opponent recovers very slightly
      this.tension = Math.max(0, this.tension - 34 * dtSec);
      this.enemyHp = Math.min(100, this.enemyHp + 3.5 * dtSec);

      this.modeBadge.setText('ULUR (MENDINGINKAN BENANG)');
      this.modeBadge.setColor('#7be382');
    }

    // Expressive kite dive/bank movement (kites cross closer when pulling taut!)
    const gustPushX = this.gustPhase === 'ACTIVE' ? -28 : this.gustPhase === 'WARNING' ? -8 : 0;
    const pullCloseness = pulling ? 42 : 0;
    const targetPlayerX = 252 + pullCloseness + Math.sin(this.elapsedSec * 2.6) * 14 + gustPushX * 0.55;
    const targetPlayerY = 146 - (pulling ? 16 : 0) + Math.cos(this.elapsedSec * 3.1) * 11;
    const targetEnemyX = 390 - pullCloseness + Math.cos(this.elapsedSec * 2.3) * 15 + gustPushX;
    const targetEnemyY = 136 + (pulling ? 6 : 0) + Math.sin(this.elapsedSec * 2.9) * 11;

    this.playerKitePos.x = Phaser.Math.Linear(this.playerKitePos.x, targetPlayerX, 8 * dtSec);
    this.playerKitePos.y = Phaser.Math.Linear(this.playerKitePos.y, targetPlayerY, 8 * dtSec);
    this.enemyKitePos.x = Phaser.Math.Linear(this.enemyKitePos.x, targetEnemyX, 8 * dtSec);
    this.enemyKitePos.y = Phaser.Math.Linear(this.enemyKitePos.y, targetEnemyY, 8 * dtSec);

    const shake = this.tension > 72 ? (Math.random() - 0.5) * 4.5 : 0;
    this.playerKite.setPosition(
      Math.round(this.playerKitePos.x + shake),
      Math.round(this.playerKitePos.y + shake)
    );
    this.enemyKite.setPosition(Math.round(this.enemyKitePos.x), Math.round(this.enemyKitePos.y));

    const windTilt = this.gustPhase === 'ACTIVE' ? -15 : this.gustPhase === 'WARNING' ? -5 : 0;
    this.playerKite.setAngle((pulling ? 20 : -9) + Math.sin(this.elapsedSec * 4.2) * 6 + windTilt);
    this.enemyKite.setAngle((pulling ? -18 : 7) + Math.cos(this.elapsedSec * 3.7) * 6 + windTilt * 1.1);

    // Friction sparks where strings cross/saw against each other while pulling
    if (pulling) {
      this.sparkCooldownMs -= dtMs;
      if (this.sparkCooldownMs <= 0) {
        this.sparkCooldownMs = 75;
        const clash = this.getStringClashPoint();
        this.spawnClashSpark(clash.x, clash.y);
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

  private getStringClashPoint(): { x: number; y: number } {
    // Visual crossing zone in mid-sky between Rizal's string and Diki's string
    const mx = (this.playerKitePos.x + this.enemyKitePos.x) * 0.5;
    const my = (this.playerKitePos.y + this.enemyKitePos.y) * 0.5 + 36;
    return { x: mx, y: my };
  }

  private updateCloudsAndWind(dtSec: number): void {
    const speedBoost = this.gustPhase === 'ACTIVE' ? 4.2 : this.gustPhase === 'WARNING' ? 1.8 : 1.0;
    for (const c of this.clouds) {
      c.x -= c.speed * speedBoost * dtSec;
      if (c.x + c.w < -12) {
        c.x = VIEW_W + 20;
      }
    }
    if (this.gustPhase !== 'CALM') {
      const mult = this.gustPhase === 'ACTIVE' ? 1.0 : 0.45;
      for (const w of this.windStreaks) {
        w.x -= w.speed * mult * dtSec;
        w.y += w.speed * 0.15 * mult * dtSec;
        if (w.x + w.len < 0 || w.y > 300) {
          w.x = VIEW_W + Phaser.Math.Between(10, 90);
          w.y = Phaser.Math.Between(42, 248);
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

    // Soft sunset clouds drifting with wind speed
    for (const c of this.clouds) {
      g.fillStyle(0xf7b267, 0.36);
      g.fillRoundedRect(Math.round(c.x), Math.round(c.y), c.w, c.h, 6);
      g.fillStyle(0xffd68a, 0.36);
      g.fillRoundedRect(Math.round(c.x + 10), Math.round(c.y - 5), c.w * 0.65, c.h * 0.7, 5);
    }

    // Wind streaks across sky matching gustPhase (subtle on WARNING, fierce on ACTIVE)
    if (this.gustPhase !== 'CALM') {
      const alphaScale = this.gustPhase === 'ACTIVE' ? 1.0 : 0.32;
      const lineW = this.gustPhase === 'ACTIVE' ? 2 : 1;
      for (const w of this.windStreaks) {
        g.lineStyle(lineW, 0xfff4c2, w.alpha * alphaScale);
        g.lineBetween(w.x, w.y, w.x + w.len, w.y - w.len * 0.15);
      }
    }

    // Foreground hand anchor dynamically shifts slightly back/down when Rizal pulls taut
    const handPullX = SPOOL_ANCHOR.x - this.pullBlend * 8;
    const handPullY = SPOOL_ANCHOR.y + this.pullBlend * 8;
    const stringStartX = handPullX + 20;
    const stringStartY = handPullY - 12;

    // Helper to draw curved quadratic bezier kite string with optional tension vibration wave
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
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const wave = vibrate > 0 ? Math.sin(this.elapsedSec * 48 + t * 14) * vibrate * 0.45 * Math.sin(t * Math.PI) : 0;
        const px = inv * inv * x0 + 2 * inv * t * cx + t * t * x1 + wave;
        const py = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    };

    // Draw player's taut benang gelasan receding from Rizal's foreground hands up into the sky
    if (!(this.phase !== 'PLAYING' && !this.resultWon)) {
      const playerSlack = pulling ? Math.max(2, 20 - this.tension * 0.18) : 50;
      const playerStringColor =
        this.tension >= 75 ? 0xff4d4d : this.tension >= 45 ? 0xffe066 : 0xfff7e0;
      const vib = pulling ? 1.2 + (this.tension / 100) * 5.2 : 0;
      drawCurvedString(
        stringStartX,
        stringStartY,
        this.playerKitePos.x,
        this.playerKitePos.y,
        playerSlack,
        playerStringColor,
        pulling ? 2.2 : 1.5,
        vib
      );
    }

    // Draw Diki's rival string from lower-right corner up to Diki's kite
    if (!(this.phase !== 'PLAYING' && this.resultWon)) {
      const enemySlack = pulling ? 14 : 40;
      const enemyStringColor = this.enemyHp <= 30 ? 0xff9f43 : 0xd8ecff;
      drawCurvedString(
        ENEMY_ANCHOR.x,
        ENEMY_ANCHOR.y,
        this.enemyKitePos.x,
        this.enemyKitePos.y,
        enemySlack,
        enemyStringColor,
        1.6,
        pulling ? 3.0 : 0
      );
    }

    // Glowing cutting friction halo where the lines clash during TARIK!
    if (pulling && this.phase === 'PLAYING') {
      const clash = this.getStringClashPoint();
      const pulse = 8 + Math.sin(this.elapsedSec * 28) * 3;
      g.fillStyle(0xffe066, 0.28);
      g.fillCircle(clash.x, clash.y, pulse * 1.4);
      g.fillStyle(0xfff9d6, 0.8);
      g.fillCircle(clash.x, clash.y, pulse * 0.45);
    }

    // Expressive multi-segment fluttering kite tails responding to wind velocity
    const windWhip = this.gustPhase === 'ACTIVE' ? 1.85 : this.gustPhase === 'WARNING' ? 1.3 : 1.0;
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
      for (let i = 1; i <= 6; i++) {
        const gustDrift = this.gustPhase === 'ACTIVE' ? -i * 3.8 : 0;
        const tx =
          startX +
          gustDrift +
          Math.sin(this.elapsedSec * 7.5 * windWhip + i * 0.95 + phaseShift) * (3 + i * 1.7);
        const ty = startY + i * 7.2;
        g.lineTo(tx, ty);
        pts.push({ x: tx, y: ty });
      }
      g.strokePath();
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

    // Foreground First-Person POV: Rizal's hands gripping wooden kite spool (gulungan benang)
    this.drawPovSpoolAndHands(handPullX, handPullY, pulling);
  }

  private drawPovSpoolAndHands(hx: number, hy: number, pulling: boolean): void {
    const pg = this.povHandsGraphics;
    pg.clear();

    const tremorX = pulling && this.tension > 55 ? (Math.random() - 0.5) * 2.5 : 0;
    const tremorY = pulling && this.tension > 55 ? (Math.random() - 0.5) * 2.5 : 0;
    const sx = hx - 32 + tremorX;
    const sy = hy + 10 + tremorY;

    // Left forearm holding the wooden spool (entering from bottom-left)
    pg.fillStyle(0x21130c, 1);
    pg.fillRoundedRect(sx - 44, sy + 6, 52, 46, 10);
    pg.fillStyle(0x283240, 1);
    pg.fillRoundedRect(sx - 42, sy + 14, 48, 38, 8);
    pg.fillStyle(0xd9a441, 1);
    pg.fillRect(sx - 40, sy + 16, 44, 3);

    // Carved Wooden Kite Spool (Gulungan Benang / Galondong)
    const spoolR = 22;
    // Outer wooden rim
    pg.fillStyle(0x2b160b, 1);
    pg.fillCircle(sx, sy, spoolR + 3);
    pg.fillStyle(0x9e632f, 1);
    pg.fillCircle(sx, sy, spoolR);
    pg.fillStyle(0xc98a4b, 1);
    pg.fillCircle(sx - 2, sy - 2, spoolR - 4);

    // Wound gelasan thread core (gold-cream thread coil)
    pg.fillStyle(0xf2e4c4, 1);
    pg.fillCircle(sx, sy, 13);
    pg.lineStyle(1.5, 0xd4b679, 0.9);
    pg.strokeCircle(sx, sy, 10);
    pg.strokeCircle(sx, sy, 7);

    // Rotating wooden spokes so you visually feel TARIK vs ULUR spinning!
    pg.lineStyle(3, 0x5c3416, 1);
    for (let i = 0; i < 4; i++) {
      const ang = this.spoolSpin + (i * Math.PI) / 2;
      pg.lineBetween(
        sx + Math.cos(ang) * 4,
        sy + Math.sin(ang) * 4,
        sx + Math.cos(ang) * (spoolR - 3),
        sy + Math.sin(ang) * (spoolR - 3)
      );
    }
    // Center wooden spindle peg
    pg.fillStyle(0x3a200e, 1);
    pg.fillCircle(sx, sy, 5);
    pg.fillStyle(0xe0ad6c, 1);
    pg.fillCircle(sx - 1, sy - 1, 2.5);

    // Left fingers wrapping bottom-left of spool
    pg.fillStyle(0x24140c, 1);
    pg.fillRoundedRect(sx - 24, sy + 2, 22, 18, 6);
    pg.fillStyle(0xd8a272, 1);
    pg.fillRoundedRect(sx - 22, sy + 4, 18, 14, 5);

    // String segment feeding from spool rim to Rizal's right pulling hand!
    const pinchX = hx + 20 + tremorX;
    const pinchY = hy - 12 + tremorY;
    pg.lineStyle(2, this.tension >= 75 ? 0xff5c5c : 0xfff5db, 0.95);
    pg.lineBetween(sx + 10, sy - 10, pinchX, pinchY);

    // Right forearm & pulling hand pinching/tugging the benang gelasan!
    pg.fillStyle(0x21130c, 1);
    pg.fillRoundedRect(pinchX - 8, pinchY + 2, 34, 56, 10);
    pg.fillStyle(0xd8a272, 1);
    pg.fillRoundedRect(pinchX - 5, pinchY + 5, 28, 52, 8);
    pg.fillStyle(0x283240, 1);
    pg.fillRoundedRect(pinchX - 6, pinchY + 28, 32, 30, 6);
    pg.fillStyle(0xd9a441, 1);
    pg.fillRect(pinchX - 6, pinchY + 28, 32, 3);

    // Pinched fingers gripping string (tighter + cloth finger-guard tape when pulling!)
    pg.fillStyle(0x24140c, 1);
    pg.fillEllipse(pinchX + 3, pinchY + 2, 24, 18);
    pg.fillStyle(0xe4b284, 1);
    pg.fillEllipse(pinchX + 3, pinchY + 2, 20, 14);
    // White cloth finger-wrap (pelindung jari dari benang gelasan!)
    pg.fillStyle(0xf5efe2, 1);
    pg.fillRect(pinchX - 5, pinchY - 4, 9, 6);
    pg.fillStyle(0xb82925, 0.85);
    pg.fillRect(pinchX - 5, pinchY - 2, 9, 2);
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
        .text(VIEW_W / 2, 98, won ? 'LANDIK! BENANG DIKI PUTUS!' : 'BENANGMU PUTUS!', {
          fontFamily: 'monospace',
          fontSize: '18px',
          fontStyle: 'bold',
          color: won ? '#ffe066' : '#ff7b72',
        })
        .setOrigin(0.5)
    );

    const lines = [
      `Durasi Adu   : ${this.elapsedSec.toFixed(1)} detik`,
      `Benang Diki  : ${Math.round(this.enemyHp)}%`,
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
      ? 'Menang Malandik melawan Diki! Benang lawan putus, +Rp 1.500.'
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
