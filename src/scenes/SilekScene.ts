import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import { gameState } from '../state/GameState';

type SilekMoveKey = 'A' | 'W' | 'S' | 'D' | 'SPACE';
type SilekStance =
  | 'IDLE'
  | 'TANGKIS_KIRI'
  | 'TANGKIS_ATAS'
  | 'KUDA_KUDA'
  | 'TANGKIS_KANAN'
  | 'SERANG';

interface MoveInfo {
  key: SilekMoveKey;
  icon: string;
  label: string;
  shortLabel: string;
  stance: SilekStance;
  pitch: number;
  color: number;
}

type SilekPhase = 'INTRO' | 'DEMO' | 'INPUT' | 'ROUND_CLEAR' | 'RETRY_WAIT' | 'FINISHED';

const VIEW_W = 640;
const VIEW_H = 360;

const MOVES: Record<SilekMoveKey, MoveInfo> = {
  A: {
    key: 'A',
    icon: '←',
    label: 'Tangkis Kiri',
    shortLabel: 'Kiri',
    stance: 'TANGKIS_KIRI',
    pitch: 0,
    color: 0xe85d54,
  },
  W: {
    key: 'W',
    icon: '↑',
    label: 'Tangkis Atas',
    shortLabel: 'Atas',
    stance: 'TANGKIS_ATAS',
    pitch: 2,
    color: 0x52c46b,
  },
  S: {
    key: 'S',
    icon: '↓',
    label: 'Kuda-Kuda',
    shortLabel: 'Kuda-Kuda',
    stance: 'KUDA_KUDA',
    pitch: 1,
    color: 0x4ea8de,
  },
  D: {
    key: 'D',
    icon: '→',
    label: 'Tangkis Kanan',
    shortLabel: 'Kanan',
    stance: 'TANGKIS_KANAN',
    pitch: 3,
    color: 0xf5c84c,
  },
  SPACE: {
    key: 'SPACE',
    icon: '★',
    label: 'Serang',
    shortLabel: 'Serang',
    stance: 'SERANG',
    pitch: 5,
    color: 0xff9f43,
  },
};

const MOVE_KEYS: SilekMoveKey[] = ['A', 'W', 'S', 'D', 'SPACE'];
const ROUND_LENGTHS = [3, 4, 5] as const;

export class SilekScene extends Phaser.Scene {
  private roundIndex = 0; // 0..2
  private lives = 3;
  private sequence: SilekMoveKey[] = [];
  private inputIndex = 0;

  private phase: SilekPhase = 'INTRO';
  private phaseTimerMs = 0;
  private demoStepIndex = 0;
  private demoSubPhase: 'SHOW' | 'GAP' = 'SHOW';

  private inputTimeLeftMs = 0;
  private inputTimeMaxMs = 8000;

  private playerStance: SilekStance = 'IDLE';
  private playerStanceTimerMs = 0;
  private guruStance: SilekStance = 'IDLE';
  private guruStanceTimerMs = 0;
  private animTime = 0;

  private resultWon = false;
  private stateCommitted = false;

  // Visuals
  private fighterGraphics!: Phaser.GameObjects.Graphics;
  private sequenceContainer!: Phaser.GameObjects.Container;
  private roundText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private phaseBanner!: Phaser.GameObjects.Text;
  private feedbackText!: Phaser.GameObjects.Text;
  private playerStanceLabel!: Phaser.GameObjects.Text;
  private guruStanceLabel!: Phaser.GameObjects.Text;
  private timerBarBg!: Phaser.GameObjects.Rectangle;
  private timerBarFill!: Phaser.GameObjects.Rectangle;

  constructor() {
    super({ key: 'SilekScene' });
  }

  create(): void {
    this.resetState();
    audioEngine.unlock();
    this.game.events.emit('ui:set-hud-visible', false);

    this.drawSurauCourtyard();
    this.fighterGraphics = this.add.graphics().setDepth(10);
    this.sequenceContainer = this.add.container(0, 0).setDepth(22);
    this.createHud();
    this.bindInputs();

    this.prepareRound(0);
  }

  private resetState(): void {
    this.roundIndex = 0;
    this.lives = 3;
    this.sequence = [];
    this.inputIndex = 0;
    this.phase = 'INTRO';
    this.phaseTimerMs = 0;
    this.demoStepIndex = 0;
    this.demoSubPhase = 'SHOW';
    this.inputTimeLeftMs = 0;
    this.inputTimeMaxMs = 8000;
    this.playerStance = 'IDLE';
    this.playerStanceTimerMs = 0;
    this.guruStance = 'IDLE';
    this.guruStanceTimerMs = 0;
    this.animTime = 0;
    this.resultWon = false;
    this.stateCommitted = false;
  }

  private drawSurauCourtyard(): void {
    const g = this.add.graphics().setDepth(0);

    // Opaque full-viewport base so OutdoorScene never bleeds through any gap
    g.fillStyle(0x1f2238, 1);
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    // Dusk twilight sky over Surau
    g.fillStyle(0x1f2238, 1);
    g.fillRect(0, 0, VIEW_W, 74);
    g.fillStyle(0x3a324d, 1);
    g.fillRect(0, 74, VIEW_W, 48);
    g.fillStyle(0x6e4742, 1);
    g.fillRect(0, 122, VIEW_W, 40);

    // Distant twilight hills & garden foliage behind bamboo fence (covers y:152..196 cleanly)
    g.fillStyle(0x28362a, 1);
    g.fillRect(0, 152, VIEW_W, 44);
    g.fillStyle(0x1d2b20, 1);
    for (let x = -20; x < VIEW_W + 40; x += 68) {
      g.fillEllipse(x + 30, 166, 92, 34);
    }

    // Distant bamboo silhouettes
    g.fillStyle(0x1f3624, 1);
    for (let x = 18; x < VIEW_W; x += 28) {
      if (x > 190 && x < 450) continue;
      g.fillRect(x, 68, 4, 124);
      g.fillTriangle(x + 2, 84, x - 12, 92, x + 2, 96);
      g.fillTriangle(x + 2, 104, x + 16, 112, x + 2, 116);
    }

    // Traditional Minang Surau (tiered pyramidal roof atap tumpang)
    g.fillStyle(0x181012, 1);
    g.fillTriangle(210, 134, 320, 78, 430, 134);
    g.fillTriangle(244, 96, 320, 56, 396, 96);
    // Spire finial
    g.fillStyle(0xf5c84c, 1);
    g.fillRect(318, 44, 4, 14);

    // Surau wooden body & veranda
    g.fillStyle(0x472a1a, 1);
    g.fillRect(232, 134, 176, 62);
    g.fillStyle(0x2d180e, 1);
    g.fillRect(240, 144, 160, 44);
    // Warm glowing Surau windows
    g.fillStyle(0xffd36e, 0.85);
    g.fillRect(256, 152, 22, 18);
    g.fillRect(362, 152, 22, 18);
    // Center Surau door
    g.fillStyle(0x6e4326, 1);
    g.fillRect(306, 148, 28, 42);
    g.lineStyle(2, 0xd9a441, 0.8);
    g.strokeRect(306, 148, 28, 42);

    // Courtyard bamboo fence
    g.fillStyle(0x5c3e24, 1);
    g.fillRect(0, 184, VIEW_W, 10);
    g.fillStyle(0x462d18, 1);
    for (let x = 12; x < VIEW_W; x += 24) {
      g.fillRect(x, 174, 5, 24);
    }

    // Compacted earth Silek training courtyard (Galanggang)
    g.fillStyle(0x6e5137, 1);
    g.fillRect(0, 194, VIEW_W, 166);
    g.fillStyle(0x826243, 1);
    g.fillEllipse(320, 266, 420, 96);
    g.lineStyle(2, 0xb89362, 0.7);
    g.strokeEllipse(320, 266, 408, 88);

    // Bamboo torches flanking the training arena
    for (const tx of [104, 536]) {
      g.fillStyle(0x3a2415, 1);
      g.fillRect(tx - 3, 176, 6, 46);
      g.fillStyle(0xffa940, 0.25);
      g.fillCircle(tx, 172, 22);
      g.fillStyle(0xff7b29, 1);
      g.fillCircle(tx, 173, 6);
      g.fillStyle(0xfff1a8, 1);
      g.fillCircle(tx, 171, 3);
    }
  }

  private createHud(): void {
    // Top bar
    const g = this.add.graphics().setDepth(20);
    g.fillStyle(0x1b110b, 0.92);
    g.fillRect(0, 0, VIEW_W, 34);
    g.lineStyle(2, 0xd9a441, 1);
    g.lineBetween(0, 34, VIEW_W, 34);

    this.add
      .text(14, 9, 'LATIHAN SILEK SURAU', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f5c84c',
      })
      .setDepth(21);

    this.roundText = this.add
      .text(320, 9, 'RONDE 1 / 3', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f7ecd2',
      })
      .setOrigin(0.5, 0)
      .setDepth(21);

    this.livesText = this.add
      .text(626, 9, 'NYAWA: ♥ ♥ ♥', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ff6b6b',
      })
      .setOrigin(1, 0)
      .setDepth(21);

    this.phaseBanner = this.add
      .text(VIEW_W / 2, 48, 'PERHATIKAN JURUS TUO SILEK!', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#160b07',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(24);

    // Input countdown bar
    this.timerBarBg = this.add
      .rectangle(VIEW_W / 2, 134, 280, 10, 0x2d1b12)
      .setStrokeStyle(1, 0xd9a441)
      .setDepth(22)
      .setVisible(false);
    this.timerBarFill = this.add
      .rectangle(VIEW_W / 2 - 139, 134, 278, 8, 0x7be382)
      .setOrigin(0, 0.5)
      .setDepth(23)
      .setVisible(false);

    // Fighter nameplates & live stance labels
    this.add
      .text(205, 304, 'RIZAL (KAMU)', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#7be382',
        stroke: '#140a06',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.add
      .text(435, 304, 'TUO SILEK', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#140a06',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.playerStanceLabel = this.add
      .text(205, 198, '', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#7be382',
        stroke: '#140a06',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(18);

    this.guruStanceLabel = this.add
      .text(435, 198, '', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#140a06',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(18);

    this.feedbackText = this.add
      .text(VIEW_W / 2, 174, '', {
        fontFamily: 'monospace',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#160b07',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(30);

    // Bottom legend bar
    const bot = this.add.graphics().setDepth(20);
    bot.fillStyle(0x1b110b, 0.94);
    bot.fillRect(0, 324, VIEW_W, 36);
    bot.lineStyle(2, 0xd9a441, 1);
    bot.lineBetween(0, 324, VIEW_W, 324);

    this.add
      .text(
        VIEW_W / 2,
        342,
        '[A] ← Kiri   [W] ↑ Atas   [S] ↓ Kuda-Kuda   [D] → Kanan   [SPACE] ★ Serang   •   [Esc] Keluar',
        {
          fontFamily: 'monospace',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#f7ecd2',
        }
      )
      .setOrigin(0.5)
      .setDepth(21);
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    const handleMove = (key: SilekMoveKey) => {
      if (this.phase === 'FINISHED') {
        if (key === 'SPACE') this.returnToNagari();
        return;
      }
      if (this.phase !== 'INPUT') return;
      audioEngine.unlock();
      this.handlePlayerInput(key);
    };

    kb.on('keydown-A', () => handleMove('A'));
    kb.on('keydown-LEFT', () => handleMove('A'));
    kb.on('keydown-W', () => handleMove('W'));
    kb.on('keydown-UP', () => handleMove('W'));
    kb.on('keydown-S', () => handleMove('S'));
    kb.on('keydown-DOWN', () => handleMove('S'));
    kb.on('keydown-D', () => handleMove('D'));
    kb.on('keydown-RIGHT', () => handleMove('D'));
    kb.on('keydown-SPACE', () => handleMove('SPACE'));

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

  private prepareRound(roundIdx: number): void {
    this.roundIndex = roundIdx;
    const len = ROUND_LENGTHS[roundIdx];
    this.sequence = [];
    for (let i = 0; i < len; i++) {
      // Avoid 3 identical consecutive moves for variety
      let pick = MOVE_KEYS[Phaser.Math.Between(0, MOVE_KEYS.length - 1)];
      if (i > 0 && pick === this.sequence[i - 1] && Math.random() < 0.65) {
        pick = MOVE_KEYS[(MOVE_KEYS.indexOf(pick) + 1) % MOVE_KEYS.length];
      }
      this.sequence.push(pick);
    }
    this.updateHeader();
    this.startDemoPhase();
  }

  private startDemoPhase(): void {
    this.phase = 'INTRO';
    this.phaseTimerMs = 800;
    this.inputIndex = 0;
    this.demoStepIndex = 0;
    this.demoSubPhase = 'SHOW';
    this.playerStance = 'IDLE';
    this.guruStance = 'IDLE';
    this.playerStanceLabel.setText('');
    this.guruStanceLabel.setText('');
    this.timerBarBg.setVisible(false);
    this.timerBarFill.setVisible(false);

    this.phaseBanner
      .setText(`RONDE ${this.roundIndex + 1}: PERHATIKAN JURUS TUO SILEK!`)
      .setColor('#ffe066');
    this.rebuildSequenceCards(-1, false);
  }

  private beginInputPhase(): void {
    this.phase = 'INPUT';
    this.inputIndex = 0;
    this.guruStance = 'IDLE';
    this.guruStanceLabel.setText('');
    this.inputTimeMaxMs = 4800 + this.sequence.length * 1450;
    this.inputTimeLeftMs = this.inputTimeMaxMs;

    this.timerBarBg.setVisible(true);
    this.timerBarFill.setVisible(true);
    this.phaseBanner.setText('GILIRANMU! ULANGI URUTAN JURUS!').setColor('#7be382');
    this.rebuildSequenceCards(0, true);
  }

  private rebuildSequenceCards(highlightIdx: number, hideUpcoming: boolean): void {
    this.sequenceContainer.removeAll(true);

    const cardW = 68;
    const gap = 10;
    const totalW = this.sequence.length * cardW + (this.sequence.length - 1) * gap;
    const startX = VIEW_W / 2 - totalW / 2 + cardW / 2;
    const y = 92;

    for (let i = 0; i < this.sequence.length; i++) {
      const move = MOVES[this.sequence[i]];
      const cx = Math.round(startX + i * (cardW + gap));

      const isCompleted = hideUpcoming && i < this.inputIndex;
      const isCurrent = i === highlightIdx;
      const isHidden = hideUpcoming && i >= this.inputIndex;

      const bgColor = isCompleted
        ? 0x254c2e
        : isCurrent
          ? 0x4b2f16
          : 0x1e130c;
      const borderColor = isCompleted
        ? 0x7be382
        : isCurrent
          ? 0xffe066
          : 0x80603c;

      const card = this.add
        .rectangle(cx, y, cardW, 52, bgColor, 0.95)
        .setStrokeStyle(isCurrent ? 3 : 2, borderColor);
      this.sequenceContainer.add(card);

      if (isHidden) {
        const q = this.add
          .text(cx, y - 4, '?', {
            fontFamily: 'monospace',
            fontSize: '20px',
            fontStyle: 'bold',
            color: isCurrent ? '#ffe066' : '#8a7356',
          })
          .setOrigin(0.5);
        const sub = this.add
          .text(cx, y + 16, `#${i + 1}`, {
            fontFamily: 'monospace',
            fontSize: '9px',
            color: '#a89274',
          })
          .setOrigin(0.5);
        this.sequenceContainer.add([q, sub]);
      } else {
        const icon = this.add
          .text(cx, y - 12, `${move.icon} ${move.key === 'SPACE' ? 'SPC' : move.key}`, {
            fontFamily: 'monospace',
            fontSize: '12px',
            fontStyle: 'bold',
            color: isCompleted ? '#7be382' : '#fff1c1',
          })
          .setOrigin(0.5);
        const lbl = this.add
          .text(cx, y + 10, move.shortLabel, {
            fontFamily: 'monospace',
            fontSize: '9px',
            color: isCompleted ? '#b8f5bf' : '#e5d4b3',
          })
          .setOrigin(0.5);
        this.sequenceContainer.add([icon, lbl]);
      }
    }
  }

  private handlePlayerInput(key: SilekMoveKey): void {
    const expected = this.sequence[this.inputIndex];
    const pressedMove = MOVES[key];

    this.playerStance = pressedMove.stance;
    this.playerStanceTimerMs = 460;
    this.playerStanceLabel.setText(pressedMove.label.toUpperCase());

    if (key === expected) {
      audioEngine.sfxSilekHit(true);
      this.inputIndex += 1;
      this.rebuildSequenceCards(this.inputIndex, true);
      this.showFeedback('TEPAT!', '#7be382');

      if (this.inputIndex >= this.sequence.length) {
        // Round cleared!
        this.timerBarBg.setVisible(false);
        this.timerBarFill.setVisible(false);
        this.phase = 'ROUND_CLEAR';
        this.phaseTimerMs = 1150;
        this.phaseBanner.setText(`RONDE ${this.roundIndex + 1} SEMPURNA!`).setColor('#7be382');
        audioEngine.playTalempongNote(4, undefined, 0.3);
      }
    } else {
      this.handleMistake(`SALAH! SEHARUSNYA [${expected}]`);
    }
  }

  private handleMistake(reason: string): void {
    audioEngine.sfxSilekHit(false);
    this.cameras.main.shake(150, 0.005);
    this.lives -= 1;
    this.updateHeader();
    this.showFeedback(reason, '#ff6b6b');
    this.timerBarBg.setVisible(false);
    this.timerBarFill.setVisible(false);

    if (this.lives <= 0) {
      this.finishGame(false);
    } else {
      this.phase = 'RETRY_WAIT';
      this.phaseTimerMs = 1300;
      this.phaseBanner.setText('ULANGI RONDE INI! PERHATIKAN LAGI...').setColor('#ff8c66');
    }
  }

  private showFeedback(msg: string, color: string): void {
    this.feedbackText.setText(msg).setColor(color).setAlpha(1).setScale(1.12);
    this.tweens.killTweensOf(this.feedbackText);
    this.tweens.add({
      targets: this.feedbackText,
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      duration: 620,
      ease: 'Quad.easeOut',
    });
  }

  private updateHeader(): void {
    this.roundText.setText(`RONDE ${this.roundIndex + 1} / ${ROUND_LENGTHS.length}`);
    const hearts = '♥ '.repeat(Math.max(0, this.lives)).trim() || 'KOSONG';
    this.livesText.setText(`NYAWA: ${hearts}`);
  }

  update(_time: number, delta: number): void {
    const dtMs = Math.min(delta, 50);
    this.animTime += dtMs / 1000;

    if (this.playerStanceTimerMs > 0) {
      this.playerStanceTimerMs = Math.max(0, this.playerStanceTimerMs - dtMs);
      if (this.playerStanceTimerMs === 0) {
        this.playerStance = 'IDLE';
        this.playerStanceLabel.setText('');
      }
    }

    if (this.guruStanceTimerMs > 0) {
      this.guruStanceTimerMs = Math.max(0, this.guruStanceTimerMs - dtMs);
      if (this.guruStanceTimerMs === 0) {
        this.guruStance = 'IDLE';
        this.guruStanceLabel.setText('');
      }
    }

    if (this.phase === 'INTRO') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        this.phase = 'DEMO';
        this.demoStepIndex = 0;
        this.demoSubPhase = 'SHOW';
        this.triggerGuruDemoStep();
      }
    } else if (this.phase === 'DEMO') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        if (this.demoSubPhase === 'SHOW') {
          this.demoSubPhase = 'GAP';
          this.phaseTimerMs = 240;
          this.guruStance = 'IDLE';
          this.guruStanceLabel.setText('');
        } else {
          this.demoStepIndex += 1;
          if (this.demoStepIndex >= this.sequence.length) {
            this.beginInputPhase();
          } else {
            this.demoSubPhase = 'SHOW';
            this.triggerGuruDemoStep();
          }
        }
      }
    } else if (this.phase === 'INPUT') {
      this.inputTimeLeftMs = Math.max(0, this.inputTimeLeftMs - dtMs);
      const pct = this.inputTimeLeftMs / this.inputTimeMaxMs;
      this.timerBarFill.setSize(Math.round(278 * pct), 8);
      this.timerBarFill.setFillStyle(pct > 0.45 ? 0x7be382 : pct > 0.2 ? 0xf5c84c : 0xff5c5c);

      if (this.inputTimeLeftMs <= 0) {
        this.handleMistake('WAKTU HABIS!');
      }
    } else if (this.phase === 'ROUND_CLEAR') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        if (this.roundIndex + 1 < ROUND_LENGTHS.length) {
          this.prepareRound(this.roundIndex + 1);
        } else {
          this.finishGame(true);
        }
      }
    } else if (this.phase === 'RETRY_WAIT') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        this.startDemoPhase();
      }
    }

    this.drawFighters();
  }

  private triggerGuruDemoStep(): void {
    const moveKey = this.sequence[this.demoStepIndex];
    const move = MOVES[moveKey];
    this.guruStance = move.stance;
    this.guruStanceTimerMs = 660;
    this.guruStanceLabel.setText(move.label.toUpperCase());
    this.rebuildSequenceCards(this.demoStepIndex, false);
    audioEngine.playTalempongNote(move.pitch, undefined, 0.32);
    this.phaseTimerMs = 680;
  }

  private drawFighters(): void {
    const g = this.fighterGraphics;
    g.clear();

    // Player (facing right, dir = +1)
    this.drawPixelFighter(g, 205, 286, 1, this.playerStance, {
      outfit: 0x263547,
      trim: 0x7be382,
      sash: 0xb82925,
      skin: 0xd9a173,
      headband: 0xb82925,
    });

    // Tuo Silek (facing left, dir = -1)
    this.drawPixelFighter(g, 435, 286, -1, this.guruStance, {
      outfit: 0x1a1719,
      trim: 0xf5c84c,
      sash: 0xf5c84c,
      skin: 0xc99268,
      headband: 0xf5c84c,
    });
  }

  private drawPixelFighter(
    g: Phaser.GameObjects.Graphics,
    baseX: number,
    baseY: number,
    facing: 1 | -1,
    stance: SilekStance,
    palette: {
      outfit: number;
      trim: number;
      sash: number;
      skin: number;
      headband: number;
    }
  ): void {
    const idleBob = stance === 'IDLE' ? Math.round(Math.sin(this.animTime * 4) * 2) : 0;
    const outline = 0x140d0a;

    const outlinedRect = (x: number, y: number, w: number, h: number, fill: number) => {
      const rx = Math.round(x);
      const ry = Math.round(y);
      g.fillStyle(outline, 1);
      g.fillRect(rx - 1, ry - 1, w + 2, h + 2);
      g.fillStyle(fill, 1);
      g.fillRect(rx, ry, w, h);
    };

    const facingRect = (
      cxRef: number,
      offsetFromCenter: number,
      y: number,
      w: number,
      h: number,
      fill: number
    ) => {
      const rx = facing === 1 ? cxRef + offsetFromCenter : cxRef - offsetFromCenter - w;
      outlinedRect(rx, y, w, h, fill);
    };

    let bodyOffsetX = 0;
    let crouchY = 0;
    let legSpread = 12;

    if (stance === 'KUDA_KUDA') {
      crouchY = 12;
      legSpread = 22;
    } else if (stance === 'SERANG') {
      bodyOffsetX = facing * 18;
      crouchY = 6;
      legSpread = 20;
    } else if (stance === 'TANGKIS_KIRI') {
      bodyOffsetX = -10;
      crouchY = 4;
      legSpread = 16;
    } else if (stance === 'TANGKIS_KANAN') {
      bodyOffsetX = 10;
      crouchY = 4;
      legSpread = 16;
    } else if (stance === 'TANGKIS_ATAS') {
      crouchY = 2;
      legSpread = 16;
    }

    const cx = baseX + bodyOffsetX;
    const hipY = baseY - 26 + crouchY + idleBob;

    // Ground shadow tracks fighter's live cx cleanly during lunges & sidesteps
    g.fillStyle(0x2a1a0f, 0.5);
    g.fillEllipse(cx, baseY + 4, stance === 'KUDA_KUDA' ? 66 : 56, 14);

    // Legs (wide Minang Silek galembong pants) with dark pixel outlines
    outlinedRect(cx - legSpread - 5, hipY, 12, baseY - hipY, palette.outfit);
    outlinedRect(cx + legSpread - 7, hipY, 12, baseY - hipY, palette.outfit);
    // Feet
    outlinedRect(cx - legSpread - 6, baseY - 4, 13, 5, palette.skin);
    outlinedRect(cx + legSpread - 7, baseY - 4, 13, 5, palette.skin);

    // Torso
    const torsoTop = hipY - 28;
    outlinedRect(cx - 12, torsoTop, 24, 30, palette.outfit);
    // Gold/accent collar & Minang songket waist sash
    g.fillStyle(palette.trim, 1);
    g.fillRect(cx - 4, torsoTop, 8, 4);
    outlinedRect(cx - 13, hipY - 6, 26, 7, palette.sash);

    // Head + traditional Minang deta headband
    const headY = torsoTop - 18;
    outlinedRect(cx - 9, headY, 18, 17, palette.skin);
    outlinedRect(cx - 10, headY - 4, 20, 7, 0x1b1514);
    // Deta fold peak with dark outline
    g.fillStyle(outline, 1);
    g.fillTriangle(cx - 10, headY - 1, cx, headY - 12, cx + 10, headY - 1);
    g.fillStyle(palette.headband, 1);
    g.fillRect(cx - 10, headY - 2, 20, 4);
    g.fillTriangle(cx - 8, headY - 2, cx, headY - 10, cx + 8, headY - 2);
    // Eyes facing opponent
    g.fillStyle(outline, 1);
    const eyeX = facing === 1 ? cx + 3 : cx - 6;
    g.fillRect(eyeX, headY + 6, 3, 3);

    // Articulated arms + pixel motion slash per stance (properly mirrored by facing)
    const handColor = palette.skin;

    if (stance === 'IDLE') {
      // Forward guard arm & rear balance arm extending outward symmetrically
      facingRect(cx, 10, torsoTop + 6, 10, 6, palette.outfit);
      facingRect(cx, -18, torsoTop + 10, 8, 6, palette.outfit);
      facingRect(cx, 19, torsoTop + 5, 6, 6, handColor);
      facingRect(cx, -22, torsoTop + 10, 5, 6, handColor);
    } else if (stance === 'KUDA_KUDA') {
      // Both arms braced wide & low
      outlinedRect(cx - 24, torsoTop + 12, 14, 7, palette.outfit);
      outlinedRect(cx + 10, torsoTop + 12, 14, 7, palette.outfit);
      outlinedRect(cx - 28, torsoTop + 11, 6, 8, handColor);
      outlinedRect(cx + 22, torsoTop + 11, 6, 8, handColor);
      // Ground impact ring
      g.lineStyle(3, 0x4ea8de, 0.9);
      g.strokeEllipse(cx, baseY + 2, 66, 14);
    } else if (stance === 'TANGKIS_ATAS') {
      // High overhead block
      outlinedRect(cx - 14, headY - 14, 28, 7, palette.outfit);
      facingRect(cx, 11, headY - 15, 6, 7, handColor);
      // Overhead golden arc
      g.lineStyle(3, 0x52c46b, 0.95);
      g.beginPath();
      g.arc(cx, headY - 8, 24, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340));
      g.strokePath();
    } else if (stance === 'TANGKIS_KIRI') {
      // Sweeping left deflection
      outlinedRect(cx - 32, torsoTop + 2, 22, 7, palette.outfit);
      outlinedRect(cx - 36, torsoTop + 1, 7, 8, handColor);
      g.lineStyle(3, 0xe85d54, 0.95);
      g.beginPath();
      g.arc(cx - 20, torsoTop + 6, 20, Phaser.Math.DegToRad(115), Phaser.Math.DegToRad(245));
      g.strokePath();
    } else if (stance === 'TANGKIS_KANAN') {
      // Sweeping right deflection
      outlinedRect(cx + 10, torsoTop + 2, 22, 7, palette.outfit);
      outlinedRect(cx + 29, torsoTop + 1, 7, 8, handColor);
      g.lineStyle(3, 0xf5c84c, 0.95);
      g.beginPath();
      g.arc(cx + 20, torsoTop + 6, 20, Phaser.Math.DegToRad(-65), Phaser.Math.DegToRad(65));
      g.strokePath();
    } else if (stance === 'SERANG') {
      // Forward tiger palm strike with burst
      facingRect(cx, 10, torsoTop + 6, 26, 8, palette.outfit);
      facingRect(cx, 34, torsoTop + 4, 8, 10, handColor);
      // Impact starburst
      const fxX = facing === 1 ? cx + 44 : cx - 44;
      const fxY = torsoTop + 9;
      g.lineStyle(3, 0xff9f43, 1);
      g.lineBetween(fxX - 8, fxY - 8, fxX + 8, fxY + 8);
      g.lineBetween(fxX - 8, fxY + 8, fxX + 8, fxY - 8);
      g.lineStyle(2, 0xfff4c2, 1);
      g.strokeCircle(fxX, fxY, 10);
    }
  }

  private finishGame(won: boolean): void {
    if (this.phase === 'FINISHED') return;
    this.phase = 'FINISHED';
    this.resultWon = won;
    this.timerBarBg.setVisible(false);
    this.timerBarFill.setVisible(false);

    if (won && !this.stateCommitted) {
      this.stateCommitted = true;
      gameState.addMoney(1500);
      gameState.markActivityDone('silek');
      gameState.consumeStamina(10);
      gameState.advanceTimeOfDay();
      audioEngine.sfxCoin();
    }

    this.showResultOverlay(won);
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
        .text(VIEW_W / 2, 98, won ? 'LATIHAN SILEK LULUS!' : 'LATIHAN SILEK GAGAL', {
          fontFamily: 'monospace',
          fontSize: '19px',
          fontStyle: 'bold',
          color: won ? '#ffe066' : '#ff7b72',
        })
        .setOrigin(0.5)
    );

    const lines = [
      `Ronde Selesai: ${won ? 3 : this.roundIndex} / 3`,
      `Sisa Nyawa   : ${this.lives} / 3`,
      won
        ? 'Hadiah       : +Rp 1.500 & Gelar Pandeka Muda!'
        : 'Tips         : Hafalkan irama dan arah jurus Tuo Silek!',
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
      : '[R] Latihan Lagi   •   [E / Space] Kembali ke Nagari';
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
      gameState.advanceTimeOfDay();
    }
    const summary = this.resultWon
      ? 'Lulus 3 ronde Latihan Silek di Surau! +Rp 1.500.'
      : 'Latihan Silek belum tuntas. Berlatih lagi bersama Tuo Silek!';

    audioEngine.sfxInteract();
    this.game.events.emit('ui:set-hud-visible', true);
    this.game.events.emit('outdoor:minigame-done', {
      game: 'silek',
      won: this.resultWon,
      summary,
    });
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }

  private cancelToNagari(): void {
    audioEngine.sfxInteract();
    this.game.events.emit('ui:set-hud-visible', true);
    this.scene.resume('OutdoorScene');
    this.scene.stop();
  }
}
