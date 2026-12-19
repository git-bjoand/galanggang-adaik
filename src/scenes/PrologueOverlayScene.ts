import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';

export interface PrologueDialogLine {
  speaker: string;
  tag?: string;
  text: string;
  portraitKey?: string;
  side?: 'left' | 'right';
}

export class PrologueOverlayScene extends Phaser.Scene {
  private blackout!: Phaser.GameObjects.Rectangle;
  private narrationGroup!: Phaser.GameObjects.Container;
  private narrationTitle!: Phaser.GameObjects.Text;
  private narrationBody!: Phaser.GameObjects.Text;
  private narrationHint!: Phaser.GameObjects.Text;

  private dialogGroup!: Phaser.GameObjects.Container;
  private speakerText!: Phaser.GameObjects.Text;
  private speakerBg!: Phaser.GameObjects.Rectangle;
  private tagText!: Phaser.GameObjects.Text;
  private bodyText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private leftPortrait!: Phaser.GameObjects.Image;
  private rightPortrait!: Phaser.GameObjects.Image;

  private captionText!: Phaser.GameObjects.Text;

  private onAdvanceCb: (() => void) | null = null;
  private onSkipCb: (() => void) | null = null;
  private advanceArmed = false;

  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyEnter!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;
  private keyEsc!: Phaser.Input.Keyboard.Key;

  private typewriterTimer: Phaser.Time.TimerEvent | null = null;
  private fullText = '';
  private typingDone = true;

  constructor() {
    super({ key: 'PrologueOverlayScene' });
  }

  create(): void {
    this.cameras.main.setScroll(0, 0).setZoom(1);

    // Full-screen blackout for intro cards and transitions (no opaque letterbox bars clipping top/bottom)
    this.blackout = this.add.rectangle(640, 360, 1280, 720, 0x090605, 1).setDepth(20);

    // Intro narration card
    this.narrationTitle = this.add
      .text(640, 250, 'PROLOG — NAGARI MINANG', {
        fontFamily: 'monospace',
        fontSize: '20px',
        color: '#f2c14e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.narrationBody = this.add
      .text(640, 345, '', {
        fontFamily: 'monospace',
        fontSize: '22px',
        color: '#f8f1e5',
        align: 'center',
        lineSpacing: 12,
        wordWrap: { width: 880 },
      })
      .setOrigin(0.5);

    this.narrationHint = this.add
      .text(640, 468, '[Space / E / Klik] Lanjut', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#c9a86a',
      })
      .setOrigin(0.5);

    this.narrationGroup = this.add
      .container(0, 0, [this.narrationTitle, this.narrationBody, this.narrationHint])
      .setDepth(30)
      .setAlpha(0);

    // Floating location caption during car drive
    this.captionText = this.add
      .text(44, 72, '', {
        fontFamily: 'monospace',
        fontSize: '17px',
        color: '#ffe082',
        backgroundColor: '#1a100cb8',
        padding: { x: 14, y: 8 },
      })
      .setDepth(25)
      .setAlpha(0);

    // Portraits behind dialog box
    this.leftPortrait = this.add
      .image(168, 720, 'dialog-rizal-neutral')
      .setOrigin(0.5, 1)
      .setScale(0.42)
      .setDepth(32)
      .setVisible(false);

    this.rightPortrait = this.add
      .image(1112, 720, 'prolog-portrait-datuak')
      .setOrigin(0.5, 1)
      .setScale(0.42)
      .setDepth(32)
      .setVisible(false);

    // RPG Dialog Box matching UIScene aesthetic (lifted cleanly above bottom edge)
    const boxBg = this.add
      .rectangle(640, 594, 780, 162, 0x221510, 0.96)
      .setStrokeStyle(3, 0xd4a024, 1);
    const boxInner = this.add
      .rectangle(640, 594, 768, 150)
      .setStrokeStyle(1, 0x7c5321, 0.75);

    this.speakerBg = this.add
      .rectangle(350, 502, 190, 34, 0x8f1d1d, 1)
      .setStrokeStyle(2, 0xd4a024, 1);
    this.speakerText = this.add
      .text(350, 502, '', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#ffe082',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.tagText = this.add
      .text(460, 502, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#f5d999',
        backgroundColor: '#2a1a14e6',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0, 0.5);

    this.bodyText = this.add.text(286, 536, '', {
      fontFamily: 'monospace',
      fontSize: '19px',
      color: '#f8f1e5',
      lineSpacing: 8,
      wordWrap: { width: 708 },
    });

    this.hintText = this.add
      .text(1006, 654, '[Space / E / Klik] Lanjut', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffd875',
      })
      .setOrigin(1, 0.5);

    this.dialogGroup = this.add
      .container(0, 0, [
        boxBg,
        boxInner,
        this.speakerBg,
        this.speakerText,
        this.tagText,
        this.bodyText,
        this.hintText,
      ])
      .setDepth(40)
      .setVisible(false);

    // Persistent top-right Skip button
    const skipBg = this.add
      .rectangle(0, 0, 168, 36, 0x2a1a14, 0.92)
      .setStrokeStyle(2, 0xd4a024, 1)
      .setInteractive({ useHandCursor: true });
    const skipLabel = this.add
      .text(0, 0, 'Lewati [ESC]', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffe082',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.add.container(1168, 30, [skipBg, skipLabel]).setDepth(60);

    skipBg.on('pointerover', () => skipBg.setFillStyle(0x472c21, 0.98));
    skipBg.on('pointerout', () => skipBg.setFillStyle(0x2a1a14, 0.92));
    skipBg.on('pointerdown', (
      _p: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      ev: Phaser.Types.Input.EventData
    ) => {
      ev.stopPropagation();
      this.triggerSkip();
    });

    // Click anywhere on canvas advances current narration/dialog line
    this.input.on('pointerdown', () => {
      this.handleAdvanceInput();
    });

    // Keyboard controls
    if (this.input.keyboard) {
      this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.keyEnter = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
      this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      this.keyEsc = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopTypewriter();
      this.onAdvanceCb = null;
      this.onSkipCb = null;
    });

    this.game.events.emit('prologue:overlay-ready');
  }

  update(): void {
    if (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.triggerSkip();
      return;
    }
    if (
      (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) ||
      (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
      (this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE))
    ) {
      this.handleAdvanceInput();
    }
  }

  public setSkipHandler(cb: () => void): void {
    this.onSkipCb = cb;
  }

  private triggerSkip(): void {
    audioEngine.sfxInteract();
    const cb = this.onSkipCb;
    this.onSkipCb = null;
    cb?.();
  }

  private handleAdvanceInput(): void {
    if (!this.advanceArmed) return;
    if (!this.typingDone) {
      this.finishTypewriter();
      return;
    }
    const cb = this.onAdvanceCb;
    this.onAdvanceCb = null;
    this.advanceArmed = false;
    audioEngine.sfxInteract();
    cb?.();
  }

  public showNarrationCard(title: string, text: string, onNext: () => void): void {
    this.dialogGroup.setVisible(false);
    this.leftPortrait.setVisible(false);
    this.rightPortrait.setVisible(false);
    this.captionText.setAlpha(0);
    this.blackout.setAlpha(1);
    this.narrationTitle.setText(title);
    this.narrationBody.setText(text);
    this.narrationGroup.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.narrationGroup,
      alpha: 1,
      duration: 450,
      ease: 'Quad.easeOut',
    });
    this.onAdvanceCb = onNext;
    this.typingDone = true;
    this.advanceArmed = true;
  }

  public fadeToWorld(durationMs = 700, onComplete?: () => void): void {
    this.advanceArmed = false;
    this.tweens.add({
      targets: this.narrationGroup,
      alpha: 0,
      duration: 300,
      onComplete: () => {
        this.narrationGroup.setVisible(false);
      },
    });
    this.tweens.add({
      targets: this.blackout,
      alpha: 0,
      duration: durationMs,
      ease: 'Quad.easeOut',
      onComplete: () => onComplete?.(),
    });
  }

  public fadeToBlack(durationMs = 550, onComplete?: () => void): void {
    this.advanceArmed = false;
    this.dialogGroup.setVisible(false);
    this.leftPortrait.setVisible(false);
    this.rightPortrait.setVisible(false);
    this.tweens.add({
      targets: this.blackout,
      alpha: 1,
      duration: durationMs,
      ease: 'Quad.easeInOut',
      onComplete: () => onComplete?.(),
    });
  }

  public showCaption(text: string): void {
    this.captionText.setText(text).setAlpha(0);
    this.tweens.killTweensOf(this.captionText);
    this.tweens.add({
      targets: this.captionText,
      alpha: 1,
      duration: 350,
    });
  }

  public hideCaption(): void {
    this.tweens.killTweensOf(this.captionText);
    this.tweens.add({
      targets: this.captionText,
      alpha: 0,
      duration: 300,
    });
  }

  public showDialogLine(line: PrologueDialogLine, onNext: () => void): void {
    this.narrationGroup.setVisible(false);
    this.blackout.setAlpha(0);
    this.dialogGroup.setVisible(true);

    const side = line.side ?? 'right';
    this.speakerText.setText(line.speaker);
    const tabW = Math.max(150, Math.min(300, line.speaker.length * 12 + 44));
    this.speakerBg.setSize(tabW, 34);
    const tabX = 256 + tabW / 2;
    this.speakerBg.setX(tabX);
    this.speakerText.setX(tabX);
    this.tagText.setText(line.tag ?? '');
    this.tagText.setX(256 + tabW + 10);
    this.tagText.setVisible(Boolean(line.tag));

    if (line.portraitKey && this.textures.exists(line.portraitKey)) {
      const target = side === 'left' ? this.leftPortrait : this.rightPortrait;
      const other = side === 'left' ? this.rightPortrait : this.leftPortrait;
      target.setTexture(line.portraitKey).setVisible(true).setTint(0xffffff).setAlpha(1);
      // Scale portraits cleanly to match anime dialog proportions regardless of source resolution
      const texImg = this.textures.get(line.portraitKey).getSourceImage() as HTMLImageElement;
      const srcH = texImg?.height || 512;
      const isParentPortrait =
        line.portraitKey === 'prolog-dodi-portrait' ||
        line.portraitKey === 'prolog-dodi-portrait-stern' ||
        line.portraitKey === 'prolog-siti-portrait';
      const desiredH = isParentPortrait ? 390 : 350;
      target.setScale(desiredH / srcH);
      target.y = 720;
      this.textures.get(line.portraitKey).setFilter(Phaser.Textures.FilterMode.LINEAR);
      if (other.visible) {
        other.setTint(0x999999).setAlpha(0.75);
      }
    } else {
      this.leftPortrait.setVisible(false);
      this.rightPortrait.setVisible(false);
    }

    this.fullText = line.text;
    this.bodyText.setText('');
    this.typingDone = false;
    this.advanceArmed = true;
    this.onAdvanceCb = onNext;

    this.stopTypewriter();
    let idx = 0;
    this.typewriterTimer = this.time.addEvent({
      delay: 18,
      repeat: Math.max(0, this.fullText.length - 1),
      callback: () => {
        idx += 1;
        this.bodyText.setText(this.fullText.slice(0, idx));
        if (idx >= this.fullText.length) {
          this.typingDone = true;
        }
      },
    });
  }

  public hideDialog(): void {
    this.stopTypewriter();
    this.dialogGroup.setVisible(false);
    this.leftPortrait.setVisible(false);
    this.rightPortrait.setVisible(false);
  }

  private finishTypewriter(): void {
    this.stopTypewriter();
    this.bodyText.setText(this.fullText);
    this.typingDone = true;
  }

  private stopTypewriter(): void {
    if (this.typewriterTimer) {
      this.typewriterTimer.remove(false);
      this.typewriterTimer = null;
    }
  }
}
