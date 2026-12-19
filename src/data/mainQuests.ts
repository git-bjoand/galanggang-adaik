import type { ActivityId } from '../state/GameState';
import type { NpcId } from './npcProfiles';

export type QuestChapter = 1 | 2 | 3 | 4;

export type MainQuestTriggerType =
  | 'talk_npc'
  | 'meet_group'
  | 'paddy_plant'
  | 'paddy_sell'
  | 'activity_done'
  | 'culture_count'
  | 'alek_ready'
  | 'epilog';

export interface MainQuestDef {
  id: string;
  order: number;
  chapter: QuestChapter;
  chapterTitle: string;
  minDay: number;
  prerequisiteId: string | null;
  title: string;
  objective: string;
  triggerType: MainQuestTriggerType;
  targetNpcIds?: readonly NpcId[];
  targetActivityId?: ActivityId;
  targetCultureCount?: number;
  rewardMoney?: number;
  rewardReputation?: number;
}

/**
 * 20 sequential Main Quests across a 30+ day story arc (with 10 free days between milestones).
 * Enforced by QuestState anti-speedrun rules:
 * - Max 1 main quest completed per in-game day
 * - Prerequisite quest must be completed first
 * - Next quest opens at max(next.minDay, lastMainQuestCompletedDay + 1)
 * - Alek Nagari cannot occur before Day 30
 */
export const MAIN_QUESTS: readonly MainQuestDef[] = [
  // Bab I: Adaptasi di Nagari
  {
    id: 'mq_01_pulang_ka_nagari',
    order: 1,
    chapter: 1,
    chapterTitle: 'Bab I: Adaptasi di Nagari',
    minDay: 1,
    prerequisiteId: null,
    title: 'Pulang ka Nagari',
    objective: 'Temui Datuak Rajo Mudo dan Anduang Ros di Rumah Gadang.',
    triggerType: 'meet_group',
    targetNpcIds: ['datuak_rajo_mudo', 'anduang_ros'],
    rewardReputation: 5,
  },
  {
    id: 'mq_02_anak_surau',
    order: 2,
    chapter: 1,
    chapterTitle: 'Bab I: Adaptasi di Nagari',
    minDay: 2,
    prerequisiteId: 'mq_01_pulang_ka_nagari',
    title: 'Menjadi Anak Surau',
    objective: 'Berkenalan dengan Mak Sati di halaman Surau dan pahami aturan Surau.',
    triggerType: 'talk_npc',
    targetNpcIds: ['mak_sati'],
    rewardReputation: 5,
  },
  {
    id: 'mq_03_kawan_baru',
    order: 3,
    chapter: 1,
    chapterTitle: 'Bab I: Adaptasi di Nagari',
    minDay: 3,
    prerequisiteId: 'mq_02_anak_surau',
    title: 'Kawan Baru',
    objective: 'Berkenalan dengan geng Surau: Farel, Rehan, dan Bagas.',
    triggerType: 'meet_group',
    targetNpcIds: ['farel', 'rehan', 'bagas'],
    rewardReputation: 5,
  },
  {
    id: 'mq_04_kato_nan_ampek',
    order: 4,
    chapter: 1,
    chapterTitle: 'Bab I: Adaptasi di Nagari',
    minDay: 4,
    prerequisiteId: 'mq_03_kawan_baru',
    title: 'Kato Nan Ampek',
    objective: 'Praktikkan sapaan sopan kepada Tek Yanti dan Niniak Nur.',
    triggerType: 'meet_group',
    targetNpcIds: ['tek_yanti', 'niniak_nur'],
    rewardReputation: 8,
  },
  {
    id: 'mq_05_turun_ka_sawah',
    order: 5,
    chapter: 1,
    chapterTitle: 'Bab I: Adaptasi di Nagari',
    minDay: 5,
    prerequisiteId: 'mq_04_kato_nan_ampek',
    title: 'Turun ka Sawah',
    objective: 'Bantu Mak Darman mencangkul, menanam bibit, dan membuka kincir air sawah.',
    triggerType: 'paddy_plant',
    rewardMoney: 1000,
    rewardReputation: 8,
  },
  // (Hari 6: Hari bebas)

  // Bab II: Mulai Menjadi Bagian Nagari
  {
    id: 'mq_06_hasil_keringat',
    order: 6,
    chapter: 2,
    chapterTitle: 'Bab II: Bagian Nagari',
    minDay: 7,
    prerequisiteId: 'mq_05_turun_ka_sawah',
    title: 'Hasil Keringat Sendiri',
    objective: 'Panen padi dan setor gabah ke Rangkiang.',
    triggerType: 'paddy_sell',
    targetActivityId: 'nanam_padi',
    rewardMoney: 1500,
    rewardReputation: 10,
  },
  {
    id: 'mq_07_janji_kawan',
    order: 7,
    chapter: 2,
    chapterTitle: 'Bab II: Bagian Nagari',
    minDay: 8,
    prerequisiteId: 'mq_06_hasil_keringat',
    title: 'Janji dengan Kawan',
    objective: 'Main Sipak Tekong bersama Rehan dan Farel di Lapangan Tengah.',
    triggerType: 'activity_done',
    targetActivityId: 'sipak_tekong',
    rewardReputation: 8,
  },
  // (Hari 9: Hari bebas)
  {
    id: 'mq_08_langkah_silek',
    order: 8,
    chapter: 2,
    chapterTitle: 'Bab II: Bagian Nagari',
    minDay: 10,
    prerequisiteId: 'mq_07_janji_kawan',
    title: 'Langkah Pertama Silek',
    objective: 'Ikuti latihan dasar Silek bersama Mak Sati di halaman Surau (mulai 18:30).',
    triggerType: 'activity_done',
    targetActivityId: 'silek',
    rewardReputation: 10,
  },
  {
    id: 'mq_09_warisan_anduang',
    order: 9,
    chapter: 2,
    chapterTitle: 'Bab II: Bagian Nagari',
    minDay: 11,
    prerequisiteId: 'mq_08_langkah_silek',
    title: 'Warisan Anduang',
    objective: 'Kumpulkan minimal 3 catatan sejarah & benda adat di Rumah Gadang.',
    triggerType: 'culture_count',
    targetCultureCount: 3,
    rewardReputation: 10,
  },
  // (Hari 12: Hari bebas)
  {
    id: 'mq_10_irama_nagari',
    order: 10,
    chapter: 2,
    chapterTitle: 'Bab II: Bagian Nagari',
    minDay: 13,
    prerequisiteId: 'mq_09_warisan_anduang',
    title: 'Irama Nagari',
    objective: 'Latihan Tari Gelombang bersama Uni Rahmi dan Nisa.',
    triggerType: 'activity_done',
    targetActivityId: 'tari_gelombang',
    rewardReputation: 10,
  },
  // (Hari 14: Hari bebas)

  // Bab III: Tanggung Jawab Anak Nagari
  {
    id: 'mq_11_kabar_datuak',
    order: 11,
    chapter: 3,
    chapterTitle: 'Bab III: Tanggung Jawab',
    minDay: 15,
    prerequisiteId: 'mq_10_irama_nagari',
    title: 'Kabar dari Datuak',
    objective: 'Temui Datuak Rajo Mudo untuk mendengar pengumuman Alek Nagari.',
    triggerType: 'talk_npc',
    targetNpcIds: ['datuak_rajo_mudo'],
    rewardReputation: 8,
  },
  // (Hari 16: Hari bebas)
  {
    id: 'mq_12_bukan_sekadar_bermain',
    order: 12,
    chapter: 3,
    chapterTitle: 'Bab III: Tanggung Jawab',
    minDay: 17,
    prerequisiteId: 'mq_11_kabar_datuak',
    title: 'Bukan Sekadar Bermain',
    objective: 'Ikuti adu layangan Malandik bersama Diki.',
    triggerType: 'activity_done',
    targetActivityId: 'landik',
    rewardReputation: 8,
  },
  // (Hari 18: Hari bebas)
  {
    id: 'mq_13_pacu_sawah',
    order: 13,
    chapter: 3,
    chapterTitle: 'Bab III: Tanggung Jawab',
    minDay: 19,
    prerequisiteId: 'mq_12_bukan_sekadar_bermain',
    title: 'Pacu di Tengah Sawah',
    objective: 'Ikuti lomba Pacu Kabau bersama Mak Darman.',
    triggerType: 'activity_done',
    targetActivityId: 'pacu_kabau',
    rewardMoney: 2000,
    rewardReputation: 10,
  },
  // (Hari 20: Hari bebas)
  {
    id: 'mq_14_gotong_royong',
    order: 14,
    chapter: 3,
    chapterTitle: 'Bab III: Tanggung Jawab',
    minDay: 21,
    prerequisiteId: 'mq_13_pacu_sawah',
    title: 'Gotong Royong',
    objective: 'Koordinasi perlengkapan Alek bersama Uni Fitri, Uda Hendra, dan Tek Yanti.',
    triggerType: 'meet_group',
    targetNpcIds: ['uni_fitri', 'uda_hendra', 'tek_yanti'],
    rewardReputation: 12,
  },
  // (Hari 22: Hari bebas)
  {
    id: 'mq_15_amanah_datuak',
    order: 15,
    chapter: 3,
    chapterTitle: 'Bab III: Tanggung Jawab',
    minDay: 23,
    prerequisiteId: 'mq_14_gotong_royong',
    title: 'Amanah Datuak',
    objective: 'Terima amanah tanggung jawab persiapan acara dari Datuak.',
    triggerType: 'talk_npc',
    targetNpcIds: ['datuak_rajo_mudo'],
    rewardReputation: 12,
  },
  // (Hari 24: Hari bebas)

  // Bab IV: Alek Nagari
  {
    id: 'mq_16_ujian_anak_surau',
    order: 16,
    chapter: 4,
    chapterTitle: 'Bab IV: Alek Nagari',
    minDay: 25,
    prerequisiteId: 'mq_15_amanah_datuak',
    title: 'Ujian Anak Surau',
    objective: 'Berdiskusi dengan Aulia dan Niniak Nur tentang nilai adat nagari (min. 6 Buku Adat).',
    triggerType: 'culture_count',
    targetCultureCount: 6,
    rewardReputation: 12,
  },
  // (Hari 26: Hari bebas)
  {
    id: 'mq_17_latihan_terakhir',
    order: 17,
    chapter: 4,
    chapterTitle: 'Bab IV: Alek Nagari',
    minDay: 27,
    prerequisiteId: 'mq_16_ujian_anak_surau',
    title: 'Latihan Terakhir',
    objective: 'Mantapkan latihan Tari Gelombang bersama Uni Rahmi & Nisa.',
    triggerType: 'activity_done',
    targetActivityId: 'tari_gelombang',
    rewardReputation: 10,
  },
  // (Hari 28: Hari bebas)
  {
    id: 'mq_18_malam_menjelang_alek',
    order: 18,
    chapter: 4,
    chapterTitle: 'Bab IV: Alek Nagari',
    minDay: 29,
    prerequisiteId: 'mq_17_latihan_terakhir',
    title: 'Malam Menjelang Alek',
    objective: 'Refleksi persiapan akhir bersama Datuak Rajo Mudo.',
    triggerType: 'talk_npc',
    targetNpcIds: ['datuak_rajo_mudo'],
    rewardReputation: 15,
  },
  {
    id: 'mq_19_hari_alek_nagari',
    order: 19,
    chapter: 4,
    chapterTitle: 'Bab IV: Alek Nagari',
    minDay: 30,
    prerequisiteId: 'mq_18_malam_menjelang_alek',
    title: 'Hari Alek Nagari',
    objective: 'Puncak acara Alek Nagari! Hadiri perayaan bersama seluruh warga.',
    triggerType: 'alek_ready',
    rewardMoney: 5000,
    rewardReputation: 25,
  },
  {
    id: 'mq_20_pulang_atau_menetap',
    order: 20,
    chapter: 4,
    chapterTitle: 'Epilog',
    minDay: 31,
    prerequisiteId: 'mq_19_hari_alek_nagari',
    title: 'Pulang atau Menetap',
    objective: 'Penutup cerita & refleksi akhir perjalanan Rizal di nagari.',
    triggerType: 'epilog',
    rewardReputation: 20,
  },
];

export const FREE_DAYS = new Set<number>([6, 9, 12, 14, 16, 18, 20, 22, 24, 26, 28]);

export function getMainQuestById(id: string): MainQuestDef | undefined {
  return MAIN_QUESTS.find((q) => q.id === id);
}
