import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';
import { getActivityDurationMinutes, getEffectiveClockCap } from '../data/timeRules';
import { renderMinigameResultCard } from '../ui/MinigameResultCard';
import { LANDIK_CURVES, landikPoint, landikStartQuality, landikAccuracy } from '../data/landikLogic';

const HOLD_MS = 2600;
const WAIT_MS = 1400;
const TOLERANCE = 27;

export class LandikScene extends Phaser.Scene {
  private elapsed = 0;
  private curveIndex = 0;
  private startQuality = 0;
  private hitWeight = 0;
  private totalWeight = 0;
  private results: number[] = [];
  private rivalResults: number[] = [];
  private tracking = false;
  private finished = false;
  private won = false;
  private leaving = false;
  private started = false;
  private keyHold!: Phaser.Input.Keyboard.Key;
  private graphics!: Phaser.GameObjects.Graphics;
  private playerKite!: Phaser.GameObjects.Container;
  private rivalKite!: Phaser.GameObjects.Container;
  private status!: Phaser.GameObjects.Text;
  private score!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  constructor() { super({ key: 'LandikScene' }); }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.elapsed = this.curveIndex = this.startQuality = this.hitWeight = this.totalWeight = 0;
    this.results = [];
    this.rivalResults = LANDIK_CURVES.map(() => Phaser.Math.Between(62, 88));
    this.tracking = this.finished = this.won = this.leaving = this.started = false;
    audioEngine.unlock();
    audioEngine.startBgm('angin');
    this.game.events.emit('ui:set-hud-visible', false);
    this.drawSunsetBackdrop();
    this.graphics = this.add.graphics().setDepth(8);
    this.playerKite = this.makeKite(250, 170, 0xf5c84c, 0xb82925);
    this.rivalKite = this.makeKite(544, 175, 0x78b9e2, 0x203952).setScale(0.85);
    this.add.rectangle(320, 29, 616, 44, 0x24150e, 0.96).setStrokeStyle(1, 0xcfa04c).setDepth(20);
    this.add.text(23, 15, 'MALANDIK', { fontFamily: 'monospace', fontSize: '14px', color: '#ffe2a0', fontStyle: 'bold' }).setDepth(21);
    this.score = this.add.text(615, 16, '', { fontFamily: 'monospace', fontSize: '11px', color: '#fff0d2' }).setOrigin(1, 0).setDepth(21);
    this.status = this.add.text(23, 33, '', { fontFamily: 'monospace', fontSize: '9px', color: '#fff0d2' }).setDepth(21);
    this.add.rectangle(320, 335, 616, 38, 0x24150e, 0.96).setStrokeStyle(1, 0xcfa04c).setDepth(20);
    this.hint = this.add.text(320, 335, 'Klik atau tekan [E] untuk mulai', { fontFamily: 'monospace', fontSize: '11px', color: '#fff0d2', align: 'center', wordWrap: { width: 590 } }).setOrigin(0.5).setDepth(21);
    this.keyHold = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.keyboard?.on('keydown-ESC', this.exit, this);
    this.input.keyboard?.on('keydown-E', this.onContinue, this);
    this.input.keyboard?.on('keydown-SPACE', this.onSpace, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.onPointerDown, this);
      this.input.keyboard?.off('keydown-ESC', this.exit, this);
      this.input.keyboard?.off('keydown-E', this.onContinue, this);
      this.input.keyboard?.off('keydown-SPACE', this.onSpace, this);
      audioEngine.setBgmRate(1);
    });
    this.refreshScore();
  }

  private drawSunsetBackdrop(): void {
    const g = this.add.graphics();
    [0x261a3d, 0x562849, 0x993a40, 0xd15f34, 0xee953a, 0xf7c55f].forEach((color, i) => g.fillStyle(color).fillRect(0, i * 60, 640, 60));
    g.fillStyle(0xffe999, 0.23).fillCircle(320, 282, 58);
    g.fillStyle(0xfff4c2).fillCircle(320, 282, 32);
    g.fillStyle(0x522536).fillTriangle(-20, 316, 108, 242, 240, 316).fillTriangle(164, 316, 314, 250, 466, 316).fillTriangle(382, 316, 542, 236, 670, 316);
    g.fillStyle(0x1b0f14).fillRect(0, 306, 640, 54);
    g.fillRect(204, 286, 108, 24);
    g.fillPoints([{ x: 194, y: 288 }, { x: 180, y: 252 }, { x: 208, y: 274 }, { x: 236, y: 278 }, { x: 258, y: 252 }, { x: 280, y: 278 }, { x: 308, y: 274 }, { x: 336, y: 252 }, { x: 322, y: 288 }], true);
    g.fillStyle(0xf5c84c).fillRect(218, 293, 7, 7).fillRect(244, 293, 7, 7).fillRect(271, 293, 7, 7).fillRect(294, 293, 7, 7);
    g.fillStyle(0x1b0f14).fillTriangle(422, 308, 456, 276, 490, 308).fillTriangle(434, 284, 456, 260, 478, 284).fillRect(432, 296, 48, 16);
    for (const x of [42, 596]) {
      g.lineStyle(5, 0x1b0f14).lineBetween(x, 313, x, 252);
      for (const dx of [-30, -17, 17, 30]) g.lineStyle(3, 0x1b0f14).lineBetween(x, 252, x + dx, 244 + Math.abs(dx) / 2);
    }
  }

  private makeKite(x: number, y: number, color: number, trim: number): Phaser.GameObjects.Container {
    const shape = this.add.polygon(0, 0, [0, -18, 16, 0, 0, 20, -16, 0], color).setStrokeStyle(2, trim);
    const ribs = this.add.graphics().lineStyle(1, trim).lineBetween(0, -17, 0, 18).lineBetween(-15, 0, 15, 0);
    return this.add.container(x, y, [shape, ribs]).setDepth(12);
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (!pointer.leftButtonDown() || this.finished) return;
    if (!this.started) { this.started = true; return; }
    const curve = LANDIK_CURVES[this.curveIndex];
    if (!curve || this.tracking) return;
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const distance = Phaser.Math.Distance.Between(point.x, point.y, curve[0].x, curve[0].y);
    this.tryStartCurve(distance);
  }

  private tryStartCurve(distance: number): void {
    if (this.tracking) return;
    const quality = landikStartQuality(this.elapsed - WAIT_MS, distance);
    if (quality > 0) {
      this.startQuality = quality;
      this.tracking = true;
      audioEngine.sfxInteract();
    }
  }

  update(_time: number, delta: number): void {
    if (this.finished || !this.started) return;
    const curve = LANDIK_CURVES[this.curveIndex];
    if (!curve) return;
    const dt = Math.min(delta, 100);
    this.elapsed += dt;
    const t = Phaser.Math.Clamp((this.elapsed - WAIT_MS) / HOLD_MS, 0, 1);
    const target = landikPoint(curve, t);
    const pointer = this.input.activePointer;
    const pos = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const keyboard = this.keyHold.isDown && this.tracking;
    const holding = keyboard || pointer.leftButtonDown();
    const x = keyboard ? target.x : Phaser.Math.Clamp(pos.x, 28, 506);
    const y = keyboard ? target.y : Phaser.Math.Clamp(pos.y, 74, 287);
    const distance = Phaser.Math.Distance.Between(x, y, target.x, target.y);
    this.playerKite.setPosition(x, y).setAngle(Phaser.Math.Clamp((x - target.x) * 0.35, -22, 22));
    this.rivalKite.setPosition(555 + Math.sin(t * Math.PI * 2) * 31, 166 + Math.sin(t * Math.PI * 3) * 48);
    const sampleMs = Math.min(HOLD_MS, Math.max(0, this.elapsed - WAIT_MS)) - Math.min(HOLD_MS, Math.max(0, this.elapsed - dt - WAIT_MS));
    if (sampleMs > 0) {
      this.totalWeight += sampleMs;
      if (this.tracking && holding && distance <= TOLERANCE) this.hitWeight += sampleMs;
    }
    const g = this.graphics.clear();
    g.lineStyle(2, 0x291b19, 0.75).lineBetween(160, 310, x, y).lineBetween(564, 310, this.rivalKite.x, this.rivalKite.y);
    g.lineStyle(16, 0x271d21, 0.8);
    g.beginPath();
    for (let i = 0; i <= 50; i++) {
      const p = landikPoint(curve, i / 50);
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.strokePath();
    g.lineStyle(2, 0xffdf91).strokeCircle(target.x, target.y, 13);
    if (this.elapsed < WAIT_MS) {
      g.lineStyle(2, 0xfff0ce).strokeCircle(curve[0].x, curve[0].y, 13 + 45 * (1 - this.elapsed / WAIT_MS));
      this.hint.setText('Klik target saat lingkaran pas. Alternatif: tahan [Space] saat pas.');
    } else {
      g.lineStyle(2, this.tracking && distance <= TOLERANCE && holding ? 0xc4f0a3 : 0xffdf91).strokeCircle(target.x, target.y, TOLERANCE);
      this.hint.setText(this.tracking ? 'Tahan klik kiri dan ikuti titik sampai ujung' : 'Mulai terlewat. Bersiap untuk lenggok berikutnya.');
    }
    this.status.setText(`Lenggok ${this.curveIndex + 1}/${LANDIK_CURVES.length}   •   ${Math.round(t * 100)}%`);
    if (this.elapsed >= WAIT_MS + HOLD_MS) {
      this.results.push(landikAccuracy(this.startQuality, this.hitWeight, this.totalWeight));
      this.curveIndex++;
      this.elapsed = this.startQuality = this.hitWeight = this.totalWeight = 0;
      this.tracking = false;
      this.refreshScore();
      if (this.curveIndex === LANDIK_CURVES.length) this.finish();
    }
  }

  private refreshScore(): void {
    const total = this.results.length;
    const score = (values: number[]) => total ? Math.round(values.slice(0, total).reduce((a, b) => a + b, 0) / total) : 0;
    this.score.setText(`Rizal ${score(this.results)}%  |  Rehan ${score(this.rivalResults)}%`);
  }

  private finish(): void {
    this.finished = true;
    const avg = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
    const player = avg(this.results), rival = avg(this.rivalResults);
    this.won = player > rival;
    gameState.markActivityDone('landik');
    gameState.consumeStamina(10);
    gameState.advanceMinutes(getActivityDurationMinutes('landik'), getEffectiveClockCap(gameState));
    if (this.won) { gameState.recordLandikWin(); gameState.addMoney(1500); audioEngine.sfxCoin(); }
    this.graphics.clear();
    renderMinigameResultCard(this, {
      won: this.won, title: this.won ? 'Lenggok Rizal terbaik!' : 'Penampilan selesai', viewWidth: 640, viewHeight: 360,
      rows: [{ label: 'Rizal', value: `${player}%` }, { label: 'Rehan', value: `${rival}%` }, { label: 'Hadiah', value: this.won ? '+Rp 1.500' : 'Latihan tercatat' }],
      promptText: '[E / Space] Kembali ke nagari',
    }).setDepth(90);
  }

  private onContinue(): void {
    if (this.finished) this.exit();
    else this.started = true;
  }

  private onSpace(event: KeyboardEvent): void {
    if (event.repeat) return;
    if (!this.started || this.finished) this.onContinue();
    else this.tryStartCurve(0);
  }

  private exit(): void {
    if (this.leaving) return;
    this.leaving = true;
    audioEngine.startNagariBgm(gameState.timeOfDay);
    this.game.events.emit('ui:set-hud-visible', true);
    if (this.finished) this.game.events.emit('outdoor:minigame-done', { game: 'landik', won: this.won, summary: this.won ? 'Rizal menang lomba lenggok layangan melawan Rehan!' : 'Rizal selesai tampil dalam Malandik bersama Rehan.' });
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }
}
