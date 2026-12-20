import type { NpcId } from './npcProfiles';
import type { ActivityId } from '../state/GameState';

export interface SideQuestDef {
  id: string;
  npcId: NpcId;
  title: string;
  description: string;
  benefitLabel: string;
  minDay: number;
  minFriendship: number;
  requiredMainQuestId?: string;
  completionAction: 'talk_npc' | 'activity_done' | 'paddy_sell' | 'culture_unlock' | 'delivery' | 'find_item';
  targetActivityId?: ActivityId;
  rewardMoney?: number;
  rewardMakanan?: number;
  rewardStamina?: number;
  rewardFriendship?: number;
  rewardReputation?: number;
  rewardAlekProgress?: number;
}

/**
 * 14 distinct Side Quests tied to real world actions (never awarded merely from chat claims).
 */
export const SIDE_QUESTS: readonly SideQuestDef[] = [
  {
    id: 'sq_anduang_resep',
    npcId: 'anduang_ros',
    title: 'Belajar Resep Keluarga',
    description: 'Temui Anduang Ros di Rumah Gadang untuk membantu dapur keluarga.',
    benefitLabel: 'Pemulihan stamina penuh + makanan',
    minDay: 2,
    minFriendship: 10,
    completionAction: 'talk_npc',
    rewardMakanan: 2,
    rewardStamina: 40,
    rewardFriendship: 6,
  },
  {
    id: 'sq_diki_layangan',
    npcId: 'rehan',
    title: 'Latihan Lenggok Layangan',
    description: 'Main Malandik bersama Rehan untuk melatih lenggok layangan.',
    benefitLabel: 'Kedekatan & latihan Malandik',
    minDay: 3,
    minFriendship: 5,
    completionAction: 'activity_done',
    targetActivityId: 'landik',
    rewardFriendship: 8,
    rewardMoney: 750,
  },
  {
    id: 'sq_rehan_sipak',
    npcId: 'diki',
    title: 'Tantangan Sipak Tekong',
    description: 'Terima tantangan Sipak Tekong Diki di Lapangan Tengah.',
    benefitLabel: 'Kedekatan geng Surau',
    minDay: 3,
    minFriendship: 5,
    completionAction: 'activity_done',
    targetActivityId: 'sipak_tekong',
    rewardFriendship: 8,
    rewardMoney: 750,
  },
  {
    id: 'sq_niniak_songket',
    npcId: 'niniak_nur',
    title: 'Mengenal Motif Songket',
    description: 'Buka catatan budaya baru di Rumah Gadang bersama Niniak Nur.',
    benefitLabel: 'Entri Buku Adat & reputasi',
    minDay: 4,
    minFriendship: 10,
    completionAction: 'culture_unlock',
    rewardFriendship: 6,
    rewardReputation: 8,
  },
  {
    id: 'sq_tekyanti_antar',
    npcId: 'tek_yanti',
    title: 'Mengantar Pesanan Makanan',
    description: 'Antar bungkusan Nasi Kapau ini ke Uni Fitri, lalu kembali ke Lapau.',
    benefitLabel: 'Uang & makanan Lapau',
    minDay: 3,
    minFriendship: 10,
    completionAction: 'delivery',
    rewardMoney: 1500,
    rewardMakanan: 1,
    rewardFriendship: 5,
  },
  {
    id: 'sq_farel_kaleng',
    npcId: 'farel',
    title: 'Berlatih Menyepak Kaleng',
    description: 'Latihan ketangkasan Sipak Tekong bersama Farel.',
    benefitLabel: 'Latihan minigame & kedekatan',
    minDay: 5,
    minFriendship: 15,
    completionAction: 'activity_done',
    targetActivityId: 'sipak_tekong',
    rewardFriendship: 7,
  },
  {
    id: 'sq_bagas_belajar',
    npcId: 'bagas',
    title: 'Menemani Bagas Belajar',
    description: 'Temani Bagas belajar sore dan dengarkan cerita pribadinya.',
    benefitLabel: 'Cerita pribadi & kedekatan',
    minDay: 5,
    minFriendship: 15,
    completionAction: 'talk_npc',
    rewardFriendship: 10,
  },
  {
    id: 'sq_intan_barang',
    npcId: 'intan',
    title: 'Mencari Barang Hilang',
    description: 'Cari jepit rambut Intan di dekat bangku Lapangan Tengah, lalu kembalikan.',
    benefitLabel: 'Kedekatan Intan',
    minDay: 6,
    minFriendship: 20,
    completionAction: 'find_item',
    rewardFriendship: 10,
    rewardMoney: 500,
  },
  {
    id: 'sq_aulia_adat',
    npcId: 'aulia',
    title: 'Berdiskusi Mengenai Adat',
    description: 'Pelajari arsip sejarah Minangkabau untuk diskusi dengan Aulia.',
    benefitLabel: 'Pengetahuan budaya & kedekatan',
    minDay: 6,
    minFriendship: 15,
    completionAction: 'culture_unlock',
    rewardFriendship: 8,
    rewardReputation: 8,
  },
  {
    id: 'sq_nisa_tari',
    npcId: 'nisa',
    title: 'Membantu Persiapan Pertunjukan',
    description: 'Selesaikan sesi latihan Tari Gelombang bersama Nisa.',
    benefitLabel: 'Progres tari & Alek Nagari',
    minDay: 8,
    minFriendship: 15,
    completionAction: 'activity_done',
    targetActivityId: 'tari_gelombang',
    rewardFriendship: 8,
    rewardAlekProgress: 15,
  },
  {
    id: 'sq_nadya_keliling',
    npcId: 'nadya',
    title: 'Menemani Nadya Berkeliling',
    description: 'Ajak Nadya berjalan melihat suasana kampung (tanpa spoiler).',
    benefitLabel: 'Perkembangan hubungan',
    minDay: 7,
    minFriendship: 20,
    completionAction: 'talk_npc',
    rewardFriendship: 8,
  },
  {
    id: 'sq_maksati_silek',
    npcId: 'mak_sati',
    title: 'Latihan Tambahan Silek',
    description: 'Tuntaskan latihan malam Silek tambahan bersama Mak Sati.',
    benefitLabel: 'Penguasaan jurus & reputasi',
    minDay: 10,
    minFriendship: 20,
    completionAction: 'activity_done',
    targetActivityId: 'silek',
    rewardFriendship: 8,
    rewardReputation: 10,
  },
  {
    id: 'sq_unifitri_konsumsi',
    npcId: 'uni_fitri',
    title: 'Menyiapkan Konsumsi Warga',
    description: 'Setor gabah hasil panen untuk stok konsumsi Alek bersama Uni Fitri.',
    benefitLabel: 'Uang, reputasi & progres Alek',
    minDay: 12,
    minFriendship: 15,
    completionAction: 'paddy_sell',
    rewardMoney: 2000,
    rewardReputation: 12,
    rewardAlekProgress: 20,
  },
  {
    id: 'sq_datuak_mediasi',
    npcId: 'datuak_rajo_mudo',
    title: 'Menyelesaikan Masalah Warga',
    description: 'Dampingi Datuak menengahi perbedaan pendapat dengan pemahaman adat.',
    benefitLabel: 'Reputasi adat tinggi',
    minDay: 15,
    minFriendship: 25,
    requiredMainQuestId: 'mq_11_kabar_datuak',
    completionAction: 'talk_npc',
    rewardReputation: 20,
    rewardAlekProgress: 15,
  },
];
