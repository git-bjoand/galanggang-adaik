import Phaser from 'phaser';
import {
  ActivityId,
  LocationName,
  TimeOfDay,
  gameState,
  formatRupiah,
} from '../state/GameState';
import { CULTURE_ENTRIES, CultureEntry, getCultureEntry } from '../data/cultureData';
import { CharacterId, resolveCharacterIdFromSpeaker } from '../data/characters';
import { isStoryClockLocked } from '../data/timeRules';
import type { DialogLine, DialogSide } from '../data/dialogues';
import { audioEngine } from '../audio/AudioEngine';

export interface DialogPayload {
  speaker: string;
  text: string;
  /** Optional multi-turn conversation. When present, speaker/text act as first line fallback. */
  lines?: DialogLine[];
  confirmLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  npcId?: CharacterId;
  npcExpression?: string;
  playerExpression?: string;
  activeSide?: DialogSide;
}

export interface SipakHudPayload {
  active: boolean;
  role?: 'SEEKER' | 'HIDER';
  phase?: 'COUNTDOWN' | 'ACTIVE';
  countdown?: number;
  timeLeft?: number;
  score?: number;
  aiState?: string;
  debugOn?: boolean;
  hint?: string;
}

interface HotbarItemSpec {
  slot: number;
  iconKey: string;
  label: string;
  hint: string;
}

const HOTBAR_ITEMS: HotbarItemSpec[] = [
  { slot: 0, iconKey: 'icon-cangkul', label: 'Cangkul', hint: 'Gemburkan tanah sawah' },
  { slot: 1, iconKey: 'icon-bibit', label: 'Bibit Padi', hint: 'Tanam di sawah gembur' },
  { slot: 2, iconKey: 'icon-sabit', label: 'Sabit', hint: 'Panen padi menguning' },
  { slot: 3, iconKey: 'icon-gabah', label: 'Gabah Padi', hint: 'Setor ke Rangkiang' },
  { slot: 4, iconKey: 'icon-makanan', label: 'Makanan Lapau', hint: '[E] Pulihkan +35 Stamina' },
  { slot: 5, iconKey: 'icon-buku', label: 'Buku Budaya', hint: '[E/B] Ensiklopedia Minang' },
];

const CHECKLIST_ITEMS: Array<{ id: ActivityId; label: string; place: string }> = [
  { id: 'sipak_tekong', label: 'Sipak Tekong (AI)', place: 'Lapangan' },
  { id: 'tari_gelombang', label: 'Tari Gelombang', place: 'Hlm. R. Gadang' },
  { id: 'nanam_padi', label: 'Nanam Padi', place: 'Sawah -> Rangkiang' },
  { id: 'pacu_kabau', label: 'Pacu Kabau', place: 'Dekat Sawah' },
  { id: 'landik', label: 'Malandik', place: 'Lapangan Tengah' },
  { id: 'silek', label: 'Latihan Silek', place: 'Hlm. Surau' },
];

const TIME_COLORS: Record<TimeOfDay, number> = {
  PAGI: 0xffe082,
  SIANG: 0xfff59d,
  SORE: 0xffa726,
  MALAM: 0x90caf9,
};

export class UIScene extends Phaser.Scene {
  private hudRoot!: Phaser.GameObjects.Container;

  // Top-left stamina & money
  private staminaFill!: Phaser.GameObjects.Rectangle;
  private staminaText!: Phaser.GameObjects.Text;
  private moneyText!: Phaser.GameObjects.Text;
  private adatBadge!: Phaser.GameObjects.Text;

  // Top-right location, time, buttons
  private locationText!: Phaser.GameObjects.Text;
  private dayTimeText!: Phaser.GameObjects.Text;
  private timeDot!: Phaser.GameObjects.Arc;
  private muteLabel!: Phaser.GameObjects.Text;
  private checklistBtnLabel!: Phaser.GameObjects.Text;

  // Checklist panel
  private checklistPanel!: Phaser.GameObjects.Container;
  private checklistRows: Phaser.GameObjects.Text[] = [];
  private checklistCultureText!: Phaser.GameObjects.Text;
  private checklistOpen = false;

  // Bottom hotbar
  private hotbarContainer!: Phaser.GameObjects.Container;
  private hotbarFrames: Phaser.GameObjects.Rectangle[] = [];
  private hotbarIcons: Phaser.GameObjects.Image[] = [];
  private hotbarCounts: Phaser.GameObjects.Text[] = [];
  private hotbarNameText!: Phaser.GameObjects.Text;

  // Sipak HUD
  private sipakContainer!: Phaser.GameObjects.Container;
  private sipakRoleText!: Phaser.GameObjects.Text;
  private sipakMainText!: Phaser.GameObjects.Text;
  private sipakSubText!: Phaser.GameObjects.Text;

  // Dialog modal
  private dialogContainer!: Phaser.GameObjects.Container;
  private dialogLeftPortrait!: Phaser.GameObjects.Image;
  private dialogRightPortrait!: Phaser.GameObjects.Image;
  private dialogSpeakerText!: Phaser.GameObjects.Text;
  private dialogBodyText!: Phaser.GameObjects.Text;
  private dialogCancelLabel!: Phaser.GameObjects.Text;
  private dialogCancelBtn!: Phaser.GameObjects.Container;
  private dialogConfirmLabel!: Phaser.GameObjects.Text;
  private dialogConfirmBtn!: Phaser.GameObjects.Container;
  private dialogProgressText!: Phaser.GameObjects.Text;
  private currentDialog: DialogPayload | null = null;
  private dialogLines: DialogLine[] = [];
  private dialogLineIndex = 0;
  private dialogRequestSeq = 0;

  // Encyclopedia modal
  private encycContainer!: Phaser.GameObjects.Container;
  private encycCounterText!: Phaser.GameObjects.Text;
  private encycListItems: Array<{
    id: string;
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
  }> = [];
  private encycPortrait!: Phaser.GameObjects.Image;
  private encycTitleText!: Phaser.GameObjects.Text;
  private encycCategoryText!: Phaser.GameObjects.Text;
  private encycStatusBadge!: Phaser.GameObjects.Text;
  private encycDescText!: Phaser.GameObjects.Text;
  private encycAdatBtn!: Phaser.GameObjects.Container;
  private encycAdatBtnText!: Phaser.GameObjects.Text;
  private encycOpen = false;
  private selectedEntryId: string = CULTURE_ENTRIES[0]?.id ?? 'pakaian_adat';

  // Toast container
  private toastContainer!: Phaser.GameObjects.Container;
  private activeToasts: Phaser.GameObjects.Container[] = [];

  private unsubscribeState: (() => void) | null = null;
  private hudVisible = true;

  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.hudRoot = this.add.container(0, 0).setDepth(100);

    this.buildTopLeftPanel();
    this.buildTopRightPanel();
    this.buildChecklistPanel();
    this.buildHotbar();
    this.buildSipakHud();
    this.buildDialogBox();
    this.buildEncyclopediaModal();

    this.toastContainer = this.add.container(0, 0).setDepth(400);

    this.registerInputHandlers();
    this.registerEventBus();

    this.unsubscribeState = gameState.onChange(() => {
      this.refreshUI();
    });

    this.registry.set('uiModalOpen', false);
    this.refreshUI();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupEventBus();
      if (this.unsubscribeState) {
        this.unsubscribeState();
        this.unsubscribeState = null;
      }
    });
  }

  private createPanelBg(
    x: number,
    y: number,
    w: number,
    h: number,
    fill = 0x24150e,
    border = 0xc99838,
    alpha = 0.93
  ): Phaser.GameObjects.Rectangle {
    const rect = this.add.rectangle(x, y, w, h, fill, alpha).setOrigin(0, 0);
    rect.setStrokeStyle(1.5, border, 1);
    return rect;
  }

  private buildTopLeftPanel(): void {
    const bg = this.createPanelBg(6, 6, 128, 34);
    const accent = this.add.rectangle(6, 6, 3, 34, 0xa8201a).setOrigin(0, 0);

    const stLabel = this.add.text(13, 10, 'STAMINA', {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#e8d5b5',
      fontStyle: 'bold',
    });

    const barBg = this.add.rectangle(50, 10, 74, 8, 0x120a07).setOrigin(0, 0);
    barBg.setStrokeStyle(1, 0x6e4f35);

    this.staminaFill = this.add.rectangle(51, 11, 72, 6, 0x4cd964).setOrigin(0, 0);
    this.staminaText = this.add
      .text(87, 14, '100/100', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#ffffff',
        stroke: '#120a07',
        strokeThickness: 1.5,
      })
      .setOrigin(0.5, 0.5);

    const coinDot = this.add.circle(16, 29, 3.5, 0xf2c94c);
    coinDot.setStrokeStyle(1, 0x996515);

    this.moneyText = this.add.text(24, 24, 'Rp 12.450', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#ffe082',
      fontStyle: 'bold',
    });

    this.adatBadge = this.add
      .text(96, 26, 'ADAT', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#ffd84d',
        backgroundColor: '#7a1616',
        padding: { x: 2, y: 1 },
      })
      .setVisible(false);

    this.hudRoot.add([
      bg,
      accent,
      stLabel,
      barBg,
      this.staminaFill,
      this.staminaText,
      coinDot,
      this.moneyText,
      this.adatBadge,
    ]);
  }

  private buildTopRightPanel(): void {
    const bg = this.createPanelBg(480, 6, 154, 32);
    const accent = this.add.rectangle(631, 6, 3, 32, 0xc99838).setOrigin(0, 0);

    this.locationText = this.add
      .text(626, 9, 'Nagari Minang', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffd875',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);

    this.timeDot = this.add.circle(540, 26, 2.5, 0xffe082);

    this.dayTimeText = this.add
      .text(626, 22, 'HARI 1 • 06:00 PAGI', {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#f5e6cc',
      })
      .setOrigin(1, 0);

    // Compact buttons below top-right card
    const checklistBtn = this.makeButton(480, 41, 70, 14, 'Tugas 0/6', 0x3b2217, () => {
      this.toggleChecklist();
    });
    this.checklistBtnLabel = checklistBtn.label;

    const paddyBtn = this.makeButton(553, 41, 46, 14, 'Padi +1', 0x264222, () => {
      this.triggerDebugPaddy();
    });

    const muteBtn = this.makeButton(602, 41, 32, 14, 'SFX', 0x3b2217, () => {
      audioEngine.unlock();
      audioEngine.toggleMute();
      this.refreshMuteButton();
    });
    this.muteLabel = muteBtn.label;

    this.hudRoot.add([
      bg,
      accent,
      this.locationText,
      this.timeDot,
      this.dayTimeText,
      checklistBtn.container,
      paddyBtn.container,
      muteBtn.container,
    ]);
  }

  private makeButton(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    bgColor: number,
    onClick: () => void,
    fontSize = '7px'
  ): { container: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text } {
    const container = this.add.container(x, y);
    const rect = this.add
      .rectangle(0, 0, w, h, bgColor, 0.94)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0xc99838)
      .setInteractive({ useHandCursor: true });

    const label = this.add
      .text(w / 2, h / 2, text, {
        fontFamily: 'monospace',
        fontSize,
        color: '#f7ecd2',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    rect.on('pointerover', () => {
      rect.setFillStyle(0x5c3624, 1);
      rect.setStrokeStyle(1, 0xffdf6b);
    });
    rect.on('pointerout', () => {
      rect.setFillStyle(bgColor, 0.94);
      rect.setStrokeStyle(1, 0xc99838);
    });
    rect.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event?.stopPropagation();
      audioEngine.unlock();
      onClick();
    });

    container.add([rect, label]);
    return { container, label };
  }

  private buildChecklistPanel(): void {
    this.checklistPanel = this.add.container(388, 59).setDepth(150).setVisible(false);

    const bg = this.createPanelBg(0, 0, 260, 154, 0x1e110b, 0xd4a442, 0.96);
    const title = this.add.text(10, 6, 'CHECKLIST AKTIVITAS NAGARI', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#ffd875',
      fontStyle: 'bold',
    });

    const divider = this.add.rectangle(10, 20, 240, 1, 0x735234).setOrigin(0, 0);
    this.checklistPanel.add([bg, title, divider]);

    this.checklistRows = [];
    CHECKLIST_ITEMS.forEach((item, idx) => {
      const row = this.add.text(10, 26 + idx * 15, `[ ] ${item.label}`, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#e8d5b5',
      });
      this.checklistRows.push(row);
      this.checklistPanel.add(row);
    });

    const div2 = this.add.rectangle(10, 119, 240, 1, 0x735234).setOrigin(0, 0);
    this.checklistCultureText = this.add.text(10, 123, 'Buku Budaya: 0/10 (Rumah Gadang)', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#ffd875',
    });

    const controlsText = this.add.text(10, 137, 'WASD:Gerak Shift:Lari E:Aksi B:Buku', {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#b89f82',
    });

    this.checklistPanel.add([div2, this.checklistCultureText, controlsText]);
    this.hudRoot.add(this.checklistPanel);
  }

  private buildHotbar(): void {
    const slotSize = 26;
    const gap = 3;
    const pad = 4;
    const totalW = HOTBAR_ITEMS.length * slotSize + (HOTBAR_ITEMS.length - 1) * gap + pad * 2;
    const startX = Math.floor((640 - totalW) / 2);
    const barY = 322;

    this.hotbarNameText = this.add
      .text(320, barY - 9, '', {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#fff4d4',
        backgroundColor: '#1f120bd8',
        padding: { x: 5, y: 1 },
      })
      .setOrigin(0.5, 0.5);

    this.hotbarContainer = this.add.container(0, 0);
    const barBg = this.createPanelBg(startX, barY, totalW, slotSize + pad * 2, 0x20120c, 0xc99838, 0.94);
    this.hotbarContainer.add([this.hotbarNameText, barBg]);
    this.hudRoot.add(this.hotbarContainer);

    this.hotbarFrames = [];
    this.hotbarIcons = [];
    this.hotbarCounts = [];

    HOTBAR_ITEMS.forEach((item, idx) => {
      const sx = startX + pad + idx * (slotSize + gap);
      const sy = barY + pad;

      const frame = this.add
        .rectangle(sx, sy, slotSize, slotSize, 0x352016, 1)
        .setOrigin(0, 0)
        .setStrokeStyle(1.5, 0x705136)
        .setInteractive({ useHandCursor: true });

      frame.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event?.stopPropagation();
        if (this.isModalOpen()) return;
        audioEngine.unlock();
        audioEngine.sfxInteract();
        gameState.setHotbarSlot(idx);
        if (idx === 5) {
          this.toggleEncyclopedia();
        }
      });

      const keyNum = this.add.text(sx + 2, sy + 1, `${idx + 1}`, {
        fontFamily: 'monospace',
        fontSize: '6px',
        color: '#cbb28c',
      });

      const icon = this.add
        .image(sx + slotSize / 2, sy + slotSize / 2 + 1, item.iconKey)
        .setDisplaySize(16, 16);

      const count = this.add
        .text(sx + slotSize - 2, sy + slotSize - 1, '', {
          fontFamily: 'monospace',
          fontSize: '7px',
          color: '#ffe082',
          stroke: '#160c08',
          strokeThickness: 2,
          fontStyle: 'bold',
        })
        .setOrigin(1, 1);

      this.hotbarFrames.push(frame);
      this.hotbarIcons.push(icon);
      this.hotbarCounts.push(count);
      this.hotbarContainer.add([frame, keyNum, icon, count]);
    });
  }

  private buildSipakHud(): void {
    this.sipakContainer = this.add.container(190, 6).setDepth(160).setVisible(false);
    const bg = this.createPanelBg(0, 0, 260, 50, 0x381010, 0xffd84d, 0.94);

    this.sipakRoleText = this.add
      .text(130, 5, 'SIPAK TEKONG - PENGUMPET', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffd84d',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    this.sipakMainText = this.add
      .text(130, 19, 'WAKTU: 60s | SKOR: 0', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    this.sipakSubText = this.add
      .text(130, 34, 'AI: PATROL | [F2] Sensor: OFF', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#f2d2b6',
      })
      .setOrigin(0.5, 0);

    this.sipakContainer.add([bg, this.sipakRoleText, this.sipakMainText, this.sipakSubText]);
    this.hudRoot.add(this.sipakContainer);
  }

  private buildDialogBox(): void {
    this.dialogContainer = this.add.container(0, 0).setDepth(260).setVisible(false);

    this.dialogLeftPortrait = this.add
      .image(84, 360, 'dialog-rizal-neutral')
      .setOrigin(0.5, 1)
      .setVisible(false);

    this.dialogRightPortrait = this.add
      .image(556, 360, 'dialog-rizal-neutral')
      .setOrigin(0.5, 1)
      .setVisible(false);

    const bg = this.createPanelBg(128, 284, 384, 66, 0x1d110b, 0xe0b247, 0.97);
    const speakerTag = this.add.rectangle(138, 275, 128, 15, 0x8f1d1d).setOrigin(0, 0);
    speakerTag.setStrokeStyle(1, 0xe0b247);

    this.dialogSpeakerText = this.add.text(144, 277, 'NPC', {
      fontFamily: 'monospace',
      fontSize: '8.5px',
      color: '#fff2cc',
      fontStyle: 'bold',
    });

    this.dialogBodyText = this.add.text(140, 294, '', {
      fontFamily: 'monospace',
      fontSize: '8.5px',
      color: '#f7ecd2',
      wordWrap: { width: 360 },
      lineSpacing: 3,
    });

    this.dialogProgressText = this.add
      .text(504, 288, '', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#c9a86a',
      })
      .setOrigin(1, 0)
      .setVisible(false);

    const cancelBtn = this.makeButton(
      354,
      329,
      76,
      15,
      '[ESC] Tutup',
      0x42251c,
      () => {
        this.closeDialog(false);
      },
      '7px'
    );
    this.dialogCancelBtn = cancelBtn.container;
    this.dialogCancelLabel = cancelBtn.label;

    const confirmBtn = this.makeButton(
      434,
      329,
      70,
      15,
      '[E] Mulai',
      0x285c2a,
      () => {
        this.closeDialog(true);
      },
      '7px'
    );
    this.dialogConfirmBtn = confirmBtn.container;
    this.dialogConfirmLabel = confirmBtn.label;

    this.dialogContainer.add([
      this.dialogLeftPortrait,
      this.dialogRightPortrait,
      bg,
      speakerTag,
      this.dialogSpeakerText,
      this.dialogProgressText,
      this.dialogBodyText,
      cancelBtn.container,
      confirmBtn.container,
    ]);
  }

  private buildEncyclopediaModal(): void {
    this.encycContainer = this.add.container(0, 0).setDepth(320).setVisible(false);

    const scrim = this.add
      .rectangle(0, 0, 640, 360, 0x090504, 0.72)
      .setOrigin(0, 0)
      .setInteractive();

    const modalX = 36;
    const modalY = 28;
    const modalW = 568;
    const modalH = 304;

    const frame = this.createPanelBg(modalX, modalY, modalW, modalH, 0x23140d, 0xe2b44b, 0.99);
    const headerBar = this.add.rectangle(modalX + 2, modalY + 2, modalW - 4, 28, 0x7c1919).setOrigin(0, 0);

    const title = this.add.text(modalX + 12, modalY + 9, 'BUKU CATATAN BUDAYA RANAH MINANG', {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#ffe599',
      fontStyle: 'bold',
    });

    this.encycCounterText = this.add
      .text(modalX + modalW - 86, modalY + 10, 'Terkumpul: 0/10', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#f5e6cc',
      })
      .setOrigin(1, 0);

    const closeBtn = this.makeButton(modalX + modalW - 76, modalY + 6, 66, 18, '[ESC] X', 0x451812, () => {
      this.closeEncyclopedia();
    });

    this.encycContainer.add([scrim, frame, headerBar, title, this.encycCounterText, closeBtn.container]);

    // Left list of 10 entries
    const listX = modalX + 10;
    const listY = modalY + 38;
    const listW = 194;
    const rowH = 24;

    this.encycListItems = [];
    CULTURE_ENTRIES.forEach((entry, idx) => {
      const ry = listY + idx * (rowH + 1);
      const rowBg = this.add
        .rectangle(listX, ry, listW, rowH, 0x321e14, 1)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0x5c3c27)
        .setInteractive({ useHandCursor: true });

      const rowTxt = this.add
        .text(listX + 6, Math.round(ry + rowH / 2), entry.title, {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: '#e8d5b5',
        })
        .setOrigin(0, 0.5);

      rowBg.on('pointerdown', () => {
        audioEngine.unlock();
        audioEngine.sfxInteract();
        this.selectedEntryId = entry.id;
        this.renderEncyclopediaDetail();
      });

      this.encycListItems.push({ id: entry.id, bg: rowBg, text: rowTxt });
      this.encycContainer.add([rowBg, rowTxt]);
    });

    // Right detail pane
    const detX = modalX + 214;
    const detY = modalY + 38;
    const detW = modalW - 224;
    const detH = modalH - 48;

    const detBg = this.createPanelBg(detX, detY, detW, detH, 0x1a0f0a, 0x87623d, 1);

    const portraitFrame = this.createPanelBg(detX + 12, detY + 12, 84, 84, 0x2c1b12, 0xe2b44b, 1);
    this.encycPortrait = this.add.image(detX + 54, detY + 54, 'culture-pakaian_adat').setDisplaySize(72, 72);

    this.encycTitleText = this.add.text(detX + 104, detY + 12, '', {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#ffe082',
      fontStyle: 'bold',
      wordWrap: { width: detW - 114 },
    });

    this.encycCategoryText = this.add.text(detX + 104, detY + 40, '', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#cbb28c',
      wordWrap: { width: detW - 114 },
      lineSpacing: 2,
    });

    this.encycStatusBadge = this.add.text(detX + 104, detY + 76, '', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#ffffff',
      backgroundColor: '#2c6b32',
      padding: { x: 5, y: 2 },
    });

    const descDivider = this.add.rectangle(detX + 12, detY + 104, detW - 24, 1, 0x6b4c32).setOrigin(0, 0);

    this.encycDescText = this.add.text(detX + 12, detY + 110, '', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#f5e7cf',
      wordWrap: { width: detW - 24 },
      lineSpacing: 3,
    });

    const adatBtn = this.makeButton(detX + 12, detY + detH - 30, 198, 22, 'Preview Baju Adat: OFF', 0x6e1a1a, () => {
      const next = !gameState.wearingAdatPreview;
      gameState.setWearingAdatPreview(next);
      audioEngine.sfxInteract();
      this.renderEncyclopediaDetail();
      this.showToast(
        next ? 'Preview Baju Adat Minang aktif!' : 'Preview Baju Adat dimatikan.',
        '#ffd875'
      );
    });
    this.encycAdatBtn = adatBtn.container;
    this.encycAdatBtnText = adatBtn.label;

    const navHint = this.add
      .text(detX + detW - 10, detY + detH - 12, '[↑/↓] Pilih Catatan', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#9e846a',
      })
      .setOrigin(1, 1);

    this.encycContainer.add([
      detBg,
      portraitFrame,
      this.encycPortrait,
      this.encycTitleText,
      this.encycCategoryText,
      this.encycStatusBadge,
      descDivider,
      this.encycDescText,
      this.encycAdatBtn,
      navHint,
    ]);
  }

  private registerInputHandlers(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown', (ev: KeyboardEvent) => {
      if (!this.hudVisible && !this.encycOpen && !this.currentDialog) {
        return;
      }

      const key = ev.key;

      // Dialog shortcuts take highest priority
      if (this.currentDialog) {
        if (ev.repeat) {
          ev.preventDefault();
          return;
        }
        if (key === 'Escape') {
          ev.preventDefault();
          this.closeDialog(false);
        } else if (key === 'e' || key === 'E' || key === ' ' || key === 'Enter') {
          ev.preventDefault();
          this.closeDialog(true);
        }
        return;
      }

      // Encyclopedia shortcuts
      if (this.encycOpen) {
        if (key === 'Escape' || key === 'Tab' || key === 'b' || key === 'B') {
          ev.preventDefault();
          this.closeEncyclopedia();
        } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
          ev.preventDefault();
          this.stepEncyclopediaSelection(-1);
        } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
          ev.preventDefault();
          this.stepEncyclopediaSelection(1);
        }
        return;
      }

      // Global HUD shortcuts while exploring
      if (key === 'Tab' || key === 'b' || key === 'B') {
        ev.preventDefault();
        this.toggleEncyclopedia();
        return;
      }

      if (key === 'm' || key === 'M') {
        audioEngine.unlock();
        audioEngine.toggleMute();
        this.refreshMuteButton();
        this.showToast(audioEngine.isMuted() ? 'Audio dimatikan (Mute)' : 'Audio diaktifkan');
        return;
      }

      if (key === 'c' || key === 'C') {
        this.toggleChecklist();
        return;
      }

      if (key === 'p' || key === 'P') {
        this.triggerDebugPaddy();
        return;
      }

      if (key >= '1' && key <= '6') {
        const slot = Number(key) - 1;
        gameState.setHotbarSlot(slot);
      }
    });

    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _gos: unknown[], _dx: number, deltaY: number) => {
        if (!this.hudVisible || this.isModalOpen()) return;
        const dir = deltaY > 0 ? 1 : -1;
        const next = (gameState.hotbarSlot + dir + HOTBAR_ITEMS.length) % HOTBAR_ITEMS.length;
        gameState.setHotbarSlot(next);
      }
    );
  }

  private handleToast = (msg: string, color?: string): void => {
    this.showToast(msg, color);
  };

  private handleDialog = (payload: DialogPayload): void => {
    this.openDialog(payload);
  };

  private handleCloseDialog = (): void => {
    this.closeDialog(false);
  };

  private handleOpenEncyclopedia = (entryId?: string): void => {
    this.openEncyclopedia(entryId);
  };

  private handleToggleEncyclopedia = (): void => {
    this.toggleEncyclopedia();
  };

  private handleSipakHud = (payload: SipakHudPayload): void => {
    this.updateSipakHud(payload);
  };

  private handleSetHudVisible = (visible: boolean): void => {
    this.hudVisible = visible;
    this.hudRoot.setVisible(visible);
    if (visible) {
      this.scene.bringToTop();
    } else {
      this.checklistOpen = false;
      this.checklistPanel.setVisible(false);
      this.closeDialog(false);
      this.closeEncyclopedia();
    }
  };

  private registerEventBus(): void {
    const bus = this.game.events;
    bus.on('ui:toast', this.handleToast);
    bus.on('ui:dialog', this.handleDialog);
    bus.on('ui:close-dialog', this.handleCloseDialog);
    bus.on('ui:open-encyclopedia', this.handleOpenEncyclopedia);
    bus.on('ui:toggle-encyclopedia', this.handleToggleEncyclopedia);
    bus.on('ui:sipak-hud', this.handleSipakHud);
    bus.on('ui:set-hud-visible', this.handleSetHudVisible);
  }

  private cleanupEventBus(): void {
    const bus = this.game.events;
    bus.off('ui:toast', this.handleToast);
    bus.off('ui:dialog', this.handleDialog);
    bus.off('ui:close-dialog', this.handleCloseDialog);
    bus.off('ui:open-encyclopedia', this.handleOpenEncyclopedia);
    bus.off('ui:toggle-encyclopedia', this.handleToggleEncyclopedia);
    bus.off('ui:sipak-hud', this.handleSipakHud);
    bus.off('ui:set-hud-visible', this.handleSetHudVisible);
  }

  private triggerDebugPaddy(): void {
    const st = gameState.paddyState;
    if (st === 'IDLE' || st === 'PLOWED' || st === 'PLANTED') {
      this.showToast('Tanam bibit & buka Kincir Air di sawah dulu!', '#ffcc80');
      return;
    }
    if (st === 'READY_TO_HARVEST') {
      this.showToast('Padi sudah menguning! Panen dengan Slot [3] Sabit.', '#a5d6a7');
      return;
    }
    gameState.advancePaddyGrowth();
    this.game.events.emit('outdoor:debug-paddy');
    const nextState = gameState.paddyState;
    const msg =
      nextState === 'READY_TO_HARVEST'
        ? 'Padi menguning & siap panen! Gunakan Sabit [3].'
        : `Padi bertumbuh! Tahap Hari ${gameState.paddyGrowthDay}/3.`;
    this.showToast(msg, '#a5d6a7');
  }

  private toggleChecklist(): void {
    this.checklistOpen = !this.checklistOpen;
    this.checklistPanel.setVisible(this.checklistOpen);
    this.refreshUI();
  }

  private isModalOpen(): boolean {
    return this.encycOpen || this.currentDialog !== null;
  }

  private syncModalRegistry(): void {
    const prevOpen = Boolean(this.registry.get('uiModalOpen'));
    const open = this.isModalOpen();
    this.registry.set('uiModalOpen', open);
    if (prevOpen && !open) {
      this.registry.set('uiModalClosedAt', Date.now());
    }
    if (this.hotbarContainer) {
      this.hotbarContainer.setVisible(this.currentDialog === null);
    }
    if (this.hotbarNameText) {
      this.hotbarNameText.setVisible(!open);
    }
  }

  private applyPortrait(
    img: Phaser.GameObjects.Image,
    charId: CharacterId,
    expression: string,
    isActive: boolean,
    baseX: number,
    baseY: number,
    requestSeq: number
  ): void {
    const safeExpr = expression.trim().toLowerCase() || 'neutral';
    const texKey = `dialog-${charId}-${safeExpr}`;
    const url = `assets/dialog/${charId}/${safeExpr}.png`;

    const display = (key: string) => {
      if (!this.currentDialog || this.dialogRequestSeq !== requestSeq) return;
      const tex = this.textures.get(key);
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      img.setTexture(key);
      const src = tex.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
      const natW = Math.max(1, src?.width || img.width || 1);
      const natH = Math.max(1, src?.height || img.height || 1);
      const targetH = isActive ? 275 : 255;
      const maxW = 190;
      const scale = Math.min(targetH / natH, maxW / natW);
      img.setDisplaySize(Math.round(natW * scale), Math.round(natH * scale));
      img.setPosition(baseX, baseY);
      img.setTint(isActive ? 0xffffff : 0x999999);
      img.setAlpha(isActive ? 1 : 0.88);
      img.setVisible(true);
    };

    if (this.textures.exists(texKey)) {
      display(texKey);
      return;
    }

    img.setVisible(false);

    const onComplete = (loadedKey: string) => {
      if (loadedKey !== texKey) return;
      cleanup();
      display(texKey);
    };

    const onError = (file: Phaser.Loader.File) => {
      if (file.key !== texKey) return;
      cleanup();
      if (safeExpr !== 'neutral') {
        this.applyPortrait(img, charId, 'neutral', isActive, baseX, baseY, requestSeq);
      }
    };

    const cleanup = () => {
      this.load.off(`filecomplete-image-${texKey}`, onComplete);
      this.load.off('loaderror', onError);
    };

    this.load.on(`filecomplete-image-${texKey}`, onComplete);
    this.load.on('loaderror', onError);
    this.load.image(texKey, url);
    if (!this.load.isLoading()) {
      this.load.start();
    }
  }

  private openDialog(payload: DialogPayload): void {
    if (this.encycOpen) {
      this.closeEncyclopedia();
    }
    this.currentDialog = payload;
    this.dialogLines =
      payload.lines && payload.lines.length > 0
        ? payload.lines
        : [{ speaker: payload.speaker, text: payload.text }];
    this.dialogLineIndex = 0;
    this.dialogRequestSeq += 1;
    const seq = this.dialogRequestSeq;

    this.renderDialogLine(seq);
    this.dialogContainer.setVisible(true);
    this.syncModalRegistry();
  }

  private renderDialogLine(seq: number): void {
    const payload = this.currentDialog;
    if (!payload) return;
    const line = this.dialogLines[this.dialogLineIndex] ?? this.dialogLines[0];
    if (!line) return;

    const total = this.dialogLines.length;
    const isLast = this.dialogLineIndex >= total - 1;

    this.dialogSpeakerText.setText(line.speaker);
    this.dialogBodyText.setText(line.text);

    if (total > 1) {
      this.dialogProgressText.setText(`${this.dialogLineIndex + 1}/${total}`);
      this.dialogProgressText.setVisible(true);
    } else {
      this.dialogProgressText.setVisible(false);
    }

    if (isLast && payload.onConfirm) {
      this.dialogCancelBtn.setPosition(354, 329);
      this.dialogCancelLabel.setText('[ESC] Tutup');
      this.dialogConfirmBtn.setVisible(true);
      this.dialogConfirmLabel.setText(`[E] ${payload.confirmLabel ?? 'Lanjut'}`);
    } else if (!isLast) {
      this.dialogCancelBtn.setPosition(354, 329);
      this.dialogCancelLabel.setText('[ESC] Tutup');
      this.dialogConfirmBtn.setVisible(true);
      this.dialogConfirmLabel.setText('[E] Lanjut');
    } else {
      this.dialogConfirmBtn.setVisible(false);
      this.dialogCancelBtn.setPosition(428, 329);
      this.dialogCancelLabel.setText('[Space] Tutup');
    }

    const npcId = payload.npcId ?? resolveCharacterIdFromSpeaker(payload.speaker);
    const lowerSpeaker = line.speaker.trim().toLowerCase();
    const speakerIsNpc = Boolean(npcId) && lowerSpeaker !== 'rizal';
    // Narration lines (no NPC portrait, not Rizal) dim both portraits.
    const activeSide: DialogSide | undefined =
      line.side ?? (speakerIsNpc ? 'right' : lowerSpeaker === 'rizal' ? 'left' : undefined);

    const playerExpr =
      activeSide === 'left'
        ? line.expression ?? payload.playerExpression ?? 'neutral'
        : payload.playerExpression ?? 'neutral';
    const npcExpr =
      activeSide === 'right'
        ? line.expression ?? payload.npcExpression ?? 'neutral'
        : payload.npcExpression ?? 'neutral';

    this.applyPortrait(
      this.dialogLeftPortrait,
      'rizal',
      playerExpr,
      activeSide === 'left',
      84,
      360,
      seq
    );

    if (npcId) {
      this.applyPortrait(
        this.dialogRightPortrait,
        npcId,
        npcExpr,
        activeSide === 'right',
        556,
        360,
        seq
      );
    } else {
      this.dialogRightPortrait.setVisible(false);
    }
  }

  private closeDialog(confirmed: boolean): void {
    if (!this.currentDialog) return;
    const dlg = this.currentDialog;

    // Multi-line conversation: [E] advances to the next line first.
    if (confirmed && this.dialogLineIndex < this.dialogLines.length - 1) {
      this.dialogLineIndex += 1;
      this.dialogRequestSeq += 1;
      this.renderDialogLine(this.dialogRequestSeq);
      return;
    }

    this.currentDialog = null;
    this.dialogLines = [];
    this.dialogLineIndex = 0;
    this.dialogRequestSeq += 1;
    this.dialogLeftPortrait.setVisible(false);
    this.dialogRightPortrait.setVisible(false);
    this.dialogProgressText.setVisible(false);
    this.dialogContainer.setVisible(false);
    this.syncModalRegistry();

    if (confirmed && dlg.onConfirm) {
      dlg.onConfirm();
    } else if (!confirmed && dlg.onCancel) {
      dlg.onCancel();
    }
  }

  private openEncyclopedia(entryId?: string): void {
    if (this.currentDialog) {
      this.closeDialog(false);
    }
    if (entryId && getCultureEntry(entryId)) {
      this.selectedEntryId = entryId;
    }
    this.encycOpen = true;
    this.encycContainer.setVisible(true);
    this.syncModalRegistry();
    this.renderEncyclopediaDetail();
  }

  private closeEncyclopedia(): void {
    if (!this.encycOpen) return;
    this.encycOpen = false;
    this.encycContainer.setVisible(false);
    this.syncModalRegistry();
  }

  private toggleEncyclopedia(): void {
    if (this.encycOpen) {
      this.closeEncyclopedia();
    } else {
      this.openEncyclopedia();
    }
  }

  private stepEncyclopediaSelection(delta: number): void {
    const idx = CULTURE_ENTRIES.findIndex((e) => e.id === this.selectedEntryId);
    const nextIdx = (idx + delta + CULTURE_ENTRIES.length) % CULTURE_ENTRIES.length;
    this.selectedEntryId = CULTURE_ENTRIES[nextIdx].id;
    audioEngine.sfxInteract();
    this.renderEncyclopediaDetail();
  }

  private renderEncyclopediaDetail(): void {
    const unlocked = new Set(gameState.unlockedCultureIds);
    this.encycCounterText.setText(`Terkumpul: ${unlocked.size}/${CULTURE_ENTRIES.length}`);

    this.encycListItems.forEach((row) => {
      const entry = getCultureEntry(row.id);
      const isUnlocked = unlocked.has(row.id);
      const isSelected = row.id === this.selectedEntryId;
      const prefix = isUnlocked ? '★ ' : '• ';
      const shortTitle =
        entry && entry.title.length > 22 ? `${entry.title.slice(0, 21)}…` : entry?.title ?? row.id;

      row.text.setText(`${prefix}${shortTitle}`);
      row.text.setColor(isSelected ? '#ffe082' : isUnlocked ? '#f5e7cf' : '#8f7b68');
      row.bg.setFillStyle(isSelected ? 0x5c2618 : 0x321e14, 1);
      row.bg.setStrokeStyle(1, isSelected ? 0xffd84d : 0x5c3c27);
    });

    const selected: CultureEntry | undefined = getCultureEntry(this.selectedEntryId);
    if (!selected) return;

    const isUnlocked = unlocked.has(selected.id);
    const showAdatPreview = Boolean(selected.hasAdatPreview && gameState.wearingAdatPreview);
    const textureKey = showAdatPreview ? 'rizal-adat-preview' : selected.textureKey;

    if (this.textures.exists(textureKey)) {
      this.encycPortrait.setTexture(textureKey);
    }
    this.encycPortrait.setTint(isUnlocked ? 0xffffff : 0x444444);

    this.encycTitleText.setText(selected.title);
    this.encycCategoryText.setText(selected.subtitle);

    if (isUnlocked) {
      this.encycStatusBadge.setText(`TERBUKA • ${selected.category.toUpperCase()}`);
      this.encycStatusBadge.setBackgroundColor('#2c6b32');
      this.encycDescText.setText(`${selected.description}\n\nTahukah kamu? ${selected.funFact}`);
    } else {
      this.encycStatusBadge.setText(`TERKUNCI • ${selected.category.toUpperCase()}`);
      this.encycStatusBadge.setBackgroundColor('#5c4033');
      this.encycDescText.setText(
        'Catatan ini masih terkunci.\n\nMasuk ke Rumah Gadang dan tekan [E] pada objek budaya di dalamnya untuk membuka pengetahuan ini.'
      );
    }

    if (selected.hasAdatPreview && isUnlocked) {
      this.encycAdatBtn.setVisible(true);
      this.encycAdatBtnText.setText(
        gameState.wearingAdatPreview ? 'Preview Baju Adat: ON' : 'Preview Baju Adat: OFF'
      );
    } else {
      this.encycAdatBtn.setVisible(false);
    }
  }

  private updateSipakHud(payload: SipakHudPayload): void {
    if (!payload.active) {
      this.sipakContainer.setVisible(false);
      return;
    }

    this.sipakContainer.setVisible(true);
    const roleLabel = payload.role === 'SEEKER' ? 'PENCARI (SEEKER)' : 'PENGUMPET (HIDER)';
    this.sipakRoleText.setText(`SIPAK TEKONG - ${roleLabel}`);

    if (payload.phase === 'COUNTDOWN') {
      const cd = Math.ceil(payload.countdown ?? 0);
      const who =
        payload.role === 'HIDER' ? 'LARI & SEMBUNYI!' : 'TUNGGU LAWAN SEMBUNYI...';
      this.sipakMainText.setText(`MULAI DALAM ${cd}s — ${who}`);
    } else {
      const t = Math.max(0, Math.ceil(payload.timeLeft ?? 0));
      const sc = Math.floor(payload.score ?? 0);
      this.sipakMainText.setText(`WAKTU: ${t}s  |  SKOR: ${sc}`);
    }

    const aiLabel = payload.aiState ?? '-';
    const dbg = payload.debugOn ? 'ON' : 'OFF';
    const hint = payload.hint ? ` | ${payload.hint}` : '';
    this.sipakSubText.setText(`AI: ${aiLabel} | [F2] Sensor:${dbg}${hint}`);
  }

  private showToast(msg: string, color = '#fff2cc'): void {
    const yBase = this.sipakContainer.visible ? 66 : 58;
    const offset = this.activeToasts.length * 22;

    const pill = this.add.container(320, yBase + offset);
    const txt = this.add
      .text(0, 0, msg, {
        fontFamily: 'monospace',
        fontSize: '9px',
        color,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const w = Math.min(540, Math.max(120, txt.width + 18));
    const bg = this.add
      .rectangle(0, 0, w, 18, 0x1b0f0a, 0.92)
      .setStrokeStyle(1, 0xc99838);

    pill.add([bg, txt]);
    this.toastContainer.add(pill);
    this.activeToasts.push(pill);

    this.tweens.add({
      targets: pill,
      alpha: { from: 0, to: 1 },
      duration: 150,
    });

    this.time.delayedCall(2300, () => {
      this.tweens.add({
        targets: pill,
        alpha: 0,
        y: pill.y - 10,
        duration: 350,
        onComplete: () => {
          const idx = this.activeToasts.indexOf(pill);
          if (idx >= 0) this.activeToasts.splice(idx, 1);
          pill.destroy();
          this.repositionToasts();
        },
      });
    });
  }

  private repositionToasts(): void {
    const yBase = this.sipakContainer.visible ? 66 : 58;
    this.activeToasts.forEach((pill, i) => {
      pill.setY(yBase + i * 22);
    });
  }

  private refreshMuteButton(): void {
    this.muteLabel.setText(audioEngine.isMuted() ? 'MUTE' : 'SFX');
    this.muteLabel.setColor(audioEngine.isMuted() ? '#ef9a9a' : '#f7ecd2');
  }

  private refreshUI(): void {
    // Stamina
    const pct = Phaser.Math.Clamp(gameState.stamina / 100, 0, 1);
    this.staminaFill.width = Math.max(0, Math.round(72 * pct));
    const stColor = pct > 0.5 ? 0x4cd964 : pct > 0.25 ? 0xf2c94c : 0xeb5757;
    this.staminaFill.setFillStyle(stColor);
    this.staminaText.setText(`${Math.round(gameState.stamina)}/100`);

    // Money & Adat badge
    this.moneyText.setText(formatRupiah(gameState.money));
    this.adatBadge.setVisible(Boolean(gameState.wearingAdatPreview));

    // Location & Time
    const loc: LocationName = gameState.location;
    this.locationText.setText(loc);
    const storyLocked = isStoryClockLocked(gameState);
    const lockTag = storyLocked ? ' [JEDA]' : '';
    this.dayTimeText.setText(
      `HARI ${gameState.day} • ${gameState.getFormattedClock()} ${gameState.timeOfDay}${lockTag}`
    );
    this.dayTimeText.setColor(storyLocked ? '#ffd54f' : '#f5e6cc');
    this.timeDot.setFillStyle(
      storyLocked ? 0xffca28 : (TIME_COLORS[gameState.timeOfDay] ?? 0xffe082)
    );
    this.timeDot.setPosition(
      Math.round(this.dayTimeText.x - this.dayTimeText.width - 6),
      this.dayTimeText.y + 4
    );

    // Checklist button & rows
    const doneSet = new Set(gameState.completedActivities);
    this.checklistBtnLabel.setText(`Tugas ${doneSet.size}/${CHECKLIST_ITEMS.length}`);
    CHECKLIST_ITEMS.forEach((item, idx) => {
      const done = doneSet.has(item.id);
      const row = this.checklistRows[idx];
      if (!row) return;
      row.setText(`${done ? '[✓]' : '[ ]'} ${item.label} (${item.place})`);
      row.setColor(done ? '#81c784' : '#e8d5b5');
    });
    this.checklistCultureText.setText(
      `Buku Budaya: ${gameState.unlockedCultureIds.length}/${CULTURE_ENTRIES.length} (Rumah Gadang)`
    );

    // Hotbar
    const activeSlot = gameState.hotbarSlot;
    HOTBAR_ITEMS.forEach((_item, idx) => {
      const isSelected = idx === activeSlot;
      this.hotbarFrames[idx].setStrokeStyle(isSelected ? 2 : 1.5, isSelected ? 0xffd84d : 0x705136);
      this.hotbarFrames[idx].setFillStyle(isSelected ? 0x573320 : 0x352016, 1);

      let qty = -1;
      if (idx === 3) qty = gameState.inventory.gabah;
      if (idx === 4) qty = gameState.inventory.makananLapau;

      if (qty >= 0) {
        this.hotbarCounts[idx].setText(`${qty}`);
        this.hotbarIcons[idx].setAlpha(qty > 0 ? 1 : 0.4);
      } else {
        this.hotbarCounts[idx].setText('');
        this.hotbarIcons[idx].setAlpha(1);
      }
    });

    const cur = HOTBAR_ITEMS[activeSlot];
    if (cur) {
      this.hotbarNameText.setText(`[${activeSlot + 1}] ${cur.label} — ${cur.hint}`);
    }

    this.refreshMuteButton();

    if (this.encycOpen) {
      this.renderEncyclopediaDetail();
    }
  }
}
