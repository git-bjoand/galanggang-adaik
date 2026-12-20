import { getNpcProfile } from '../data/npcProfiles';

export const SOCIAL_STORAGE_KEY = 'nagari_pixel_social_v1';
export const MAX_MEMORIES_PER_NPC = 8;
export const MAX_WITNESSED_EVENTS = 12;
export const FRIENDSHIP_MIN = -50;
export const FRIENDSHIP_MAX = 100;
export const AFFECTION_MIN = 0;
export const AFFECTION_MAX = 100;
export const GREET_SOFT_CAP = 30;

export function isFamilyNpc(npcId: string): boolean {
  return npcId === 'anduang_ros' || npcId === 'datuak_rajo_mudo';
}

export function hasKnownIdentity(npcId: string): boolean {
  return isFamilyNpc(npcId) || socialState.getState(npcId).hasMet;
}

export interface LocalGreetResult {
  friendship: number;
  scoreDelta: number;
  popupText: string;
  isElder: boolean;
  state: NpcSocialState;
}

export interface NpcSocialState {
  hasMet: boolean;
  friendship: number;
  affection: number;
  dailyGain: number;
  greetedToday: boolean;
  sukuRevealed: boolean;
  memories: string[];
  witnessedEvents: string[];
  recentTurns?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export type AttitudeTierId =
  | 'hostile'
  | 'cold'
  | 'stranger'
  | 'acquaintance'
  | 'close_friend'
  | 'best_friend';

export interface AttitudeTier {
  id: AttitudeTierId;
  label: string;
  color: string;
}

export interface ServerSocialUpdate {
  friendship?: number;
  affection?: number;
  scoreDelta?: number;
  affectionDelta?: number;
  dailyGain?: number;
  sukuRevealed?: boolean;
  memoryWorthy?: string | null;
  twistEvent?: boolean | string | { triggered?: boolean; type?: string; message?: string } | null;
  greetedToday?: boolean;
  hasMet?: boolean;
}

export interface FriendshipBehaviorTier {
  min: number;
  max: number;
  label: string;
  guidance: string;
}

export function getFriendshipBehaviorTier(friendship: number): FriendshipBehaviorTier {
  if (friendship <= -26) {
    return {
      min: FRIENDSHIP_MIN,
      max: -26,
      label: 'Sinis / Benci',
      guidance: 'Jawaban sangat singkat, ketus, menyindir, dan enggan berbasa-basi.',
    };
  }
  if (friendship < 0) {
    return {
      min: -25,
      max: -0.1,
      label: 'Dingin / Kesal',
      guidance: 'Jutek, singkat, formal dingin, malas memperpanjang obrolan.',
    };
  }
  if (friendship >= 80) {
    return {
      min: 80,
      max: 100,
      label: 'Sangat Dekat',
      guidance: 'Sangat dekat, lebih terbuka, hangat, dan penuh perhatian kepada Rizal.',
    };
  }
  if (friendship >= 50) {
    return {
      min: 50,
      max: 79,
      label: 'Dekat',
      guidance: 'Cerita pribadi, keluarga, dan sesekali mengajak bertemu.',
    };
  }
  if (friendship >= 25) {
    return {
      min: 25,
      max: 49,
      label: 'Mulai Akrab',
      guidance: 'Mulai akrab, membahas aktivitas sehari-hari dan kabar nagari.',
    };
  }
  return {
    min: 0,
    max: 24,
    label: 'Baru Kenal',
    guidance: 'Baru kenal, percakapan sederhana, sopan, belum terlalu terbuka.',
  };
}

export type SocialChangeListener = (npcId: string | '*', state: NpcSocialState | null) => void;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function createDefaultState(): NpcSocialState {
  return {
    hasMet: false,
    friendship: 0,
    affection: 0,
    dailyGain: 0,
    greetedToday: false,
    sukuRevealed: false,
    memories: [],
    witnessedEvents: [],
    recentTurns: [],
  };
}

function cloneState(state: NpcSocialState): NpcSocialState {
  return {
    ...state,
    memories: [...state.memories],
    witnessedEvents: [...state.witnessedEvents],
    recentTurns: state.recentTurns?.map((turn) => ({ ...turn })) ?? [],
  };
}

function isTwistTriggered(twistEvent: ServerSocialUpdate['twistEvent']): boolean {
  if (!twistEvent) return false;
  if (typeof twistEvent === 'boolean') return twistEvent;
  if (typeof twistEvent === 'string') return twistEvent.trim().length > 0;
  if (typeof twistEvent === 'object') {
    return twistEvent.triggered !== false;
  }
  return false;
}

function sanitizeState(raw: unknown): NpcSocialState {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<NpcSocialState>;

  return {
    hasMet: Boolean(obj.hasMet),
    friendship:
      typeof obj.friendship === 'number' && Number.isFinite(obj.friendship)
        ? roundOneDecimal(clamp(obj.friendship, FRIENDSHIP_MIN, FRIENDSHIP_MAX))
        : 0,
    affection:
      typeof obj.affection === 'number' && Number.isFinite(obj.affection)
        ? roundOneDecimal(clamp(obj.affection, AFFECTION_MIN, AFFECTION_MAX))
        : 0,
    dailyGain:
      typeof obj.dailyGain === 'number' && Number.isFinite(obj.dailyGain)
        ? roundOneDecimal(Math.max(0, obj.dailyGain))
        : 0,
    greetedToday: Boolean(obj.greetedToday),
    sukuRevealed: Boolean(obj.sukuRevealed),
    recentTurns: Array.isArray(obj.recentTurns) ? obj.recentTurns.filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string').slice(-8).map((turn) => ({ role: turn.role, content: turn.content.slice(0, 300) })) : [],
    memories: Array.isArray(obj.memories)
      ? obj.memories
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(-MAX_MEMORIES_PER_NPC)
      : [],
    witnessedEvents: Array.isArray(obj.witnessedEvents)
      ? obj.witnessedEvents
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(-MAX_WITNESSED_EVENTS)
      : [],
  };
}

class SocialStateManager {
  private states = new Map<string, NpcSocialState>();
  private listeners = new Set<SocialChangeListener>();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(SOCIAL_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return;
      for (const [npcId, entry] of Object.entries(parsed)) {
        this.states.set(npcId, sanitizeState(entry));
      }
    } catch {
      // Ignore corrupted localStorage payloads and start cleanly.
    }
  }

  private saveToStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const payload: Record<string, NpcSocialState> = {};
      for (const [npcId, state] of this.states.entries()) {
        payload[npcId] = state;
      }
      window.localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy-mode storage errors.
    }
  }

  private ensureEntry(npcId: string): NpcSocialState {
    let entry = this.states.get(npcId);
    if (!entry) {
      entry = createDefaultState();
      this.states.set(npcId, entry);
    }
    return entry;
  }

  private emit(npcId: string | '*', state: NpcSocialState | null): void {
    for (const listener of this.listeners) {
      try {
        listener(npcId, state ? cloneState(state) : null);
      } catch {
        // Keep other listeners unaffected if one throws.
      }
    }
  }

  public getState(npcId: string): NpcSocialState {
    const existing = this.states.get(npcId);
    const state = existing ? cloneState(existing) : createDefaultState();
    if (isFamilyNpc(npcId)) {
      state.friendship = state.affection = state.dailyGain = 0;
      state.sukuRevealed = true;
    }
    return state;
  }

  public getAllStates(): Record<string, NpcSocialState> {
    const out: Record<string, NpcSocialState> = {};
    for (const npcId of this.states.keys()) {
      out[npcId] = this.getState(npcId);
    }
    return out;
  }

  public markMet(npcId: string): NpcSocialState {
    const entry = this.ensureEntry(npcId);
    if (!entry.hasMet) {
      entry.hasMet = true;
      this.saveToStorage();
      this.emit(npcId, entry);
    }
    return cloneState(entry);
  }

  rememberConversation(npcId: string, player: string, reply: string): void {
    const entry = this.ensureEntry(npcId);
    entry.recentTurns = [...(entry.recentTurns ?? []), { role: 'user' as const, content: player.slice(0, 300) }, { role: 'assistant' as const, content: reply.slice(0, 300) }].slice(-8);
    this.saveToStorage();
  }

  revealSuku(npcId: string): void {
    if (!hasKnownIdentity(npcId) || getNpcProfile(npcId)?.sukuHidden) return;
    const entry = this.ensureEntry(npcId);
    entry.sukuRevealed = true;
    this.saveToStorage();
    this.emit(npcId, entry);
  }

  public markGreeted(npcId: string): NpcSocialState {
    const entry = this.ensureEntry(npcId);
    if (!hasKnownIdentity(npcId)) return cloneState(entry);
    entry.greetedToday = true;
    this.saveToStorage();
    this.emit(npcId, entry);
    return cloneState(entry);
  }

  public applyGreetLocal(npcId: string, action: 'REPLIED' | 'IGNORED'): LocalGreetResult {
    const entry = this.ensureEntry(npcId);
    const profile = getNpcProfile(npcId);
    const isElder = Boolean(profile?.isElder);

    let scoreDelta = 0.0;
    let popupText = '';

    if (action === 'REPLIED') {
      if (entry.friendship <= GREET_SOFT_CAP) {
        scoreDelta = 1.0;
        popupText = '+1.0';
      } else {
        scoreDelta = 0.0;
        popupText = 'Sapaan (+0)';
      }
    } else if (isElder) {
      scoreDelta = -5.0;
      popupText = '-5.0 SUMBANG';
    } else {
      scoreDelta = -2.0;
      popupText = '-2.0';
    }

    if (!hasKnownIdentity(npcId) || isFamilyNpc(npcId) || entry.greetedToday) {
      return { friendship: this.getState(npcId).friendship, scoreDelta: 0, popupText: '', isElder, state: this.getState(npcId) };
    }
    entry.greetedToday = true;
    entry.friendship = roundOneDecimal(
      clamp(entry.friendship + scoreDelta, FRIENDSHIP_MIN, FRIENDSHIP_MAX)
    );
    this.saveToStorage();
    this.emit(npcId, entry);

    return {
      friendship: entry.friendship,
      scoreDelta,
      popupText,
      isElder,
      state: cloneState(entry),
    };
  }

  public applyActivityBonus(
    npcId: string,
    delta: number,
    memoryText?: string,
    bypassDailyCap = false
  ): NpcSocialState {
    const entry = this.ensureEntry(npcId);
    if (!Number.isFinite(delta)) return this.getState(npcId);
    const appliedDelta = !hasKnownIdentity(npcId) || isFamilyNpc(npcId)
      ? 0 : bypassDailyCap ? delta : Math.min(delta, Math.max(0, 6 - entry.dailyGain));
    entry.friendship = roundOneDecimal(
      clamp(entry.friendship + appliedDelta, FRIENDSHIP_MIN, FRIENDSHIP_MAX)
    );
    if (!bypassDailyCap && appliedDelta > 0) {
      entry.dailyGain = roundOneDecimal(entry.dailyGain + appliedDelta);
    }

    if (typeof memoryText === 'string') {
      const mem = memoryText.trim();
      if (mem.length > 0 && !entry.memories.includes(mem)) {
        entry.memories.push(mem);
        if (entry.memories.length > MAX_MEMORIES_PER_NPC) {
          entry.memories = entry.memories.slice(-MAX_MEMORIES_PER_NPC);
        }
      }
    }

    this.saveToStorage();
    this.emit(npcId, entry);
    return cloneState(entry);
  }

  public addWitnessedEvent(npcId: string, eventText: string): NpcSocialState {
    const cleaned = eventText.trim();
    const entry = this.ensureEntry(npcId);
    if (!cleaned) return cloneState(entry);

    if (!entry.witnessedEvents.includes(cleaned)) {
      entry.witnessedEvents.push(cleaned);
      if (entry.witnessedEvents.length > MAX_WITNESSED_EVENTS) {
        entry.witnessedEvents = entry.witnessedEvents.slice(-MAX_WITNESSED_EVENTS);
      }
      this.saveToStorage();
      this.emit(npcId, entry);
    }
    return cloneState(entry);
  }

  public applyServerUpdate(npcId: string, res: ServerSocialUpdate): NpcSocialState {
    const entry = this.ensureEntry(npcId);
    const profile = getNpcProfile(npcId);

    // Only explicit introductions can reveal identity.

    if (typeof res.friendship === 'number' && Number.isFinite(res.friendship)) {
      entry.friendship = roundOneDecimal(clamp(res.friendship, FRIENDSHIP_MIN, FRIENDSHIP_MAX));
    } else if (typeof res.scoreDelta === 'number' && Number.isFinite(res.scoreDelta)) {
      entry.friendship = roundOneDecimal(
        clamp(entry.friendship + res.scoreDelta, FRIENDSHIP_MIN, FRIENDSHIP_MAX)
      );
    }

    if (typeof res.dailyGain === 'number' && Number.isFinite(res.dailyGain)) {
      entry.dailyGain = roundOneDecimal(Math.max(0, res.dailyGain));
    } else if (typeof res.scoreDelta === 'number' && res.scoreDelta > 0) {
      entry.dailyGain = roundOneDecimal(entry.dailyGain + res.scoreDelta);
    }

    if (typeof res.greetedToday === 'boolean') {
      entry.greetedToday = res.greetedToday;
    }

    const twistHit = isTwistTriggered(res.twistEvent);
    if (res.sukuRevealed === true || twistHit) {
      entry.sukuRevealed = true;
    }

    if (entry.sukuRevealed && profile?.sukuHidden) {
      entry.affection = 0;
    } else if (typeof res.affection === 'number' && Number.isFinite(res.affection)) {
      entry.affection = roundOneDecimal(clamp(res.affection, AFFECTION_MIN, AFFECTION_MAX));
    } else if (typeof res.affectionDelta === 'number' && Number.isFinite(res.affectionDelta)) {
      entry.affection = roundOneDecimal(
        clamp(entry.affection + res.affectionDelta, AFFECTION_MIN, AFFECTION_MAX)
      );
    }

    if (typeof res.memoryWorthy === 'string') {
      const mem = res.memoryWorthy.trim();
      if (mem.length > 0 && !entry.memories.includes(mem)) {
        entry.memories.push(mem);
        if (entry.memories.length > MAX_MEMORIES_PER_NPC) {
          entry.memories = entry.memories.slice(-MAX_MEMORIES_PER_NPC);
        }
      }
    }

    if (isFamilyNpc(npcId) || !entry.hasMet) {
      entry.friendship = entry.affection = entry.dailyGain = 0;
    }

    this.saveToStorage();
    this.emit(npcId, entry);
    return cloneState(entry);
  }

  public resetDailyCaps(): void {
    let changed = false;
    for (const entry of this.states.values()) {
      if (entry.dailyGain !== 0 || entry.greetedToday) {
        entry.dailyGain = 0;
        entry.greetedToday = false;
        changed = true;
      }
    }
    if (changed) {
      this.saveToStorage();
      this.emit('*', null);
    }
  }

  public resetAll(): void {
    this.states.clear();
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(SOCIAL_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
    this.emit('*', null);
  }

  public getAttitudeTier(friendship: number): AttitudeTier {
    if (friendship <= -26) {
      return { id: 'hostile', label: 'Sinis / Benci', color: '#ef4444' };
    }
    if (friendship < 0) {
      return { id: 'cold', label: 'Dingin / Kesal', color: '#f97316' };
    }
    if (friendship <= 10) {
      return { id: 'stranger', label: 'Asing', color: '#94a3b8' };
    }
    if (friendship <= 40) {
      return { id: 'acquaintance', label: 'Kenalan', color: '#38bdf8' };
    }
    if (friendship <= 75) {
      return { id: 'close_friend', label: 'Teman Dekat', color: '#4ade80' };
    }
    return { id: 'best_friend', label: 'Sangat Dekat', color: '#facc15' };
  }

  public onChange(listener: SocialChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const socialState = new SocialStateManager();
