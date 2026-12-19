export type TimeOfDay = 'PAGI' | 'SIANG' | 'SORE' | 'MALAM';

export type PaddyState =
  | 'IDLE'
  | 'PLOWED'
  | 'PLANTED'
  | 'WATERED'
  | 'GROWING'
  | 'READY_TO_HARVEST';

export type ActivityId =
  | 'sipak_tekong'
  | 'tari_gelombang'
  | 'nanam_padi'
  | 'pacu_kabau'
  | 'landik'
  | 'silek';

export type LocationName = 'Nagari Minang' | 'Rumah Gadang' | 'Surau';

export interface HighScores {
  sipakTekong: number;
  tariGelombang: number;
  pacuKabauBestTime: number | null;
  landikWins: number;
}

export interface InventoryData {
  gabah: number;
  makananLapau: number;
}

export interface GameSaveData {
  day: number;
  timeOfDay: TimeOfDay;
  money: number;
  stamina: number;
  paddyState: PaddyState;
  paddyGrowthDay: number;
  unlockedCultureIds: string[];
  highScores: HighScores;
  inventory: InventoryData;
  completedActivities: ActivityId[];
  wearingAdatPreview: boolean;
}

export const STORAGE_KEY = 'nagari_pixel_save_v1';

const TIME_ORDER: readonly TimeOfDay[] = ['PAGI', 'SIANG', 'SORE', 'MALAM'];

function createDefaultSaveData(): GameSaveData {
  return {
    day: 1,
    timeOfDay: 'PAGI',
    money: 12450,
    stamina: 100,
    paddyState: 'IDLE',
    paddyGrowthDay: 0,
    unlockedCultureIds: [],
    highScores: {
      sipakTekong: 0,
      tariGelombang: 0,
      pacuKabauBestTime: null,
      landikWins: 0,
    },
    inventory: {
      gabah: 0,
      makananLapau: 1,
    },
    completedActivities: [],
    wearingAdatPreview: false,
  };
}

function getDefaultStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

export type StateChangeListener = (state: GameStateManager) => void;

export class GameStateManager {
  private storage: Storage | null;
  private data: GameSaveData;
  private _location: LocationName = 'Nagari Minang';
  private _hotbarSlot = 0;
  private listeners: Set<StateChangeListener> = new Set();

  constructor(storage?: Storage | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.data = this.load();
  }

  private load(): GameSaveData {
    const defaults = createDefaultSaveData();
    if (!this.storage) {
      return defaults;
    }
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<GameSaveData>;
      return {
        day: typeof parsed.day === 'number' && parsed.day >= 1 ? Math.floor(parsed.day) : defaults.day,
        timeOfDay: TIME_ORDER.includes(parsed.timeOfDay as TimeOfDay)
          ? (parsed.timeOfDay as TimeOfDay)
          : defaults.timeOfDay,
        money: typeof parsed.money === 'number' && parsed.money >= 0 ? Math.floor(parsed.money) : defaults.money,
        stamina:
          typeof parsed.stamina === 'number'
            ? Math.max(0, Math.min(100, parsed.stamina))
            : defaults.stamina,
        paddyState: parsed.paddyState ?? defaults.paddyState,
        paddyGrowthDay:
          typeof parsed.paddyGrowthDay === 'number' && parsed.paddyGrowthDay >= 0
            ? Math.floor(parsed.paddyGrowthDay)
            : defaults.paddyGrowthDay,
        unlockedCultureIds: Array.isArray(parsed.unlockedCultureIds)
          ? [...new Set(parsed.unlockedCultureIds.filter((x): x is string => typeof x === 'string'))]
          : defaults.unlockedCultureIds,
        highScores: {
          sipakTekong:
            typeof parsed.highScores?.sipakTekong === 'number'
              ? parsed.highScores.sipakTekong
              : defaults.highScores.sipakTekong,
          tariGelombang:
            typeof parsed.highScores?.tariGelombang === 'number'
              ? parsed.highScores.tariGelombang
              : defaults.highScores.tariGelombang,
          pacuKabauBestTime:
            typeof parsed.highScores?.pacuKabauBestTime === 'number'
              ? parsed.highScores.pacuKabauBestTime
              : defaults.highScores.pacuKabauBestTime,
          landikWins:
            typeof parsed.highScores?.landikWins === 'number'
              ? parsed.highScores.landikWins
              : defaults.highScores.landikWins,
        },
        inventory: {
          gabah:
            typeof parsed.inventory?.gabah === 'number' && parsed.inventory.gabah >= 0
              ? Math.floor(parsed.inventory.gabah)
              : defaults.inventory.gabah,
          makananLapau:
            typeof parsed.inventory?.makananLapau === 'number' && parsed.inventory.makananLapau >= 0
              ? Math.floor(parsed.inventory.makananLapau)
              : defaults.inventory.makananLapau,
        },
        completedActivities: Array.isArray(parsed.completedActivities)
          ? [...new Set(parsed.completedActivities)]
          : defaults.completedActivities,
        wearingAdatPreview: Boolean(parsed.wearingAdatPreview),
      };
    } catch {
      return defaults;
    }
  }

  get day(): number {
    return this.data.day;
  }

  get timeOfDay(): TimeOfDay {
    return this.data.timeOfDay;
  }

  get money(): number {
    return this.data.money;
  }

  get stamina(): number {
    return this.data.stamina;
  }

  get paddyState(): PaddyState {
    return this.data.paddyState;
  }

  get paddyGrowthDay(): number {
    return this.data.paddyGrowthDay;
  }

  get unlockedCultureIds(): readonly string[] {
    return this.data.unlockedCultureIds;
  }

  get highScores(): Readonly<HighScores> {
    return this.data.highScores;
  }

  get inventory(): Readonly<InventoryData> {
    return this.data.inventory;
  }

  get completedActivities(): readonly ActivityId[] {
    return this.data.completedActivities;
  }

  get wearingAdatPreview(): boolean {
    return this.data.wearingAdatPreview;
  }

  get location(): LocationName {
    return this._location;
  }

  get hotbarSlot(): number {
    return this._hotbarSlot;
  }

  getSaveData(): GameSaveData {
    return {
      ...this.data,
      unlockedCultureIds: [...this.data.unlockedCultureIds],
      highScores: { ...this.data.highScores },
      inventory: { ...this.data.inventory },
      completedActivities: [...this.data.completedActivities],
    };
  }

  onChange(cb: StateChangeListener): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) {
      cb(this);
    }
  }

  save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota/security storage errors
    }
  }

  reset(): void {
    this.data = createDefaultSaveData();
    this._location = 'Nagari Minang';
    this._hotbarSlot = 0;
    this.save();
    this.emit();
  }

  setLocation(location: LocationName): void {
    if (this._location === location) return;
    this._location = location;
    this.emit();
  }

  setHotbarSlot(slot: number): void {
    const clamped = Math.max(0, Math.min(5, Math.floor(slot)));
    if (this._hotbarSlot === clamped) return;
    this._hotbarSlot = clamped;
    this.emit();
  }

  advanceTimeOfDay(): TimeOfDay {
    const idx = TIME_ORDER.indexOf(this.data.timeOfDay);
    if (idx < TIME_ORDER.length - 1) {
      this.data.timeOfDay = TIME_ORDER[idx + 1];
      this.save();
      this.emit();
    }
    return this.data.timeOfDay;
  }

  advancePaddyGrowth(): PaddyState {
    if (this.data.paddyState === 'WATERED') {
      this.data.paddyState = 'GROWING';
      this.data.paddyGrowthDay = 1;
      this.save();
      this.emit();
    } else if (this.data.paddyState === 'GROWING') {
      if (this.data.paddyGrowthDay < 2) {
        this.data.paddyGrowthDay = 2;
      } else {
        this.data.paddyGrowthDay = 3;
        this.data.paddyState = 'READY_TO_HARVEST';
      }
      this.save();
      this.emit();
    }
    return this.data.paddyState;
  }

  sleepAtSurau(): void {
    this.data.day += 1;
    this.data.timeOfDay = 'PAGI';
    this.data.stamina = 100;
    if (this.data.paddyState === 'WATERED') {
      this.data.paddyState = 'GROWING';
      this.data.paddyGrowthDay = 1;
    } else if (this.data.paddyState === 'GROWING') {
      if (this.data.paddyGrowthDay < 2) {
        this.data.paddyGrowthDay = 2;
      } else {
        this.data.paddyGrowthDay = 3;
        this.data.paddyState = 'READY_TO_HARVEST';
      }
    }
    this.save();
    this.emit();
  }

  setPaddyState(state: PaddyState): void {
    this.data.paddyState = state;
    if (state === 'IDLE' || state === 'PLOWED' || state === 'PLANTED' || state === 'WATERED') {
      this.data.paddyGrowthDay = 0;
    } else if (state === 'GROWING' && this.data.paddyGrowthDay < 1) {
      this.data.paddyGrowthDay = 1;
    } else if (state === 'READY_TO_HARVEST') {
      this.data.paddyGrowthDay = 3;
    }
    this.save();
    this.emit();
  }

  consumeStamina(amount: number): boolean {
    if (amount <= 0) return true;
    const prev = this.data.stamina;
    const prevInt = Math.floor(prev);
    const hadEnough = prev >= amount;
    this.data.stamina = Math.max(0, prev - amount);
    if (Math.floor(this.data.stamina) !== prevInt || this.data.stamina === 0) {
      this.save();
    }
    if (this.data.stamina !== prev) {
      this.emit();
    }
    return hadEnough;
  }

  restoreStamina(amount: number): void {
    if (amount <= 0) return;
    const prev = this.data.stamina;
    this.data.stamina = Math.min(100, prev + amount);
    if (this.data.stamina !== prev) {
      this.save();
      this.emit();
    }
  }

  addMoney(amount: number): void {
    if (amount <= 0) return;
    this.data.money += Math.round(amount);
    this.save();
    this.emit();
  }

  spendMoney(amount: number): boolean {
    if (amount <= 0) return true;
    const cost = Math.round(amount);
    if (this.data.money < cost) return false;
    this.data.money -= cost;
    this.save();
    this.emit();
    return true;
  }

  addGabah(amount = 1): void {
    if (amount <= 0) return;
    this.data.inventory.gabah += Math.floor(amount);
    this.save();
    this.emit();
  }

  consumeGabah(amount = 1): boolean {
    const qty = Math.floor(amount);
    if (qty <= 0) return true;
    if (this.data.inventory.gabah < qty) return false;
    this.data.inventory.gabah -= qty;
    this.save();
    this.emit();
    return true;
  }

  addMakanan(amount = 1): void {
    if (amount <= 0) return;
    this.data.inventory.makananLapau += Math.floor(amount);
    this.save();
    this.emit();
  }

  consumeMakanan(amount = 1): boolean {
    const qty = Math.floor(amount);
    if (qty <= 0) return true;
    if (this.data.inventory.makananLapau < qty) return false;
    this.data.inventory.makananLapau -= qty;
    this.save();
    this.emit();
    return true;
  }

  unlockCulture(id: string): boolean {
    if (!id || this.data.unlockedCultureIds.includes(id)) {
      return false;
    }
    this.data.unlockedCultureIds.push(id);
    this.save();
    this.emit();
    return true;
  }

  setWearingAdatPreview(wearing: boolean): void {
    if (this.data.wearingAdatPreview === wearing) return;
    this.data.wearingAdatPreview = wearing;
    this.save();
    this.emit();
  }

  markActivityDone(id: ActivityId): boolean {
    if (this.data.completedActivities.includes(id)) {
      return false;
    }
    this.data.completedActivities.push(id);
    this.save();
    this.emit();
    return true;
  }

  recordSipakScore(score: number): boolean {
    const rounded = Math.max(0, Math.round(score));
    if (rounded <= this.data.highScores.sipakTekong) {
      return false;
    }
    this.data.highScores.sipakTekong = rounded;
    this.save();
    this.emit();
    return true;
  }

  recordTariScore(score: number): boolean {
    const rounded = Math.max(0, Math.round(score));
    if (rounded <= this.data.highScores.tariGelombang) {
      return false;
    }
    this.data.highScores.tariGelombang = rounded;
    this.save();
    this.emit();
    return true;
  }

  recordPacuTime(seconds: number): boolean {
    if (seconds <= 0) return false;
    const clean = Math.round(seconds * 100) / 100;
    const prev = this.data.highScores.pacuKabauBestTime;
    if (prev !== null && clean >= prev) {
      return false;
    }
    this.data.highScores.pacuKabauBestTime = clean;
    this.save();
    this.emit();
    return true;
  }

  recordLandikWin(): void {
    this.data.highScores.landikWins += 1;
    this.save();
    this.emit();
  }
}

export function formatRupiah(amount: number): string {
  const neg = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg}Rp ${formatted}`;
}

export const gameState = new GameStateManager();
