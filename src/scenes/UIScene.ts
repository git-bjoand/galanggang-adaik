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
import { getEffectiveClockCap, isStoryClockLocked } from '../data/timeRules';
import type { DialogLine, DialogSide } from '../data/dialogues';
import { audioEngine } from '../audio/AudioEngine';
import { questState } from '../state/QuestState';
import { FREE_DAYS, MAIN_QUESTS } from '../data/mainQuests';
import { SIDE_QUESTS } from '../data/sideQuests';
import {
  chatOverlay,
  formatSignedDelta,
  isTwistEventActive,
  requestNpcChat,
  type ChatActionChip,
  type ChatOverlayOpenOptions,
  type ChatSessionTurn,
} from '../ui/ChatOverlay';
import {
  getNpcProfile,
  isNpcId,
  resolveNpcExpression,
  type NpcId,
} from '../data/npcProfiles';
import {
  FRIENDSHIP_MAX,
  FRIENDSHIP_MIN,
  getFriendshipBehaviorTier,
  hasKnownIdentity,
  isFamilyNpc,
  socialState,
  type NpcSocialState,
} from '../state/SocialState';
import {
  applyMainQuestRewards,
  applySideQuestRewards,
} from '../state/rewardHelpers';
import type { CaritoSubuhEntry } from '../data/caritoSubuh';

export interface CaritoSubuhPayload {
  entry: CaritoSubuhEntry;
  day: number;
  onComplete?: () => void;
}

type CaritoPhase = 'story' | 'question' | 'resolved';

interface CaritoSubuhState {
  entry: CaritoSubuhEntry;
  day: number;
  phase: CaritoPhase;
  attempt: number;
  onComplete?: () => void;
}

interface CaritoEvalResponse {
  verdict: 'PASS' | 'PARTIAL' | 'RETRY';
  feedback: string;
  friendshipDelta: number;
  expression?: string;
  llmMode?: string;
}

export interface DialogPayload {
  speaker: string;
  text: string;
  /** Optional multi-turn conversation. When present, speaker/text act as first line fallback. */
  lines?: DialogLine[];
  confirmLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  onLine?: (index: number) => void;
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
  { id: 'sipak_tekong', label: 'Sipak Tekong', place: 'Lapangan' },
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

const BOUNCE_EXPRESSIONS = new Set([
  'happy',
  'blush',
  'laugh',
  'proud',
  'warm',
  'smug',
  'gossip',
]);

const SHAKE_EXPRESSIONS = new Set([
  'annoyed',
  'surprised',
  'scolding',
  'stern',
  'awkward',
  'pout',
  'sigh',
  'sad',
  'tired',
]);

const NPC_DIALOG_DOCK_BOUNDS = {
  x: 128,
  y: 310,
  width: 384,
  height: 42,
};

type PortraitAnimType = 'none' | 'bounce' | 'shake' | 'twist';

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

  // Checklist / 4-Tab Jurnal panel
  private checklistPanel!: Phaser.GameObjects.Container;
  private checklistRows: Phaser.GameObjects.Text[] = [];
  private checklistCultureText!: Phaser.GameObjects.Text;
  private journalTab: 'main' | 'side' | 'agenda' | 'buku' = 'main';
  private journalTabBtns: Array<{ id: 'main' | 'side' | 'agenda' | 'buku'; rect: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }> = [];
  private journalHeaderText!: Phaser.GameObjects.Text;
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

  // Dialog modal (unified for scripted dialogs + live NPC AI chat)
  private dialogContainer!: Phaser.GameObjects.Container;
  private dialogLeftPortrait!: Phaser.GameObjects.Image;
  private dialogRightPortrait!: Phaser.GameObjects.Image;
  private dialogBg!: Phaser.GameObjects.Rectangle;
  private dialogMarawaStrip!: Phaser.GameObjects.Rectangle;
  private dialogSpeakerTag!: Phaser.GameObjects.Rectangle;
  private dialogSpeakerText!: Phaser.GameObjects.Text;
  private dialogBodyText!: Phaser.GameObjects.Text;
  private dialogCancelLabel!: Phaser.GameObjects.Text;
  private dialogCancelBtn!: Phaser.GameObjects.Container;
  private dialogConfirmLabel!: Phaser.GameObjects.Text;
  private dialogConfirmBtn!: Phaser.GameObjects.Container;
  private dialogProgressText!: Phaser.GameObjects.Text;

  // Compact NPC relationship header inside dialog box
  private dialogSocialGroup!: Phaser.GameObjects.Container;
  private dialogSukuBg!: Phaser.GameObjects.Rectangle;
  private dialogSukuText!: Phaser.GameObjects.Text;
  private dialogTierDot!: Phaser.GameObjects.Arc;
  private dialogTierText!: Phaser.GameObjects.Text;
  private dialogFriendFill!: Phaser.GameObjects.Rectangle;
  private dialogFriendVal!: Phaser.GameObjects.Text;
  private dialogAffectionGroup!: Phaser.GameObjects.Container;
  private dialogAffFill!: Phaser.GameObjects.Rectangle;
  private dialogAffVal!: Phaser.GameObjects.Text;
  private dialogAiStatusText!: Phaser.GameObjects.Text;

  // Dialog effects & floating damage pop-ups
  private dialogFlashOverlay!: Phaser.GameObjects.Rectangle;
  private dialogPopupContainer!: Phaser.GameObjects.Container;

  private currentDialog: DialogPayload | null = null;
  private currentDialogNpcId: NpcId | null = null;
  private dialogLines: DialogLine[] = [];
  private dialogLineIndex = 0;
  private dialogRequestSeq = 0;
  private dialogSessionHistory: ChatSessionTurn[] = [];
  private dialogInAiChat = false;
  private dialogChatBusy = false;
  private dialogChatAbort: AbortController | null = null;
  private dialogThinkingTimer: Phaser.Time.TimerEvent | null = null;
  private dialogTypewriterTimer: Phaser.Time.TimerEvent | null = null;
  private dialogTypewriterFullText = '';
  private dialogRightPortraitChar: CharacterId | null = null;
  private dialogLastLlmMode: string | undefined = undefined;
  private caritoState: CaritoSubuhState | null = null;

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
  private unsubscribeSocial: (() => void) | null = null;
  private unsubscribeQuest: (() => void) | null = null;
  private hudVisible = true;

  private handleScaleResize = (): void => {
    if (chatOverlay.isOpen()) {
      chatOverlay.reposition();
    }
  };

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
    if (this.registry.get('prologueActive')) {
      this.handleSetHudVisible(false);
    }

    this.unsubscribeState = gameState.onChange(() => {
      this.refreshUI();
    });
    this.unsubscribeQuest = questState.onChange(() => {
      this.refreshUI();
    });

    this.unsubscribeSocial = socialState.onChange((changedNpcId) => {
      if (
        this.currentDialogNpcId &&
        (changedNpcId === '*' || changedNpcId === this.currentDialogNpcId)
      ) {
        this.refreshDialogSocialHeader();
      }
    });

    this.scale.on('resize', this.handleScaleResize);

    this.registry.set('uiModalOpen', false);
    this.registry.set('activeDialogNpcId', null);
    this.refreshUI();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cancelDialogChatActivity();
      chatOverlay.close();
      this.input.keyboard?.enableGlobalCapture();
      this.registry.set('activeDialogNpcId', null);
      this.scale.off('resize', this.handleScaleResize);
      this.cleanupEventBus();
      if (this.unsubscribeState) {
        this.unsubscribeState();
        this.unsubscribeState = null;
      }
      if (this.unsubscribeSocial) {
        this.unsubscribeSocial();
        this.unsubscribeSocial = null;
      }
      if (this.unsubscribeQuest) {
        this.unsubscribeQuest();
        this.unsubscribeQuest = null;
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

    const menuBtn = this.makeButton(6, 43, 54, 14, '< Menu', 0x3b2217, () => {
      this.returnToMainMenu();
    });
    menuBtn.label.setColor('#ffd875');
    this.hudRoot.add(menuBtn.container);
  }

  private returnToMainMenu(): void {
    audioEngine.setFootsteps(false);
    chatOverlay.close();

    const gameplayScenes = [
      'OutdoorScene',
      'RumahGadangScene',
      'SurauScene',
      'LapauScene',
      'SipakTekongThrowScene',
      'TariGelombangScene',
      'PacuKabauScene',
      'LandikScene',
      'SilekScene',
      'KoaScene',
      'PrologueOverlayScene',
    ];
    for (const key of gameplayScenes) {
      if (this.scene.isActive(key) || this.scene.isPaused(key) || this.scene.isSleeping(key)) {
        this.scene.stop(key);
      }
    }
    this.scene.start('TitleScene');
    this.scene.stop('UIScene');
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

    const skipTimeBtn = this.makeButton(486, 13, 22, 18, '>>', 0x3b2217, () => {
      this.skipTimeOneHour();
    });
    skipTimeBtn.label.setColor('#ffd875');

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
      skipTimeBtn.container,
      checklistBtn.container,
      muteBtn.container,
    ]);
    if (import.meta.env.DEV) this.hudRoot.add(paddyBtn.container);
    else paddyBtn.container.destroy();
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
    this.checklistPanel = this.add.container(372, 59).setDepth(150).setVisible(false);

    const bg = this.createPanelBg(0, 0, 262, 168, 0x1e110b, 0xd4a442, 0.96);
    this.journalHeaderText = this.add.text(10, 6, 'JURNAL NAGARI', {
      fontFamily: 'monospace',
      fontSize: '8.5px',
      color: '#ffd875',
      fontStyle: 'bold',
    });

    const tabs: Array<{ id: 'main' | 'side' | 'agenda' | 'buku'; label: string }> = [
      { id: 'main', label: 'Main' },
      { id: 'side', label: 'Side' },
      { id: 'agenda', label: 'Agenda' },
      { id: 'buku', label: 'Buku' },
    ];
    this.journalTabBtns = [];
    this.checklistPanel.add([bg, this.journalHeaderText]);

    tabs.forEach((t, idx) => {
      const tx = 10 + idx * 61;
      const rect = this.add
        .rectangle(tx, 20, 58, 15, 0x352016, 1)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0x87623d)
        .setInteractive({ useHandCursor: true });
      const label = this.add
        .text(tx + 29, 27.5, t.label, {
          fontFamily: 'monospace',
          fontSize: '7px',
          color: '#e8d5b5',
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      rect.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event?.stopPropagation();
        audioEngine.sfxInteract();
        this.journalTab = t.id;
        this.refreshUI();
      });
      this.journalTabBtns.push({ id: t.id, rect, label });
      this.checklistPanel.add([rect, label]);
    });

    const divider = this.add.rectangle(10, 38, 242, 1, 0x735234).setOrigin(0, 0);
    this.checklistPanel.add(divider);

    this.checklistRows = [];
    for (let i = 0; i < 6; i++) {
      const row = this.add.text(10, 43 + i * 16, '', {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#e8d5b5',
        wordWrap: { width: 242 },
      });
      this.checklistRows.push(row);
      this.checklistPanel.add(row);
    }

    const div2 = this.add.rectangle(10, 141, 242, 1, 0x735234).setOrigin(0, 0);
    this.checklistCultureText = this.add.text(10, 145, '', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#ffd875',
    });

    const controlsText = this.add.text(10, 156, 'WASD:Gerak Shift:Lari E:Aksi C:Jurnal B:Buku', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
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
      .text(130, 34, 'Status: Mencari | [F2] Debug: OFF', {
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

    this.dialogBg = this.createPanelBg(128, 284, 384, 66, 0x1d110b, 0xe0b247, 0.97);
    this.dialogBg.setInteractive();
    this.dialogBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event?.stopPropagation();
      if (this.dialogTypewriterTimer) {
        this.finishTypewriterImmediately();
        return;
      }
      if (this.caritoState) {
        if (this.caritoState.phase === 'story') {
          audioEngine.sfxInteract();
          this.advanceCaritoStory();
        } else if (this.caritoState.phase === 'resolved') {
          audioEngine.sfxInteract();
          this.finishCaritoSubuh();
        }
      }
    });

    this.dialogMarawaStrip = this.add
      .rectangle(127, 239, 386, 2, 0xc99838, 0.9)
      .setOrigin(0, 0)
      .setVisible(false);

    this.dialogSpeakerTag = this.add.rectangle(138, 275, 128, 15, 0x8f1d1d).setOrigin(0, 0);
    this.dialogSpeakerTag.setStrokeStyle(1, 0xe0b247);

    this.dialogSpeakerText = this.add.text(144, 277, 'NPC', {
      fontFamily: 'monospace',
      fontSize: '8.5px',
      color: '#fff2cc',
      fontStyle: 'bold',
    });

    // Compact NPC social header strip (shown ONLY when talking to a valid NPC)
    this.dialogSocialGroup = this.add.container(0, 0).setVisible(false);

    this.dialogSukuBg = this.add
      .rectangle(260, 227, 74, 13, 0x2c1b12, 0.96)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0xd9a441);

    this.dialogSukuText = this.add.text(265, 229, 'Suku: -', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
      color: '#f6d179',
      fontStyle: 'bold',
    });

    this.dialogTierDot = this.add.circle(139, 249.5, 2.5, 0x94a3b8);
    this.dialogTierText = this.add.text(145, 245, 'Asing', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
      color: '#e8d5b5',
      fontStyle: 'bold',
    });

    const friendLabel = this.add.text(208, 245, 'Relasi', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
      color: '#cbb28c',
    });
    const friendTrack = this.add
      .rectangle(237, 247, 50, 5, 0x120a07, 1)
      .setOrigin(0, 0)
      .setStrokeStyle(0.8, 0x6b4c32);
    this.dialogFriendFill = this.add
      .rectangle(238, 248, 24, 3, 0x4ade80, 1)
      .setOrigin(0, 0);
    this.dialogFriendVal = this.add.text(291, 245, '0.0', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
      color: '#f8f1e5',
      fontStyle: 'bold',
    });

    // Affection heart bar (only visible when romanceable && !sukuRevealed)
    this.dialogAffectionGroup = this.add.container(0, 0).setVisible(false);
    const affHeart = this.add.text(339, 244.5, '♥', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#f472b6',
      fontStyle: 'bold',
    });
    const affTrack = this.add
      .rectangle(349, 247, 46, 5, 0x120a07, 1)
      .setOrigin(0, 0)
      .setStrokeStyle(0.8, 0x82375a);
    this.dialogAffFill = this.add
      .rectangle(350, 248, 0, 3, 0xf472b6, 1)
      .setOrigin(0, 0);
    this.dialogAffVal = this.add.text(399, 245, '0.0', {
      fontFamily: 'monospace',
      fontSize: '6.5px',
      color: '#fbcfe8',
      fontStyle: 'bold',
    });
    this.dialogAffectionGroup.add([affHeart, affTrack, this.dialogAffFill, this.dialogAffVal]);

    this.dialogAiStatusText = this.add
      .text(506, 245, '', {
        fontFamily: 'monospace',
        fontSize: '6px',
        color: '#c9a86a',
      })
      .setOrigin(1, 0);

    const headerDivider = this.add
      .rectangle(134, 257, 372, 1, 0x5c3e26, 0.9)
      .setOrigin(0, 0);

    this.dialogSocialGroup.add([
      this.dialogSukuBg,
      this.dialogSukuText,
      this.dialogTierDot,
      this.dialogTierText,
      friendLabel,
      friendTrack,
      this.dialogFriendFill,
      this.dialogFriendVal,
      this.dialogAffectionGroup,
      this.dialogAiStatusText,
      headerDivider,
    ]);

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
      this.dialogBg,
      this.dialogMarawaStrip,
      this.dialogSpeakerTag,
      this.dialogSpeakerText,
      this.dialogSocialGroup,
      this.dialogProgressText,
      this.dialogBodyText,
      this.dialogCancelBtn,
      this.dialogConfirmBtn,
    ]);

    this.dialogFlashOverlay = this.add
      .rectangle(0, 0, 640, 360, 0xb91c1c, 0)
      .setOrigin(0, 0)
      .setDepth(295);

    this.dialogPopupContainer = this.add.container(0, 0).setDepth(300);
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
      // Never intercept keys while the player is typing in the inline AI chat input
      if (chatOverlay.isInputFocused()) {
        return;
      }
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
        if (this.caritoState) {
          if (key === 'Escape') {
            ev.preventDefault();
            if (this.caritoState.phase === 'resolved') {
              if (this.dialogTypewriterTimer) {
                this.finishTypewriterImmediately();
              } else {
                this.finishCaritoSubuh();
              }
            }
            return;
          }
          if (key === 'e' || key === 'E' || key === ' ' || key === 'Enter') {
            ev.preventDefault();
            if (this.dialogTypewriterTimer) {
              this.finishTypewriterImmediately();
              return;
            }
            if (this.caritoState.phase === 'story') {
              audioEngine.sfxInteract();
              this.advanceCaritoStory();
            } else if (this.caritoState.phase === 'question') {
              if (key === 'Enter') {
                chatOverlay.focusInput();
              }
            } else if (this.caritoState.phase === 'resolved') {
              audioEngine.sfxInteract();
              this.finishCaritoSubuh();
            }
          }
          return;
        }

        if (key === 'Escape') {
          ev.preventDefault();
          this.closeDialog(false);
        } else if (key === 'e' || key === 'E' || key === ' ' || key === 'Enter') {
          ev.preventDefault();
          if (this.dialogTypewriterTimer) {
            this.finishTypewriterImmediately();
            return;
          }
          if (this.currentDialogNpcId) {
            if (!this.dialogInAiChat && this.dialogLineIndex < this.dialogLines.length - 1) {
              this.advanceDialogLine();
            } else if (this.currentDialog.onConfirm) {
              this.closeDialog(true);
            } else if (key === 'Enter') {
              chatOverlay.focusInput();
            } else {
              this.closeDialog(true);
            }
          } else {
            this.closeDialog(true);
          }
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

  private handleCaritoSubuh = (payload: CaritoSubuhPayload): void => {
    this.openCaritoSubuh(payload);
  };

  private handleCloseDialog = (): void => {
    this.closeDialog(false);
  };

  private handleOpenChat = (options: ChatOverlayOpenOptions): void => {
    if (!options?.npcId || !isNpcId(options.npcId)) return;
    const profile = getNpcProfile(options.npcId);
    if (!profile) return;

    const primaryChip = options.actionChip ?? options.actionChips?.[0];
    this.openDialog({
      speaker: profile.name,
      npcId: profile.id,
      npcExpression: 'neutral',
      text: options.initialMessage?.trim() || profile.greetingLocal,
      confirmLabel: primaryChip?.label,
      onConfirm: primaryChip?.onClick,
      onCancel: options.onClose,
    });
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
      this.caritoState = null;
      this.closeDialog(false);
      this.closeEncyclopedia();
      if (chatOverlay.isOpen()) {
        chatOverlay.close();
      }
    }
  };

  private registerEventBus(): void {
    const bus = this.game.events;
    bus.on('ui:toast', this.handleToast);
    bus.on('ui:dialog', this.handleDialog);
    bus.on('ui:carito-subuh', this.handleCaritoSubuh);
    bus.on('ui:close-dialog', this.handleCloseDialog);
    bus.on('ui:open-chat', this.handleOpenChat);
    bus.on('ui:open-encyclopedia', this.handleOpenEncyclopedia);
    bus.on('ui:toggle-encyclopedia', this.handleToggleEncyclopedia);
    bus.on('ui:sipak-hud', this.handleSipakHud);
    bus.on('ui:set-hud-visible', this.handleSetHudVisible);
  }

  private cleanupEventBus(): void {
    const bus = this.game.events;
    bus.off('ui:toast', this.handleToast);
    bus.off('ui:dialog', this.handleDialog);
    bus.off('ui:carito-subuh', this.handleCaritoSubuh);
    bus.off('ui:close-dialog', this.handleCloseDialog);
    bus.off('ui:open-chat', this.handleOpenChat);
    bus.off('ui:open-encyclopedia', this.handleOpenEncyclopedia);
    bus.off('ui:toggle-encyclopedia', this.handleToggleEncyclopedia);
    bus.off('ui:sipak-hud', this.handleSipakHud);
    bus.off('ui:set-hud-visible', this.handleSetHudVisible);
  }

  private skipTimeOneHour(): void {
    if (
      !this.hudVisible ||
      Boolean(this.registry.get('uiModalOpen')) ||
      Boolean(this.registry.get('prologueActive'))
    ) {
      return;
    }
    if (isStoryClockLocked(gameState)) {
      this.showToast('Waktu sedang dijeda untuk momen cerita.', '#ffcc80');
      return;
    }
    const safeCap = Math.min(getEffectiveClockCap(gameState), 23 * 60 + 30);
    if (gameState.minuteOfDay >= safeCap) {
      const capMsg =
        safeCap >= 23 * 60 + 30
          ? 'Sudah pukul 23:30 — segera tidur di Surau!'
          : 'Batas waktu momen cerita saat ini sudah tercapai.';
      this.showToast(capMsg, '#ffcc80');
      return;
    }
    const step = Math.min(60, safeCap - gameState.minuteOfDay);
    const prevPhase = gameState.timeOfDay;
    gameState.advanceMinutes(step, safeCap);
    audioEngine.sfxInteract();
    const note =
      gameState.timeOfDay !== prevPhase
        ? `Waktu masuk ${gameState.timeOfDay} (${gameState.getFormattedClock()})`
        : `Waktu dimajukan: ${gameState.getFormattedClock()} ${gameState.timeOfDay}`;
    this.showToast(note, '#ffe082');
  }

  private triggerDebugPaddy(): void {
    if (!import.meta.env.DEV) return;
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
    return this.encycOpen || this.currentDialog !== null || chatOverlay.isOpen();
  }

  private resetAllSceneKeys(): void {
    const activeScenes = this.game?.scene?.getScenes(true) ?? [];
    for (const s of activeScenes) {
      s.input?.keyboard?.resetKeys();
    }
    this.input.keyboard?.resetKeys();
  }

  private syncModalRegistry(): void {
    const prevOpen = Boolean(this.registry.get('uiModalOpen'));
    const open = this.isModalOpen();
    this.registry.set('uiModalOpen', open);
    if (prevOpen !== open) {
      this.resetAllSceneKeys();
    }
    if (prevOpen && !open) {
      this.registry.set('uiModalClosedAt', Date.now());
    }
    if (this.hotbarContainer) {
      this.hotbarContainer.setVisible(this.currentDialog === null && !chatOverlay.isOpen());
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
    requestSeq: number,
    animType: PortraitAnimType = 'none'
  ): void {
    const safeExpr = isNpcId(charId)
      ? resolveNpcExpression(charId, expression)
      : expression.trim().toLowerCase() || 'neutral';
    const texKey = `dialog-${charId}-${safeExpr}`;
    const url = `assets/dialog/${charId}/${safeExpr}.png`;

    const isRightSlot = img === this.dialogRightPortrait;
    const keepVisibleWhileLoading =
      img.visible && (!isRightSlot || this.dialogRightPortraitChar === charId);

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
      this.tweens.killTweensOf(img);
      img.setPosition(baseX, baseY);
      img.setAngle(0);
      img.setFlipX(false);
      img.setTint(isActive ? 0xffffff : 0x999999);
      img.setAlpha(isActive ? 1 : 0.88);
      img.setVisible(true);
      if (isRightSlot) {
        this.dialogRightPortraitChar = charId;
      }
      if (animType !== 'none') {
        this.playPortraitAnimation(img, baseX, baseY, animType);
      }
    };

    if (this.textures.exists(texKey)) {
      display(texKey);
      return;
    }

    if (!keepVisibleWhileLoading) {
      img.setVisible(false);
    }

    const onComplete = (loadedKey: string) => {
      if (loadedKey !== texKey) return;
      cleanup();
      display(texKey);
    };

    const onError = (file: Phaser.Loader.File) => {
      if (file.key !== texKey) return;
      cleanup();
      if (safeExpr !== 'neutral') {
        this.applyPortrait(img, charId, 'neutral', isActive, baseX, baseY, requestSeq, animType);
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

  private playPortraitAnimation(
    img: Phaser.GameObjects.Image,
    baseX: number,
    baseY: number,
    animType: PortraitAnimType
  ): void {
    this.tweens.killTweensOf(img);
    img.setPosition(baseX, baseY);
    img.setAngle(0);

    if (animType === 'bounce') {
      this.tweens.add({
        targets: img,
        y: baseY - 9,
        duration: 140,
        ease: 'Sine.easeOut',
        yoyo: true,
        onComplete: () => {
          img.setPosition(baseX, baseY);
        },
      });
      return;
    }

    if (animType === 'shake' || animType === 'twist') {
      const amp = animType === 'twist' ? 8 : 5;
      const stepMs = animType === 'twist' ? 45 : 42;
      const offsets = [-amp, amp, -Math.round(amp * 0.7), Math.round(amp * 0.7), -2, 0];
      let idx = 0;

      const runNext = () => {
        if (!img.scene || !img.visible) {
          img.setPosition(baseX, baseY);
          return;
        }
        if (idx >= offsets.length) {
          img.setPosition(baseX, baseY);
          img.setAngle(0);
          return;
        }
        const dx = offsets[idx++];
        this.tweens.add({
          targets: img,
          x: baseX + dx,
          angle: dx === 0 ? 0 : dx > 0 ? 1.5 : -1.5,
          duration: stepMs,
          ease: 'Sine.easeInOut',
          onComplete: runNext,
        });
      };
      runNext();
    }
  }

  private getAnimationForExpression(rawExpr?: string | null, resolvedExpr?: string): PortraitAnimType {
    const raw = (rawExpr ?? '').trim().toLowerCase();
    const res = (resolvedExpr ?? '').trim().toLowerCase();
    if (BOUNCE_EXPRESSIONS.has(raw) || BOUNCE_EXPRESSIONS.has(res)) {
      return 'bounce';
    }
    if (SHAKE_EXPRESSIONS.has(raw) || SHAKE_EXPRESSIONS.has(res)) {
      return 'shake';
    }
    return 'none';
  }

  private applyDialogLayoutMode(isNpcMode: boolean): void {
    if (isNpcMode) {
      this.dialogBg.setPosition(126, 238);
      this.dialogBg.setSize(388, 116).setScale(1, 1).updateDisplayOrigin();
      if (this.dialogBg.input?.hitArea instanceof Phaser.Geom.Rectangle) {
        this.dialogBg.input.hitArea.setSize(388, 116);
      }
      this.dialogMarawaStrip.setVisible(true);

      this.dialogSpeakerTag.setPosition(134, 226);
      this.dialogSpeakerText.setPosition(141, 228);

      this.dialogSocialGroup.setVisible(true);
      this.dialogBodyText.setPosition(136, 261);
      this.dialogBodyText.setWordWrapWidth(368, true);

      this.dialogProgressText.setPosition(506, 229);
      this.dialogCancelBtn.setVisible(false);
      this.dialogConfirmBtn.setVisible(false);
    } else {
      this.dialogBg.setPosition(128, 284);
      this.dialogBg.setSize(384, 66).setScale(1, 1).updateDisplayOrigin();
      if (this.dialogBg.input?.hitArea instanceof Phaser.Geom.Rectangle) {
        this.dialogBg.input.hitArea.setSize(384, 66);
      }
      this.dialogMarawaStrip.setVisible(false);

      this.dialogSpeakerTag.setPosition(138, 275);
      this.dialogSpeakerText.setPosition(144, 277);

      this.dialogSocialGroup.setVisible(false);
      this.dialogBodyText.setPosition(140, 294);
      this.dialogBodyText.setWordWrapWidth(360, true);
      this.dialogBodyText.setFontSize('8.5px');
      this.dialogBodyText.setLineSpacing(3);
      this.dialogBodyText.setColor('#f7ecd2');

      this.dialogProgressText.setPosition(504, 288);
      this.dialogCancelBtn.setVisible(true);
    }
  }

  private updateSpeakerTagWidth(): void {
    const minW = this.currentDialogNpcId ? 76 : 128;
    const maxW = this.currentDialogNpcId ? 150 : 210;
    const desiredW = Math.min(maxW, Math.max(minW, Math.ceil(this.dialogSpeakerText.width + 14)));
    this.dialogSpeakerTag.setSize(desiredW, 15).setScale(1, 1).updateDisplayOrigin();

    if (this.currentDialogNpcId) {
      const sukuX = this.dialogSpeakerTag.x + desiredW + 5;
      this.dialogSukuBg.setPosition(sukuX, 227);
      this.dialogSukuText.setPosition(sukuX + 5, 229);
      const sukuW = Math.min(
        Math.max(46, Math.ceil(this.dialogSukuText.width + 10)),
        Math.max(46, 468 - sukuX)
      );
      this.dialogSukuBg.setSize(sukuW, 13).setScale(1, 1).updateDisplayOrigin();
    }
  }

  private refreshDialogSocialHeader(overrideState?: NpcSocialState, llmMode?: string): void {
    const npcId = this.currentDialogNpcId;
    if (!npcId) return;
    const profile = getNpcProfile(npcId);
    if (!profile) return;

    const state = overrideState ?? socialState.getState(npcId);
    if (llmMode !== undefined) {
      this.dialogLastLlmMode = llmMode;
    }
    void this.dialogLastLlmMode;

    // Suku badge (Nadya pre-reveal: ???, post-reveal: Chaniago (Sasuku))
    if (!state.sukuRevealed) {
      this.dialogSukuText.setText('Suku: ???');
      this.dialogSukuText.setColor('#cbd5e1');
      this.dialogSukuBg.setFillStyle(0x1f2733, 0.96);
      this.dialogSukuBg.setStrokeStyle(1, 0x94a3b8);
    } else if (profile.sukuHidden && state.sukuRevealed) {
      this.dialogSukuText.setText(`${profile.suku} (Sasuku)`);
      this.dialogSukuText.setColor('#fecaca');
      this.dialogSukuBg.setFillStyle(0x5c1414, 0.96);
      this.dialogSukuBg.setStrokeStyle(1, 0xef4444);
    } else {
      this.dialogSukuText.setText(`Suku: ${profile.suku}`);
      this.dialogSukuText.setColor('#f6d179');
      this.dialogSukuBg.setFillStyle(0x2c1b12, 0.96);
      this.dialogSukuBg.setStrokeStyle(1, 0xd9a441);
    }
    this.updateSpeakerTagWidth();
    const showRel = hasKnownIdentity(npcId) && !isFamilyNpc(npcId);
    for (const item of this.dialogSocialGroup.list.slice(2, 8)) {
      if (item instanceof Phaser.GameObjects.Text || item instanceof Phaser.GameObjects.Shape) item.setVisible(showRel);
    }

    // Attitude tier
    const tier = socialState.getAttitudeTier(state.friendship);
    const tierColorNum = Phaser.Display.Color.HexStringToColor(tier.color).color;
    this.dialogTierDot.setFillStyle(tierColorNum, 1);
    this.dialogTierText.setText(tier.label);
    this.dialogTierText.setColor(tier.color);

    // Friendship bar (-50..100 mapped to 0..48px)
    const friendPct = Phaser.Math.Clamp(
      (state.friendship - FRIENDSHIP_MIN) / (FRIENDSHIP_MAX - FRIENDSHIP_MIN),
      0.04,
      1
    );
    const fillW = Math.max(2, Math.round(48 * friendPct));
    this.dialogFriendFill.setSize(fillW, 3).setScale(1, 1).updateDisplayOrigin();
    this.dialogFriendFill.setFillStyle(state.friendship < 0 ? 0xf87171 : 0x4ade80, 1);
    this.dialogFriendVal.setText(state.friendship.toFixed(1));
    this.dialogFriendVal.setColor(state.friendship < 0 ? '#fca5a5' : '#f8f1e5');

    // Affection bar (only if romanceable && !sukuRevealed)
    const showAffection = showRel && profile.romanceable && !(profile.sukuHidden && state.sukuRevealed);
    this.dialogAffectionGroup.setVisible(showAffection);
    if (showAffection) {
      const affPct = Phaser.Math.Clamp(state.affection / 100, 0, 1);
      const affW = Math.round(44 * affPct);
      this.dialogAffFill.setSize(affW, 3).setScale(1, 1).updateDisplayOrigin();
      this.dialogAffVal.setText(state.affection.toFixed(1));
    }

    // Subtle Carito Subuh / status label (no technical "AI" labels shown to players)
    if (this.caritoState) {
      if (this.caritoState.phase === 'story') {
        this.dialogAiStatusText.setText('Carito Subuh');
        this.dialogAiStatusText.setColor('#ffd875');
      } else if (this.caritoState.phase === 'question') {
        this.dialogAiStatusText.setText('Refleksi Subuh');
        this.dialogAiStatusText.setColor('#ffd875');
      } else {
        this.dialogAiStatusText.setText('Carito Selesai');
        this.dialogAiStatusText.setColor('#86efac');
      }
    } else {
      const behaviorTier = getFriendshipBehaviorTier(state.friendship);
      this.dialogAiStatusText.setText(showRel ? (npcId === 'mak_sati' ? 'Guru Silek' : behaviorTier.label) : '');
      this.dialogAiStatusText.setColor(
        state.friendship <= -26
          ? '#fca5a5'
          : state.friendship < 0
            ? '#fdba74'
            : '#c9a86a'
      );
    }
  }

  private buildNpcDockChips(stateOverride?: NpcSocialState): ChatActionChip[] {
    const payload = this.currentDialog;
    const npcId = this.currentDialogNpcId;
    if (!payload || !npcId) return [];

    const state = stateOverride ?? socialState.getState(npcId);
    const chips: ChatActionChip[] = [];

    const hasMoreLines =
      !this.dialogInAiChat && this.dialogLineIndex < this.dialogLines.length - 1;
    if (hasMoreLines) {
      chips.push({
        label: `Lanjut (${this.dialogLineIndex + 1}/${this.dialogLines.length})`,
        variant: 'secondary',
        onClick: () => {
          audioEngine.sfxInteract();
          this.advanceDialogLine();
        },
      });
    }

    if (payload.onConfirm && !hasMoreLines) {
      chips.push({
        label: payload.confirmLabel ?? 'Mulai',
        variant: 'primary',
        onClick: () => {
          audioEngine.sfxInteract();
          this.confirmDialogActionNow();
        },
      });
    }

    // Non-spoiler topic suggestions unlocked by friendship tier (no Tanya Suku button for Nadya!)
    const getFriendship = (id: string) => socialState.getState(id).friendship;
    if (!hasMoreLines && hasKnownIdentity(npcId)) {
      const ready = SIDE_QUESTS.find((q) => q.npcId === npcId && questState.getSideQuestStatus(q.id) === 'READY');
      if (ready) chips.push({
        label: 'Lapor Tugas', variant: 'primary', onClick: () => {
          const done = questState.completeSideQuest(ready.id);
          if (!done) return;
          const rewards = applySideQuestRewards(done);
          this.showToast(`Tugas selesai: ${done.title} ${rewards.join(', ')}`, '#fde047');
          this.syncNpcDockChips();
        },
      });
      if (npcId === 'uni_fitri' && questState.getSideQuestStatus('sq_tekyanti_antar') === 'ACTIVE') {
        chips.push({ label: 'Serahkan Nasi Kapau', variant: 'primary', onClick: () => {
          questState.markSideQuestReady('sq_tekyanti_antar');
          this.showToast('Pesanan diterima. Kembali ke penjual Lapau.', '#86efac');
          this.syncNpcDockChips();
        } });
      }
      const offer = questState.getAvailableSideQuests(gameState.day, getFriendship)
        .find((q) => q.npcId === npcId && questState.getSideQuestStatus(q.id) === 'AVAILABLE');
      if (offer) chips.push({
        label: 'Tanya Tugas',
        variant: 'secondary',
        onClick: () => this.openDialog({
          speaker: payload.speaker,
          npcId,
          text: offer.description,
          confirmLabel: 'Terima Tugas',
          onConfirm: () => {
            if (questState.acceptSideQuest(offer.id, gameState.day, getFriendship)) {
              this.showToast(`Tugas diterima: ${offer.title}`, '#fde047');
            }
          },
        }),
      });
    }
    if (hasKnownIdentity(npcId) && !isFamilyNpc(npcId) && state.friendship >= 50 && npcId !== 'nadya') {
      chips.push({
        label: 'Cerita Keluarga & Adat',
        variant: 'secondary',
        onClick: () => {
          if (this.dialogChatBusy) return;
          void this.handleDialogChatSubmit('Boleh cerita sedikit soal keluarga atau adat di sini?');
        },
      });
    } else if (npcId === 'nadya' && state.friendship >= 50 && state.sukuRevealed) {
      chips.push({
        label: 'Ngobrol Santai',
        variant: 'secondary',
        onClick: () => {
          if (this.dialogChatBusy) return;
          void this.handleDialogChatSubmit('Gimana kabar kamu hari ini, Nad? Ada info seru di nagari?');
        },
      });
    }

    chips.push({
      label: 'ESC Tutup',
      variant: 'close',
      onClick: () => {
        this.closeDialog(false);
      },
    });

    return chips;
  }

  private syncNpcDockChips(stateOverride?: NpcSocialState): void {
    if (!this.currentDialogNpcId || !chatOverlay.isOpen()) return;
    chatOverlay.updateChips(this.buildNpcDockChips(stateOverride));
  }

  private applyDialogBodyFormatting(text: string): void {
    if (!this.currentDialogNpcId) {
      this.dialogBodyText.setFontSize('8.5px');
      this.dialogBodyText.setLineSpacing(3);
      return;
    }
    const len = text.length;
    if (len > 220) {
      this.dialogBodyText.setFontSize('7.2px');
      this.dialogBodyText.setLineSpacing(2);
    } else if (len > 155) {
      this.dialogBodyText.setFontSize('7.8px');
      this.dialogBodyText.setLineSpacing(2.2);
    } else {
      this.dialogBodyText.setFontSize('8.5px');
      this.dialogBodyText.setLineSpacing(2.5);
    }
  }

  private stopThinkingIndicator(): void {
    if (this.dialogThinkingTimer) {
      this.dialogThinkingTimer.remove(false);
      this.dialogThinkingTimer = null;
    }
  }

  private startThinkingIndicator(npcName: string, customBaseText?: string): void {
    this.stopTypewriter();
    this.stopThinkingIndicator();
    const baseText = customBaseText ?? `${npcName} sedang berpikir`;
    this.dialogBodyText.setFontSize('8.5px');
    this.dialogBodyText.setLineSpacing(2.5);
    this.dialogBodyText.setColor('#d8c39e');
    let dots = 1;
    this.dialogBodyText.setText(`${baseText}.`);
    this.dialogThinkingTimer = this.time.addEvent({
      delay: 320,
      loop: true,
      callback: () => {
        dots = (dots % 3) + 1;
        this.dialogBodyText.setText(`${baseText}${'.'.repeat(dots)}`);
      },
    });
  }

  private stopTypewriter(): void {
    if (this.dialogTypewriterTimer) {
      this.dialogTypewriterTimer.remove(false);
      this.dialogTypewriterTimer = null;
    }
  }

  private finishTypewriterImmediately(): void {
    this.stopTypewriter();
    if (this.dialogTypewriterFullText) {
      this.dialogBodyText.setColor('#f7ecd2');
      this.dialogBodyText.setText(this.dialogTypewriterFullText);
    }
  }

  private startTypewriter(fullText: string): void {
    this.stopThinkingIndicator();
    this.stopTypewriter();
    const cleaned = fullText.trim() || '...';
    this.dialogTypewriterFullText = cleaned;
    this.applyDialogBodyFormatting(cleaned);
    this.dialogBodyText.setColor('#f7ecd2');
    this.dialogBodyText.setText('');

    const charsPerTick = cleaned.length > 160 ? 3 : cleaned.length > 90 ? 2 : 1;
    let cursor = 0;

    this.dialogTypewriterTimer = this.time.addEvent({
      delay: 18,
      loop: true,
      callback: () => {
        cursor = Math.min(cleaned.length, cursor + charsPerTick);
        this.dialogBodyText.setText(cleaned.slice(0, cursor));
        if (cursor >= cleaned.length) {
          this.stopTypewriter();
        }
      },
    });
  }

  private spawnDialogDamagePopup(
    label: string,
    variant: 'pos' | 'neg' | 'affection' | 'twist',
    offsetIndex = 0
  ): void {
    const colorMap: Record<typeof variant, { fill: string; stroke: string; size: string }> = {
      pos: { fill: '#4ade80', stroke: '#0b2613', size: '10px' },
      neg: { fill: '#ff6b6b', stroke: '#2c0808', size: '10px' },
      affection: { fill: '#ff7eb6', stroke: '#330a1e', size: '10px' },
      twist: { fill: '#ffe4e6', stroke: '#881337', size: '13px' },
    };

    const style = colorMap[variant];
    const startX = variant === 'twist' ? 320 : 518;
    const startY = variant === 'twist' ? 174 : 158 + offsetIndex * 18;

    const txt = this.add
      .text(startX, startY, label, {
        fontFamily: 'monospace',
        fontSize: style.size,
        color: style.fill,
        stroke: style.stroke,
        strokeThickness: variant === 'twist' ? 4 : 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5)
      .setScale(0.72)
      .setAlpha(0);

    this.dialogPopupContainer.add(txt);

    this.tweens.add({
      targets: txt,
      alpha: 1,
      scale: variant === 'twist' ? 1.15 : 1.06,
      y: startY - 8,
      duration: 200,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: txt,
          y: startY - (variant === 'twist' ? 38 : 28),
          alpha: 0,
          scale: 0.96,
          delay: variant === 'twist' ? 1400 : 750,
          duration: 500,
          ease: 'Sine.easeIn',
          onComplete: () => {
            txt.destroy();
          },
        });
      },
    });
  }

  private triggerSasukuTwistEffect(): void {
    // Crimson flash across screen
    this.tweens.killTweensOf(this.dialogFlashOverlay);
    this.dialogFlashOverlay.setAlpha(0.46);
    this.tweens.add({
      targets: this.dialogFlashOverlay,
      alpha: 0,
      duration: 680,
      ease: 'Cubic.easeOut',
    });

    // Dramatic shake on dialog box
    this.tweens.killTweensOf(this.dialogContainer);
    this.dialogContainer.setPosition(0, 0);
    const shakes = [-6, 6, -5, 5, -3, 3, 0];
    let idx = 0;
    const nextShake = () => {
      if (idx >= shakes.length) {
        this.dialogContainer.setPosition(0, 0);
        return;
      }
      const dx = shakes[idx++];
      this.tweens.add({
        targets: this.dialogContainer,
        x: dx,
        duration: 46,
        onComplete: nextShake,
      });
    };
    nextShake();

    // Giant -80 ♥ (SASUKU!) banner above dialog box
    const banner = this.add.container(320, 168).setAlpha(0).setScale(0.75);
    const bg = this.add
      .rectangle(0, 0, 294, 44, 0x5c0c0c, 0.96)
      .setStrokeStyle(2, 0xfca5a5);
    const title = this.add
      .text(0, -8, '-80 ♥ (SASUKU!)', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#fef2f2',
        stroke: '#2a0404',
        strokeThickness: 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(0, 10, 'Nadya bersuku Chaniago — Terlarang dalam Adat!', {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#fde68a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    banner.add([bg, title, sub]);
    this.dialogPopupContainer.add(banner);

    this.tweens.add({
      targets: banner,
      alpha: 1,
      scale: 1,
      duration: 240,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: banner,
          alpha: 0,
          y: 152,
          delay: 2100,
          duration: 450,
          ease: 'Sine.easeIn',
          onComplete: () => banner.destroy(),
        });
      },
    });
  }

  private cancelDialogChatActivity(): void {
    this.stopThinkingIndicator();
    this.stopTypewriter();
    this.dialogTypewriterFullText = '';
    if (this.dialogChatAbort) {
      this.dialogChatAbort.abort();
      this.dialogChatAbort = null;
    }
    this.dialogSessionHistory = [];
    this.dialogInAiChat = false;
    this.dialogChatBusy = false;
    this.dialogLastLlmMode = undefined;
  }

  private openDialog(payload: DialogPayload): void {
    if (this.encycOpen) {
      this.closeEncyclopedia();
    }
    this.cancelDialogChatActivity();
    this.caritoState = null;

    payload = { ...payload };
    this.currentDialog = payload;
    this.dialogLines =
      payload.lines && payload.lines.length > 0
        ? [...payload.lines]
        : [{ speaker: payload.speaker, text: payload.text }];
    this.dialogLineIndex = 0;
    this.dialogRequestSeq += 1;
    const seq = this.dialogRequestSeq;

    const npcId = payload.npcId ?? resolveCharacterIdFromSpeaker(payload.speaker);
    const validNpcId: NpcId | null = npcId && isNpcId(npcId) ? npcId : null;
    this.currentDialogNpcId = validNpcId;
    this.dialogRightPortraitChar = null;

    if (validNpcId) {
      const priorState = socialState.getState(validNpcId);
      this.dialogSessionHistory = priorState.recentTurns ?? [];
      const alreadyMet = hasKnownIdentity(validNpcId);
      const profile = getNpcProfile(validNpcId);
      if (!alreadyMet && profile) {
        this.dialogLines = [
          { speaker: 'Rizal', text: 'Permisi. Aku Rizal, baru pulang ka nagari.', side: 'left' },
          { speaker: '???', text: `Oh, cucu Anduang Ros? Kenalin, aku ${profile.name}.`, side: 'right' },
          ...this.dialogLines,
        ];
      }
      // Do not replay multi-line introduction dialogs every time after the first meeting
      if (alreadyMet && !payload.onConfirm && payload.lines && payload.lines.length > 2 && profile) {
        const tod = gameState.timeOfDay;
        const callName =
          validNpcId === 'datuak_rajo_mudo' ||
          validNpcId === 'anduang_ros' ||
          validNpcId === 'uni_rahmi'
            ? 'Ijal'
            : validNpcId === 'diki' || validNpcId === 'intan' || validNpcId === 'bagas'
              ? 'Bang Rizal'
              : 'Zal';
        const isHostile = priorState.friendship <= -26;
        const isCold = priorState.friendship < 0;
        const returnText = isHostile
          ? profile.isElder
            ? `Cukup, ${callName}. Kalau tidak ada urusan penting, silakan pergi.`
            : `Oh, masih berani nyapa juga, ${callName}? Singkat aja.`
          : isCold
            ? profile.isElder
              ? `Ya, ada perlu apa, ${callName}? Singkat saja.`
              : `Ya, ${callName}? Jangan berlama-lama kalau nggak penting.`
            : tod === 'MALAM'
              ? `Sudah malam, ${callName}. Ada perlu apa?`
              : profile.greetingLocal || `Halo lagi, ${callName}! Ada kabar apa hari ini?`;
        const returnExpr = isHostile
          ? validNpcId === 'datuak_rajo_mudo'
            ? 'stern'
            : 'annoyed'
          : isCold
            ? 'annoyed'
            : priorState.friendship >= 50
              ? 'happy'
              : 'neutral';
        this.dialogLines = [
          {
            speaker: profile.name,
            text: returnText,
            side: 'right',
            expression: returnExpr,
          },
        ];
      }
      const quest = questState.getActiveMainQuest(gameState.day);
      if (quest?.targetNpcIds?.includes(validNpcId) && (quest.triggerType === 'talk_npc' || quest.triggerType === 'meet_group')) {
        const story = this.getQuestDialogue(quest.id, validNpcId);
        if (story) this.dialogLines.push({ speaker: profile?.name ?? payload.speaker, text: story, side: 'right', expression: 'neutral' });
      }
      if (validNpcId === 'datuak_rajo_mudo' && quest?.triggerType === 'epilog') {
        this.dialogLines.push({ speaker: 'Datuak Rajo Mudo', text: questState.getEndingSummary(gameState.unlockedCultureIds.length, Object.values(socialState.getAllStates()).reduce((sum, npc) => sum + npc.friendship, 0)), side: 'right', expression: 'happy' });
        payload.onConfirm = () => {
          const done = questState.evaluateMainQuestTriggers({ day: gameState.day, storyEvent: 'epilog' });
          if (done) { applyMainQuestRewards(done); this.showToast(`Misi utama selesai: ${done.title}`, '#86efac'); }
        };
        payload.confirmLabel = 'Selesaikan perjalanan';
      }
      this.registry.set('activeDialogNpcId', validNpcId);
      audioEngine.setFootsteps(false);
    } else {
      this.registry.set('activeDialogNpcId', null);
    }

    this.applyDialogLayoutMode(validNpcId !== null);
    this.renderDialogLine(seq);
    this.dialogContainer.setVisible(true);

    if (validNpcId) {
      const profile = getNpcProfile(validNpcId);
      this.refreshDialogSocialHeader();
      chatOverlay.open({
        npcId: validNpcId,
        npcName: hasKnownIdentity(validNpcId) ? profile?.name ?? payload.speaker : 'Warga Nagari',
        canvas: this.game.canvas,
        logicalBounds: NPC_DIALOG_DOCK_BOUNDS,
        chips: this.buildNpcDockChips(),
        autoFocus: this.dialogLines.length <= 1 && !payload.onConfirm,
        onSubmit: (msg) => {
          void this.handleDialogChatSubmit(msg);
        },
        onEscape: () => {
          this.closeDialog(false);
        },
        onFocusChange: (focused) => {
          if (focused) {
            this.input.keyboard?.disableGlobalCapture();
            this.resetAllSceneKeys();
          } else {
            this.input.keyboard?.enableGlobalCapture();
            this.resetAllSceneKeys();
          }
        },
      });
    } else {
      chatOverlay.close();
      this.input.keyboard?.enableGlobalCapture();
    }

    this.syncModalRegistry();
  }

  private recordDialogProgress(): void {
    const npcId = this.currentDialogNpcId;
    if (!npcId) return;
    if (!hasKnownIdentity(npcId) && this.dialogLineIndex >= 1) socialState.markMet(npcId);
    if (!hasKnownIdentity(npcId)) return;
    questState.recordNpcMet(npcId);
    if (this.dialogLineIndex < this.dialogLines.length - 1) return;
    const day = gameState.day;
    const quest = questState.getActiveMainQuest(day);
    const mq = quest?.targetNpcIds?.includes(npcId) && this.getQuestDialogue(quest.id, npcId)
      ? questState.evaluateMainQuestTriggers({ day, talkedNpcId: npcId }) : null;
    if (mq) {
      applyMainQuestRewards(mq);
      this.showToast(`Misi utama selesai: ${mq.title}`, '#86efac');
    }
    for (const sq of questState.evaluateSideQuestTriggers({
      day, talkedNpcId: npcId, getFriendship: (id) => socialState.getState(id).friendship,
    })) {
      this.showToast(`Lapor tugas: ${sq.title}`, '#fde047');
    }
  }

  private getQuestDialogue(id: string, npcId: string): string | undefined {
    const lines: Record<string, string> = {
      mq_01_pulang_ka_nagari: npcId === 'anduang_ros' ? 'Ijal, rumah ini juga rumahmu. Besok temui Mak Sati di Surau.' : 'Selamat pulang, Ijal. Belajarlah mengenal nagari dan dengarkan Anduang.',
      mq_02_anak_surau: 'Di Surau, kita belajar menjaga waktu, sopan santun dan tanggung jawab. Kembali sebelum terlalu malam.',
      mq_03_kawan_baru: 'Kalau senggang sore nanti, datang ke lapangan. Kita bisa main bersama.',
      mq_04_kato_nan_ampek: 'Cara berbicara dengan orang tua berbeda dengan teman sebaya. Biasakan menyapa dan meminta izin dengan sopan.',
      mq_11_kabar_datuak: 'Alek Nagari akan berlangsung setelah seluruh persiapan selesai, paling cepat hari ke-30. Bantu warga mulai sekarang.',
      mq_14_gotong_royong: 'Untuk Alek, kita bekerja bersama. Aku akan mengurus bagianku. Jangan lupa bantu warga lainnya.',
      mq_15_amanah_datuak: 'Datuak percayakan persiapan berikutnya kepadamu, Ijal. Latihan kesenian dan pahami adat sebelum hari Alek.',
      mq_18_malam_menjelang_alek: 'Esok kita sambut Alek. Ingat bukan kemenangan yang utama, melainkan cara kau menghargai orang lain.',
    };
    return lines[id];
  }

  private advanceDialogLine(): void {
    if (!this.currentDialog || this.dialogInAiChat) return;
    if (this.dialogLineIndex >= this.dialogLines.length - 1) return;
    this.dialogLineIndex += 1;
    this.dialogRequestSeq += 1;
    this.renderDialogLine(this.dialogRequestSeq);
    this.recordDialogProgress();
    if (this.currentDialogNpcId) {
      this.syncNpcDockChips();
    }
  }

  private confirmDialogActionNow(): void {
    if (!this.currentDialog) return;
    this.recordDialogProgress();
    const dlg = this.currentDialog;
    this.teardownDialogVisuals();
    this.syncModalRegistry();
    if (dlg.onConfirm) {
      dlg.onConfirm();
    }
  }

  private renderDialogLine(seq: number): void {
    const payload = this.currentDialog;
    if (!payload) return;
    const line = this.dialogLines[this.dialogLineIndex] ?? this.dialogLines[0];
    if (!line) return;

    const total = this.dialogLines.length;
    const isLast = this.dialogLineIndex >= total - 1;
    const isNpcMode = this.currentDialogNpcId !== null;

    this.stopThinkingIndicator();
    this.stopTypewriter();
    this.dialogSpeakerText.setText(isNpcMode && line.speaker !== 'Rizal' && !hasKnownIdentity(this.currentDialogNpcId!) ? '???' : line.speaker);
    this.updateSpeakerTagWidth();
    this.applyDialogBodyFormatting(line.text);
    this.dialogBodyText.setColor('#f7ecd2');
    this.dialogBodyText.setText(line.text);
    payload.onLine?.(this.dialogLineIndex);
    this.dialogTypewriterFullText = line.text;

    if (total > 1 && !this.dialogInAiChat) {
      this.dialogProgressText.setText(`${this.dialogLineIndex + 1}/${total}`);
      this.dialogProgressText.setVisible(true);
    } else {
      this.dialogProgressText.setVisible(false);
    }

    if (!isNpcMode) {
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
      this.dialogRightPortraitChar = null;
    }
  }

  private async handleDialogChatSubmit(playerMessage: string): Promise<void> {
    const npcId = this.currentDialogNpcId;
    if (!this.currentDialog || !npcId || this.dialogChatBusy) return;
    if (!hasKnownIdentity(npcId)) {
      this.advanceDialogLine();
      return;
    }
    const profile = getNpcProfile(npcId);
    if (!profile) return;

    const sanitized = playerMessage.trim();
    if (!sanitized) return;
    if (!profile.sukuHidden && /\bsuku\b|\bmarga\b/i.test(sanitized) && /\b(apa|apo|mana|apakah)\b/i.test(sanitized)) {
      socialState.revealSuku(npcId);
    }

    // Seed sessionHistory with the NPC's currently shown line on first AI turn
    if (!this.dialogInAiChat) {
      const openingText =
        this.dialogTypewriterFullText ||
        this.dialogLines[this.dialogLineIndex]?.text ||
        profile.greetingLocal;
      if (openingText) {
        this.dialogSessionHistory.push({ role: 'assistant', content: openingText });
      }
      this.dialogInAiChat = true;
      this.dialogProgressText.setVisible(false);
      this.syncNpcDockChips();
    }

    // Snapshot prior turns BEFORE appending the current user message so
    // server/index.ts does not receive duplicate consecutive user turns.
    const historyForRequest = this.dialogSessionHistory.slice(-6);

    this.dialogChatBusy = true;
    chatOverlay.setBusy(true);
    this.dialogSpeakerText.setText(profile.name);
    this.updateSpeakerTagWidth();
    this.startThinkingIndicator(profile.name);

    // Keep NPC focused on right side while thinking
    this.dialogLeftPortrait.setTint(0x999999).setAlpha(0.88);
    this.dialogRightPortrait.setTint(0xffffff).setAlpha(1);

    const requestSeq = this.dialogRequestSeq;
    const abortController = new AbortController();
    this.dialogChatAbort = abortController;

    const currentSnapshot = socialState.getState(npcId);

    let res;
    try {
      res = await requestNpcChat({
        npcId,
        playerMessage: sanitized,
        worldContext: {
          day: gameState.day,
          timePhase: gameState.timeOfDay,
          timeOfDay: gameState.timeOfDay,
          location: gameState.location,
          activeQuest: questState.getActiveMainQuest(gameState.day)?.title ?? undefined,
          recentActivity: questState.lastActivityEvent ?? undefined,
        },
        socialStateSnapshot: currentSnapshot,
        sessionHistory: historyForRequest,
        signal: abortController.signal,
      });
    } catch {
      // Aborted when dialog closed — exit silently
      return;
    } finally {
      if (this.dialogChatAbort === abortController) {
        this.dialogChatAbort = null;
      }
    }

    // Ignore stale response if dialog closed or switched NPC mid-flight
    if (
      !this.currentDialog ||
      this.currentDialogNpcId !== npcId ||
      this.dialogRequestSeq !== requestSeq
    ) {
      return;
    }

    const updatedState = socialState.applyServerUpdate(npcId, res);
    this.refreshDialogSocialHeader(updatedState, res.llmMode);
    this.syncNpcDockChips(updatedState);

    const replyText = res.reply?.trim() || '...';
    socialState.rememberConversation(npcId, sanitized, replyText);
    this.dialogSessionHistory.push(
      { role: 'user', content: sanitized },
      { role: 'assistant', content: replyText }
    );
    if (this.dialogSessionHistory.length > 6) {
      this.dialogSessionHistory = this.dialogSessionHistory.slice(-6);
    }

    const twistTriggered = isTwistEventActive(res.twistEvent);
    const resolvedExpr = resolveNpcExpression(
      npcId,
      twistTriggered ? 'surprised' : (res.expression ?? 'neutral')
    );
    const animType: PortraitAnimType = twistTriggered
      ? 'twist'
      : this.getAnimationForExpression(res.expression, resolvedExpr);

    this.applyPortrait(
      this.dialogLeftPortrait,
      'rizal',
      twistTriggered ? 'surprised' : 'neutral',
      false,
      84,
      360,
      requestSeq
    );

    this.applyPortrait(
      this.dialogRightPortrait,
      npcId,
      resolvedExpr,
      true,
      556,
      360,
      requestSeq,
      animType
    );

    this.dialogSpeakerText.setText(profile.name);
    this.updateSpeakerTagWidth();
    this.startTypewriter(replyText);
    audioEngine.sfxInteract();

    // Floating damage pop-ups right above/beside the NPC portrait
    let popupIdx = 0;
    const scoreDelta = isFamilyNpc(npcId) ? 0 : updatedState.friendship - currentSnapshot.friendship;
    if (scoreDelta > 0) {
      this.spawnDialogDamagePopup(formatSignedDelta(scoreDelta), 'pos', popupIdx++);
    } else if (scoreDelta < 0) {
      const isSumbang =
        res.socialImpact === 'SUMBANG' ||
        res.socialImpact === 'SUMBANG_BERAT' ||
        scoreDelta <= -2.5;
      const label = isSumbang
        ? `${formatSignedDelta(scoreDelta)} SUMBANG`
        : formatSignedDelta(scoreDelta);
      this.spawnDialogDamagePopup(label, 'neg', popupIdx++);
    }

    const affDelta = isFamilyNpc(npcId) ? 0 : updatedState.affection - currentSnapshot.affection;
    if (!twistTriggered && affDelta !== 0) {
      this.spawnDialogDamagePopup(
        `${formatSignedDelta(affDelta)} ♥`,
        affDelta > 0 ? 'affection' : 'neg',
        popupIdx++
      );
    }

    if (twistTriggered) {
      this.triggerSasukuTwistEffect();
      this.time.delayedCall(1100, () => {
        if (
          this.currentDialog &&
          this.currentDialogNpcId === npcId &&
          this.dialogRequestSeq === requestSeq
        ) {
          const awkwardExpr = resolveNpcExpression(npcId, 'awkward');
          this.applyPortrait(
            this.dialogRightPortrait,
            npcId,
            awkwardExpr,
            true,
            556,
            360,
            requestSeq,
            'shake'
          );
        }
      });
    }

    this.dialogChatBusy = false;
    chatOverlay.setBusy(false);
    chatOverlay.focusInput();
  }

  private teardownDialogVisuals(): void {
    this.cancelDialogChatActivity();
    chatOverlay.close();
    this.input.keyboard?.enableGlobalCapture();

    this.tweens.killTweensOf(this.dialogLeftPortrait);
    this.tweens.killTweensOf(this.dialogRightPortrait);
    this.tweens.killTweensOf(this.dialogContainer);
    this.dialogContainer.setPosition(0, 0);
    this.dialogLeftPortrait.setPosition(84, 360).setAngle(0).setVisible(false);
    this.dialogRightPortrait.setPosition(556, 360).setAngle(0).setVisible(false);
    this.dialogRightPortraitChar = null;

    this.currentDialog = null;
    this.currentDialogNpcId = null;
    this.caritoState = null;
    this.dialogLines = [];
    this.dialogLineIndex = 0;
    this.dialogRequestSeq += 1;
    this.dialogProgressText.setVisible(false);
    this.dialogSocialGroup.setVisible(false);
    this.dialogMarawaStrip.setVisible(false);
    this.dialogContainer.setVisible(false);
    this.registry.set('activeDialogNpcId', null);
  }

  private closeDialog(confirmed: boolean): void {
    if (!this.currentDialog) return;

    if (this.caritoState) {
      if (this.dialogTypewriterTimer) {
        this.finishTypewriterImmediately();
        return;
      }
      if (this.caritoState.phase === 'story') {
        if (confirmed) {
          this.advanceCaritoStory();
        }
        return;
      }
      if (this.caritoState.phase === 'question') {
        return;
      }
      if (this.caritoState.phase === 'resolved') {
        this.finishCaritoSubuh();
        return;
      }
    }

    const dlg = this.currentDialog;

    // Multi-line conversation: [E] advances to the next line first.
    if (
      confirmed &&
      !this.dialogInAiChat &&
      this.dialogLineIndex < this.dialogLines.length - 1
    ) {
      this.advanceDialogLine();
      return;
    }

    if (confirmed) this.recordDialogProgress();
    this.teardownDialogVisuals();
    this.syncModalRegistry();

    if (confirmed && dlg.onConfirm) {
      dlg.onConfirm();
    } else if (!confirmed && dlg.onCancel) {
      dlg.onCancel();
    }
  }

  // ── Carito Subuh (Unified inside the exact same NPC Dialog Box) ────────────
  private openCaritoSubuh(payload: CaritoSubuhPayload): void {
    if (!payload?.entry) return;
    if (this.encycOpen) {
      this.closeEncyclopedia();
    }
    this.cancelDialogChatActivity();
    chatOverlay.close();
    this.input.keyboard?.enableGlobalCapture();

    const { entry, day, onComplete } = payload;
    const rawLines = Array.isArray(entry.lines) ? entry.lines : [];
    const lines: DialogLine[] =
      rawLines.length > 0
        ? rawLines.map((line) => {
            const lowerSpk = (line.speaker || '').trim().toLowerCase();
            const isRizal = line.npcId === 'rizal' || lowerSpk === 'rizal';
            return {
              speaker: line.speaker || 'Datuak Rajo Mudo',
              text: line.text,
              expression: line.expression ?? 'explaining',
              side: isRizal ? 'left' : 'right',
            };
          })
        : [
            {
              speaker: 'Datuak Rajo Mudo',
              text: entry.title || 'Carito Subuh hari ini.',
              expression: 'explaining',
              side: 'right',
            },
          ];

    this.caritoState = {
      entry,
      day,
      phase: 'story',
      attempt: 0,
      onComplete,
    };

    this.currentDialog = {
      speaker: 'Datuak Rajo Mudo',
      npcId: 'datuak_rajo_mudo',
      npcExpression: lines[0]?.expression ?? 'explaining',
      text: lines[0]?.text ?? '',
      lines,
    };
    this.dialogLines = lines;
    this.dialogLineIndex = 0;
    this.dialogRequestSeq += 1;
    const seq = this.dialogRequestSeq;

    this.currentDialogNpcId = 'datuak_rajo_mudo';
    this.dialogRightPortraitChar = null;

    socialState.markMet('datuak_rajo_mudo');
    this.registry.set('activeDialogNpcId', 'datuak_rajo_mudo');
    audioEngine.setFootsteps(false);

    this.applyDialogLayoutMode(true);
    this.refreshDialogSocialHeader();
    this.renderDialogLine(seq);

    // Phase A: hide free-chat input; show [E] Lanjut button inside the same dialog box
    this.dialogCancelBtn.setVisible(false);
    this.dialogConfirmBtn.setVisible(true);
    this.dialogConfirmLabel.setText('[E] Lanjut');

    this.dialogContainer.setVisible(true);
    this.syncModalRegistry();
  }

  private advanceCaritoStory(): void {
    if (!this.caritoState || this.caritoState.phase !== 'story') return;

    if (this.dialogLineIndex < this.dialogLines.length - 1) {
      this.dialogLineIndex += 1;
      this.dialogRequestSeq += 1;
      this.renderDialogLine(this.dialogRequestSeq);
      this.dialogCancelBtn.setVisible(false);
      this.dialogConfirmBtn.setVisible(true);
      this.dialogConfirmLabel.setText(
        this.dialogLineIndex >= this.dialogLines.length - 1 ? '[E] Pertanyaan' : '[E] Lanjut'
      );
      return;
    }

    this.enterCaritoQuestionPhase();
  }

  private buildCaritoDockChips(): ChatActionChip[] {
    const state = this.caritoState;
    if (!state || state.phase !== 'question') return [];

    const chips: ChatActionChip[] = [
      {
        label: 'Carito Subuh — Ketik Jawaban',
        variant: 'secondary',
        onClick: () => {
          chatOverlay.focusInput();
        },
      },
    ];

    if (state.attempt >= 1) {
      chips.push({
        label: 'Dengar Kesimpulan',
        variant: 'primary',
        onClick: () => {
          if (this.dialogChatBusy) return;
          audioEngine.sfxInteract();
          this.triggerCaritoSoftGate();
        },
      });
    }

    return chips;
  }

  private enterCaritoQuestionPhase(): void {
    const state = this.caritoState;
    if (!state) return;

    state.phase = 'question';
    this.dialogRequestSeq += 1;
    const seq = this.dialogRequestSeq;

    this.dialogProgressText.setVisible(false);
    this.dialogCancelBtn.setVisible(false);
    this.dialogConfirmBtn.setVisible(false);

    this.dialogSpeakerText.setText('Datuak Rajo Mudo');
    this.updateSpeakerTagWidth();
    this.refreshDialogSocialHeader();

    this.applyPortrait(
      this.dialogLeftPortrait,
      'rizal',
      'thinking',
      false,
      84,
      360,
      seq
    );
    this.applyPortrait(
      this.dialogRightPortrait,
      'datuak_rajo_mudo',
      resolveNpcExpression('datuak_rajo_mudo', 'explaining'),
      true,
      556,
      360,
      seq
    );

    this.startTypewriter(state.entry.question);

    chatOverlay.open({
      npcId: 'datuak_rajo_mudo',
      npcName: 'Datuak Rajo Mudo',
      canvas: this.game.canvas,
      logicalBounds: NPC_DIALOG_DOCK_BOUNDS,
      chips: this.buildCaritoDockChips(),
      autoFocus: true,
      placeholder: 'Jawab pertanyaan Datuak dengan bahasamu sendiri...',
      submitLabel: 'Jawab',
      onSubmit: (answer) => {
        void this.handleCaritoAnswerSubmit(answer);
      },
      onEscape: () => {
        // No ESC-skip during active Carito Subuh reflective question
      },
      onFocusChange: (focused) => {
        if (focused) {
          this.input.keyboard?.disableGlobalCapture();
          this.resetAllSceneKeys();
        } else {
          this.input.keyboard?.enableGlobalCapture();
          this.resetAllSceneKeys();
        }
      },
    });
    this.syncModalRegistry();
  }

  private evaluateCaritoAnswerLocal(
    entry: CaritoSubuhEntry,
    playerAnswer: string
  ): CaritoEvalResponse {
    const answer = playerAnswer.trim();
    if (answer.length < 6) {
      return {
        verdict: 'RETRY',
        feedback:
          entry.retryHint ||
          'Jawabanmu masih terlalu singkat, Ijal. Coba renungkan lagi pesan Carito Subuh tadi dan jawab dengan bahasamu sendiri.',
        friendshipDelta: 0,
        expression: 'thinking',
        llmMode: 'offline_fallback',
      };
    }

    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

    const stopWords = new Set([
      'yang',
      'dan',
      'atau',
      'untuk',
      'dari',
      'dengan',
      'pada',
      'adalah',
      'itu',
      'ini',
      'kita',
      'akan',
      'bisa',
      'harus',
      'tidak',
      'juga',
      'dalam',
      'agar',
      'karena',
      'sebagai',
    ]);

    const expectedSource = `${entry.topic} ${(entry.expectedPoints ?? []).join(' ')}`;
    const themeWords = normalize(expectedSource).filter((w) => !stopWords.has(w));
    const answerTokens = normalize(answer);
    const answerWords = new Set(answerTokens);

    const wisdomKeywords = [
      'adat',
      'sopan',
      'santun',
      'hormat',
      'hargai',
      'alam',
      'guru',
      'belajar',
      'rendah',
      'hati',
      'musyawarah',
      'mufakat',
      'gotong',
      'royong',
      'bersama',
      'tanggung',
      'jawab',
      'jujur',
      'syarak',
      'agama',
      'surau',
      'keluarga',
      'suku',
      'sasuku',
      'ibu',
      'matrilineal',
      'kaum',
      'nagari',
      'rantau',
      'disiplin',
      'sabar',
      'tolong',
      'menolong',
      'budi',
      'pekerti',
      'malu',
    ];

    let themeHits = 0;
    for (const w of themeWords) {
      if (answerWords.has(w)) themeHits++;
    }

    let wisdomHits = 0;
    for (const w of wisdomKeywords) {
      if (answerWords.has(w)) wisdomHits++;
    }

    const wordCount = answerTokens.length;

    if (
      themeHits >= 2 ||
      (themeHits >= 1 && wordCount >= 6) ||
      (wisdomHits >= 2 && wordCount >= 7)
    ) {
      return {
        verdict: 'PASS',
        feedback:
          'Rancak bana, Ijal! Pemahamanmu tepat mengena pada inti petuah adat. Datuak bangga melihatmu benar-benar menyimak Carito Subuh.',
        friendshipDelta: 3.0,
        expression: 'proud',
        llmMode: 'offline_fallback',
      };
    }

    if (themeHits >= 1 || wisdomHits >= 1 || wordCount >= 5) {
      return {
        verdict: 'PARTIAL',
        feedback:
          'Arah pikiranmu sudah cukup baik, Ijal. Terus renungkan dan amalkan nilai adat itu dalam keseharianmu di nagari.',
        friendshipDelta: 1.0,
        expression: 'happy',
        llmMode: 'offline_fallback',
      };
    }

    return {
      verdict: 'RETRY',
      feedback:
        entry.retryHint ||
        'Hmm, sepertinya masih agak meleset dari hikmah cerita tadi, Ijal. Coba pikirkan lagi nilai kebaikan atau adat yang Datuak tekankan.',
      friendshipDelta: 0,
      expression: 'thinking',
      llmMode: 'offline_fallback',
    };
  }

  private async handleCaritoAnswerSubmit(playerAnswer: string): Promise<void> {
    const state = this.caritoState;
    if (!state || state.phase !== 'question' || this.dialogChatBusy) return;

    const sanitized = playerAnswer.trim().slice(0, 400);
    if (!sanitized) return;

    this.dialogChatBusy = true;
    chatOverlay.setBusy(true);
    this.dialogSpeakerText.setText('Datuak Rajo Mudo');
    this.updateSpeakerTagWidth();
    this.startThinkingIndicator('Datuak', 'Datuak menyimak jawabanmu');

    this.dialogLeftPortrait.setTint(0x999999).setAlpha(0.88);
    this.dialogRightPortrait.setTint(0xffffff).setAlpha(1);

    const requestSeq = this.dialogRequestSeq;
    const abortController = new AbortController();
    this.dialogChatAbort = abortController;
    const timeoutId = window.setTimeout(() => abortController.abort(), 15000);

    let result: CaritoEvalResponse;
    try {
      const response = await fetch('/api/carito-eval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          day: state.day,
          topic: state.entry.topic,
          question: state.entry.question,
          expectedPoints: state.entry.expectedPoints,
          expectedTheme: `${state.entry.topic}. ${(state.entry.expectedPoints ?? []).join('; ')}`,
          playerAnswer: sanitized,
          attempt: state.attempt,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as Partial<CaritoEvalResponse>;
      const rawVerdict = String(data.verdict ?? '').trim().toUpperCase();
      if (rawVerdict === 'PASS' || rawVerdict === 'PARTIAL' || rawVerdict === 'RETRY') {
        result = {
          verdict: rawVerdict,
          feedback: typeof data.feedback === 'string' && data.feedback.trim()
            ? data.feedback.trim()
            : this.evaluateCaritoAnswerLocal(state.entry, sanitized).feedback,
          friendshipDelta:
            typeof data.friendshipDelta === 'number' && Number.isFinite(data.friendshipDelta)
              ? data.friendshipDelta
              : rawVerdict === 'PASS'
                ? 3.0
                : rawVerdict === 'PARTIAL'
                  ? 1.0
                  : 0,
          expression: typeof data.expression === 'string' ? data.expression : undefined,
          llmMode: typeof data.llmMode === 'string' ? data.llmMode : 'llm',
        };
      } else {
        result = this.evaluateCaritoAnswerLocal(state.entry, sanitized);
      }
    } catch {
      if (!this.caritoState || this.dialogRequestSeq !== requestSeq) {
        window.clearTimeout(timeoutId);
        return;
      }
      result = this.evaluateCaritoAnswerLocal(state.entry, sanitized);
    } finally {
      window.clearTimeout(timeoutId);
      if (this.dialogChatAbort === abortController) {
        this.dialogChatAbort = null;
      }
    }

    if (!this.caritoState || this.dialogRequestSeq !== requestSeq) {
      return;
    }

    audioEngine.sfxInteract();

    if (result.verdict === 'PASS') {
      const updated = socialState.applyServerUpdate('datuak_rajo_mudo', {
        memoryWorthy: `Menjawab Carito Subuh Hari ${state.day} (${state.entry.title}) dengan baik.`,
      });
      this.refreshDialogSocialHeader(updated, result.llmMode);
      if (!questState.isCaritoDoneForDay(state.day)) questState.addReputation(3);

      const expr = resolveNpcExpression('datuak_rajo_mudo', result.expression ?? 'proud');
      this.enterCaritoResolvedPhase(result.feedback, expr, 'bounce');
      return;
    }

    if (result.verdict === 'PARTIAL') {
      const updated = socialState.applyServerUpdate('datuak_rajo_mudo', {
        memoryWorthy: `Datuak meluruskan pemahaman adat Rizal pada Carito Subuh hari ${state.day}.`,
      });
      this.refreshDialogSocialHeader(updated, result.llmMode);

      const expr = resolveNpcExpression('datuak_rajo_mudo', result.expression ?? 'happy');
      this.enterCaritoResolvedPhase(result.feedback, expr, 'bounce');
      return;
    }

    // RETRY verdict
    state.attempt += 1;
    if (state.attempt >= 2) {
      this.triggerCaritoSoftGate();
      return;
    }

    const retryText = result.feedback || state.entry.retryHint;
    this.applyPortrait(
      this.dialogRightPortrait,
      'datuak_rajo_mudo',
      resolveNpcExpression('datuak_rajo_mudo', 'thinking'),
      true,
      556,
      360,
      requestSeq
    );
    this.startTypewriter(retryText);

    this.dialogChatBusy = false;
    chatOverlay.setBusy(false);
    chatOverlay.updateChips(this.buildCaritoDockChips());
    chatOverlay.focusInput();
  }

  private triggerCaritoSoftGate(): void {
    const state = this.caritoState;
    if (!state) return;

    const conclusion =
      state.entry.softGateConclusion ||
      'Tidak apa-apa, Ijal. Pelan-pelan saja meresapi petuah adat Minang. Mari kita jalani hari ini dengan hati yang lapang.';
    this.enterCaritoResolvedPhase(
      conclusion,
      resolveNpcExpression('datuak_rajo_mudo', 'explaining'),
      'none'
    );
  }

  private enterCaritoResolvedPhase(
    feedbackText: string,
    expression: string,
    animType: PortraitAnimType
  ): void {
    const state = this.caritoState;
    if (!state) return;

    state.phase = 'resolved';
    this.dialogChatBusy = false;
    chatOverlay.close();
    this.input.keyboard?.enableGlobalCapture();

    this.dialogRequestSeq += 1;
    const seq = this.dialogRequestSeq;

    this.dialogSpeakerText.setText('Datuak Rajo Mudo');
    this.updateSpeakerTagWidth();
    this.refreshDialogSocialHeader();

    this.applyPortrait(
      this.dialogLeftPortrait,
      'rizal',
      animType === 'bounce' ? 'happy' : 'neutral',
      false,
      84,
      360,
      seq
    );
    this.applyPortrait(
      this.dialogRightPortrait,
      'datuak_rajo_mudo',
      expression,
      true,
      556,
      360,
      seq,
      animType
    );

    this.startTypewriter(feedbackText);
    this.dialogCancelBtn.setVisible(false);
    this.dialogConfirmBtn.setVisible(true);
    this.dialogConfirmLabel.setText('[E] Selesai');
    this.syncModalRegistry();
  }

  private finishCaritoSubuh(): void {
    const state = this.caritoState;
    if (!state) return;

    const { onComplete, day, entry } = state;
    this.caritoState = null;
    this.teardownDialogVisuals();
    this.syncModalRegistry();

    this.game.events.emit('surau:carito-done', {
      day,
      entryId: entry.id,
    });
    onComplete?.();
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
      const tex = this.textures.get(textureKey);
      const useLinearFilter =
        !showAdatPreview &&
        (selected.category === 'pahlawan' ||
          selected.id === 'pakaian_adat' ||
          selected.id === 'carano_sirih' ||
          selected.id === 'alat_musik' ||
          selected.id === 'tonggak_tuo');
      tex.setFilter(
        useLinearFilter ? Phaser.Textures.FilterMode.LINEAR : Phaser.Textures.FilterMode.NEAREST
      );
      this.encycPortrait.setTexture(textureKey);
      this.encycPortrait.setDisplaySize(72, 72);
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

    const aiStateMap: Record<string, string> = {
      COUNTING: 'Menghitung',
      PATROL: 'Mencari',
      INVESTIGATE: 'Memeriksa',
      CHASE: 'Mengejar',
      SEARCH_LAST_KNOWN: 'Menyisir',
      MOVE_TO_HIDE: 'Bersembunyi',
      HIDING: 'Sembunyi',
      FLEE: 'Menghindar',
    };
    const rawState = payload.aiState ?? '-';
    const friendlyState = payload.debugOn ? rawState : (aiStateMap[rawState] ?? rawState);
    const dbg = payload.debugOn ? ' | [F2] Debug:ON' : '';
    const hint = payload.hint ? ` | ${payload.hint}` : '';
    this.sipakSubText.setText(`Status: ${friendlyState}${dbg}${hint}`);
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
    audioEngine.syncNagariBgm(gameState.timeOfDay);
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

    // 4-Tab Jurnal button & content
    const mqDone = questState.completedMainQuestIds.length;
    this.checklistBtnLabel.setText(`Jurnal ${mqDone}/${MAIN_QUESTS.length}`);
    this.journalTabBtns.forEach((btn) => {
      const active = btn.id === this.journalTab;
      btn.rect.setFillStyle(active ? 0x7c1919 : 0x352016, 1);
      btn.rect.setStrokeStyle(1, active ? 0xffd84d : 0x87623d);
      btn.label.setColor(active ? '#ffe599' : '#cbb28c');
    });

    const lines: Array<{ text: string; color: string }> = [];
    if (this.journalTab === 'main') {
      const next = questState.getNextMainQuest();
      this.journalHeaderText.setText(`MAIN QUEST (${mqDone}/${MAIN_QUESTS.length})`);
      if (!next) {
        lines.push({ text: 'Semua misi utama selesai!', color: '#86efac' });
      } else {
        const unlockDay = questState.getUnlockDayForQuest(next);
        const canDo = questState.canWorkOnMainQuest(next, gameState.day);
        lines.push({ text: `${next.chapterTitle}`, color: '#ffd875' });
        lines.push({ text: `${next.order}. ${next.title}`, color: canDo ? '#ffffff' : '#cbb28c' });
        const objective = next.objective.replace(
          /\b(?:Mak Sati|Mak Darman|Tek Yanti|Niniak Nur|Uni Rahmi|Uni Fitri|Uda Hendra|Farel|Rehan|Bagas|Diki|Nisa|Aulia)\b/g,
          (name) => {
            const id = resolveCharacterIdFromSpeaker(name);
            return id && !hasKnownIdentity(id) ? 'warga nagari' : name;
          }
        );
        lines.push({ text: objective.slice(0, 68), color: '#e8d5b5' });
        lines.push({
          text: canDo
            ? 'Status: Aktif hari ini'
            : questState.lastMainQuestCompletedDay === gameState.day
              ? `Status: Lanjut Hari ${unlockDay} (maks 1/hari)`
              : `Status: Terbuka Hari ${unlockDay}`,
          color: canDo ? '#86efac' : '#f59e0b',
        });
      }
      lines.push({
        text: `Alek Nagari: ${questState.alekProgress}% (Hari 30) • Rep: ${questState.reputation}`,
        color: '#93c5fd',
      });
    } else if (this.journalTab === 'side') {
      const avail = questState.getAvailableSideQuests(
        gameState.day,
        (npcId) => socialState.getState(npcId).friendship
      );
      this.journalHeaderText.setText(`SIDE QUEST (${avail.length} tersedia)`);
      if (avail.length === 0) {
        lines.push({ text: 'Naikkan kedekatan warga untuk membuka tugas baru.', color: '#cbb28c' });
      } else {
        avail.slice(0, 5).forEach((sq) => {
          const status = questState.getSideQuestStatus(sq.id);
          lines.push({ text: `${status === 'READY' ? 'Lapor' : status === 'ACTIVE' ? 'Aktif' : 'Tawaran'}: ${sq.title}`, color: '#e8d5b5' });
        });
      }
    } else if (this.journalTab === 'agenda') {
      this.journalHeaderText.setText(`AGENDA HARI ${gameState.day}`);
      lines.push({
        text: `Carito Subuh: ${questState.isCaritoDoneForDay(gameState.day) ? 'Selesai' : 'Rutinitas Pagi'}`,
        color: '#ffd875',
      });
      lines.push({
        text: FREE_DAYS.has(gameState.day)
          && !questState.getActiveMainQuest(gameState.day)
          ? 'Hari Bebas: Eksplorasi dan relasi warga.'
          : 'Hari Misi: Cek tab Main Quest.',
        color: '#86efac',
      });
      const appts = questState.appointments.filter((a) => !a.done).slice(0, 3);
      if (appts.length === 0) {
        lines.push({ text: 'Janji temu: Belum ada jadwal.', color: '#b89f82' });
      } else {
        appts.forEach((a) => lines.push({ text: `• Hr ${a.day} ${a.timeOfDay}: ${a.label}`, color: '#e8d5b5' }));
      }
      lines.push({ text: `Aktivitas terakhir: ${(questState.lastActivityEvent ?? '-').slice(0, 46)}`, color: '#cbd5e1' });
    } else {
      this.journalHeaderText.setText(`BUKU ADAT (${gameState.unlockedCultureIds.length}/${CULTURE_ENTRIES.length})`);
      const unlocked = new Set(gameState.unlockedCultureIds);
      CULTURE_ENTRIES.slice(0, 5).forEach((e) => {
        lines.push({ text: `${unlocked.has(e.id) ? '[✓]' : '[ ]'} ${e.title}`, color: unlocked.has(e.id) ? '#86efac' : '#b89f82' });
      });
    }

    for (let i = 0; i < this.checklistRows.length; i++) {
      const row = this.checklistRows[i];
      const entry = lines[i];
      if (!row) continue;
      if (entry) {
        row.setText(entry.text);
        row.setColor(entry.color);
        row.setVisible(true);
      } else {
        row.setVisible(false);
      }
    }

    const doneSet = new Set(gameState.completedActivities);
    this.checklistCultureText.setText(
      `Minigame: ${doneSet.size}/${CHECKLIST_ITEMS.length} • Buku: ${gameState.unlockedCultureIds.length}/${CULTURE_ENTRIES.length} • Side: ${SIDE_QUESTS.filter((s) => questState.getSideQuestStatus(s.id) === 'COMPLETED').length}/${SIDE_QUESTS.length}`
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
