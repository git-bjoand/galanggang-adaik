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

const GREEN_MIN = 0.43;
const GREEN_MAX = 0.57;
const YELLOW_MIN = 0.30;
const YELLOW_MAX = 0.70;

const AI_HIT_CHANCE = 0.58;
const AI_WOBBLE_CHANCE = 0.24;

export class SipakTekongThrowScene extends Phaser.Scene {
  private phase: ThrowPhase = 'PLAYER_AIM';
  private round = 1;
  private cursorT = 0.08;
  private cursorDir = 1;
  private cursorSpeed = 1.18;

  private inputLockUntil = 0;
  private aiStopAtMs = 0;
  private aiTargetT = 0.5;
  private aiWaitStartedAt = 0;
  private resultShownAt = 0;
  private resolvedPlayerRole: SipakRole | null = null;

  // Layout coordinates
  private barLeft = 0;
  private barWidth = 340;
  private barY = 0;
  private canX = 0;
  private canY = 0;
  private throwOriginX = 0;
  private throwOriginY = 0;

  // Scene display objects
  private cansSprite!: Phaser.GameObjects.Image;
  private sandalSprite!: Phaser.GameObjects.Image;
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
    this.cursorT = 0.08;
    this.cursorDir = 1;
    this.cursorSpeed = 1.18;
    this.inputLockUntil = this.time.now + 260;
    this.aiStopAtMs = 0;
    this.aiTargetT = 0.5;
    this.aiWaitStartedAt = 0;
    this.resultShownAt = 0;
    this.resolvedPlayerRole = null;

    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.game.events.emit('ui:set-hud-visible', false);

    const w = 640;
    const h = 360;
    const cx = Math.floor(w / 2);
    const cy = Math.floor(h / 2);

    this.barWidth = 340;
    this.barLeft = cx - Math.floor(this.barWidth / 2);
    this.barY = cy + 86;

    this.throwOriginX = cx - 128;
    this.throwOriginY = cy + 16;
    this.canX = cx + 108;
    this.canY = cy + 6;

    this.buildBackdropAndFrame(w, h, cx, cy);
    this.buildArenaStage(cx, cy);
    this.buildTimingBar(cx);
    this.buildResultOverlay(cx, cy);
    this.setupInputs();

    this.updateTurnBanner('PLAYER');
    this.updateCursorVisual();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupScene, this);
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;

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
  }

  private buildBackdropAndFrame(w: number, h: number, cx: number, cy: number): void {
    // Dimmed overlay over paused OutdoorScene
    this.add.rectangle(cx, cy, w, h, 0x0d0907, 0.76).setDepth(0);

    const panelW = 492;
    const panelH = 312;

    // Outer wooden Minang frame
    this.add
      .rectangle(cx, cy, panelW + 8, panelH + 8, 0xe6b44c, 1)
      .setDepth(1);
    this.add
      .rectangle(cx, cy, panelW + 4, panelH + 4, 0x8f241c, 1)
      .setDepth(2);
    this.add
      .rectangle(cx, cy, panelW, panelH, 0x261710, 1)
      .setDepth(3);

    // Header strip
    this.add
      .rectangle(cx, cy - 134, panelW - 12, 30, 0x3b2216, 1)
      .setStrokeStyle(1, 0x9b6b34)
      .setDepth(4);

    this.add
      .text(cx - 226, cy - 134, 'SIPAK TEKONG — LEMPAR SENDAL', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f8e4a8',
      })
      .setOrigin(0, 0.5)
      .setDepth(5);

    this.add
      .text(cx + 226, cy - 134, '[ESC] Batal', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#d9b589',
      })
      .setOrigin(1, 0.5)
      .setDepth(5);

    // Round & Turn badge row
    this.roundText = this.add
      .text(cx - 226, cy - 104, 'RONDE 1', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#d6bc93',
      })
      .setOrigin(0, 0.5)
      .setDepth(5);

    this.turnBadgeBg = this.add
      .rectangle(cx, cy - 104, 196, 22, 0x205d3a, 1)
      .setStrokeStyle(1, 0x76e0a2)
      .setDepth(4);

    this.turnBadgeText = this.add
      .text(cx, cy - 104, 'GILIRAN KAMU', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ecfff4',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(5);
  }

  private buildArenaStage(cx: number, cy: number): void {
    const stageW = 452;
    const stageH = 148;
    const stageY = cy - 16;
    const stageLeft = cx - Math.floor(stageW / 2);
    const stageRight = cx + Math.floor(stageW / 2);
    const stageTop = stageY - Math.floor(stageH / 2);
    const horizonY = stageY - 12;
    const groundH = stageY + Math.floor(stageH / 2) - horizonY;

    // Layered pixel sky gradient filling full stage width
    const sky = this.add.graphics().setDepth(4);
    sky.fillStyle(0x74abd0, 1);
    sky.fillRect(stageLeft, stageTop, stageW, 22);
    sky.fillStyle(0x93c3dc, 1);
    sky.fillRect(stageLeft, stageTop + 22, stageW, 20);
    sky.fillStyle(0xbedad9, 1);
    sky.fillRect(stageLeft, stageTop + 42, stageW, horizonY - (stageTop + 42));

    // Soft pixel clouds
    sky.fillStyle(0xedf5f4, 0.85);
    sky.fillRect(cx - 162, stageTop + 10, 44, 6);
    sky.fillRect(cx - 152, stageTop + 6, 26, 4);
    sky.fillRect(cx + 96, stageTop + 14, 52, 6);
    sky.fillRect(cx + 108, stageTop + 10, 28, 4);

    // Distant Bukit Barisan mountain ridge spanning full stageW
    const backdrop = this.add.graphics().setDepth(5);
    backdrop.fillStyle(0x638a7c, 1);
    backdrop.beginPath();
    backdrop.moveTo(stageLeft, horizonY);
    backdrop.lineTo(stageLeft, horizonY - 22);
    backdrop.lineTo(stageLeft + 54, horizonY - 34);
    backdrop.lineTo(stageLeft + 124, horizonY - 26);
    backdrop.lineTo(stageLeft + 196, horizonY - 40);
    backdrop.lineTo(stageLeft + 276, horizonY - 27);
    backdrop.lineTo(stageLeft + 356, horizonY - 36);
    backdrop.lineTo(stageLeft + 412, horizonY - 24);
    backdrop.lineTo(stageRight, horizonY - 28);
    backdrop.lineTo(stageRight, horizonY);
    backdrop.closePath();
    backdrop.fillPath();

    // Full-width lush Minang village treeline (zero side gaps)
    backdrop.fillStyle(0x314f32, 1);
    backdrop.fillRect(stageLeft, horizonY - 16, stageW, 16);

    const canopyOffsets = [
      12, 34, 58, 84, 108, 134, 158, 182, 210, 240, 268, 294, 320, 346, 372, 398, 422, 442,
    ];
    for (let i = 0; i < canopyOffsets.length; i++) {
      const tx = stageLeft + canopyOffsets[i];
      const r = i % 3 === 0 ? 12 : i % 2 === 0 ? 10 : 8;
      backdrop.fillStyle(i % 2 === 0 ? 0x3b6038 : 0x48703f, 1);
      backdrop.fillCircle(tx, horizonY - 14 - (i % 2) * 3, r);
    }

    // Flanking coconut palm silhouettes on left & right horizon edges
    const drawPalm = (px: number, lean: number): void => {
      backdrop.fillStyle(0x2c422a, 1);
      backdrop.fillRect(px - 2, horizonY - 32, 4, 32);
      backdrop.fillRect(px - 2 + lean, horizonY - 40, 3, 10);
      const topX = px + lean;
      const topY = horizonY - 40;
      backdrop.lineStyle(2, 0x2c422a, 1);
      backdrop.lineBetween(topX, topY, topX - 13, topY - 4);
      backdrop.lineBetween(topX, topY, topX - 11, topY + 5);
      backdrop.lineBetween(topX, topY, topX + 13, topY - 3);
      backdrop.lineBetween(topX, topY, topX + 11, topY + 6);
      backdrop.lineBetween(topX, topY, topX + lean * 2, topY - 9);
    };
    drawPalm(stageLeft + 28, 2);
    drawPalm(stageRight - 28, -2);

    // Sculpted curved Rumah Gadang gonjong silhouette on horizon
    const rgX = cx - 8;
    const rgBaseY = horizonY;

    // Wooden stilts & carved wall body
    backdrop.fillStyle(0x3a2318, 1);
    backdrop.fillRect(rgX - 28, rgBaseY - 17, 56, 13);
    backdrop.fillStyle(0x28170f, 1);
    backdrop.fillRect(rgX - 24, rgBaseY - 4, 4, 4);
    backdrop.fillRect(rgX - 8, rgBaseY - 4, 4, 4);
    backdrop.fillRect(rgX + 4, rgBaseY - 4, 4, 4);
    backdrop.fillRect(rgX + 20, rgBaseY - 4, 4, 4);

    // Warm golden windows & carved fascia trim
    backdrop.fillStyle(0xc89643, 1);
    backdrop.fillRect(rgX - 28, rgBaseY - 17, 56, 2);
    backdrop.fillStyle(0xf0c76e, 0.9);
    backdrop.fillRect(rgX - 18, rgBaseY - 12, 6, 5);
    backdrop.fillRect(rgX - 3, rgBaseY - 12, 6, 5);
    backdrop.fillRect(rgX + 12, rgBaseY - 12, 6, 5);

    // Sweeping multi-tiered concave Minang gonjong roof silhouette (4 curved horns)
    backdrop.fillStyle(0x241714, 1);
    backdrop.beginPath();
    backdrop.moveTo(rgX - 36, rgBaseY - 16);
    backdrop.lineTo(rgX - 44, rgBaseY - 38);
    backdrop.lineTo(rgX - 32, rgBaseY - 25);
    backdrop.lineTo(rgX - 22, rgBaseY - 23);
    backdrop.lineTo(rgX - 16, rgBaseY - 34);
    backdrop.lineTo(rgX - 8, rgBaseY - 23);
    backdrop.lineTo(rgX, rgBaseY - 21);
    backdrop.lineTo(rgX + 8, rgBaseY - 23);
    backdrop.lineTo(rgX + 16, rgBaseY - 34);
    backdrop.lineTo(rgX + 22, rgBaseY - 23);
    backdrop.lineTo(rgX + 32, rgBaseY - 25);
    backdrop.lineTo(rgX + 44, rgBaseY - 38);
    backdrop.lineTo(rgX + 36, rgBaseY - 16);
    backdrop.closePath();
    backdrop.fillPath();

    // Subtle ridge highlight along gonjong tips
    backdrop.lineStyle(1, 0x6f5547, 0.8);
    backdrop.lineBetween(rgX - 44, rgBaseY - 38, rgX - 32, rgBaseY - 25);
    backdrop.lineBetween(rgX + 44, rgBaseY - 38, rgX + 32, rgBaseY - 25);

    // Warm village dirt plaza ground with subtle soil texture & grass verge
    const ground = this.add.graphics().setDepth(5);
    ground.fillStyle(0xc89e6d, 1);
    ground.fillRect(stageLeft, horizonY, stageW, groundH);

    // Grass verge strip along horizon line
    ground.fillStyle(0x52783e, 1);
    ground.fillRect(stageLeft, horizonY, stageW, 5);
    ground.fillStyle(0x9b7448, 1);
    ground.fillRect(stageLeft, horizonY + 5, stageW, 3);

    // Subtle depth gradient & worn dirt patches
    ground.fillStyle(0xbc905e, 0.45);
    ground.fillRect(stageLeft, horizonY + 8, stageW, 14);
    ground.fillStyle(0xd5af80, 0.5);
    ground.fillEllipse(cx - 24, horizonY + 46, 170, 26);
    ground.fillEllipse(this.canX, this.canY + 26, 94, 24);
    ground.fillStyle(0xb38554, 0.4);
    ground.fillEllipse(cx - 148, horizonY + 66, 90, 18);
    ground.fillEllipse(cx + 150, horizonY + 22, 82, 14);

    // Deterministic pixel pebbles & grass tufts for crisp tactile dirt texture
    const pebbles: Array<[number, number, number]> = [
      [-196, 22, 2], [-172, 54, 3], [-140, 34, 2], [-96, 68, 2],
      [-64, 28, 3], [-22, 62, 2], [18, 30, 2], [44, 72, 3],
      [78, 20, 2], [136, 66, 2], [174, 38, 3], [202, 60, 2],
      [-118, 16, 2], [2, 18, 2], [164, 16, 2], [-42, 74, 2],
    ];
    for (let i = 0; i < pebbles.length; i++) {
      const [ox, oy, sz] = pebbles[i];
      ground.fillStyle(i % 2 === 0 ? 0xa3784a : 0xdebe93, 0.75);
      ground.fillRect(cx + ox, horizonY + oy, sz, 2);
    }

    // Tiny grass tufts along top dirt verge
    ground.fillStyle(0x688f4c, 1);
    for (let gx = stageLeft + 10; gx < stageRight - 10; gx += 26) {
      ground.fillRect(gx, horizonY + 3, 4, 2);
      ground.fillRect(gx + 10, horizonY + 4, 3, 2);
    }

    // Stage border
    this.add
      .rectangle(cx, stageY, stageW, stageH)
      .setStrokeStyle(2, 0x6b4528)
      .setDepth(6);

    // Chalk circle around tin cans & throw line
    const markings = this.add.graphics().setDepth(6);
    markings.lineStyle(2, 0xf2e6d0, 0.65);
    markings.strokeEllipse(this.canX, this.canY + 26, 66, 22);
    markings.lineBetween(
      this.throwOriginX + 28,
      this.throwOriginY - 14,
      this.throwOriginX + 28,
      this.throwOriginY + 28,
    );

    // Can ground shadow
    this.add
      .ellipse(this.canX, this.canY + 26, 44, 12, 0x422916, 0.45)
      .setDepth(7);

    // Tin can stack sprite
    this.cansSprite = this.add
      .image(this.canX, this.canY, 'kaleng-stack')
      .setScale(2)
      .setDepth(8);

    // Sandal projectile sprite
    this.sandalSprite = this.add
      .image(this.throwOriginX, this.throwOriginY, 'sandal')
      .setScale(2)
      .setDepth(10);

    // Floating feedback text inside stage
    this.feedbackText = this.add
      .text(cx, stageY - 44, '', {
        fontFamily: 'monospace',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fff6d6',
        stroke: '#1d110a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(14)
      .setAlpha(0);
  }

  private buildTimingBar(cx: number): void {
    const barH = 22;
    const left = this.barLeft;
    const width = this.barWidth;
    const y = this.barY;

    // Bar outer frame
    this.add
      .rectangle(cx, y, width + 8, barH + 8, 0x120b07, 1)
      .setStrokeStyle(2, 0xb88644)
      .setDepth(6);

    // Zone widths
    const redLeftW = Math.round(width * YELLOW_MIN);
    const yellowLeftW = Math.round(width * (GREEN_MIN - YELLOW_MIN));
    const greenW = Math.round(width * (GREEN_MAX - GREEN_MIN));
    const yellowRightW = Math.round(width * (YELLOW_MAX - GREEN_MAX));
    const redRightW = width - (redLeftW + yellowLeftW + greenW + yellowRightW);

    let xPos = left;
    // Left Red (Meleset)
    this.add.rectangle(xPos, y, redLeftW, barH, 0xb93228, 1).setOrigin(0, 0.5).setDepth(7);
    xPos += redLeftW;

    // Left Yellow (Nyaris / Goyang)
    this.add.rectangle(xPos, y, yellowLeftW, barH, 0xe0a422, 1).setOrigin(0, 0.5).setDepth(7);
    xPos += yellowLeftW;

    // Center Green (Kena Telak!)
    this.add.rectangle(xPos, y, greenW, barH, 0x29b864, 1).setOrigin(0, 0.5).setDepth(7);
    xPos += greenW;

    // Right Yellow (Nyaris / Goyang)
    this.add.rectangle(xPos, y, yellowRightW, barH, 0xe0a422, 1).setOrigin(0, 0.5).setDepth(7);
    xPos += yellowRightW;

    // Right Red (Meleset)
    this.add.rectangle(xPos, y, redRightW, barH, 0xb93228, 1).setOrigin(0, 0.5).setDepth(7);

    // Center bullseye notch
    this.add.rectangle(cx, y, 2, barH, 0xffffff, 0.55).setDepth(8);

    // Oscillating cursor needle + symmetrically centered top/bottom pointers via Graphics
    const halfNeedleH = Math.floor(barH / 2) + 3;
    const needle = this.add
      .rectangle(0, 0, 6, halfNeedleH * 2, 0xffffff, 1)
      .setStrokeStyle(2, 0x160e0a);

    const pointers = this.add.graphics();
    pointers.fillStyle(0xffe478, 1);
    pointers.lineStyle(1.5, 0x160e0a, 1);

    // Top pointer pointing down, exact symmetric vertices around x = 0
    const topTipY = -(halfNeedleH - 1);
    const topBaseY = topTipY - 7;
    pointers.beginPath();
    pointers.moveTo(-5, topBaseY);
    pointers.lineTo(5, topBaseY);
    pointers.lineTo(0, topTipY);
    pointers.closePath();
    pointers.fillPath();
    pointers.strokePath();

    // Bottom pointer pointing up, exact symmetric vertices around x = 0
    const botTipY = halfNeedleH - 1;
    const botBaseY = botTipY + 7;
    pointers.beginPath();
    pointers.moveTo(-5, botBaseY);
    pointers.lineTo(5, botBaseY);
    pointers.lineTo(0, botTipY);
    pointers.closePath();
    pointers.fillPath();
    pointers.strokePath();

    this.cursorContainer = this.add
      .container(left, y, [needle, pointers])
      .setDepth(12);

    // Zone legend + control hint with clean vertical separation below bottom pointer
    this.add
      .text(cx, y + 31, 'MERAH: Meleset  |  KUNING: Goyang  |  HIJAU: Kena Telak', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#d9c09c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(8);

    this.hintText = this.add
      .text(cx, y + 49, '[SPACE] / [E] / [KLIK] Lempar Sendal', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f7dc88',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(8);
  }

  private buildResultOverlay(cx: number, cy: number): void {
    const bg = this.add
      .rectangle(0, 0, 392, 118, 0x1d110a, 0.96)
      .setStrokeStyle(3, 0xe6b44c);
    const title = this.add
      .text(0, -24, '', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffea8a',
      })
      .setOrigin(0.5, 0.5)
      .setName('title');
    const sub = this.add
      .text(0, 12, '', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#f2e4cc',
        align: 'center',
        wordWrap: { width: 356 },
      })
      .setOrigin(0.5, 0.5)
      .setName('sub');
    const prompt = this.add
      .text(0, 42, 'Kembali ke lapangan...', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#b8a082',
      })
      .setOrigin(0.5, 0.5)
      .setName('prompt');

    this.resultOverlay = this.add
      .container(cx, cy - 8, [bg, title, sub, prompt])
      .setDepth(25)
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
      this.turnBadgeText.setText('GILIRAN LAWAN (AI)').setColor('#ffece4');
      this.hintText.setText('Lawan sedang membidik tumpukan kaleng...').setColor('#e3b79a');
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
    this.cansSprite.setTexture('kaleng-stack').setAngle(0).setPosition(this.canX, this.canY);
    this.sandalSprite
      .setPosition(this.throwOriginX, this.throwOriginY)
      .setAngle(0)
      .setScale(2)
      .setAlpha(1);
  }

  private executeThrow(thrower: 'PLAYER' | 'AI', cursorValue: number): void {
    this.phase = 'THROWING';
    const quality = this.evaluateZone(cursorValue);
    audioEngine.sfxThrow();

    // Calculate landing point based on throw accuracy
    let landX = this.canX;
    let landY = this.canY + 8;
    if (quality === 'WOBBLE') {
      landX = this.canX + (cursorValue < 0.5 ? -16 : 16);
      landY = this.canY + 14;
    } else if (quality === 'MISS') {
      landX = this.canX + (cursorValue < 0.5 ? -46 : 42);
      landY = this.canY + 24;
    }

    const startX = this.throwOriginX;
    const startY = this.throwOriginY;
    const midX = (startX + landX) / 2;
    const midY = Math.min(startY, landY) - 66;

    const arcProgress = { t: 0 };
    this.tweens.add({
      targets: arcProgress,
      t: 1,
      duration: 430,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const u = arcProgress.t;
        const inv = 1 - u;
        const px = inv * inv * startX + 2 * inv * u * midX + u * u * landX;
        const py = inv * inv * startY + 2 * inv * u * midY + u * u * landY;
        this.sandalSprite.setPosition(px, py);
        this.sandalSprite.setAngle(u * 540);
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
    impactY: number,
  ): void {
    this.spawnImpactSparks(impactX, impactY, quality);

    if (quality === 'HIT') {
      audioEngine.sfxCanHit();
      this.cansSprite.setTexture('kaleng-fallen');
      this.cameras.main.shake(180, 0.012);
      this.showFeedback('KENA TELAK! KALENG ROBOH!', '#6eff9d');

      // First to knock cans down becomes HIDER; loser becomes SEEKER
      const playerRole: SipakRole = thrower === 'PLAYER' ? 'HIDER' : 'SEEKER';
      this.time.delayedCall(620, () => {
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
        angle: { from: -11, to: 11 },
        duration: 85,
        yoyo: true,
        repeat: 3,
        onComplete: () => {
          this.cansSprite.setAngle(0).setTexture('kaleng-stack');
        },
      });
    } else {
      this.showFeedback('MELESET!', '#ff8078');
    }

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

  private spawnImpactSparks(x: number, y: number, quality: HitQuality): void {
    const color =
      quality === 'HIT' ? 0xffe478 : quality === 'WOBBLE' ? 0xf2b950 : 0xd4b08c;
    const count = quality === 'HIT' ? 12 : 6;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Phaser.Math.FloatBetween(-0.25, 0.25);
      const dist = Phaser.Math.Between(14, quality === 'HIT' ? 44 : 24);
      const size = quality === 'HIT' ? 4 : 3;
      const dot = this.add.rectangle(x, y, size, size, color, 1).setDepth(13);

      this.tweens.add({
        targets: dot,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist - 6,
        alpha: 0,
        duration: Phaser.Math.Between(240, 420),
        ease: 'Cubic.easeOut',
        onComplete: () => dot.destroy(),
      });
    }
  }

  private showFeedback(message: string, color: string): void {
    this.tweens.killTweensOf(this.feedbackText);
    this.feedbackText
      .setText(message)
      .setColor(color)
      .setAlpha(1)
      .setScale(0.75);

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
        'Kaleng roboh! Kamu punya 8 detik untuk berlari dan mencari tempat sembunyi.',
      );
    } else {
      title.setText('KAMU JADI PENCARI!').setColor('#ff9b6a');
      sub.setText(
        'Lawan merobohkan kaleng! Tunggu 8 detik, lalu kejar dan tangkap lawan dengan [E].',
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
