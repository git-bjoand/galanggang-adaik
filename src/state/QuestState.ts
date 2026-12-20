import { MAIN_QUESTS, getMainQuestById, type MainQuestDef } from '../data/mainQuests';
import { SIDE_QUESTS, type SideQuestDef } from '../data/sideQuests';
import type { ActivityId } from './GameState';
import { isFamilyNpc } from './SocialState';

export const QUEST_STORAGE_KEY = 'nagari_pixel_quests_v1';

export type SideQuestStatus = 'AVAILABLE' | 'ACTIVE' | 'READY' | 'COMPLETED';

export interface AppointmentEntry {
  id: string;
  npcId: string;
  label: string;
  day: number;
  timeOfDay: string;
  location: string;
  done: boolean;
}

export interface QuestSaveData {
  completedMainQuestIds: string[];
  lastMainQuestCompletedDay: number;
  metNpcs: string[];
  sideQuestStatus: Record<string, SideQuestStatus>;
  reputation: number;
  alekProgress: number;
  caritoDoneDays: number[];
  lastActivityEvent: string | null;
  appointments: AppointmentEntry[];
  mainTalks: Record<string, string[]>;
}

function createDefaults(): QuestSaveData {
  return {
    completedMainQuestIds: [],
    lastMainQuestCompletedDay: 0,
    metNpcs: [],
    sideQuestStatus: {},
    reputation: 0,
    alekProgress: 0,
    caritoDoneDays: [],
    lastActivityEvent: null,
    appointments: [],
    mainTalks: {},
  };
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export class QuestStateManager {
  private storage: Storage | null;
  private data: QuestSaveData;
  private listeners = new Set<() => void>();

  constructor(storage?: Storage | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.data = this.load();
  }

  private load(): QuestSaveData {
    const base = createDefaults();
    if (!this.storage) return base;
    try {
      const raw = this.storage.getItem(QUEST_STORAGE_KEY);
      if (!raw) return base;
      const p = JSON.parse(raw) as Partial<QuestSaveData>;
      return {
        completedMainQuestIds: Array.isArray(p.completedMainQuestIds)
          ? [...new Set(p.completedMainQuestIds.filter((x): x is string => typeof x === 'string'))]
          : [],
        lastMainQuestCompletedDay:
          typeof p.lastMainQuestCompletedDay === 'number' && p.lastMainQuestCompletedDay >= 0
            ? Math.floor(p.lastMainQuestCompletedDay)
            : 0,
        metNpcs: Array.isArray(p.metNpcs)
          ? [...new Set(p.metNpcs.filter((x): x is string => typeof x === 'string'))]
          : [],
        sideQuestStatus: p.sideQuestStatus && typeof p.sideQuestStatus === 'object' ? { ...p.sideQuestStatus } : {},
        reputation: typeof p.reputation === 'number' && Number.isFinite(p.reputation) ? Math.max(0, Math.round(p.reputation)) : 0,
        alekProgress: typeof p.alekProgress === 'number' && Number.isFinite(p.alekProgress) ? Math.max(0, Math.min(100, Math.round(p.alekProgress))) : 0,
        caritoDoneDays: Array.isArray(p.caritoDoneDays)
          ? [...new Set(p.caritoDoneDays.filter((x): x is number => typeof x === 'number'))]
          : [],
        lastActivityEvent: typeof p.lastActivityEvent === 'string' ? p.lastActivityEvent : null,
        appointments: Array.isArray(p.appointments) ? p.appointments : [],
        mainTalks: p.mainTalks && typeof p.mainTalks === 'object' ? p.mainTalks : {},
      };
    } catch {
      return base;
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(QUEST_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors
    }
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  get completedMainQuestIds(): readonly string[] {
    return this.data.completedMainQuestIds;
  }

  get lastMainQuestCompletedDay(): number {
    return this.data.lastMainQuestCompletedDay;
  }

  get reputation(): number {
    return this.data.reputation;
  }

  get alekProgress(): number {
    return this.data.alekProgress;
  }

  get lastActivityEvent(): string | null {
    return this.data.lastActivityEvent;
  }

  get appointments(): readonly AppointmentEntry[] {
    return this.data.appointments;
  }

  isCaritoDoneForDay(day: number): boolean {
    return this.data.caritoDoneDays.includes(day);
  }

  /** Carito Subuh is a daily routine, separate from the Main Quest quota. */
  markCaritoSubuhDone(day: number): void {
    if (!this.data.caritoDoneDays.includes(day)) {
      this.data.caritoDoneDays.push(day);
      this.save();
      this.emit();
    }
  }

  recordActivityEvent(summary: string): void {
    this.data.lastActivityEvent = summary;
    this.save();
    this.emit();
  }

  addAppointment(entry: AppointmentEntry): void {
    if (this.data.appointments.some((a) => a.id === entry.id)) return;
    this.data.appointments.push(entry);
    this.save();
    this.emit();
  }

  recordNpcMet(npcId: string): void {
    if (!this.data.metNpcs.includes(npcId)) {
      this.data.metNpcs.push(npcId);
      this.save();
      this.emit();
    }
  }

  hasMetNpc(npcId: string): boolean {
    return this.data.metNpcs.includes(npcId);
  }

  addReputation(amount: number): void {
    if (amount <= 0) return;
    this.data.reputation += Math.round(amount);
    this.save();
    this.emit();
  }

  addAlekProgress(amount: number): void {
    if (amount <= 0) return;
    this.data.alekProgress = Math.min(100, this.data.alekProgress + Math.round(amount));
    this.save();
    this.emit();
  }

  /** Returns the next sequential Main Quest (whether unlocked today or waiting for next day). */
  getNextMainQuest(): MainQuestDef | null {
    for (const q of MAIN_QUESTS) {
      if (!this.data.completedMainQuestIds.includes(q.id)) {
        return q;
      }
    }
    return null;
  }

  /**
   * Anti-speedrun check:
   * 1. Prerequisite must be completed
   * 2. Max 1 main quest completed per in-game day
   * 3. day >= max(quest.minDay, lastMainQuestCompletedDay + 1)
   * 4. Alek Nagari (mq_19_hari_alek_nagari) never unlocks before Day 30
   */
  getUnlockDayForQuest(quest: MainQuestDef): number {
    const earliestFromPrev =
      this.data.lastMainQuestCompletedDay > 0 ? this.data.lastMainQuestCompletedDay + 1 : 1;
    const base = Math.max(quest.minDay, earliestFromPrev);
    if (quest.id === 'mq_19_hari_alek_nagari') {
      return Math.max(30, base);
    }
    return base;
  }

  canWorkOnMainQuest(quest: MainQuestDef, day: number): boolean {
    if (this.data.completedMainQuestIds.includes(quest.id)) return false;
    if (quest.prerequisiteId && !this.data.completedMainQuestIds.includes(quest.prerequisiteId)) {
      return false;
    }
    if (this.data.lastMainQuestCompletedDay === day) return false;
    return day >= this.getUnlockDayForQuest(quest);
  }

  getActiveMainQuest(day: number): MainQuestDef | null {
    const next = this.getNextMainQuest();
    if (!next) return null;
    return this.canWorkOnMainQuest(next, day) ? next : null;
  }

  /**
   * Attempts to complete a Main Quest strictly from real gameplay state.
   * Returns the completed quest or null if anti-speedrun / prerequisite blocked it.
   */
  tryCompleteMainQuest(questId: string, day: number): MainQuestDef | null {
    const quest = getMainQuestById(questId);
    if (!quest) return null;
    if (!this.canWorkOnMainQuest(quest, day)) return null;

    this.data.completedMainQuestIds.push(quest.id);
    this.data.lastMainQuestCompletedDay = day;
    if (quest.rewardReputation) {
      this.data.reputation += quest.rewardReputation;
    }
    if (quest.chapter >= 3) {
      this.data.alekProgress = Math.min(100, this.data.alekProgress + 12);
    }
    this.data.lastActivityEvent = `Menyelesaikan misi "${quest.title}" di hari ke-${day}.`;
    this.save();
    this.emit();
    return quest;
  }

  evaluateMainQuestTriggers(context: {
    day: number;
    paddyPlantedOrWatered?: boolean;
    paddySold?: boolean;
    completedActivityId?: ActivityId;
    cultureCount?: number;
    talkedNpcId?: string;
    storyEvent?: 'alek' | 'epilog';
  }): MainQuestDef | null {
    const active = this.getActiveMainQuest(context.day);
    if (!active) return null;

    let met = false;
    switch (active.triggerType) {
      case 'talk_npc':
      case 'meet_group':
        if (!context.talkedNpcId || !active.targetNpcIds?.some((id) => id === context.talkedNpcId)) break;
        const talks = this.data.mainTalks[active.id] ?? [];
        if (!talks.includes(context.talkedNpcId)) {
          this.data.mainTalks[active.id] = [...talks, context.talkedNpcId];
          this.save();
        }
        met = active.targetNpcIds.every((id) => this.data.mainTalks[active.id].includes(id));
        break;
      case 'paddy_plant':
        met = Boolean(context.paddyPlantedOrWatered);
        break;
      case 'paddy_sell':
        met = Boolean(context.paddySold || context.completedActivityId === 'nanam_padi');
        break;
      case 'activity_done':
        met = Boolean(active.targetActivityId && context.completedActivityId === active.targetActivityId);
        break;
      case 'culture_count':
        met = (context.cultureCount ?? 0) >= (active.targetCultureCount ?? 3);
        break;
      case 'alek_ready':
        met = context.day >= 30 && context.storyEvent === 'alek';
        break;
      case 'epilog':
        met = context.day >= 31 && context.storyEvent === 'epilog';
        break;
    }

    return met ? this.tryCompleteMainQuest(active.id, context.day) : null;
  }

  getSideQuestStatus(id: string): SideQuestStatus {
    return this.data.sideQuestStatus[id] ?? 'AVAILABLE';
  }

  getAvailableSideQuests(
    day: number,
    getFriendship: (npcId: string) => number
  ): SideQuestDef[] {
    return SIDE_QUESTS.filter((sq) => {
      const status = this.getSideQuestStatus(sq.id);
      if (status === 'COMPLETED') return false;
      if (status === 'ACTIVE' || status === 'READY') return true;
      if (day < sq.minDay) return false;
      if (!isFamilyNpc(sq.npcId) && (!this.hasMetNpc(sq.npcId) || getFriendship(sq.npcId) < sq.minFriendship)) return false;
      if (sq.requiredMainQuestId && !this.data.completedMainQuestIds.includes(sq.requiredMainQuestId)) {
        return false;
      }
      return true;
    });
  }

  acceptSideQuest(id: string, day: number, getFriendship: (npcId: string) => number): boolean {
    if (this.getSideQuestStatus(id) !== 'AVAILABLE' || !this.getAvailableSideQuests(day, getFriendship).some((q) => q.id === id)) return false;
    this.data.sideQuestStatus[id] = 'ACTIVE';
    this.save();
    this.emit();
    return true;
  }

  completeSideQuest(id: string): SideQuestDef | null {
    const sq = SIDE_QUESTS.find((item) => item.id === id);
    if (!sq) return null;
    if (this.getSideQuestStatus(id) !== 'READY') return null;
    this.data.sideQuestStatus[id] = 'COMPLETED';
    if (sq.rewardReputation) this.data.reputation += sq.rewardReputation;
    if (sq.rewardAlekProgress) {
      this.data.alekProgress = Math.min(100, this.data.alekProgress + sq.rewardAlekProgress);
    }
    this.data.lastActivityEvent = `Menyelesaikan tugas tambahan "${sq.title}".`;
    this.save();
    this.emit();
    return sq;
  }

  markSideQuestReady(id: string): boolean {
    if (this.getSideQuestStatus(id) !== 'ACTIVE') return false;
    this.data.sideQuestStatus[id] = 'READY';
    this.save();
    this.emit();
    return true;
  }

  evaluateSideQuestTriggers(context: {
    day: number;
    getFriendship: (npcId: string) => number;
    talkedNpcId?: string;
    completedActivityId?: ActivityId;
    paddySold?: boolean;
    cultureUnlocked?: boolean;
  }): SideQuestDef[] {
    const eligible = this.getAvailableSideQuests(context.day, context.getFriendship);
    const completed: SideQuestDef[] = [];
    for (const sq of eligible) {
      if (this.getSideQuestStatus(sq.id) !== 'ACTIVE') continue;
      let met = false;
      switch (sq.completionAction) {
        case 'talk_npc':
          met = Boolean(context.talkedNpcId && context.talkedNpcId === sq.npcId);
          break;
        case 'activity_done':
          met = Boolean(
            sq.targetActivityId && context.completedActivityId === sq.targetActivityId
          );
          break;
        case 'paddy_sell':
          met = Boolean(context.paddySold);
          break;
        case 'culture_unlock':
          met = Boolean(context.cultureUnlocked);
          break;
      }
      if (met) {
        if (this.markSideQuestReady(sq.id)) completed.push(sq);
      }
    }
    return completed;
  }

  public resetAll(): void {
    this.data = createDefaults();
    this.save();
    this.emit();
  }

  /** Computes ending branch based on relationship, nagari contribution, and cultural knowledge. */
  getEndingSummary(cultureCount: number, totalFriendship: number): string {
    if (this.data.reputation >= 80 && cultureCount >= 7 && totalFriendship >= 300) {
      return 'Menetap sebagai Anak Nagari Teladan — Rizal tumbuh menjadi pemuda beradat yang dihormati kaum.';
    }
    if (this.data.reputation >= 45 || cultureCount >= 4) {
      return 'Pulang Membawa Amanah — Rizal kembali ke kota dengan membawa jati diri dan nilai Ranah Minang.';
    }
    return 'Perjalanan Baru Dimulai — Rizal masih belajar memahami makna nagari dan ikatan kekerabatan.';
  }
}

export const questState = new QuestStateManager();
