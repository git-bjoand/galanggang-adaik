import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import type { SipakRole } from '../ai/SipakTekongAI';

type ThrowPhase =
  | 'PLAYER_AIM'
  | 'AI_AIM'
  | 'THROWING'
  | 'BETWEEN_TURNS'
  | 'RESULT'
  | 'CLOSING';

type HitQuality = 'HIT' | 'WOBBLE' | 'MISS';

interface FlyingCan {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  groundY: number;
  bounces: number;
  w: number;
  h: number;
  tint: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: number;
  lifeMs: number;
  maxLifeMs: number;
}

const VIEW_W = 640;
const VIEW_H = 360;
const HORIZON_Y = 148;

const GREEN_MIN = 0.43;
const GREEN_MAX = 0.57;
const YELLOW_MIN = 0.3;
const YELLOW_MAX = 0.7;

const AI_HIT_CHANCE = 0.58;
const AI_WOBBLE_CHANCE = 0.24;

export class SipakTekongThrowScene extends Phaser.Scene {
  private phase: ThrowPhase = 'PLAYER_AIM';
  private round = 1;
  private cursorT = 0.1;
  private cursorDir = 1;
  private cursorSpeed = 1.18;
  private elapsedSec = 0;

  private inputLockUntil = 0;
  private aiStopAtMs = 0;
  private aiTargetT = 0.5;
  private aiWaitStartedAt = 0;
  private resultShownAt = 0;
  private resolvedPlayerRole: SipakRole | null = null;
  private handThrowAnim = 0; // 0 = holding, >0 = follow-through flick

  // Stage coordinates
  private barLeft = 0;
  private barWidth = 340;
  private barY = 308;
  private canX = 320;
  private canY = 200;
  private throwOriginX = 436;
  private throwOriginY = 312;

  // Dynamic physics objects
  private flyingCans: FlyingCan[] = [];
  private dustPuffs: DustPuff[] = [];

  // Scene display objects
  private cansSprite!: Phaser.GameObjects.Image;
  private canShadow!: Phaser.GameObjects.Ellipse;
  private sandalSprite!: Phaser.GameObjects.Image;
  private sandalShadow!: Phaser.GameObjects.Ellipse;
  private rehanSprite?: Phaser.GameObjects.Sprite;
  private farelSprite?: Phaser.GameObjects.Sprite;
  private dynamicGraphics!: Phaser.GameObjects.Graphics;
  private handGraphics!: Phaser.GameObjects.Graphics;

  private cursorContainer!: Phaser.GameObjects.Container;
  private turnBadgeBg!: Phaser.GameObjects.Rectangle;
  private turnBadgeText!: Phaser.GameObjects.Text;
  private roundText!: Phaser.GameObjects.Text;
  private feedbackText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private resultOverlay!: Phaser.GameObjects.Container;

  // Input references for clean teardown
  private spaceKey?: Phaser.Input.Keyboard.Key;
  private interactKey?: Phaser.Input.Keyboard.Key;
  private escKey?: Phaser.Input.Keyboard.Key;

  constructor() {
    super('SipakTekongThrowScene');
  }

  public create(): void {
    // Reset all mutable state cleanly for repeat play
    this.phase = 'PLAYER_AIM';
    this.round = 1;
    this.cursorT = 0.1;
    this.cursorDir = 1;
    this.cursorSpeed = 1.18;
    this.elapsedSec = 0;
    this.inputLockUntil = this.time.now + 260;
    this.aiStopAtMs = 0;
    this.aiTargetT = 0.5;
    this.aiWaitStartedAt = 0;
    this.resultShownAt = 0;
    this.resolvedPlayerRole = null;
    this.handThrowAnim = 0;
    this.flyingCans = [];
    this.dustPuffs = [];

    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.game.events.emit('ui:set-hud-visible', false);

    const cx = Math.floor(VIEW_W / 2);
    const cy = Math.floor(VIEW_H / 2);

    this.barWidth = 340;
    this.barLeft = cx - Math.floor(this.barWidth / 2);
    this.barY = 308;

    this.canX = cx;
    this.canY = 200;
    this.throwOriginX = cx + 112;
    this.throwOriginY = 286;

    this.buildPovLapanganBackdrop(cx);
    this.buildTopHud(cx);
    this.buildMidgroundProps();
    this.buildTimingBar(cx);
    this.buildResultOverlay(cx, cy);
    this.setupInputs();

    this.updateTurnBanner('PLAYER');
    this.updateCursorVisual();
    this.renderDynamicLayers();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupScene, this);
  }

  public update(_time: number, delta: number): void {
    const dtMs = Math.min(delta, 50);
    const dt = dtMs / 1000;
    this.elapsedSec += dt;

    if (this.handThrowAnim > 0) {
      this.handThrowAnim = Math.max(0, this.handThrowAnim - dt * 3.2);
    }

    this.updatePhysics(dtMs, dt);

    if (this.phase === 'PLAYER_AIM') {
      this.advanceCursor(dt);
      this.updateCursorVisual();
    } else if (this.phase === 'AI_AIM') {
      this.advanceCursor(dt);
      this.updateCursorVisual();

      const elapsed = this.time.now - this.aiWaitStartedAt;
      if (this.time.now >= this.aiStopAtMs) {
        const distToTarget = Math.abs(this.cursorT - this.aiTargetT);
        if (distToTarget <= 0.032 || elapsed > 1850) {
          this.cursorT = this.aiTargetT;
          this.updateCursorVisual();
          this.executeThrow('AI', this.cursorT);
        }
      }
    }

    this.renderDynamicLayers();
  }

  private buildPovLapanganBackdrop(cx: number): void {
    // Opaque full-viewport base
    this.add.rectangle(cx, VIEW_H / 2, VIEW_W, VIEW_H, 0x1a110b, 1).setDepth(0);

    // Layered warm Minangkabau afternoon sky
    const sky = this.add.graphics().setDepth(1);
    sky.fillStyle(0x5b9bc8, 1);
    sky.fillRect(0, 34, VIEW_W, 30);
    sky.fillStyle(0x82b9da, 1);
    sky.fillRect(0, 64, VIEW_W, 30);
    sky.fillStyle(0xb7d8dc, 1);
    sky.fillRect(0, 94, VIEW_W, 28);
    sky.fillStyle(0xe8dfc8, 1);
    sky.fillRect(0, 122, VIEW_W, HORIZON_Y - 122);

    // Soft pixel clouds
    sky.fillStyle(0xf8f5eb, 0.88);
    sky.fillRoundedRect(54, 52, 72, 12, 5);
    sky.fillRoundedRect(70, 45, 40, 10, 4);
    sky.fillRoundedRect(460, 48, 88, 14, 6);
    sky.fillRoundedRect(482, 40, 46, 10, 4);
    sky.fillRoundedRect(272, 62, 56, 9, 4);

    // Distant Bukit Barisan mountain ridge
    const bg = this.add.graphics().setDepth(2);
    bg.fillStyle(0x64887c, 1);
    bg.beginPath();
    bg.moveTo(0, HORIZON_Y);
    bg.lineTo(0, HORIZON_Y - 26);
    bg.lineTo(78, HORIZON_Y - 48);
    bg.lineTo(164, HORIZON_Y - 30);
    bg.lineTo(256, HORIZON_Y - 54);
    bg.lineTo(354, HORIZON_Y - 34);
    bg.lineTo(458, HORIZON_Y - 50);
    bg.lineTo(558, HORIZON_Y - 28);
    bg.lineTo(VIEW_W, HORIZON_Y - 36);
    bg.lineTo(VIEW_W, HORIZON_Y);
    bg.closePath();
    bg.fillPath();

    // Lush village treeline spanning horizon
    bg.fillStyle(0x325233, 1);
    bg.fillRect(0, HORIZON_Y - 20, VIEW_W, 20);
    for (let tx = 10; tx < VIEW_W; tx += 24) {
      const r = tx % 72 === 10 ? 15 : tx % 48 === 10 ? 12 : 10;
      bg.fillStyle(tx % 48 === 10 ? 0x3d6639 : 0x4b7840, 1);
      bg.fillCircle(tx, HORIZON_Y - 17 - (tx % 3) * 2, r);
    }

    // Flanking coconut palms
    const drawPalm = (px: number, lean: number, h: number): void => {
      bg.fillStyle(0x38281c, 1);
      bg.fillRect(px - 2, HORIZON_Y - h, 4, h);
      bg.fillRect(px - 2 + lean, HORIZON_Y - h - 10, 3, 12);
      const topX = px + lean;
      const topY = HORIZON_Y - h - 10;
      bg.lineStyle(2.5, 0x294a28, 1);
      bg.lineBetween(topX, topY, topX - 18, topY - 4);
      bg.lineBetween(topX, topY, topX - 15, topY + 7);
      bg.lineBetween(topX, topY, topX + 18, topY - 3);
      bg.lineBetween(topX, topY, topX + 15, topY + 8);
      bg.lineBetween(topX, topY, topX + lean * 2, topY - 12);
    };
    drawPalm(42, 4, 44);
    drawPalm(82, -3, 34);
    drawPalm(568, -4, 46);
    drawPalm(606, 3, 36);

    // Sculpted Minangkabau Rumah Gadang (left-center horizon)
    const rgX = 194;
    const rgY = HORIZON_Y;
    bg.fillStyle(0x422619, 1);
    bg.fillRect(rgX - 42, rgY - 22, 84, 17);
    bg.fillStyle(0x28170f, 1);
    for (const sx of [-36, -16, 4, 24, 34]) {
      bg.fillRect(rgX + sx, rgY - 6, 4, 6);
    }
    // Carved gold fascia & warm windows
    bg.fillStyle(0xd49b42, 1);
    bg.fillRect(rgX - 42, rgY - 22, 84, 2);
    bg.fillStyle(0xf5cf74, 0.92);
    bg.fillRect(rgX - 28, rgY - 16, 8, 6);
    bg.fillRect(rgX - 4, rgY - 16, 8, 6);
    bg.fillRect(rgX + 20, rgY - 16, 8, 6);

    // Sweeping 4-horned concave Minang Gonjong roof
    bg.fillStyle(0x211513, 1);
    bg.beginPath();
    bg.moveTo(rgX - 50, rgY - 21);
    bg.lineTo(rgX - 60, rgY - 50);
    bg.lineTo(rgX - 42, rgY - 32);
    bg.lineTo(rgX - 26, rgY - 29);
    bg.lineTo(rgX - 18, rgY - 45);
    bg.lineTo(rgX - 8, rgY - 30);
    bg.lineTo(rgX, rgY - 28);
    bg.lineTo(rgX + 8, rgY - 30);
    bg.lineTo(rgX + 18, rgY - 45);
    bg.lineTo(rgX + 26, rgY - 29);
    bg.lineTo(rgX + 42, rgY - 32);
    bg.lineTo(rgX + 60, rgY - 50);
    bg.lineTo(rgX + 50, rgY - 21);
    bg.closePath();
    bg.fillPath();
    bg.lineStyle(1, 0x7a5e4d, 0.8);
    bg.lineBetween(rgX - 60, rgY - 50, rgX - 42, rgY - 32);
    bg.lineBetween(rgX + 60, rgY - 50, rgX + 42, rgY - 32);

    // Surau tiered pyramid silhouette (right horizon)
    const srX = 468;
    const srY = HORIZON_Y;
    bg.fillStyle(0x3a2417, 1);
    bg.fillRect(srX - 26, srY - 16, 52, 16);
    bg.fillStyle(0xf2cb72, 0.82);
    bg.fillRect(srX - 14, srY - 11, 6, 5);
    bg.fillRect(srX + 8, srY - 11, 6, 5);
    bg.fillStyle(0x241816, 1);
    bg.fillTriangle(srX - 34, srY - 15, srX, srY - 36, srX + 34, srY - 15);
    bg.fillTriangle(srX - 22, srY - 28, srX, srY - 48, srX + 22, srY - 28);
    bg.fillRect(srX - 1, srY - 54, 2, 7);

    // Warm village dirt lapangan ground plane (perspective receding from bottom to horizon!)
    const ground = this.add.graphics().setDepth(3);
    ground.fillStyle(0xc69b6a, 1);
    ground.fillRect(0, HORIZON_Y, VIEW_W, VIEW_H - HORIZON_Y);

    // Subtle sunlit depth gradient bands across the yard
    ground.fillStyle(0xb58856, 0.45);
    ground.fillRect(0, HORIZON_Y, VIEW_W, 24);
    ground.fillStyle(0xd3ab7b, 0.42);
    ground.fillEllipse(cx, 224, 380, 64);
    ground.fillStyle(0xb98c5b, 0.48);
    ground.fillRect(0, 272, VIEW_W, VIEW_H - 272);

    // Grassy verges along left & right lapangan borders converging toward horizon
    ground.fillStyle(0x4b7438, 1);
    ground.fillRect(0, HORIZON_Y, VIEW_W, 6);
    ground.fillPoints(
      [
        new Phaser.Geom.Point(0, HORIZON_Y),
        new Phaser.Geom.Point(108, HORIZON_Y),
        new Phaser.Geom.Point(0, 278),
      ],
      true
    );
    ground.fillPoints(
      [
        new Phaser.Geom.Point(VIEW_W, HORIZON_Y),
        new Phaser.Geom.Point(VIEW_W - 108, HORIZON_Y),
        new Phaser.Geom.Point(VIEW_W, 278),
      ],
      true
    );

    // Woven bamboo fence (pagar bambu) lining the back edge of lapangan
    ground.fillStyle(0x7c5a32, 1);
    ground.fillRect(0, HORIZON_Y - 7, VIEW_W, 2);
    ground.fillRect(0, HORIZON_Y - 2, VIEW_W, 2);
    for (let fx = 8; fx < VIEW_W; fx += 20) {
      ground.fillStyle(0x5c3e1e, 1);
      ground.fillRect(fx, HORIZON_Y - 12, 3, 15);
      ground.fillStyle(0x9e7845, 1);
      ground.fillRect(fx + 1, HORIZON_Y - 12, 1, 15);
    }

    // Perspective yard depth lines & dusty lane feel
    ground.lineStyle(1, 0xa87c4c, 0.45);
    for (const lane of [-1, -0.5, 0, 0.5, 1]) {
      ground.lineBetween(cx + lane * 86, HORIZON_Y + 6, cx + lane * 290, VIEW_H);
    }

    // Scattered dirt pebbles & grass tufts
    const pebbles: Array<[number, number, number]> = [
      [-210, 42, 3], [-164, 78, 4], [-128, 30, 2], [-84, 96, 3],
      [-52, 54, 2], [46, 34, 2], [92, 86, 4], [148, 48, 3],
      [196, 74, 3], [238, 108, 4], [-240, 112, 4], [18, 118, 3],
    ];
    for (let i = 0; i < pebbles.length; i++) {
      const [ox, oy, sz] = pebbles[i];
      ground.fillStyle(i % 2 === 0 ? 0x996e40 : 0xdfbf95, 0.72);
      ground.fillRect(cx + ox, HORIZON_Y + oy, sz, 2);
    }

    // Chalk circle around tin cans (midground) & foreground throw line
    const chalk = this.add.graphics().setDepth(4);
    chalk.lineStyle(2.5, 0xf7eee0, 0.72);
    chalk.strokeEllipse(this.canX, this.canY + 18, 84, 24);
    // Subtle inner cross mark
    chalk.lineStyle(1, 0xf7eee0, 0.4);
    chalk.lineBetween(this.canX - 18, this.canY + 18, this.canX + 18, this.canY + 18);

    // Foreground chalk throw line across lower lapangan
    chalk.lineStyle(3, 0xf7eee0, 0.65);
    chalk.lineBetween(56, 266, VIEW_W - 56, 266);
  }

  private buildTopHud(cx: number): void {
    const bar = this.add.graphics().setDepth(20);
    bar.fillStyle(0x1e120c, 0.96);
    bar.fillRect(0, 0, VIEW_W, 34);
    bar.lineStyle(2, 0xd9a441, 1);
    bar.lineBetween(0, 34, VIEW_W, 34);

    this.add
      .text(14, 17, 'SIPAK TEKONG — LEMPAR SENDAL', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f8e4a8',
      })
      .setOrigin(0, 0.5)
      .setDepth(21);

    this.roundText = this.add
      .text(266, 17, 'RONDE 1', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#d6bc93',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(21);

    this.turnBadgeBg = this.add
      .rectangle(cx + 96, 17, 152, 20, 0x205d3a, 1)
      .setStrokeStyle(1, 0x76e0a2)
      .setDepth(21);

    this.turnBadgeText = this.add
      .text(cx + 96, 17, 'GILIRAN KAMU', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#ecfff4',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(22);

    this.add
      .text(VIEW_W - 14, 17, '[ESC] Batal', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#d9b589',
      })
      .setOrigin(1, 0.5)
      .setDepth(21);
  }

  private buildMidgroundProps(): void {
    // Rehan (keeper/rival) & Farel (spectator) on the lapangan around the tin cans!
    if (this.textures.exists('rehan')) {
      this.add.ellipse(this.canX + 86, this.canY + 14, 24, 7, 0x3b2414, 0.42).setDepth(5);
      this.rehanSprite = this.add
        .sprite(this.canX + 86, this.canY + 16, 'rehan', 24)
        .setOrigin(0.5, 1)
        .setScale(1.32)
        .setDepth(6);
      this.add
        .text(this.canX + 86, this.canY - 48, 'Rehan', {
          fontFamily: 'monospace',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#ffcf99',
          stroke: '#1a0f09',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(7);
    }

    if (this.textures.exists('farel')) {
      this.add.ellipse(this.canX - 96, this.canY + 6, 22, 6, 0x3b2414, 0.38).setDepth(5);
      this.farelSprite = this.add
        .sprite(this.canX - 96, this.canY + 8, 'farel', 24)
        .setOrigin(0.5, 1)
        .setScale(1.22)
        .setDepth(6);
      this.add
        .text(this.canX - 96, this.canY - 52, 'Farel', {
          fontFamily: 'monospace',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#b8dcff',
          stroke: '#1a0f09',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(7);
    }

    // Tin can ground shadow
    this.canShadow = this.add
      .ellipse(this.canX, this.canY + 18, 42, 11, 0x3c2414, 0.5)
      .setDepth(6);

    // Midground stacked tin cans (tekong)
    this.cansSprite = this.add
      .image(this.canX, this.canY - 2, 'kaleng-stack')
      .setScale(1.85)
      .setDepth(8);

    // Dynamic graphics layer: aiming reticle, scattered flying tin cans, dust puffs
    this.dynamicGraphics = this.add.graphics().setDepth(12);

    // Sandal ground shadow (only shown in flight / landed)
    this.sandalShadow = this.add
      .ellipse(this.throwOriginX, this.throwOriginY, 24, 8, 0x2f1c0e, 0.42)
      .setDepth(9)
      .setVisible(false);

    // Flying sandal projectile sprite (hidden while gripped in POV hand)
    this.sandalSprite = this.add
      .image(this.throwOriginX, this.throwOriginY, 'sandal')
      .setScale(2.5)
      .setDepth(13)
      .setVisible(false);

    // Foreground POV hand holding rubber sandal (sendal jepit)
    this.handGraphics = this.add.graphics().setDepth(15);

    // Floating impact feedback text
    this.feedbackText = this.add
      .text(VIEW_W / 2, 112, '', {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#fff6d6',
        stroke: '#1d110a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(18)
      .setAlpha(0);
  }

  private buildTimingBar(cx: number): void {
    // Sleek semi-transparent bottom HUD panel for timing bar + hint
    const hudBg = this.add.graphics().setDepth(16);
    hudBg.fillStyle(0x1b110b, 0.86);
    hudBg.fillRoundedRect(cx - 196, this.barY - 22, 392, 70, 8);
    hudBg.lineStyle(1.5, 0xd9a441, 0.9);
    hudBg.strokeRoundedRect(cx - 196, this.barY - 22, 392, 70, 8);

    const barH = 18;
    const left = this.barLeft;
    const width = this.barWidth;
    const y = this.barY;

    // Outer frame
    this.add
      .rectangle(cx, y, width + 6, barH + 6, 0x120b07, 1)
      .setStrokeStyle(1.5, 0xb88644)
      .setDepth(17);

    const redLeftW = Math.round(width * YELLOW_MIN);
    const yellowLeftW = Math.round(width * (GREEN_MIN - YELLOW_MIN));
    const greenW = Math.round(width * (GREEN_MAX - GREEN_MIN));
    const yellowRightW = Math.round(width * (YELLOW_MAX - GREEN_MAX));
    const redRightW = width - (redLeftW + yellowLeftW + greenW + yellowRightW);

    let xPos = left;
    this.add.rectangle(xPos, y, redLeftW, barH, 0xb93228, 1).setOrigin(0, 0.5).setDepth(18);
    xPos += redLeftW;
    this.add.rectangle(xPos, y, yellowLeftW, barH, 0xe0a422, 1).setOrigin(0, 0.5).setDepth(18);
    xPos += yellowLeftW;
    this.add.rectangle(xPos, y, greenW, barH, 0x29b864, 1).setOrigin(0, 0.5).setDepth(18);
    xPos += greenW;
    this.add.rectangle(xPos, y, yellowRightW, barH, 0xe0a422, 1).setOrigin(0, 0.5).setDepth(18);
    xPos += yellowRightW;
    this.add.rectangle(xPos, y, redRightW, barH, 0xb93228, 1).setOrigin(0, 0.5).setDepth(18);

    // Bullseye notch
    this.add.rectangle(cx, y, 2, barH, 0xffffff, 0.65).setDepth(19);

    // Oscillating needle + pointers
    const halfNeedleH = Math.floor(barH / 2) + 3;
    const needle = this.add
      .rectangle(0, 0, 5, halfNeedleH * 2, 0xffffff, 1)
      .setStrokeStyle(2, 0x160e0a);

    const pointers = this.add.graphics();
    pointers.fillStyle(0xffe478, 1);
    pointers.lineStyle(1.5, 0x160e0a, 1);
    const topTipY = -(halfNeedleH - 1);
    const topBaseY = topTipY - 6;
    pointers.beginPath();
    pointers.moveTo(-4, topBaseY);
    pointers.lineTo(4, topBaseY);
    pointers.lineTo(0, topTipY);
    pointers.closePath();
    pointers.fillPath();
    pointers.strokePath();

    const botTipY = halfNeedleH - 1;
    const botBaseY = botTipY + 6;
    pointers.beginPath();
    pointers.moveTo(-4, botBaseY);
    pointers.lineTo(4, botBaseY);
    pointers.lineTo(0, botTipY);
    pointers.closePath();
    pointers.fillPath();
    pointers.strokePath();

    this.cursorContainer = this.add.container(left, y, [needle, pointers]).setDepth(20);

    this.add
      .text(cx, y + 21, 'MERAH: Meleset  |  KUNING: Goyang  |  HIJAU: Kena Telak', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#d9c09c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(19);

    this.hintText = this.add
      .text(cx, y + 36, '[SPACE] / [E] / [KLIK] Lempar Sendal', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#f7dc88',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(19);
  }

  private buildResultOverlay(cx: number, cy: number): void {
    const dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x0b0705, 0.62);
    const bg = this.add
      .rectangle(0, 0, 404, 126, 0x1d110a, 0.97)
      .setStrokeStyle(3, 0xe6b44c);
    const title = this.add
      .text(0, -28, '', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffea8a',
      })
      .setOrigin(0.5, 0.5)
      .setName('title');
    const sub = this.add
      .text(0, 10, '', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#f2e4cc',
        align: 'center',
        wordWrap: { width: 364 },
      })
      .setOrigin(0.5, 0.5)
      .setName('sub');
    const prompt = this.add
      .text(0, 44, 'Kembali ke lapangan...', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#b8a082',
      })
      .setOrigin(0.5, 0.5)
      .setName('prompt');

    this.resultOverlay = this.add
      .container(cx, cy - 8, [dim, bg, title, sub, prompt])
      .setDepth(30)
      .setVisible(false);
  }

  private setupInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.spaceKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.interactKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      this.escKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

      this.spaceKey.on('down', this.handlePrimaryAction, this);
      this.interactKey.on('down', this.handlePrimaryAction, this);
      this.escKey.on('down', this.handleCancel, this);
    }

    this.input.on('pointerdown', this.handlePointerDown, this);
  }

  private cleanupScene(): void {
    this.spaceKey?.off('down', this.handlePrimaryAction, this);
    this.interactKey?.off('down', this.handlePrimaryAction, this);
    this.escKey?.off('down', this.handleCancel, this);
    this.input.off('pointerdown', this.handlePointerDown, this);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.leftButtonDown()) {
      this.handlePrimaryAction();
    }
  }

  private handlePrimaryAction(): void {
    if (this.time.now < this.inputLockUntil) return;

    if (this.phase === 'PLAYER_AIM') {
      this.executeThrow('PLAYER', this.cursorT);
      return;
    }

    if (
      this.phase === 'RESULT' &&
      this.resolvedPlayerRole &&
      this.time.now - this.resultShownAt >= 600
    ) {
      this.finishAndReturn(this.resolvedPlayerRole);
    }
  }

  private handleCancel(): void {
    if (this.phase === 'CLOSING') return;
    if (this.phase === 'RESULT' && this.resolvedPlayerRole) {
      this.finishAndReturn(this.resolvedPlayerRole);
      return;
    }

    this.phase = 'CLOSING';
    audioEngine.sfxInteract();
    this.game.events.emit('ui:set-hud-visible', true);
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }

  private advanceCursor(dt: number): void {
    this.cursorT += this.cursorDir * this.cursorSpeed * dt;
    if (this.cursorT >= 1) {
      this.cursorT = 1;
      this.cursorDir = -1;
    } else if (this.cursorT <= 0) {
      this.cursorT = 0;
      this.cursorDir = 1;
    }
  }

  private updateCursorVisual(): void {
    this.cursorContainer.x = Math.round(this.barLeft + this.cursorT * this.barWidth);
  }

  private evaluateZone(t: number): HitQuality {
    if (t >= GREEN_MIN && t <= GREEN_MAX) return 'HIT';
    if (t >= YELLOW_MIN && t <= YELLOW_MAX) return 'WOBBLE';
    return 'MISS';
  }

  private updateTurnBanner(turn: 'PLAYER' | 'AI'): void {
    this.roundText.setText(`RONDE ${this.round}`);
    if (turn === 'PLAYER') {
      this.turnBadgeBg.setFillStyle(0x205d3a, 1).setStrokeStyle(1, 0x76e0a2);
      this.turnBadgeText.setText('GILIRAN KAMU').setColor('#ecfff4');
      this.hintText.setText('[SPACE] / [E] / [KLIK] Lempar Sendal').setColor('#f7dc88');
    } else {
      this.turnBadgeBg.setFillStyle(0x7c231c, 1).setStrokeStyle(1, 0xf29f6d);
      this.turnBadgeText.setText('GILIRAN REHAN').setColor('#ffece4');
      this.hintText.setText('Rehan sedang membidik tumpukan kaleng...').setColor('#e3b79a');
    }
  }

  private startPlayerTurn(): void {
    this.phase = 'PLAYER_AIM';
    this.cursorSpeed = Math.min(1.68, 1.18 + (this.round - 1) * 0.1);
    this.resetPropsForNextThrow();
    this.updateTurnBanner('PLAYER');
  }

  private startAiTurn(): void {
    this.phase = 'AI_AIM';
    this.cursorSpeed = Math.min(1.65, 1.15 + (this.round - 1) * 0.08);
    this.resetPropsForNextThrow();
    this.updateTurnBanner('AI');

    // Fair ~58% hit chance for AI
    const roll = Math.random();
    if (roll < AI_HIT_CHANCE) {
      this.aiTargetT = Phaser.Math.FloatBetween(GREEN_MIN + 0.015, GREEN_MAX - 0.015);
    } else if (roll < AI_HIT_CHANCE + AI_WOBBLE_CHANCE) {
      this.aiTargetT =
        Math.random() < 0.5
          ? Phaser.Math.FloatBetween(YELLOW_MIN + 0.015, GREEN_MIN - 0.015)
          : Phaser.Math.FloatBetween(GREEN_MAX + 0.015, YELLOW_MAX - 0.015);
    } else {
      this.aiTargetT =
        Math.random() < 0.5
          ? Phaser.Math.FloatBetween(0.06, YELLOW_MIN - 0.03)
          : Phaser.Math.FloatBetween(YELLOW_MAX + 0.03, 0.94);
    }

    this.aiWaitStartedAt = this.time.now;
    this.aiStopAtMs = this.time.now + Phaser.Math.Between(650, 1050);
  }

  private resetPropsForNextThrow(): void {
    this.flyingCans = [];
    this.cansSprite
      .setTexture('kaleng-stack')
      .setAngle(0)
      .setPosition(this.canX, this.canY - 2)
      .setVisible(true);
    this.canShadow.setVisible(true);
    this.sandalSprite.setVisible(false).setAngle(0).setScale(2.5).setAlpha(1);
    this.sandalShadow.setVisible(false);
  }

  private executeThrow(thrower: 'PLAYER' | 'AI', cursorValue: number): void {
    this.phase = 'THROWING';
    const quality = this.evaluateZone(cursorValue);
    audioEngine.sfxThrow();

    if (thrower === 'PLAYER') {
      this.handThrowAnim = 1.0;
    }

    // Target landing coordinates in perspective depth around the tin can stack
    let landX = this.canX;
    let landY = this.canY + 4;
    if (quality === 'WOBBLE') {
      landX = this.canX + (cursorValue < 0.5 ? -20 : 20);
      landY = this.canY + 8;
    } else if (quality === 'MISS') {
      landX = this.canX + (cursorValue < 0.5 ? -74 : 74);
      landY = this.canY + 14;
    }

    // Launch from Rizal's foreground POV hand (player) or from lower-left-side (Rehan's throw!)
    const swayOffset = (cursorValue - 0.5) * 44;
    const startX = thrower === 'PLAYER' ? this.throwOriginX + swayOffset * 0.4 : 184;
    const startY = thrower === 'PLAYER' ? this.throwOriginY : 276;
    const startScale = thrower === 'PLAYER' ? 2.85 : 2.35;
    const endScale = 1.18;

    const midX = (startX + landX) * 0.5;
    const midY = Math.min(startY, landY) - 82;

    this.sandalSprite.setPosition(startX, startY).setScale(startScale).setAlpha(1).setVisible(true);
    this.sandalShadow.setPosition(startX, startY + 26).setScale(1.4).setVisible(true);

    const arcProgress = { t: 0 };
    this.tweens.add({
      targets: arcProgress,
      t: 1,
      duration: 440,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const u = arcProgress.t;
        const inv = 1 - u;
        // 3D parabolic flight path shrinking into perspective depth
        const px = inv * inv * startX + 2 * inv * u * midX + u * u * landX;
        const py = inv * inv * startY + 2 * inv * u * midY + u * u * landY;
        const sc = Phaser.Math.Linear(startScale, endScale, u);
        this.sandalSprite.setPosition(px, py);
        this.sandalSprite.setScale(sc);
        this.sandalSprite.setAngle(u * (thrower === 'PLAYER' ? -620 : 620));

        // Ground shadow tracks straight along the dirt floor underneath
        const shX = Phaser.Math.Linear(startX, landX, u);
        const shY = Phaser.Math.Linear(startY + 24, landY + 14, u);
        this.sandalShadow.setPosition(shX, shY);
        this.sandalShadow.setScale(Phaser.Math.Linear(1.3, 0.72, u));
      },
      onComplete: () => {
        this.resolveImpact(thrower, quality, landX, landY);
      },
    });
  }

  private resolveImpact(
    thrower: 'PLAYER' | 'AI',
    quality: HitQuality,
    impactX: number,
    impactY: number
  ): void {
    this.spawnDustBurst(impactX, impactY + 8, quality);

    if (quality === 'HIT') {
      audioEngine.sfxCanHit(true);
      this.cansSprite.setTexture('kaleng-fallen').setPosition(this.canX, this.canY + 12);
      this.spawnScatteredCans(this.canX, this.canY - 2);
      this.cameras.main.shake(210, 0.014);
      this.showFeedback('KENA TELAK! KALENG BERHAMBURAN!', '#6eff9d');

      // Rehan & Farel jump in reaction
      if (this.rehanSprite) {
        this.tweens.add({
          targets: this.rehanSprite,
          y: this.canY + 4,
          duration: 130,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
      }
      if (this.farelSprite) {
        this.tweens.add({
          targets: this.farelSprite,
          y: this.canY - 4,
          duration: 140,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
      }

      // Sandal ricochets slightly after impact
      this.tweens.add({
        targets: this.sandalSprite,
        x: impactX + (thrower === 'PLAYER' ? -24 : 24),
        y: impactY + 14,
        angle: this.sandalSprite.angle + 110,
        duration: 240,
        ease: 'Quad.easeOut',
      });

      // First to knock cans down becomes HIDER; loser becomes SEEKER
      const playerRole: SipakRole = thrower === 'PLAYER' ? 'HIDER' : 'SEEKER';
      this.time.delayedCall(760, () => {
        this.showResultBanner(playerRole);
      });
      return;
    }

    audioEngine.sfxCanMiss();

    if (quality === 'WOBBLE') {
      this.cansSprite.setTexture('kaleng-wobble');
      this.showFeedback('NYARIS! KALENG GOYANG!', '#ffd666');
      this.tweens.add({
        targets: this.cansSprite,
        angle: { from: -12, to: 12 },
        duration: 80,
        yoyo: true,
        repeat: 3,
        onComplete: () => {
          this.cansSprite.setAngle(0).setTexture('kaleng-stack');
        },
      });
    } else {
      this.showFeedback('MELESET!', '#ff8078');
    }

    // Sandal skids slightly into dirt
    this.tweens.add({
      targets: this.sandalSprite,
      x: impactX + (impactX < this.canX ? -18 : 18),
      y: impactY + 12,
      alpha: 0.85,
      duration: 240,
      ease: 'Quad.easeOut',
    });

    this.phase = 'BETWEEN_TURNS';
    this.time.delayedCall(920, () => {
      if (this.phase === 'CLOSING') return;
      if (thrower === 'PLAYER') {
        this.startAiTurn();
      } else {
        this.round += 1;
        this.startPlayerTurn();
      }
    });
  }

  private spawnScatteredCans(originX: number, originY: number): void {
    const tints = [0xd4dce0, 0xc74238, 0xe8b948, 0x3b86b8, 0xb8c4cc, 0xd85741];
    this.flyingCans = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 55 + i * 24 + Phaser.Math.Between(-15, 20);
      this.flyingCans.push({
        x: originX + Phaser.Math.Between(-8, 8),
        y: originY - i * 4,
        vx: side * spread,
        vy: -Phaser.Math.Between(115, 210),
        angle: Phaser.Math.FloatBetween(0, Math.PI * 2),
        vAngle: side * Phaser.Math.FloatBetween(8, 16),
        groundY: originY + Phaser.Math.Between(12, 34),
        bounces: 0,
        w: 11,
        h: 14,
        tint: tints[i % tints.length],
      });
    }
  }

  private spawnDustBurst(x: number, y: number, quality: HitQuality): void {
    const count = quality === 'HIT' ? 18 : quality === 'WOBBLE' ? 10 : 8;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Phaser.Math.FloatBetween(-0.25, 0.25);
      const spd = Phaser.Math.Between(28, quality === 'HIT' ? 115 : 64);
      const isSpark = quality === 'HIT' && i % 3 === 0;
      this.dustPuffs.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55 - Phaser.Math.Between(20, 65),
        r: isSpark ? 3 : Phaser.Math.Between(4, 7),
        color: isSpark ? 0xffe985 : i % 2 === 0 ? 0xd9b88c : 0xb58d5e,
        lifeMs: 0,
        maxLifeMs: Phaser.Math.Between(260, 480),
      });
    }
  }

  private updatePhysics(dtMs: number, dt: number): void {
    for (const c of this.flyingCans) {
      if (c.bounces >= 2 && Math.abs(c.vx) < 4) continue;
      c.vy += 580 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.angle += c.vAngle * dt;

      if (c.y >= c.groundY) {
        c.y = c.groundY;
        c.bounces += 1;
        c.vy = -Math.abs(c.vy) * 0.42;
        c.vx *= 0.62;
        c.vAngle *= 0.55;
        if (c.bounces <= 2) {
          this.dustPuffs.push({
            x: c.x,
            y: c.y + 4,
            vx: Phaser.Math.Between(-20, 20),
            vy: -Phaser.Math.Between(10, 24),
            r: 4,
            color: 0xd6b58a,
            lifeMs: 0,
            maxLifeMs: 220,
          });
        }
      }
    }

    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.lifeMs += dtMs;
      if (p.lifeMs >= p.maxLifeMs) {
        this.dustPuffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
  }

  private renderDynamicLayers(): void {
    const g = this.dynamicGraphics;
    g.clear();

    // 1. Live 3D POV Aiming Reticle over midground target plane during PLAYER_AIM or AI_AIM
    if (this.phase === 'PLAYER_AIM' || this.phase === 'AI_AIM') {
      const quality = this.evaluateZone(this.cursorT);
      const reticleX = this.canX + (this.cursorT - 0.5) * 188;
      const reticleY = this.canY - 2 + Math.sin(this.elapsedSec * 6) * 1.5;
      const col = quality === 'HIT' ? 0x5eff9a : quality === 'WOBBLE' ? 0xffd65c : 0xff6b6b;
      const pulse = quality === 'HIT' ? 1.12 + Math.sin(this.elapsedSec * 14) * 0.08 : 1;
      const r = 16 * pulse;

      // Subtle dotted parabolic trajectory preview from foreground hand to reticle (player only)
      if (this.phase === 'PLAYER_AIM') {
        const sx = this.throwOriginX + (this.cursorT - 0.5) * 18;
        const sy = this.throwOriginY - 22;
        const mx = (sx + reticleX) * 0.5;
        const my = Math.min(sy, reticleY) - 44;
        g.fillStyle(col, 0.45);
        for (let i = 1; i <= 6; i++) {
          const u = i / 7;
          const inv = 1 - u;
          const dx = inv * inv * sx + 2 * inv * u * mx + u * u * reticleX;
          const dy = inv * inv * sy + 2 * inv * u * my + u * u * reticleY;
          g.fillCircle(dx, dy, 2.2 - u * 0.8);
        }
      }

      // Crisp aiming crosshair ring
      g.lineStyle(2, col, 0.92);
      g.strokeCircle(reticleX, reticleY, r);
      g.lineBetween(reticleX - r - 6, reticleY, reticleX - r + 4, reticleY);
      g.lineBetween(reticleX + r - 4, reticleY, reticleX + r + 6, reticleY);
      g.lineBetween(reticleX, reticleY - r - 6, reticleX, reticleY - r + 4);
      g.lineBetween(reticleX, reticleY + r - 4, reticleX, reticleY + r + 6);
      g.fillStyle(col, 0.85);
      g.fillCircle(reticleX, reticleY, 2.5);
    }

    // 2. Physically scattering flying tin cans (on HIT!)
    for (const c of this.flyingCans) {
      // Ground shadow under each flying tin can
      g.fillStyle(0x3a2414, 0.35);
      g.fillEllipse(c.x, c.groundY + 5, 14, 5);

      const cos = Math.cos(c.angle);
      const sin = Math.sin(c.angle);
      const hw = c.w * 0.5;
      const hh = c.h * 0.5;
      const pts = [
        new Phaser.Geom.Point(c.x + (-hw * cos - -hh * sin), c.y + (-hw * sin + -hh * cos)),
        new Phaser.Geom.Point(c.x + (hw * cos - -hh * sin), c.y + (hw * sin + -hh * cos)),
        new Phaser.Geom.Point(c.x + (hw * cos - hh * sin), c.y + (hw * sin + hh * cos)),
        new Phaser.Geom.Point(c.x + (-hw * cos - hh * sin), c.y + (-hw * sin + hh * cos)),
      ];
      g.fillStyle(c.tint, 1);
      g.fillPoints(pts, true);
      g.lineStyle(1.5, 0x24160e, 1);
      g.strokePoints(pts, true);
    }

    // 3. Dust puffs & impact sparks
    for (const p of this.dustPuffs) {
      const alpha = Math.max(0, 1 - p.lifeMs / p.maxLifeMs);
      g.fillStyle(p.color, alpha);
      g.fillCircle(p.x, p.y, p.r * (0.6 + (p.lifeMs / p.maxLifeMs) * 0.6));
    }

    // 4. Foreground First-Person POV Throwing Hand gripping rubber sandal (sendal jepit!)
    this.drawPovThrowingHand();
  }

  private drawPovThrowingHand(): void {
    const hg = this.handGraphics;
    hg.clear();

    // Only draw Rizal's foreground hand on player's turn (or follow-through right after throwing)
    const showHoldingSandal = this.phase === 'PLAYER_AIM';
    const showFollowThrough = this.handThrowAnim > 0;
    if (!showHoldingSandal && !showFollowThrough) return;

    const swayX = (this.cursorT - 0.5) * 34;
    const idleBob = Math.sin(this.elapsedSec * 3.4) * 3;
    const flick = this.handThrowAnim; // 1 -> 0

    const baseX = VIEW_W - 118 + swayX - flick * 36;
    const baseY = VIEW_H - 18 + idleBob - flick * 44;

    // Forearm entering from bottom-right edge
    hg.fillStyle(0x2b180e, 1);
    hg.fillRoundedRect(baseX + 8, baseY - 22, 34, 62, 10);
    hg.fillStyle(0xd8a272, 1);
    hg.fillRoundedRect(baseX + 11, baseY - 19, 28, 58, 8);
    hg.fillStyle(0xe8ba8e, 0.85);
    hg.fillRoundedRect(baseX + 13, baseY - 17, 10, 50, 5);
    // Cuff of Rizal's sleeve
    hg.fillStyle(0x283240, 1);
    hg.fillRoundedRect(baseX + 10, baseY + 14, 34, 28, 6);
    hg.fillStyle(0xd9a441, 1);
    hg.fillRect(baseX + 10, baseY + 14, 34, 3);

    // Rubber sandal (sendal jepit!) held poised in hand before launch
    if (showHoldingSandal) {
      const sx = baseX - 4;
      const sy = baseY - 46;
      // Dark outline
      hg.fillStyle(0x24160e, 1);
      hg.fillRoundedRect(sx - 18, sy - 24, 36, 54, 14);
      // Classic cream/white rubber footbed
      hg.fillStyle(0xf6f1e3, 1);
      hg.fillRoundedRect(sx - 15, sy - 21, 30, 48, 12);
      // Blue-teal rubber sole edge & classic Y-strap
      hg.fillStyle(0x2a7fb8, 1);
      hg.fillRect(sx - 14, sy + 20, 28, 5);
      hg.lineStyle(4.5, 0x2a7fb8, 1);
      hg.lineBetween(sx, sy - 9, sx - 11, sy + 11);
      hg.lineBetween(sx, sy - 9, sx + 11, sy + 11);
      hg.fillStyle(0x1b5a85, 1);
      hg.fillCircle(sx, sy - 9, 3.5);
    }

    // Gripping fingers & thumb wrapping around the sandal / opening on flick
    hg.fillStyle(0x2b180e, 1);
    hg.fillRoundedRect(baseX - 10, baseY - 36, 36, 28, 10);
    hg.fillStyle(0xd8a272, 1);
    hg.fillRoundedRect(baseX - 7, baseY - 33, 30, 22, 8);
    // Thumb gripping front edge
    hg.fillStyle(0x2b180e, 1);
    hg.fillEllipse(baseX - 10, baseY - 24, 16, 11);
    hg.fillStyle(0xe6b68a, 1);
    hg.fillEllipse(baseX - 10, baseY - 24, 12, 8);
  }

  private showFeedback(message: string, color: string): void {
    this.tweens.killTweensOf(this.feedbackText);
    this.feedbackText.setText(message).setColor(color).setAlpha(1).setScale(0.75);

    this.tweens.add({
      targets: this.feedbackText,
      scale: 1,
      duration: 180,
      ease: 'Back.easeOut',
    });

    this.tweens.add({
      targets: this.feedbackText,
      alpha: 0,
      delay: 640,
      duration: 240,
    });
  }

  private showResultBanner(playerRole: SipakRole): void {
    if (this.phase === 'CLOSING') return;
    this.phase = 'RESULT';
    this.resolvedPlayerRole = playerRole;
    this.resultShownAt = this.time.now;

    const title = this.resultOverlay.getByName('title') as Phaser.GameObjects.Text;
    const sub = this.resultOverlay.getByName('sub') as Phaser.GameObjects.Text;

    if (playerRole === 'HIDER') {
      title.setText('KAMU JADI PENGUMPET!').setColor('#70ff9f');
      sub.setText(
        'Kaleng roboh! Kamu punya 8 detik untuk berlari dan mencari tempat sembunyi.'
      );
    } else {
      title.setText('KAMU JADI PENCARI!').setColor('#ff9b6a');
      sub.setText(
        'Rehan merobohkan kaleng! Tunggu 8 detik, lalu kejar dan tangkap lawan dengan [E].'
      );
    }

    this.resultOverlay.setVisible(true).setScale(0.85).setAlpha(0);
    this.tweens.add({
      targets: this.resultOverlay,
      scale: 1,
      alpha: 1,
      duration: 220,
      ease: 'Back.easeOut',
    });

    this.time.delayedCall(1750, () => {
      if (this.phase === 'RESULT' && this.resolvedPlayerRole) {
        this.finishAndReturn(this.resolvedPlayerRole);
      }
    });
  }

  private finishAndReturn(playerRole: SipakRole): void {
    if (this.phase === 'CLOSING') return;
    this.phase = 'CLOSING';
    this.game.events.emit('ui:set-hud-visible', true);
    this.game.events.emit('outdoor:sipak-throw-result', { playerRole });
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }
}
