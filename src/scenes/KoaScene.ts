import Phaser from 'phaser';
import { audioEngine } from '../audio/AudioEngine';
import {
  KOA_META_BY_ID,
  chooseRecommendedDiscardIndex,
  countById,
  createShuffledKoaDeck,
  describeHandProgress,
  findWinningDiscardIndex,
  isWinningHand5,
  shouldTakeDiscard,
  sortKoaHand,
  type KoaCard,
} from '../data/koaLogic';
import { gameState } from '../state/GameState';
import { socialState } from '../state/SocialState';
import { renderMinigameResultCard } from '../ui/MinigameResultCard';

type PlayerSlot = 0 | 1 | 2 | 3; // 0=Rizal, 1=Mak Sati, 2=Mak Darman, 3=Uda Hendra
type TurnPhase = 'DRAW' | 'DISCARD' | 'AI_THINK' | 'RESULT';

interface SeatInfo {
  slot: PlayerSlot;
  name: string;
  npcId?: 'mak_sati' | 'mak_darman' | 'uda_hendra';
  spriteKey: string;
  x: number;
  y: number;
  banter: readonly string[];
}

const SEATS: readonly SeatInfo[] = [
  {
    slot: 0,
    name: 'Rizal',
    spriteKey: 'rizal',
    x: 640,
    y: 660,
    banter: [],
  },
  {
    slot: 1,
    name: 'Mak Sati',
    npcId: 'mak_sati',
    spriteKey: 'mak_sati',
    x: 130,
    y: 318,
    banter: ['Hmm, langkah tenang.', 'Kartu ini kurang cocok.', 'Awas, jangan lengah!'],
  },
  {
    slot: 2,
    name: 'Mak Darman',
    npcId: 'mak_darman',
    spriteKey: 'mak_darman',
    x: 640,
    y: 92,
    banter: ['Hoi, jangan tahan kartu tu!', 'Tebak siapa duluan koa?', 'Minum kopi dulu, Zal!'],
  },
  {
    slot: 3,
    name: 'Uda Hendra',
    npcId: 'uda_hendra',
    spriteKey: 'uda_hendra',
    x: 1148,
    y: 318,
    banter: ['Wih, hampir dapek pasang!', 'Santai aja, Zal!', 'Mantap buangannya!'],
  },
];

export class KoaScene extends Phaser.Scene {
  private deck: KoaCard[] = [];
  private discardPile: KoaCard[] = [];
  private hands: KoaCard[][] = [[], [], [], []];

  private activeTurn: PlayerSlot = 0;
  private phase: TurnPhase = 'DRAW';
  private tutorialMode = false;
  private tutorialDrawDone = false;
  private tutorialDiscardDone = false;
  private cheeredPair = false;
  private cheeredTrio = false;
  private matchStartMs = 0;
  private busyTimer: Phaser.Time.TimerEvent | null = null;
  private resultShown = false;

  // Dynamic UI groups
  private handContainer!: Phaser.GameObjects.Container;
  private deckVisualGroup!: Phaser.GameObjects.Container;
  private discardVisualGroup!: Phaser.GameObjects.Container;
  private seatStatusTexts: Phaser.GameObjects.Text[] = [];
  private seatCountTexts: Phaser.GameObjects.Text[] = [];
  private banterTexts: Phaser.GameObjects.Text[] = [];

  private statusBannerText!: Phaser.GameObjects.Text;
  private handProgressText!: Phaser.GameObjects.Text;
  private datuakText!: Phaser.GameObjects.Text;
  private koaBtn!: Phaser.GameObjects.Container;
  private deckHit!: Phaser.GameObjects.Rectangle;
  private discardHit!: Phaser.GameObjects.Rectangle;
  private drawArrow!: Phaser.GameObjects.Text;

  private keyEsc!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;

  constructor() {
    super({ key: 'KoaScene' });
  }

  create(): void {
    this.cameras.main.setScroll(0, 0).setZoom(1);
    this.game.events.emit('ui:set-hud-visible', false);

    this.tutorialMode = gameState.getQuestFlag('koa_tutorial_done') !== true;
    this.tutorialDrawDone = false;
    this.tutorialDiscardDone = false;
    this.cheeredPair = false;
    this.cheeredTrio = false;
    this.resultShown = false;
    this.matchStartMs = this.time.now;

    this.buildTableBackground();
    this.buildSeatsAndHeader();
    this.buildCenterPiles();
    this.buildDatuakMentorPanel();
    this.buildKoaWinButton();

    this.handContainer = this.add.container(0, 0).setDepth(30);

    if (this.input.keyboard) {
      this.keyEsc = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
      this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.busyTimer) {
        this.busyTimer.remove(false);
        this.busyTimer = null;
      }
      this.game.events.emit('ui:set-hud-visible', true);
    });

    this.startNewDeal();
  }

  update(): void {
    if (this.resultShown) {
      if (
        (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) ||
        (this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE)) ||
        (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc))
      ) {
        this.exitToLapau();
      }
      return;
    }

    if (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.exitToLapau();
    }
  }

  private buildTableBackground(): void {
    // Rich warm Minang lapau wood + felt koa table
    this.add.rectangle(640, 360, 1280, 720, 0x24140d);
    const felt = this.add
      .rectangle(640, 342, 920, 468, 0x1b4332, 1)
      .setStrokeStyle(10, 0x6f4324, 1);
    felt.setDepth(1);
    this.add.rectangle(640, 342, 898, 446).setStrokeStyle(2, 0xd4a024, 0.55).setDepth(2);

    // Subtle decorative corner motifs
    this.add.circle(236, 150, 26, 0x4b2e1b, 0.7).setStrokeStyle(2, 0xd4a024, 0.6).setDepth(2);
    this.add
      .text(236, 150, 'KOPI', { fontFamily: 'monospace', fontSize: '10px', color: '#f5e6cc' })
      .setOrigin(0.5)
      .setDepth(3);

    this.add.circle(1044, 150, 26, 0x4b2e1b, 0.7).setStrokeStyle(2, 0xd4a024, 0.6).setDepth(2);
    this.add
      .text(1044, 150, 'PISANG', { fontFamily: 'monospace', fontSize: '9px', color: '#ffe082' })
      .setOrigin(0.5)
      .setDepth(3);
  }

  private buildSeatsAndHeader(): void {
    // Top bar title + exit button
    this.add
      .text(28, 22, this.tutorialMode ? 'BELAJAR KOA — DIBIMBING DATUAK' : 'MAIN KOA — LAPAU TEK YANTI', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#ffd875',
        fontStyle: 'bold',
      })
      .setDepth(50);

    this.statusBannerText = this.add
      .text(640, 26, '', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#f8f1e5',
      })
      .setOrigin(0.5, 0)
      .setDepth(50);

    const exitBg = this.add
      .rectangle(1196, 30, 128, 34, 0x3b2217, 0.95)
      .setStrokeStyle(2, 0xd4a024, 1)
      .setInteractive({ useHandCursor: true })
      .setDepth(50);
    this.add
      .text(1196, 30, 'Keluar [ESC]', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#ffe082',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(51);
    exitBg.on('pointerdown', () => this.exitToLapau());

    this.handProgressText = this.add
      .text(640, 502, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#86efac',
        backgroundColor: '#1a100ce0',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(45);

    this.seatStatusTexts = [];
    this.seatCountTexts = [];
    this.banterTexts = [];

    for (const s of SEATS) {
      if (s.slot === 0) {
        this.seatStatusTexts.push(this.add.text(0, 0, '').setVisible(false));
        this.seatCountTexts.push(this.add.text(0, 0, '').setVisible(false));
        this.banterTexts.push(this.add.text(0, 0, '').setVisible(false));
        continue;
      }

      const panel = this.add
        .rectangle(s.x, s.y, 174, 88, 0x2a1a14, 0.94)
        .setStrokeStyle(2, 0x8f6b36, 1)
        .setDepth(15);
      panel.setName(`seat-${s.slot}`);

      const icon = this.add
        .sprite(s.x - 58, s.y + 4, s.spriteKey, 24)
        .setOrigin(0.5, 0.65)
        .setScale(1.35)
        .setDepth(16);
      void icon;

      const nameTxt = this.add
        .text(s.x + 14, s.y - 20, s.name, {
          fontFamily: 'monospace',
          fontSize: '14px',
          color: '#ffd875',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(17);
      this.seatStatusTexts.push(nameTxt);

      const cntTxt = this.add
        .text(s.x + 14, s.y + 8, '5 kartu', {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#e5d5c0',
        })
        .setOrigin(0.5)
        .setDepth(17);
      this.seatCountTexts.push(cntTxt);

      const banter = this.add
        .text(s.x, s.y + (s.slot === 2 ? 58 : -64), '', {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#221510',
          backgroundColor: '#ffe082',
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(55)
        .setAlpha(0);
      this.banterTexts.push(banter);
    }
  }

  private buildCenterPiles(): void {
    // Draw pile (Tumpukan)
    this.deckVisualGroup = this.add.container(546, 336).setDepth(20);
    this.deckHit = this.add
      .rectangle(546, 336, 108, 178, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .setDepth(28);
    this.deckHit.on('pointerdown', () => this.handlePlayerDrawFromDeck());

    this.add
      .text(546, 434, 'AMBIL BARU', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#ffe082',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(25);

    // Discard pile (Buangan Terakhir)
    this.discardVisualGroup = this.add.container(734, 336).setDepth(20);
    this.discardHit = this.add
      .rectangle(734, 336, 108, 178, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .setDepth(28);
    this.discardHit.on('pointerdown', () => this.handlePlayerTakeDiscard());

    this.add
      .text(734, 434, 'PUNGUT BUANGAN', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#7dd3fc',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(25);

    this.drawArrow = this.add
      .text(546, 224, '▼ KLIK', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffe082',
        fontStyle: 'bold',
        stroke: '#1a0e08',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(45);
    this.tweens.add({
      targets: this.drawArrow,
      y: 234,
      duration: 500,
      yoyo: true,
      repeat: -1,
    });
  }

  private buildDatuakMentorPanel(): void {
    // Bottom-right mentor panel: Datuak Rajo Mudo stands beside Rizal coaching!
    this.add
      .rectangle(1088, 608, 356, 168, 0x221510, 0.96)
      .setStrokeStyle(3, 0xd4a024, 1)
      .setDepth(40);

    if (this.textures.exists('prolog-portrait-datuak')) {
      const pTex = this.textures.get('prolog-portrait-datuak');
      pTex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const src = pTex.getSourceImage() as HTMLImageElement;
      const scale = 148 / (src?.height || 512);
      this.add
        .image(962, 690, 'prolog-portrait-datuak')
        .setOrigin(0.5, 1)
        .setScale(scale)
        .setDepth(41);
    }

    this.add
      .text(1018, 536, 'Datuak Rajo Mudo', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffd875',
        fontStyle: 'bold',
      })
      .setDepth(42);

    this.datuakText = this.add
      .text(1018, 560, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#f8f1e5',
        lineSpacing: 5,
        wordWrap: { width: 234 },
      })
      .setDepth(42);
  }

  private buildKoaWinButton(): void {
    const bg = this.add
      .rectangle(0, 0, 200, 44, 0x166534, 1)
      .setStrokeStyle(3, 0xfde047, 1)
      .setInteractive({ useHandCursor: true });
    const label = this.add
      .text(0, 0, 'KOA! (MENANG!)', {
        fontFamily: 'monospace',
        fontSize: '16px',
        color: '#fde047',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.koaBtn = this.add.container(640, 470, [bg, label]).setDepth(55).setVisible(false);
    bg.on('pointerdown', () => this.declarePlayerKoa());
  }

  private setDatuakCoach(text: string): void {
    this.datuakText.setText(text);
  }

  private showBanter(slot: PlayerSlot, text: string): void {
    const t = this.banterTexts[slot];
    if (!t) return;
    this.tweens.killTweensOf(t);
    t.setText(text).setAlpha(1);
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1300,
      duration: 450,
    });
  }

  private startNewDeal(): void {
    this.deck = createShuffledKoaDeck();
    this.discardPile = [];
    this.hands = [[], [], [], []];
    let practiceDraw: KoaCard | undefined;

    if (this.tutorialMode) {
      for (const id of ['koa_0', 'koa_0', 'koa_3', 'koa_3', 'koa_8']) {
        const index = this.deck.findIndex((card) => card.id === id);
        this.hands[0].push(...this.deck.splice(index, 1));
      }
      const targetIndex = this.deck.findIndex((card) => card.id === 'koa_0');
      this.discardPile.push(...this.deck.splice(targetIndex, 1));
      [practiceDraw] = this.deck.splice(this.deck.findIndex((card) => card.id === 'koa_0'), 1);
    }

    for (let i = 0; i < 5; i++) {
      for (let p = 0; p < 4; p++) {
        if (p === 0 && this.tutorialMode) continue;
        this.hands[p].push(this.deck.pop()!);
      }
    }
    this.hands[0] = sortKoaHand(this.hands[0]);
    if (!this.tutorialMode) this.discardPile.push(this.deck.pop()!);
    else if (practiceDraw) this.deck.push(practiceDraw);

    this.activeTurn = 0;
    this.phase = 'DRAW';
    this.refreshAllVisuals();

    if (this.tutorialMode) {
      this.setDatuakCoach(
        'Duduk di kursi Datuak, Ijal. Giliran pertama: klik AMBIL BARU (atau PUNGUT jika ada kartu kembar di tanganmu).'
      );
    } else {
      this.setDatuakCoach('Ayo Ijal, kalahkan Mak Darman! Cari 1 Trio (3 kembar) + 1 Pasang (2 kembar).');
    }
  }

  private refreshAllVisuals(): void {
    // 1. Update seat counts
    for (let p = 1; p < 4; p++) {
      const isTurn = this.activeTurn === p && this.phase === 'AI_THINK';
      this.seatStatusTexts[p].setColor(isTurn ? '#86efac' : '#ffd875');
      this.seatCountTexts[p].setText(`${this.hands[p].length} kartu`);
    }

    // 2. Render draw pile
    this.deckVisualGroup.removeAll(true);
    const backBg = this.add
      .rectangle(0, 0, 88, 158, 0x7c1d1d, 1)
      .setStrokeStyle(3, 0xd4a024, 1);
    const inner = this.add.rectangle(0, 0, 74, 144, 0x4b1212, 1).setStrokeStyle(1, 0xf2c14e, 0.8);
    const countTxt = this.add
      .text(0, 0, `${this.deck.length}`, {
        fontFamily: 'monospace',
        fontSize: '28px',
        color: '#ffe082',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.deckVisualGroup.add([backBg, inner, countTxt]);

    // 3. Render discard pile
    this.discardVisualGroup.removeAll(true);
    const topDiscard = this.discardPile[this.discardPile.length - 1];
    if (topDiscard) {
      const meta = KOA_META_BY_ID[topDiscard.id];
      const frame = this.add
        .rectangle(0, 0, 88, 158, 0x1a100c, 0.35)
        .setStrokeStyle(3, meta.accentColor, 1);
      const cardImg = this.add.image(0, -4, topDiscard.id).setDisplaySize(80, 148);
      const tag = this.add
        .text(0, 62, meta.shortTag, {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#111',
          backgroundColor: meta.accentHex,
          padding: { x: 5, y: 1 },
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      this.discardVisualGroup.add([frame, cardImg, tag]);
    } else {
      const emptyBox = this.add
        .rectangle(0, 0, 88, 158, 0x112a1f, 0.6)
        .setStrokeStyle(2, 0x7dd3fc, 0.45);
      this.discardVisualGroup.add(emptyBox);
    }

    // 4. Render player's hand (fan of crisp koa cards)
    this.handContainer.removeAll(true);
    const hand = this.hands[0];
    const counts = countById(hand);
    const cardSpacing = hand.length >= 6 ? 98 : 112;
    const startX = 430 - ((hand.length - 1) * cardSpacing) / 2;
    const recommendedDiscard =
      this.phase === 'DISCARD' && this.activeTurn === 0
        ? chooseRecommendedDiscardIndex(hand)
        : -1;

    for (let i = 0; i < hand.length; i++) {
      const card = hand[i];
      const meta = KOA_META_BY_ID[card.id];
      const cnt = counts.get(card.id) ?? 1;
      const cx = startX + i * cardSpacing;
      const cy = 610;

      const cGroup = this.add.container(cx, cy);
      const glowColor = cnt >= 3 ? 0x4ade80 : cnt === 2 ? 0xfde047 : meta.accentColor;
      const frame = this.add
        .rectangle(0, 0, 88, 160, 0x1a100c, 0.25)
        .setStrokeStyle(cnt >= 2 ? 4 : 2, glowColor, 1);
      const img = this.add.image(0, -4, card.id).setDisplaySize(80, 148);
      const tag = this.add
        .text(0, 62, cnt >= 3 ? `${meta.shortTag} TRIO` : cnt === 2 ? `${meta.shortTag} ×2` : meta.shortTag, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#111',
          backgroundColor: cnt >= 3 ? '#4ade80' : cnt === 2 ? '#fde047' : meta.accentHex,
          padding: { x: 4, y: 1 },
          fontStyle: 'bold',
        })
        .setOrigin(0.5);

      cGroup.add([frame, img, tag]);

      // Highlight recommended discard during tutorial first discard
      if (this.tutorialMode && !this.tutorialDiscardDone && i === recommendedDiscard) {
        const ptr = this.add
          .text(0, -96, '▼ BUANG', {
            fontFamily: 'monospace',
            fontSize: '12px',
            color: '#ffe082',
            stroke: '#1a0e08',
            strokeThickness: 3,
            fontStyle: 'bold',
          })
          .setOrigin(0.5);
        cGroup.add(ptr);
      }

      const hit = this.add
        .rectangle(0, 0, 88, 160, 0x000000, 0.001)
        .setInteractive({ useHandCursor: this.phase === 'DISCARD' && this.activeTurn === 0 });
      hit.on('pointerover', () => {
        if (this.phase === 'DISCARD' && this.activeTurn === 0) {
          cGroup.y = cy - 12;
        }
      });
      hit.on('pointerout', () => {
        cGroup.y = cy;
      });
      hit.on('pointerdown', () => this.handlePlayerDiscard(i));
      cGroup.add(hit);

      this.handContainer.add(cGroup);
    }

    // 5. Status text & KOA button
    const canWin =
      this.activeTurn === 0 &&
      this.phase === 'DISCARD' &&
      findWinningDiscardIndex(this.hands[0]) !== -1;
    this.koaBtn.setVisible(canWin);
    this.handProgressText.setText(describeHandProgress(this.hands[0]));
    this.handProgressText.setVisible(!canWin);

    if (this.activeTurn === 0 && this.phase === 'DRAW') {
      this.statusBannerText.setText('Giliran Rizal — Klik AMBIL BARU atau PUNGUT BUANGAN');
      const wantsDiscard = topDiscard && shouldTakeDiscard(this.hands[0], topDiscard);
      this.drawArrow.setVisible(true).setX(wantsDiscard ? 734 : 546);
      this.drawArrow.setText(wantsDiscard ? '▼ PUNGUT!' : '▼ AMBIL');
    } else if (this.activeTurn === 0 && this.phase === 'DISCARD') {
      this.statusBannerText.setText(canWin ? 'KOMBINASI LENGKAP! KLIK KOA!' : 'Pilih 1 kartu di tanganmu untuk dibuang');
      this.drawArrow.setVisible(false);
    } else if (this.phase === 'AI_THINK') {
      this.statusBannerText.setText(`Giliran ${SEATS[this.activeTurn].name}...`);
      this.drawArrow.setVisible(false);
    }
  }

  private handlePlayerDrawFromDeck(): void {
    if (this.activeTurn !== 0 || this.phase !== 'DRAW' || this.resultShown) return;
    if (this.deck.length === 0) {
      this.finishMatch(null);
      return;
    }
    audioEngine.sfxInteract();
    this.hands[0].push(this.deck.pop()!);
    this.hands[0] = sortKoaHand(this.hands[0]);
    this.phase = 'DISCARD';
    this.onPlayerEnteredDiscard();
  }

  private handlePlayerTakeDiscard(): void {
    if (this.activeTurn !== 0 || this.phase !== 'DRAW' || this.resultShown) return;
    if (this.discardPile.length === 0) return;
    audioEngine.sfxInteract();
    this.hands[0].push(this.discardPile.pop()!);
    this.hands[0] = sortKoaHand(this.hands[0]);
    this.phase = 'DISCARD';
    this.onPlayerEnteredDiscard();
  }

  private onPlayerEnteredDiscard(): void {
    this.tutorialDrawDone = true;
    const canWin = findWinningDiscardIndex(this.hands[0]) !== -1;
    const counts = Array.from(countById(this.hands[0]).values());
    const hasTrio = counts.some((c) => c >= 3);
    const hasPair = counts.some((c) => c === 2);

    if (canWin) {
      this.setDatuakCoach('NAH! Rancak bana, Ijal! Sudah lengkap 1 Trio + 1 Pasang — klik tombol KOA! sekarang!');
    } else if (this.tutorialMode && !this.tutorialDiscardDone) {
      this.setDatuakCoach(
        'Bagus! Sekarang tanganmu 6 kartu. Buang 1 kartu yang tidak punya kembaran (lihat panah BUANG).'
      );
    } else if (hasTrio && !this.cheeredTrio) {
      this.cheeredTrio = true;
      this.setDatuakCoach('Mantap, sudah dapat 1 Trio! Tinggal cari 1 Pasang kembar lagi untuk KOA!');
    } else if (hasPair && !this.cheeredPair) {
      this.cheeredPair = true;
      this.setDatuakCoach('Elok! Kau sudah punya sepasang. Pertahankan kartu bertanda kuning itu!');
    }
    this.refreshAllVisuals();
  }

  private handlePlayerDiscard(idx: number): void {
    if (this.activeTurn !== 0 || this.phase !== 'DISCARD' || this.resultShown) return;
    if (idx < 0 || idx >= this.hands[0].length) return;

    audioEngine.sfxInteract();
    const [discarded] = this.hands[0].splice(idx, 1);
    this.discardPile.push(discarded);
    this.hands[0] = sortKoaHand(this.hands[0]);
    this.tutorialDiscardDone = true;

    if (isWinningHand5(this.hands[0])) {
      this.finishMatch(0);
      return;
    }

    if (this.deck.length === 0) {
      this.finishMatch(null);
      return;
    }

    this.activeTurn = 1;
    this.phase = 'AI_THINK';
    this.refreshAllVisuals();
    this.scheduleNextAiTurn();
  }

  private declarePlayerKoa(): void {
    if (this.activeTurn !== 0 || this.phase !== 'DISCARD' || this.resultShown) return;
    const winDiscardIdx = findWinningDiscardIndex(this.hands[0]);
    if (winDiscardIdx === -1) return;
    const [spare] = this.hands[0].splice(winDiscardIdx, 1);
    this.discardPile.push(spare);
    this.tutorialDiscardDone = true;
    this.finishMatch(0);
  }

  private scheduleNextAiTurn(): void {
    if (this.resultShown) return;
    this.busyTimer = this.time.delayedCall(620, () => {
      if (this.resultShown) return;
      const slot = this.activeTurn;
      const hand = this.hands[slot];
      const topDiscard = this.discardPile[this.discardPile.length - 1];

      // Draw from discard if helpful, else draw from deck
      if (topDiscard && shouldTakeDiscard(hand, topDiscard)) {
        hand.push(this.discardPile.pop()!);
      } else if (this.deck.length > 0) {
        hand.push(this.deck.pop()!);
      } else {
        this.finishMatch(null);
        return;
      }

      const discardIdx = chooseRecommendedDiscardIndex(hand);
      const [thrown] = hand.splice(discardIdx, 1);
      this.discardPile.push(thrown);
      audioEngine.sfxInteract();

      const seat = SEATS[slot];
      if (Math.random() < 0.45 && seat.banter.length > 0) {
        const line = seat.banter[Math.floor(Math.random() * seat.banter.length)];
        this.showBanter(slot, line);
      }

      if (isWinningHand5(hand)) {
        this.finishMatch(slot);
        return;
      }

      if (this.deck.length === 0) {
        this.finishMatch(null);
        return;
      }

      this.activeTurn = (((slot + 1) % 4) as PlayerSlot);
      if (this.activeTurn === 0) {
        this.phase = 'DRAW';
        if (this.tutorialMode) {
          const td = this.discardPile[this.discardPile.length - 1];
          if (td && shouldTakeDiscard(this.hands[0], td)) {
            this.setDatuakCoach(`Eh Ijal, buangan ${KOA_META_BY_ID[td.id].label} itu cocok! Klik PUNGUT BUANGAN.`);
          } else {
            this.setDatuakCoach('Giliranmu lagi, Ijal. Klik AMBIL BARU di tumpukan tengah.');
          }
        }
        this.refreshAllVisuals();
      } else {
        this.refreshAllVisuals();
        this.scheduleNextAiTurn();
      }
    });
  }

  private finishMatch(winnerSlot: PlayerSlot | null): void {
    if (this.resultShown) return;
    this.resultShown = true;
    this.phase = 'RESULT';
    if (this.busyTimer) {
      this.busyTimer.remove(false);
      this.busyTimer = null;
    }

    const playerWon = winnerSlot === 0;
    const elapsedSec = Math.max(1, Math.round((this.time.now - this.matchStartMs) / 1000));

    // Hospitality reward from Tek Yanti (no gambling!)
    const hospitality = gameState.getQuestFlag('koa_reward_day') !== gameState.day;
    if (hospitality) {
      gameState.addMakanan(1);
      gameState.setQuestFlag('koa_reward_day', gameState.day);
    }
    if (playerWon && hospitality) {
      gameState.addMoney(500);
      audioEngine.sfxCoin();
    } else {
      audioEngine.sfxInteract();
    }

    const firstTime = !gameState.getQuestFlag('koa_tutorial_done');
    if (firstTime && playerWon && this.tutorialDrawDone && this.tutorialDiscardDone) {
      gameState.setQuestFlag('koa_tutorial_done', true);
    }

    const datuakBonus = playerWon ? 4.0 : 2.5;
    const npcBonus = playerWon ? 3.0 : 2.0;
    socialState.applyActivityBonus(
      'datuak_rajo_mudo',
      datuakBonus,
      firstTime
        ? 'Datuak Rajo Mudo mengajari Rizal bermain Koa untuk pertama kalinya di Lapau.'
        : 'Rizal bermain Koa santai bersama Datuak dan warga di Lapau.',
      false
    );
    socialState.applyActivityBonus('mak_darman', npcBonus, 'Main Koa malam bersama Rizal di Lapau.');
    socialState.applyActivityBonus('mak_sati', npcBonus, 'Main Koa malam bersama Rizal di Lapau.');
    socialState.applyActivityBonus('uda_hendra', npcBonus, 'Main Koa malam bersama Rizal di Lapau.');

    const title =
      winnerSlot === null
        ? 'KOA SERI — IMBANG!'
        : playerWon
          ? 'RIZAL MENANG — KOA!'
          : `${SEATS[winnerSlot].name.toUpperCase()} MENANG KOA!`;
    const rewardLabel = !hospitality ? 'Traktiran hari ini sudah diterima' : playerWon
      ? '+Rp 500 & +1 Teh Talua/Makanan'
      : '+1 Teh Talua/Makanan (Traktiran)';

    renderMinigameResultCard(this, {
      title,
      won: playerWon || winnerSlot === null,
      viewWidth: 1280,
      viewHeight: 720,
      rows: [
        { label: 'Pemenang', value: winnerSlot === null ? 'Seri (Kartu habis)' : SEATS[winnerSlot].name },
        { label: 'Durasi', value: `${elapsedSec} detik` },
        { label: 'Traktiran Tek Yanti', value: rewardLabel },
        { label: 'Latihan', value: gameState.getQuestFlag('koa_tutorial_done') ? 'Koa siap dimainkan bebas' : 'Coba lagi bersama Datuak' },
      ],
      promptText: '[E / Space] Kembali ke Lapau',
    }).setDepth(90);
  }

  private exitToLapau(): void {
    this.scene.start('LapauScene', { fromKoa: true });
  }
}
