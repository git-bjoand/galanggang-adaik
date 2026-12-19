import type { CharacterId } from './characters';

export type DialogSide = 'left' | 'right';

export interface DialogLine {
  /** Nama yang tampil di label pembicara (mis. "Rizal" atau nama NPC). */
  speaker: string;
  text: string;
  /** Siapa yang sedang bicara: 'left' = Rizal, 'right' = lawan bicara / narasi. */
  side?: DialogSide;
  /** Ekspresi portrait untuk sisi yang sedang aktif. */
  expression?: string;
}

export interface DialogueScript {
  npcId?: CharacterId;
  lines: DialogLine[];
}

/**
 * Percakapan nagari. Semua skrip minimal 5 giliran agar dua karakter
 * terasa saling berbicara (bukan sekadar satu kalimat instruksi).
 */
export const DIALOGUES: Record<string, DialogueScript> = {
  // 6. Lapau — Tek Yanti
  lapau: {
    npcId: 'tek_yanti',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Tek. Lapau ramai sekali hari ini?' },
      { speaker: 'Tek Yanti', expression: 'happy', text: 'Waalaikumussalam, Zal! Alhamdulillah, anak nagari selalu lapar.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Aku juga lapar, Tek. Nasi Kapau-nya masih hangat?' },
      { speaker: 'Tek Yanti', expression: 'happy', text: 'Masih, baru diangkat dari kuali. Rp 500 sebungkus, kuahnya lengkap.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Kalau begitu aku beli satu, Tek. Buat bekal kerja nanti.' },
      { speaker: 'Tek Yanti', expression: 'blush', text: 'Ambil sendiri, Nak. Jangan lupa makan sebelum stamina habis!' },
    ],
  },

  // 7. Sipak Tekong — Rehan
  npc_sipak: {
    npcId: 'rehan',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Rehan! Tumpukan kaleng ini buat apa?' },
      { speaker: 'Rehan', expression: 'happy', text: 'Sipak Tekong, Zal! Lempar sendal ke tumpukan kaleng itu.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Yang berhasil merobohkan duluan jadi Pengumpet, ya?' },
      { speaker: 'Rehan', expression: 'laugh', text: 'Tepat! Yang kalah jadi Pencari dan harus ngumpet di nagari.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Boleh juga. Lemparanku lumayan jauh, kok.' },
      { speaker: 'Rehan', expression: 'happy', text: 'Ayo main! Jangan sampai kalah sama anak kota!' },
    ],
  },

  // 8. Tari Gelombang — Uni Rahmi
  npc_tari: {
    npcId: 'uni_rahmi',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Uni Rahmi! Latihan tari di halaman Rumah Gadang, ya?' },
      { speaker: 'Uni Rahmi', expression: 'teaching', text: 'Iya, Zal. Tari Gelombang harus selaras dengan Talempong dan Gandang.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Aku belum hafal gerakannya, Uni. Masih kaku.' },
      { speaker: 'Uni Rahmi', expression: 'happy', text: 'Gampang! Ikuti irama dengan tombol panah atau W A S D.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Kalau aku salah tekan?' },
      { speaker: 'Uni Rahmi', expression: 'teaching', text: 'Hitungan bisa meleset, tapi teruskan sampai lagu habis. Siap?' },
    ],
  },

  // 9. Pacu Kabau — Mak Darman
  npc_pacu: {
    npcId: 'mak_darman',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Mak Darman! Kerbau ini yang dipakai untuk Pacu Kabau?' },
      { speaker: 'Mak Darman', expression: 'happy', text: 'Iya, Zal. Sepasang kerbau, satu lintasan lumpur sawah.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Lumpurnya dalam juga, Mak? Aku takut terpeleset.' },
      { speaker: 'Mak Darman', expression: 'laugh', text: 'Itulah serunya! Kerbau suka lumpur, asal kau bisa mengendalikannya.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Bagaimana cara memacunya, Mak?' },
      { speaker: 'Mak Darman', expression: 'happy', text: 'Spam klik kiri atau [Spasi] secepat mungkin. Jangan lengah!' },
    ],
  },

  // 10. Malandik — Diki
  npc_landik: {
    npcId: 'diki',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Diki! Layanganmu bagus sekali.' },
      { speaker: 'Diki', expression: 'happy', text: 'Bang Rizal! Ini layangan baru, mau ikut adu Malandik?' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Adu layangan? Bagaimana aturan mainnya?' },
      { speaker: 'Diki', expression: 'laugh', text: 'Tahan klik atau [Spasi] untuk TARIK, lepas untuk ULUR.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Kalau benangnya ditarik terlalu kencang?' },
      { speaker: 'Diki', expression: 'happy', text: 'Benangnya putus, Bang! Angin sore ini pas untuk Malandik.' },
    ],
  },

  // 11. Latihan Silek — Mak Sati
  npc_silek: {
    npcId: 'mak_sati',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Mak Sati. Boleh aku berlatih silek hari ini?' },
      { speaker: 'Mak Sati', expression: 'neutral', text: 'Waalaikumussalam. Buka dulu kuda-kudamu, Zal.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Sudah, Mak. Aku masih ingat yang diajarkan kemarin.' },
      { speaker: 'Mak Sati', expression: 'thinking', text: 'Bagus. Sekarang perhatikan jurus dan tangkisanku baik-baik.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Kalau aku salah urutan, Mak?' },
      { speaker: 'Mak Sati', expression: 'annoyed', text: 'Ulangi dari awal. Silek bukan hafalan, tapi ketepatan.' },
      { speaker: 'Mak Sati', expression: 'neutral', text: 'Perhatikan tiga ronde. Siap?' },
    ],
  },

  // Surau — Tikar Tidur
  surau_sleep: {
    lines: [
      { speaker: 'Tikar Tidur Surau', text: 'Tikar pandan tergelar rapi di sudut Surau. Udara malam terasa dingin.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Sudah larut. Badanku pegal setelah seharian di sawah.' },
      { speaker: 'Tikar Tidur Surau', text: 'Tidur hingga besok pagi memulihkan stamina 100% dan menumbuhkan padi.' },
      { speaker: 'Rizal', expression: 'sigh', text: 'Besok aku bangun pagi, lalu memeriksa sawah lagi.' },
      { speaker: 'Tikar Tidur Surau', text: 'Progres permainan akan tersimpan otomatis. Bersiap untuk tidur?' },
    ],
  },

  // Surau — Rak Kitab
  surau_kitab: {
    lines: [
      { speaker: 'Rak Kitab Surau', text: 'Deretan kitab tua berjajar rapi. Salah satunya memuat pepatah adat.' },
      { speaker: 'Rizal', expression: 'reading', text: '"Adat basandi syarak, syarak basandi Kitabullah."' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Adat berpegang pada syarak, dan syarak berpegang pada Kitabullah.' },
      { speaker: 'Rak Kitab Surau', text: 'Buku Catatan Budaya Minang tersedia untuk dibuka.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Aku ingin tahu lebih banyak soal adat dan budaya nagari ini.' },
    ],
  },

  // Surau — Papan Latihan Silek
  surau_silek_info: {
    lines: [
      { speaker: 'Papan Latihan Silek', text: 'Papan jadwal bertuliskan: LATIHAN SILEK - setiap sore di halaman Surau.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Mak Sati pasti sudah menunggu di halaman depan.' },
      { speaker: 'Papan Latihan Silek', text: 'Latihan dimulai dari kuda-kuda, lalu tangkisan, dan serangan.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Aku harus rajin berlatih kalau mau menguasai silek Minang.' },
      { speaker: 'Papan Latihan Silek', text: 'Temui Mak Sati di halaman depan Surau untuk memulai.' },
    ],
  },
};

export type DialogueId = keyof typeof DIALOGUES;
