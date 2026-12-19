import { NpcProfile } from './npcProfiles.ts';

export type SocialImpact =
  | 'SUMBANG_BERAT'
  | 'HOSTILE'
  | 'SUMBANG'
  | 'RUDE'
  | 'AWKWARD'
  | 'BANTER'
  | 'FLAT'
  | 'WARM'
  | 'DEEP';

export type RomanceImpact =
  | 'CREEPY'
  | 'NONE'
  | 'INVALID'
  | 'FLUTTER'
  | 'DEEP_ROMANCE';

export interface NpcRuntimeState {
  hasMet?: boolean;
  friendship: number;
  affection: number;
  dailyGain: number;
  greetedToday?: boolean;
  sukuRevealed: boolean;
  memories?: string[];
  witnessedEvents?: string[];
}

export interface WorldContext {
  day?: number;
  timeOfDay?: string;
  timePhase?: string;
  location?: string;
  weather?: string;
  recentGossip?: string[];
}

export interface MeetupRequest {
  accepted: boolean;
  location: string | null;
  time_of_day: string | null;
  day: number;
}

export interface LlmEvalInput {
  social_impact: SocialImpact;
  romance_impact: RomanceImpact;
  player_asked_suku: boolean;
  meetup_request?: MeetupRequest | null;
}

export interface TwistEvent {
  type: 'NADYA_SASUKU_REVEAL';
  trigger: 'EARLY_DODGE' | 'AFFECTION_80' | 'DAY_14_MILESTONE';
  affectionPenalty: number;
  badgeText: string;
  title: string;
  message: string;
}

export interface ScoringResult {
  socialImpact: SocialImpact;
  romanceImpact: RomanceImpact;
  scoreDelta: number;
  affectionDelta: number;
  friendship: number;
  affection: number;
  dailyGain: number;
  sukuRevealed: boolean;
  twistEvent: TwistEvent | null;
}

export interface GreetScoringResult {
  friendship: number;
  scoreDelta: number;
  popupText: string;
}

export const SOCIAL_IMPACT_DELTAS: Record<SocialImpact, number> = {
  SUMBANG_BERAT: -8.0,
  HOSTILE: -6.0,
  SUMBANG: -2.5,
  RUDE: -2.5,
  AWKWARD: -0.5,
  BANTER: 0.0,
  FLAT: 0.4,
  WARM: 1.5,
  DEEP: 3.5,
};

export const ROMANCE_IMPACT_DELTAS: Record<RomanceImpact, number> = {
  CREEPY: -5.0,
  NONE: 0.0,
  INVALID: 0.0,
  FLUTTER: 2.0,
  DEEP_ROMANCE: 4.0,
};

export const DAILY_POSITIVE_CAP = 6.0;
export const AFFECTION_UNLOCK_FRIENDSHIP = 25;
export const NADYA_FRIENDSHIP_MULTIPLIER = 1.4;
export const NADYA_AFFECTION_MULTIPLIER = 1.5;
export const GREET_SOFT_CAP = 30;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeSocialImpact(raw: unknown): SocialImpact {
  const valid: SocialImpact[] = [
    'SUMBANG_BERAT',
    'HOSTILE',
    'SUMBANG',
    'RUDE',
    'AWKWARD',
    'BANTER',
    'FLAT',
    'WARM',
    'DEEP',
  ];
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase() as SocialImpact;
    if (valid.includes(upper)) return upper;
  }
  return 'FLAT';
}

export function normalizeRomanceImpact(raw: unknown): RomanceImpact {
  const valid: RomanceImpact[] = [
    'CREEPY',
    'NONE',
    'INVALID',
    'FLUTTER',
    'DEEP_ROMANCE',
  ];
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase() as RomanceImpact;
    if (valid.includes(upper)) return upper;
  }
  return 'NONE';
}

export function getAttitudeTier(friendship: number): string {
  if (friendship <= -26) return 'Sinis / Benci (-50 s/d -26): Jawaban sangat singkat (1 kalimat), ketus, menyindir kesalahan player.';
  if (friendship < 0) return 'Dingin / Kesal (-25 s/d <0): Jutek, singkat, dingin/sinis, malas memperpanjang obrolan.';
  if (friendship <= 10) return 'Asing (0 s/d 10): Sopan seperlunya, agak canggung.';
  if (friendship <= 40) return 'Kenalan (11 s/d 40): Ramah, santai, mulai cerita soal nagari.';
  if (friendship <= 75) return 'Teman Dekat (41 s/d 75): Akrab, sering bercanda, peduli keseharian Rizal.';
  return 'Sangat Dekat (76 s/d 100): Sangat percaya dan terbuka pada curhatan pribadi.';
}

export function getAffectionTier(affection: number): string {
  if (affection < 20) return 'Masih teman biasa (0-19).';
  if (affection < 50) return 'Mulai sadar dan mudah salting saat dipuji (20-49).';
  if (affection < 80) return 'Menyukai Rizal, nyaman dan mau diajak ketemuan berdua (50-79).';
  return 'Sangat dekat / saling suka (80-100).';
}

export function sanitizeNpcState(raw?: Partial<NpcRuntimeState> | null): NpcRuntimeState {
  return {
    hasMet: Boolean(raw?.hasMet ?? true),
    friendship: clamp(round1(Number(raw?.friendship ?? 0) || 0), -50, 100),
    affection: clamp(round1(Number(raw?.affection ?? 0) || 0), 0, 100),
    dailyGain: Math.max(0, round1(Number(raw?.dailyGain ?? 0) || 0)),
    greetedToday: Boolean(raw?.greetedToday ?? false),
    sukuRevealed: Boolean(raw?.sukuRevealed ?? false),
    memories: Array.isArray(raw?.memories)
      ? raw.memories.filter((m): m is string => typeof m === 'string').slice(-8)
      : [],
    witnessedEvents: Array.isArray(raw?.witnessedEvents)
      ? raw.witnessedEvents.filter((e): e is string => typeof e === 'string').slice(-8)
      : [],
  };
}

export function applyChatScoring(
  profile: NpcProfile,
  rawState: Partial<NpcRuntimeState> | null | undefined,
  evalInput: LlmEvalInput,
  worldContext?: WorldContext | null
): ScoringResult {
  const state = sanitizeNpcState(rawState);
  const socialImpact = normalizeSocialImpact(evalInput.social_impact);
  let romanceImpact = normalizeRomanceImpact(evalInput.romance_impact);

  const isNadyaPreReveal = Boolean(profile.isNadyaTrap && !state.sukuRevealed);
  const isEffectivelyRomanceable =
    profile.romanceable && !(profile.isNadyaTrap && state.sukuRevealed);

  // 1. Social impact delta (with Kato Mandaki elder penalty & Nadya hidden 1.4x multiplier)
  let rawSocialDelta = SOCIAL_IMPACT_DELTAS[socialImpact];
  if (profile.isElder && (socialImpact === 'SUMBANG' || socialImpact === 'RUDE')) {
    rawSocialDelta = -5.0;
  }

  // While relationship is negative, flat/generic chatter should not silently heal resentment.
  if (state.friendship < 0 && socialImpact === 'FLAT') {
    rawSocialDelta = 0.0;
  }

  // If CREEPY when friendship < 25, also penalize friendship if socialImpact wasn't already negative
  if (romanceImpact === 'CREEPY' && state.friendship < AFFECTION_UNLOCK_FRIENDSHIP && rawSocialDelta >= 0) {
    rawSocialDelta = -5.0;
  }

  if (isNadyaPreReveal && rawSocialDelta > 0) {
    rawSocialDelta = round1(rawSocialDelta * NADYA_FRIENDSHIP_MULTIPLIER);
  }

  // Daily positive cap (+6.0 per NPC per day); negative penalties are uncapped
  let scoreDelta: number;
  let newDailyGain = state.dailyGain;
  if (rawSocialDelta > 0) {
    const remainingCap = Math.max(0, round1(DAILY_POSITIVE_CAP - state.dailyGain));
    scoreDelta = round1(Math.min(rawSocialDelta, remainingCap));
    newDailyGain = round1(state.dailyGain + scoreDelta);
  } else {
    scoreDelta = round1(rawSocialDelta);
  }

  const newFriendship = clamp(round1(state.friendship + scoreDelta), -50, 100);

  // 2. Romance / Affection delta
  let affectionDelta = 0.0;
  let newAffection = state.affection;

  if (!isEffectivelyRomanceable) {
    if (romanceImpact === 'FLUTTER' || romanceImpact === 'DEEP_ROMANCE') {
      romanceImpact = 'INVALID';
    }
    affectionDelta = 0.0;
  } else {
    const baseRomance = ROMANCE_IMPACT_DELTAS[romanceImpact];
    if (baseRomance > 0) {
      if (newFriendship >= AFFECTION_UNLOCK_FRIENDSHIP || state.friendship >= AFFECTION_UNLOCK_FRIENDSHIP) {
        affectionDelta = isNadyaPreReveal
          ? round1(baseRomance * NADYA_AFFECTION_MULTIPLIER)
          : round1(baseRomance);
      } else {
        affectionDelta = 0.0;
      }
    } else if (baseRomance < 0) {
      affectionDelta = round1(baseRomance);
    }
    newAffection = clamp(round1(state.affection + affectionDelta), 0, 100);
  }

  // 3. Nadya Sasuku Twist Check
  let sukuRevealed = state.sukuRevealed;
  let twistEvent: TwistEvent | null = null;

  if (isNadyaPreReveal) {
    const day = Number(worldContext?.day ?? 1) || 1;
    let trigger: TwistEvent['trigger'] | null = null;

    if (evalInput.player_asked_suku) {
      trigger = 'EARLY_DODGE';
    } else if (newAffection >= 80) {
      trigger = 'AFFECTION_80';
    } else if (day >= 14 && newAffection >= 50) {
      trigger = 'DAY_14_MILESTONE';
    }

    if (trigger) {
      sukuRevealed = true;
      affectionDelta = -80;
      newAffection = 0;

      if (trigger === 'EARLY_DODGE') {
        twistEvent = {
          type: 'NADYA_SASUKU_REVEAL',
          trigger,
          affectionPenalty: -80,
          badgeText: '-80 ♥ (SASUKU!)',
          title: 'Selamat di Tikungan — Sasuku Chaniago!',
          message:
            'Peka adat! Kamu menanyakan suku Nadya lebih awal. Ibunya bersuku Chaniago — kalian sasuku dan terlarang pacaran menurut adat Minangkabau.',
        };
      } else if (trigger === 'DAY_14_MILESTONE') {
        twistEvent = {
          type: 'NADYA_SASUKU_REVEAL',
          trigger,
          affectionPenalty: -80,
          badgeText: '-80 ♥ (SASUKU!)',
          title: 'Plot Twist Hari 14 — Sasuku Chaniago!',
          message:
            'Nadya baru menanyakan sukumu dan terkejut: ibu kalian sama-sama bersuku Chaniago! Hubungan romantis otomatis terkunci — kini kalian jadi saudara/bestie.',
        };
      } else {
        twistEvent = {
          type: 'NADYA_SASUKU_REVEAL',
          trigger,
          affectionPenalty: -80,
          badgeText: '-80 ♥ (SASUKU!)',
          title: 'Bom Waktu 80% — Sasuku Chaniago!',
          message:
            'Di puncak kedekatan, Nadya akhirnya bertanya sukumu. Ternyata kalian sama-sama Chaniago! Dalam adat Minang, sasuku tak bisa berjodoh — kini Nadya jadi bestie & wingman-mu.',
        };
      }
    }
  }

  return {
    socialImpact,
    romanceImpact,
    scoreDelta,
    affectionDelta,
    friendship: newFriendship,
    affection: newAffection,
    dailyGain: newDailyGain,
    sukuRevealed,
    twistEvent,
  };
}

export function applyGreetScoring(
  profile: NpcProfile,
  rawState: Partial<NpcRuntimeState> | null | undefined,
  action: 'REPLIED' | 'IGNORED'
): GreetScoringResult {
  const state = sanitizeNpcState(rawState);
  let scoreDelta = 0.0;
  let popupText = '';

  if (action === 'REPLIED') {
    if (state.friendship <= GREET_SOFT_CAP) {
      scoreDelta = 1.0;
      popupText = '+1.0 (Sapaan)';
    } else {
      scoreDelta = 0.0;
      popupText = '0.0 (Sapaan maks 30)';
    }
  } else {
    if (profile.isElder) {
      scoreDelta = -5.0;
      popupText = '-5.0 (Kato Mandaki!)';
    } else {
      scoreDelta = -2.0;
      popupText = '-2.0 (Dicuekin)';
    }
  }

  const newFriendship = clamp(round1(state.friendship + scoreDelta), -50, 100);

  return {
    friendship: newFriendship,
    scoreDelta,
    popupText,
  };
}
