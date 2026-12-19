import {
  ActivityId,
  DAY_END_MINUTE,
  DAY_START_MINUTE,
  GameStateManager,
} from '../state/GameState';

export interface ActivityTimeCheck {
  allowed: boolean;
  reason?: string;
  bypassedByQuest?: boolean;
}

interface ActivityWindowSpec {
  minMinute: number;
  maxMinute: number;
  closedEarlyReason: string;
  closedLateReason: string;
}

export const LATE_NIGHT_WARNING_MINUTE = 21 * 60; // 21:00
export const SLEEP_MIN_MINUTE = 18 * 60 + 30; // 18:30 (MALAM)

export const ACTIVITY_DURATION_MINUTES: Readonly<Record<ActivityId, number>> = {
  nanam_padi: 20,
  sipak_tekong: 45,
  tari_gelombang: 40,
  pacu_kabau: 35,
  landik: 35,
  silek: 45,
};

const ACTIVITY_WINDOWS: Readonly<Record<ActivityId, ActivityWindowSpec>> = {
  nanam_padi: {
    minMinute: DAY_START_MINUTE,
    maxMinute: DAY_END_MINUTE,
    closedEarlyReason: '',
    closedLateReason: '',
  },
  tari_gelombang: {
    minMinute: 6 * 60,
    maxMinute: 18 * 60 + 29,
    closedEarlyReason: 'Latihan Tari Gelombang dimulai pukul 06:00 pagi.',
    closedLateReason:
      'Hari sudah malam, latihan Tari Gelombang di halaman Rumah Gadang berlanjut besok mulai pukul 06:00!',
  },
  pacu_kabau: {
    minMinute: 6 * 60,
    maxMinute: 18 * 60 + 29,
    closedEarlyReason: 'Lintasan Pacu Kabau dibuka pukul 06:00 pagi.',
    closedLateReason:
      'Hari sudah gelap untuk memacu kerbau di sawah! Kembali lagi besok pagi pukul 06:00.',
  },
  sipak_tekong: {
    minMinute: 11 * 60,
    maxMinute: 20 * 60 + 59,
    closedEarlyReason:
      'Pagi ini anak-anak masih bantu orang tua, Zal! Sipak Tekong mulai kumpul pukul 11:00.',
    closedLateReason:
      'Sudah larut malam (lewat 21:00), saatnya bersiap ke Surau! Main Sipak Tekong lagi besok pukul 11:00.',
  },
  landik: {
    minMinute: 11 * 60,
    maxMinute: 18 * 60 + 29,
    closedEarlyReason:
      'Angin pagi belum kencang, Bang! Adu layangan Malandik mulai pukul 11:00.',
    closedLateReason:
      'Langit sudah gelap, layangan tidak kelihatan lagi! Ayo adu lagi besok mulai pukul 11:00.',
  },
  silek: {
    minMinute: 18 * 60 + 30,
    maxMinute: DAY_END_MINUTE - 1,
    closedEarlyReason:
      'Latihan Silek di halaman Surau digelar malam hari mulai pukul 18:30. Siang ini bantu warga dulu, Nak!',
    closedLateReason: 'Sudah tengah malam, istirahatlah di dalam Surau.',
  },
};

export function getActivityDurationMinutes(id: ActivityId): number {
  return ACTIVITY_DURATION_MINUTES[id] ?? 30;
}

/**
 * Mengembalikan batas menit maksimal harian jika story/quest sedang menahan waktu
 * agar pemain tidak kehabisan waktu sebelum menyelesaikan momen cerita penting.
 */
export function getEffectiveClockCap(state: GameStateManager): number {
  const capFlag = state.getQuestFlag('storyTimeCapMinute');
  if (typeof capFlag === 'number' && Number.isFinite(capFlag)) {
    return Math.max(DAY_START_MINUTE, Math.min(DAY_END_MINUTE - 1, Math.floor(capFlag)));
  }
  return DAY_END_MINUTE;
}

export function isStoryClockLocked(state: GameStateManager): boolean {
  if (state.getQuestFlag('storyTimeLock') === true) {
    return true;
  }
  const cap = getEffectiveClockCap(state);
  return cap < DAY_END_MINUTE && state.minuteOfDay >= cap;
}

export function canStartActivity(
  id: ActivityId,
  state: GameStateManager,
): ActivityTimeCheck {
  if (
    state.getQuestFlag('allow_all_hours') === true ||
    state.getQuestFlag(`${id}_anytime`) === true
  ) {
    return { allowed: true, bypassedByQuest: true };
  }

  const spec = ACTIVITY_WINDOWS[id];
  const min = state.minuteOfDay;
  if (min < spec.minMinute) {
    return { allowed: false, reason: spec.closedEarlyReason };
  }
  if (min > spec.maxMinute) {
    return { allowed: false, reason: spec.closedLateReason };
  }
  return { allowed: true };
}

export function canSleepAtSurau(state: GameStateManager): ActivityTimeCheck {
  if (
    state.getQuestFlag('allow_early_sleep') === true ||
    state.getQuestFlag('allow_all_hours') === true
  ) {
    return { allowed: true, bypassedByQuest: true };
  }

  if (state.minuteOfDay < SLEEP_MIN_MINUTE) {
    return {
      allowed: false,
      reason: `Belum waktunya tidur malam, sekarang masih pukul ${state.getFormattedClock()} (${state.timeOfDay}). Tidur di Surau baru bisa dilakukan mulai pukul 18:30 (MALAM)!`,
    };
  }

  return { allowed: true };
}
