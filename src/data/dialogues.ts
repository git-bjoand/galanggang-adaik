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

  // 7. Sipak Tekong
  npc_sipak: {
    npcId: 'diki',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Diki! Tumpukan kaleng ini buat apa?' },
      { speaker: 'Diki', expression: 'happy', text: 'Sipak Tekong, Bang! Lempar sendal ke tumpukan kaleng itu.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Yang berhasil merobohkan duluan jadi Pengumpet, ya?' },
      { speaker: 'Diki', expression: 'laugh', text: 'Iya! Yang satu lagi jadi pencari. Jangan intip saat hitung, Bang!' },
      { speaker: 'Rizal', expression: 'confident', text: 'Boleh juga. Lemparanku lumayan jauh, kok.' },
      { speaker: 'Diki', expression: 'happy', text: 'Ayo, Bang. Farel sudah nunggu di lapangan!' },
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
      { speaker: 'Mak Darman', expression: 'laugh', text: 'Itulah serunya! Ayo adu 1 lawan 1 dengan Mak di lumpur sawah ini!' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Bagaimana cara mengendalikan kerbaunya, Mak?' },
      { speaker: 'Mak Darman', expression: 'happy', text: 'Pegang ekornya dari belakang! Tekan [A]/[D] hindari lumpur dalam, dan [Spasi]/Klik untuk memacu!' },
    ],
  },

  // 10. Malandik
  npc_landik: {
    npcId: 'rehan',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Rehan, kok bisa layanganmu berbelok sehalus itu?' },
      { speaker: 'Rehan', expression: 'happy', text: 'Itu yang dinilai, Zal. Layangan paling luwes menang.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Mulainya kapan?' },
      { speaker: 'Rehan', expression: 'laugh', text: 'Klik saat lingkarannya pas. Tahan klik dan ikuti titik di jalur sampai ujung.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Kalau satu lenggok meleset?' },
      { speaker: 'Rehan', expression: 'happy', text: 'Lanjut saja. Masih ada lenggok berikutnya.' },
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
      { speaker: 'Papan Latihan Silek', text: 'Papan jadwal bertuliskan: LATIHAN SILEK - malam pukul 18:30–20:00 di halaman Surau (selepas 20:00 Mak Sati di Lapau).' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Mak Sati pasti sudah menunggu di halaman depan.' },
      { speaker: 'Papan Latihan Silek', text: 'Latihan dimulai dari kuda-kuda, lalu tangkisan, dan serangan.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Aku harus rajin berlatih kalau mau menguasai silek Minang.' },
      { speaker: 'Papan Latihan Silek', text: 'Temui Mak Sati di halaman depan Surau untuk memulai.' },
    ],
  },

  // 12. Rumah Gadang — Datuak Rajo Mudo
  npc_datuak: {
    npcId: 'datuak_rajo_mudo',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Inyiak Datuak. Sedang menikmati teh di halaman Rumah Gadang?' },
      { speaker: 'Datuak Rajo Mudo', expression: 'drinking_tea', text: 'Waalaikumussalam, Zal. Duduaklah. Alam takambang jadi guru, nak — sudah kau kenal betul isi nagari ini?' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Pelan-pelan, Inyiak. Dari sawah sampai ke surau, semuanya terasa beda sekali dengan di kota.' },
      { speaker: 'Datuak Rajo Mudo', expression: 'explaining', text: 'Di sinilah akar kaummu, kaum Chaniago. Ibumu dulu waktu remaja juga sering berlari di pelataran ini sebelum merantau.' },
      { speaker: 'Rizal', expression: 'happy', text: 'Wah, pantas Ibu selalu rindu kampung. Aku janji akan belajar adat sungguh-sungguh, Inyiak.' },
      { speaker: 'Datuak Rajo Mudo', expression: 'proud', text: 'Bagus. Jaga marwah kaum, hormati yang tua, dan jangan pernah lalai tidur di Surau malam hari.' },
    ],
  },

  // 13. Rumah Gadang — Anduang Ros
  npc_anduang: {
    npcId: 'anduang_ros',
    lines: [
      { speaker: 'Rizal', expression: 'happy', text: 'Anduang! Bau gulai dari dapur sudah tercium sampai ke teras.' },
      { speaker: 'Anduang Ros', expression: 'happy', text: 'Oi Buyuang! Masuklah dulu, Zal. Badanmu kelihatan agak kurusan sejak pindah dari kota.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Ah, Anduang bisa saja. Padahal aku makan banyak terus setiap siang di sini.' },
      { speaker: 'Anduang Ros', expression: 'thinking', text: 'Makan siang saja tidak cukup kalau malam di Surau kau begadang terus. Betah kau tinggal di nagari, Nak?' },
      { speaker: 'Rizal', expression: 'confident', text: 'Betah sekali, Anduang! Warga di sini ramah, apalagi masakan Anduang tidak ada tandingannya.' },
      { speaker: 'Anduang Ros', expression: 'laugh', text: 'Pandai sekali kau merayu nenekmu! Nanti kalau ada anak gadih nagari yang kau taksir, jangan lupa cerita ke Anduang, ya.' },
    ],
  },

  // 14. Rumah 5 / Galeri — Aulia
  npc_aulia: {
    npcId: 'aulia',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Uni Aulia? Sedang mencatat apa di buku setebal itu?' },
      { speaker: 'Aulia', expression: 'thinking', text: 'Oh, Anak Baru. Aku lagi merapikan catatan sejarah nagari sama motif songket tua punya Niniak Nur.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Keren sekali, Uni. Jadi Uni benar-benar meneliti sejarah kampung sendiri selama gap year?' },
      { speaker: 'Aulia', expression: 'laugh', text: 'Kenapa kaget, Buyuang? Anak kampung juga bisa riset, bukan cuma anak kota yang tahu banyak hal.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Eh, bukan begitu maksudku! Aku malah kagum, sekalian mau belajar biar tidak buta sejarah nagari ini.' },
      { speaker: 'Aulia', expression: 'happy', text: 'Lumayan juga jawabanmu. Kalau kau serius mau belajar, kapan-kapan temani aku keliling galeri Rumah Gadang.' },
    ],
  },

  // 15. Surau — Farel
  npc_farel: {
    npcId: 'farel',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Rel, kau kok santai banget di sini? Tidak disuruh Mak Sati bersih-bersih Surau?' },
      { speaker: 'Farel', expression: 'smug', text: 'Santai lah, Bro. Senior Surau itu punya jam terbang beda sama anak baru kayak kau.' },
      { speaker: 'Rizal', expression: 'laugh', text: 'Senior apanya, bukannya kemarin kau juga kena omel gara-gara telat bangun subuh?' },
      { speaker: 'Farel', expression: 'annoyed', text: 'Woi, pelankan suaramu! Jangan sampai kedengaran Mak Sati atau anak-anak lain.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Tenang, rahasiamu aman. Sebagai gantinya, bagi info dong tempat paling asyik buat nongkrong di nagari.' },
      { speaker: 'Farel', expression: 'laugh', text: 'Haha, cocok kau jadi teman satu Surau! Sore nanti ikut aku ke Lapangan, biar kau kenal semua geng sini.' },
    ],
  },

  // 16. Surau / Kincir Air — Bagas
  npc_bagas: {
    npcId: 'bagas',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Gas, lagi ngapain? Dari tadi kau melihat layar HP terus.' },
      { speaker: 'Bagas', expression: 'sigh', text: 'Nyari sinyal, Bang. Di dekat Kincir Air biasanya naik satu bar, tapi hari ini nol besar.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Sama, aku juga sempat stres pas hari pertama. Lama-lama malah terbiasa tanpa notifikasi.' },
      { speaker: 'Bagas', expression: 'thinking', text: 'Ya mau bagaimana lagi. Paling aku duduk di sini sambil memperhatikan jam lewat warga nagari.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Wah, berarti kau hafal semua orang biasa nongkrong di mana dong?' },
      { speaker: 'Bagas', expression: 'neutral', text: 'Lumayan. Kalau Bang Rizal nyari seseorang dan malas keliling, tanya saja ke aku. Asal jangan panggil aku ansos.' },
    ],
  },

  // 17. Lapau / Rumah 3 — Nisa
  npc_nisa: {
    npcId: 'nisa',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Halo, Nisa. Sibuk sekali kelihatannya, baru selesai bantu Tek Yanti di Lapau?' },
      { speaker: 'Nisa', expression: 'neutral', text: 'Iya, Zal. Baru selesai merapikan piring dan antar pesanan, sebentar lagi mau latihan tari.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Kau tidak capek bolak-balik bantu Lapau terus latihan? Kalau butuh bantuan angkat barang, bilang saja.' },
      { speaker: 'Nisa', expression: 'surprised', text: 'Eh? Aku kira anak pindahan dari kota biasanya malas ikut repot-repot urusan begini.' },
      { speaker: 'Rizal', expression: 'happy', text: 'Jangan disamakan semua dong. Aku kan juga tinggal di nagari ini sekarang, masa cuma diam saja.' },
      { speaker: 'Nisa', expression: 'happy', text: 'Maaf kalau aku sempat salah sangka, Zal. Terima kasih tawarannya — kapan-kapan mampir lagi ke Lapau, ya.' },
    ],
  },

  // 18. Rumah 1 — Uni Fitri
  npc_uni_fitri: {
    npcId: 'uni_fitri',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Uni Fitri. Sedang santai di depan rumah, Uni?' },
      { speaker: 'Uni Fitri', expression: 'gossip', text: 'Waalaikumussalam, Zal! Kebetulan lewat — sini sebentar, Uni mau tanya kabar anak baru yang lagi ramai dibicarakan di Lapau.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Lho, kok aku sudah jadi bahan obrolan di Lapau, Uni? Aku kan belum bikin ulah apa-apa!' },
      { speaker: 'Uni Fitri', expression: 'laugh', text: 'Tenang, bukan ulah kok! Ibu-ibu cuma penasaran cucu Anduang Ros yang dari kota itu orangnya seperti apa.' },
      { speaker: 'Rizal', expression: 'awkward', text: 'Waduh, cepat sekali berita menyebar di nagari ini. Aku cuma ingin belajar adat dan membantu warga, Uni.' },
      { speaker: 'Uni Fitri', expression: 'smug', text: 'Bagus lah kalau niatmu baik. Oh ya, kalau kau sering main dekat rumah ini, jangan bikin adikku Intan galau, ya!' },
    ],
  },

  // 19. Rumah 1 / Lapangan — Intan
  npc_intan: {
    npcId: 'intan',
    lines: [
      { speaker: 'Rizal', expression: 'happy', text: 'Hai, Intan! Baru pulang mengantar kue untuk Lapau, ya?' },
      { speaker: 'Intan', expression: 'happy', text: 'Eh, Bang Rizal! Iya, baru selesai. Bang, betul ya di kota sekolah SMA gedungnya tinggi-tinggi terus ada kantin besar?' },
      { speaker: 'Rizal', expression: 'laugh', text: 'Betul, tapi makanannya tetap kalah enak sama kue buatanmu dan Uni Fitri.' },
      { speaker: 'Intan', expression: 'blush', text: 'Ih, Bang Rizal apaan sih! Jangan asal muji gitu, nanti aku dikira gampang baper sama Diki.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Serius kok, bukan basa-basi. Tahun depan kau mau lanjut SMA, kan? Nanti aku ceritakan semua soal SMA.' },
      { speaker: 'Intan', expression: 'happy', text: 'Janji ya, Bang! Awas kalau lupa, nanti aku adukan ke Uni Fitri!' },
    ],
  },

  // 20. Rumah 4 — Uda Hendra
  npc_uda_hendra: {
    npcId: 'uda_hendra',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Uda Hendra. Lagi sibuk menyiapkan acara syukuran bareng Uni Rahmi?' },
      { speaker: 'Uda Hendra', expression: 'happy', text: 'Waalaikumussalam, Zal! Iya nih, alek kecil-kecilan saja, tapi tetap banyak yang harus diurus.' },
      { speaker: 'Rizal', expression: 'thinking', text: 'Uda kan juga lama di perantauan dulu. Bagaimana caranya biar tetap nyaman antara hidup kota dan adat kampung?' },
      { speaker: 'Uda Hendra', expression: 'thinking', text: 'Kuncinya jangan merasa salah satunya lebih tinggi, Zal. Ilmu kota kau bawa untuk maju, tapi adat Minang jadi kompasmu pulang.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Kalimat itu kena sekali, Uda. Aku jadi lebih paham kenapa orang tua menitipkanku di sini.' },
      { speaker: 'Uda Hendra', expression: 'laugh', text: 'Santai saja, nikmati prosesnya. Kalau butuh teman ngobrol soal hidup atau urusan nagari, pintu rumah kami selalu terbuka.' },
    ],
  },

  // 21. Rumah 5 / Rangkiang — Niniak Nur
  npc_niniak_nur: {
    npcId: 'niniak_nur',
    lines: [
      { speaker: 'Rizal', expression: 'neutral', text: 'Assalamualaikum, Niniak Nur. Sedang menenun kain songket lagi, Niniak?' },
      { speaker: 'Niniak Nur', expression: 'weaving', text: 'Waalaikumussalam, Nak. Iya, ini motif Pucuak Rabuang — benangnya harus sabar ditarik satu per satu.' },
      { speaker: 'Rizal', expression: 'surprised', text: 'Halus sekali polanya, Niniak. Setiap motif songket berarti punya filosofi sendiri, ya?' },
      { speaker: 'Niniak Nur', expression: 'explaining', text: 'Betul, Zal. Pucuak Rabuang melambangkan hidup yang berguna sejak muda sampai tua, seperti bambu.' },
      { speaker: 'Rizal', expression: 'happy', text: 'Indah sekali maknanya, Niniak. Sayang rasanya kalau anak muda sekarang tidak mengenal ini.' },
      { speaker: 'Niniak Nur', expression: 'happy', text: 'Alhamdulillah, senang hati Niniak mendengarnya. Kalau ada waktu, belajarlah juga bersama Aulia di sini.' },
    ],
  },

  // 22. Jorong Sebelah — Nadya
  npc_nadya: {
    npcId: 'nadya',
    lines: [
      { speaker: 'Rizal', expression: 'surprised', text: 'Eh, tunggu — kau juga baru pindah ke sini? Gaya bahasamu kedengaran kayak anak kota.' },
      { speaker: 'Nadya', expression: 'laugh', text: 'Haha, ketahuan ya? Kenalin, gue Nadya. Rumah gue di jorong sebelah, baru ikut nyokap-bokap pulang kampung.' },
      { speaker: 'Rizal', expression: 'happy', text: 'Akhirnya ketemu yang senasib! Aku Rizal. Gimana, sudah berhasil berdamai sama sinyal yang hilang-hilangan?' },
      { speaker: 'Nadya', expression: 'annoyed', text: 'Jangan ditanya, Zal! Gue jalan jauh ke nagari ini salah satunya biar nggak mati gaya di rumah sendirian.' },
      { speaker: 'Rizal', expression: 'confident', text: 'Kalau bosan, di sini lumayan seru kok. Ada sawah, surau, sama warga yang ramai banget kalau sore.' },
      { speaker: 'Nadya', expression: 'happy', text: 'Serius? Ya udah, kapan-kapan lo jadi tour guide gue dong keliling nagari ini. Deal ya, Zal!' },
    ],
  },
};

export type DialogueId = keyof typeof DIALOGUES;
