import type { CharacterId } from './characters';

export type NpcId = Exclude<CharacterId, 'rizal'>;

export interface NpcProfile {
  readonly id: NpcId;
  readonly name: string;
  readonly age: number;
  readonly suku: string;
  readonly sukuHidden: boolean;
  readonly role: string;
  readonly isElder: boolean;
  readonly romanceable: boolean;
  readonly greetingLocal: string;
  readonly availableExpressions: readonly string[];
}

export const NPC_PROFILES: Record<NpcId, NpcProfile> = {
  datuak_rajo_mudo: {
    id: 'datuak_rajo_mudo',
    name: 'Datuak Rajo Mudo',
    age: 68,
    suku: 'Chaniago',
    sukuHidden: false,
    role: 'Inyiak Mamak & Pangulu Kaum',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Assalamualaikum, Buyuang Rizal. Duduaklah sabanta, ado nan ka ditanyokan ka Datuak?',
    availableExpressions: [
      'annoyed',
      'drinking_tea',
      'explaining',
      'happy',
      'laugh',
      'neutral',
      'proud',
      'reading',
      'stern',
      'surprised',
      'thinking',
      'warm',
    ],
  },
  anduang_ros: {
    id: 'anduang_ros',
    name: 'Anduang Ros',
    age: 64,
    suku: 'Chaniago',
    sukuHidden: false,
    role: 'Nenek Rizal • Rumah Gadang',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Ondeh cucu Anduang! Lah makan kau, Zal? Jan sampai lupo jo paruik sendiri.',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  mak_sati: {
    id: 'mak_sati',
    name: 'Mak Sati',
    age: 58,
    suku: 'Bodi',
    sukuHidden: false,
    role: 'Penjaga Surau & Guru Silek',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Hmm, Rizal. Kuda-kuda jan kendor. Ado apo kau datang ka Mak Sati?',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  farel: {
    id: 'farel',
    name: 'Farel',
    age: 17,
    suku: 'Jambak',
    sukuHidden: false,
    role: 'Anak Surau • Senior Titipan Kota',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Woi anak baru! Santai dulu, lagi gabut atau ada gosip hangat nih?',
    availableExpressions: ['annoyed', 'laugh', 'neutral', 'sigh', 'smug', 'thinking'],
  },
  rehan: {
    id: 'rehan',
    name: 'Rehan',
    age: 16,
    suku: 'Tanjung',
    sukuHidden: false,
    role: 'Anak Surau • Jagoan Malandik',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Oi Zal! Anginnya bagus hari ini. Mau latihan lenggok layangan nanti?',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  bagas: {
    id: 'bagas',
    name: 'Bagas',
    age: 14,
    suku: 'Malayu',
    sukuHidden: false,
    role: 'Anak Surau • Pemburu Sinyal',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Hah... di sini sinyalnya cuma satu bar. Kenapa, Bang Rizal?',
    availableExpressions: ['annoyed', 'neutral', 'sigh', 'surprised', 'thinking', 'tired'],
  },
  diki: {
    id: 'diki',
    name: 'Diki',
    age: 12,
    suku: 'Sikumbang',
    sukuHidden: false,
    role: 'Adik Intan • Jagoan Sipak Tekong',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Bang Rizal! Sore nanti main Sipak Tekong, ya. Aku sudah siapin kaleng!',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  intan: {
    id: 'intan',
    name: 'Intan',
    age: 15,
    suku: 'Sikumbang',
    sukuHidden: false,
    role: 'Siswi SMP • Adik Uni Fitri',
    isElder: false,
    romanceable: true,
    greetingLocal: 'Eh, Bang Rizal! Kebetulan lewat sini... di kota SMA-nya seru nggak sih, Bang?',
    availableExpressions: ['annoyed', 'blush', 'happy', 'laugh', 'neutral', 'pout'],
  },
  nisa: {
    id: 'nisa',
    name: 'Nisa',
    age: 16,
    suku: 'Koto',
    sukuHidden: false,
    role: 'Siswi SMA • Penari & Anak Lapau',
    isElder: false,
    romanceable: true,
    greetingLocal: 'Eh, Rizal. Ada yang mau dicari, atau cuma mampir ngobrol sebentar?',
    availableExpressions: ['blush', 'happy', 'laugh', 'neutral', 'surprised', 'thinking'],
  },
  aulia: {
    id: 'aulia',
    name: 'Aulia',
    age: 18,
    suku: 'Piliang',
    sukuHidden: false,
    role: 'Peneliti Sejarah & Pengrajin Songket',
    isElder: false,
    romanceable: true,
    greetingLocal: 'Oh, anak baru. Gimana, sudah mulai hafal sejarah nagari atau masih bingung arah?',
    availableExpressions: ['annoyed', 'blush', 'happy', 'laugh', 'neutral', 'thinking'],
  },
  nadya: {
    id: 'nadya',
    name: 'Nadya',
    age: 16,
    suku: 'Chaniago',
    sukuHidden: true,
    role: 'Siswi SMA • Anak Perantau Jorong Sebelah',
    isElder: false,
    romanceable: true,
    greetingLocal: 'Eh Zal! Akhirnya ketemu orang yang nyambung diajak ngobrol. Gabut juga ya tanpa sinyal?',
    availableExpressions: ['annoyed', 'blush', 'happy', 'laugh', 'neutral', 'thinking'],
  },
  tek_yanti: {
    id: 'tek_yanti',
    name: 'Tek Yanti',
    age: 43,
    suku: 'Koto',
    sukuHidden: false,
    role: 'Pemilik Lapau • Ibu Nisa',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Masuaklah, Zal. Mau cari teh talua, nasi kapau, atau sekadar duduk di lapau?',
    availableExpressions: ['annoyed', 'blush', 'happy', 'neutral', 'scolding', 'thinking'],
  },
  uni_fitri: {
    id: 'uni_fitri',
    name: 'Uni Fitri',
    age: 30,
    suku: 'Sikumbang',
    sukuHidden: false,
    role: 'Kakak Intan & Diki • Pusat Kabar Nagari',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Eh Rizal! Sini-sini, Uni mau tanya... betah nggak tinggal di surau sama anak-anak itu?',
    availableExpressions: ['annoyed', 'gossip', 'laugh', 'neutral', 'smug', 'surprised'],
  },
  mak_darman: {
    id: 'mak_darman',
    name: 'Mak Darman',
    age: 50,
    suku: 'Guci',
    sukuHidden: false,
    role: 'Petani Sawah • Ayah Rehan',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Hoi, Rizal! Jangan takut lumpur, anak laki-laki harus kenal sawah dan padi.',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  uni_rahmi: {
    id: 'uni_rahmi',
    name: 'Uni Rahmi',
    age: 25,
    suku: 'Chaniago',
    sukuHidden: false,
    role: 'Kakak Sepupu Rizal • Pelatih Tari',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Rizal, pas banget! Jangan malas-malasan ya, bantu-bantu persiapan alek juga nanti.',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'teaching', 'thinking'],
  },
  uda_hendra: {
    id: 'uda_hendra',
    name: 'Uda Hendra',
    age: 27,
    suku: 'Jambak',
    sukuHidden: false,
    role: 'Suami Uni Rahmi • Sumando',
    isElder: false,
    romanceable: false,
    greetingLocal: 'Santai aja, Zal. Pelan-pelan adaptasi, lama-lama nagari ini bakal bikin kangen.',
    availableExpressions: ['annoyed', 'happy', 'laugh', 'neutral', 'sigh', 'thinking'],
  },
  niniak_nur: {
    id: 'niniak_nur',
    name: 'Niniak Nur',
    age: 61,
    suku: 'Piliang',
    sukuHidden: false,
    role: 'Pengrajin Songket • Nenek Aulia',
    isElder: true,
    romanceable: false,
    greetingLocal: 'Masuklah pelan-pelan, Nak. Hati-hati benang emas songket Niniak, ya.',
    availableExpressions: ['explaining', 'happy', 'laugh', 'neutral', 'thinking', 'weaving'],
  },
};

export const NPC_ID_LIST: readonly NpcId[] = Object.keys(NPC_PROFILES) as NpcId[];

export function isNpcId(id: string): id is NpcId {
  return Object.prototype.hasOwnProperty.call(NPC_PROFILES, id);
}

export function getNpcProfile(npcId: string): NpcProfile | null {
  return isNpcId(npcId) ? NPC_PROFILES[npcId] : null;
}

const EXPRESSION_FALLBACK_MAP: Record<string, readonly string[]> = {
  happy: ['happy', 'warm', 'laugh', 'proud', 'smug', 'gossip', 'neutral'],
  warm: ['warm', 'happy', 'laugh', 'proud', 'neutral'],
  laugh: ['laugh', 'happy', 'smug', 'gossip', 'warm', 'neutral'],
  proud: ['proud', 'happy', 'smug', 'warm', 'laugh', 'neutral'],
  smug: ['smug', 'laugh', 'proud', 'happy', 'gossip', 'neutral'],
  smirk: ['smug', 'laugh', 'happy', 'neutral'],
  gossip: ['gossip', 'smug', 'laugh', 'happy', 'thinking', 'neutral'],
  blush: ['blush', 'happy', 'pout', 'thinking', 'neutral'],
  shy: ['blush', 'pout', 'thinking', 'neutral'],
  surprised: ['surprised', 'thinking', 'annoyed', 'pout', 'neutral'],
  excited: ['laugh', 'happy', 'surprised', 'smug', 'neutral'],
  awkward: ['thinking', 'sigh', 'pout', 'blush', 'tired', 'neutral'],
  annoyed: ['annoyed', 'scolding', 'stern', 'pout', 'sigh', 'neutral'],
  angry: ['scolding', 'stern', 'annoyed', 'pout', 'sigh', 'neutral'],
  scolding: ['scolding', 'stern', 'annoyed', 'pout', 'neutral'],
  stern: ['stern', 'scolding', 'annoyed', 'thinking', 'neutral'],
  pout: ['pout', 'annoyed', 'sigh', 'blush', 'neutral'],
  sad: ['sigh', 'tired', 'pout', 'thinking', 'annoyed', 'neutral'],
  sigh: ['sigh', 'tired', 'thinking', 'pout', 'annoyed', 'neutral'],
  tired: ['tired', 'sigh', 'thinking', 'neutral'],
  thinking: ['thinking', 'explaining', 'reading', 'sigh', 'neutral'],
  confused: ['thinking', 'surprised', 'sigh', 'neutral'],
  worried: ['sigh', 'thinking', 'surprised', 'tired', 'neutral'],
  explaining: ['explaining', 'teaching', 'thinking', 'warm', 'happy', 'neutral'],
  teaching: ['teaching', 'explaining', 'stern', 'proud', 'thinking', 'neutral'],
  weaving: ['weaving', 'explaining', 'happy', 'thinking', 'neutral'],
  drinking_tea: ['drinking_tea', 'warm', 'happy', 'neutral'],
  reading: ['reading', 'thinking', 'explaining', 'neutral'],
  neutral: ['neutral'],
};

/**
 * Resolves a requested expression to one that actually exists in
 * `public/assets/dialog/<npcId>/`, falling back cleanly to `'neutral'`.
 */
export function resolveNpcExpression(npcId: string, requested?: string | null): string {
  const profile = getNpcProfile(npcId);
  if (!profile) return 'neutral';

  const normalized = (requested ?? 'neutral').trim().toLowerCase();
  if (profile.availableExpressions.includes(normalized)) {
    return normalized;
  }

  const candidates = EXPRESSION_FALLBACK_MAP[normalized] ?? ['neutral'];
  for (const candidate of candidates) {
    if (profile.availableExpressions.includes(candidate)) {
      return candidate;
    }
  }

  return 'neutral';
}

export function getNpcPortraitPath(npcId: string, expression?: string | null): string {
  const safeExpr = resolveNpcExpression(npcId, expression);
  return `assets/dialog/${npcId}/${safeExpr}.png`;
}
