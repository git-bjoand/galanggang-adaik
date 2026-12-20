import type { CharacterId } from './characters';

export interface CaritoSubuhEntry {
  id: string;
  day: number;
  title: string;
  topic: string;
  expectedPoints: string[];
  lines: Array<{ speaker: string; npcId?: CharacterId; expression?: string; text: string }>;
  question: string;
  retryHint: string;
  softGateConclusion: string;
}

export const CARITO_SUBUH_ENTRIES: CaritoSubuhEntry[] = [
  {
    id: 'carito_day2_alam_takambang',
    day: 2,
    title: 'Alam Takambang Jadi Guru',
    topic: 'Alam Takambang Jadi Guru — belajar kebijaksanaan, kerendahan hati, dan kesabaran dari alam dan sawah',
    expectedPoints: [
      'Belajar kebijaksanaan dan nilai hidup dari alam sekitar',
      'Seperti ilmu padi yang makin berisi makin merunduk (rendah hati)',
      'Sabar mengikuti proses alam, menjaga keseimbangan dan lingkungan',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Alhamdulillah, fajar hari baru sudah menyingsing. Duduk rapatlah, anak-anak surau. Pagi ini Datuak buka Carito Subuh dengan falsafah tua kita: "Alam Takambang Jadi Guru."',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Orang Minang tidak hanya belajar dari buku di sekolah, Ijal. Lihatlah sawah di nagari kita: batang padi yang hampa tegak mendongak sombong, tetapi yang bernas justru merunduk ke bumi.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'thinking',
        text: 'Lihat pula kincir air di tepi bandar. Ia berputar tanpa henti bukan untuk dirinya sendiri, melainkan mengalirkan air agar petak-petak sawah warga tetap hidup dan subur.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'proud',
        text: 'Siapa yang mau membuka mata dan hati pada alam, ia akan belajar rendah hati, sabar menjalani proses, serta memberi manfaat bagi orang banyak.',
      },
    ],
    question:
      'Nah, Buyuang Ijal — menurutmu sendiri, pelajaran apa yang bisa kita ambil dari pepatah "Alam Takambang Jadi Guru" dan contoh batang padi tadi?',
    retryHint:
      'Coba ingat kembali perbandingan batang padi yang berisi dan kincir air tadi, Ijal. Sikap apa yang alam ajarkan kepada kita dalam menjalani hidup?',
    softGateConclusion:
      'Intinya begini, Ijal: "Alam Takambang Jadi Guru" mengajarkan kita belajar dari tanda-tanda alam — makin berilmu makin rendah hati seperti padi yang berisi, serta sabar dan bermanfaat bagi sesama.',
  },
  {
    id: 'carito_day3_kato_nan_ampek',
    day: 3,
    title: 'Kato Nan Ampek',
    topic: 'Kato Nan Ampek — tata krama berbicara Minangkabau (Kato Mandaki, Manurun, Mandata, Malereang)',
    expectedPoints: [
      'Menyesuaikan cara bicara dan sopan santun dengan lawan bicara',
      'Kato Mandaki: berbicara hormat dan santun kepada orang yang lebih tua',
      'Kato Manurun kepada yang lebih muda, Kato Mandata kepada sebaya, dan Kato Malereang dengan kiasan halus kepada yang disegani',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Pagi ini kita bahas pagar pergaulan di nagari, yaitu "Kato Nan Ampek" — empat aturan bertutur kata dalam adat Minangkabau.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'stern',
        text: 'Pertama, Kato Mandaki: bahasa yang sopan, merendah, dan penuh hormat kepada yang lebih tua — seperti kepada Anduang, Mak Sati, atau mamakmu. Jangan pernah memakai bahasa kasar atau sembarangan.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Kedua, Kato Manurun: tutur kasih sayang dan membimbing kepada yang lebih muda. Ketiga, Kato Mandata: bahasa akrab dan setara kepada teman sebaya di surau.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'thinking',
        text: 'Keempat, Kato Malereang: bicara berkias dan halus kepada orang yang disegani agar tidak melukai perasaan. Ingat, budi bahasa seseorang tampak dari bagaimana ia menempatkan kata.',
      },
    ],
    question:
      'Coba jelaskan dengan bahasamu sendiri, Ijal: mengapa kita perlu menjaga Kato Nan Ampek — terutama Kato Mandaki — saat bergaul di nagari?',
    retryHint:
      'Pikirkan bagaimana bedanya cara berbicara kepada orang tua, teman sebaya, dan yang lebih muda, Ijal. Mengapa sopan santun tutur kata itu penting?',
    softGateConclusion:
      'Catat baik-baik, Ijal: Kato Nan Ampek melatih kita menempatkan tutur kata sesuai lawan bicara — hormat pada yang tua (Mandaki), sayang pada yang muda (Manurun), akrab pada sebaya (Mandata), dan halus berkias pada yang disegani (Malereang).',
  },
  {
    id: 'carito_day4_abs_sbk',
    day: 4,
    title: 'Adat Basandi Syarak, Syarak Basandi Kitabullah',
    topic: 'Adat Basandi Syarak, Syarak Basandi Kitabullah — harmoni adat, iman, dan disiplin hidup anak surau',
    expectedPoints: [
      'Adat Minangkabau berlandaskan ajaran agama Islam (syarak) dan Al-Quran (Kitabullah)',
      'Surau adalah tempat belajar ibadah, akhlak, disiplin, dan kehidupan bermasyarakat',
      'Menjaga adab, rasa malu (sumbang), serta tanggung jawab dalam keseharian',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'reading',
        text: 'Anak-anakku, kalian tahu kenapa pemuda Minang sejak dulu dididik tidur dan mengaji di surau? Karena hidup kita berpijak pada "Adat Basandi Syarak, Syarak Basandi Kitabullah."',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Artinya, segala aturan adat yang kita pegang bersandar pada syariat agama, dan syariat itu bersumber dari Kitabullah. Syarak mangato, adat mamakai — agama memberi tuntunan, adat melaksanakannya dalam keseharian.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Di surau inilah kalian ditempa: bangun sebelum Subuh, berjamaah, belajar silek dan mengaji, serta menjaga diri dari perbuatan sumbang yang memalukan kaum.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'proud',
        text: 'Ilmu yang tinggi tanpa iman dan adab ibarat rumah gadang tanpa tonggak tua — mudah goyah diterpa angin zaman.',
      },
    ],
    question:
      'Menurut pemahamanmu, Ijal, apa makna "Adat Basandi Syarak, Syarak Basandi Kitabullah" bagi kehidupan kita sebagai anak surau sehari-hari?',
    retryHint:
      'Hubungkan antara aturan adat, ajaran agama, dan kebiasaan disiplin serta menjaga adab di surau ya, Ijal.',
    softGateConclusion:
      'Ingatlah selalu, Ijal: adat dan agama di Minangkabau berjalan seiring. Sebagai anak surau, kita menjaga ibadah, disiplin, adab, dan menjauhi perbuatan sumbang di mana pun berada.',
  },
  {
    id: 'carito_day5_matrilineal_sasuku',
    day: 5,
    title: 'Matrilineal & Larangan Sasuku',
    topic: 'Sistem Matrilineal Minangkabau dan larangan pacaran atau menikah sasuku karena dianggap dunsanak sedarah',
    expectedPoints: [
      'Garis keturunan dan suku di Minangkabau diturunkan dari pihak ibu (matrilineal)',
      'Orang yang satu suku (sasuku) dianggap saudara sekandung/dunsanak',
      'Dilarang berpacaran atau menikah dengan orang yang sasuku, sehingga perlu tahu asal-usul dan suku kenalan',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Pagi ini Datuak ingin berpesan hal yang sangat mendasar di kampung kita, terutama bagi kalian pemuda-pemudi yang mulai dewasa: tentang garis keturunan matrilineal dan aturan suku.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'thinking',
        text: 'Di Minangkabau, suku turun dari garis ibu — bukan dari ayah. Karena ibumu dan Anduang Ros bersuku Chaniago, maka engkau pun bersuku Chaniago, Ijal.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'stern',
        text: 'Segala orang yang satu suku dengan kita adalah dunsanak — saudara sendiri, walau datang dari jorong sebelah atau baru pulang dari rantau. Karena itu, pantang keras dalam adat menjalin kasih atau menikah dengan orang yang sasuku.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Maka sebelum hati terlanjur jauh kepada seseorang, biasakan bertanya asal-usul dan sukunya. Jangan sampai baru tersadar di ujung jalan bahwa ia rupanya saudara satu suku sendiri.',
      },
    ],
    question:
      'Coba ulangi dengan katamu sendiri, Ijal: dari mana suku seseorang berasal di Minangkabau, dan mengapa kita dilarang berpacaran atau menikah dengan orang yang sasuku?',
    retryHint:
      'Ingat dua poin utamanya, Ijal: garis keturunan suku turun dari siapa, dan dianggap sebagai apa orang yang satu suku dengan kita?',
    softGateConclusion:
      'Pegang erat pesan Datuak ini, Ijal: suku turun dari garis ibu (matrilineal), dan semua yang sasuku adalah dunsanak kita sendiri. Karena itu, pantang merajut asmara dengan yang sasuku — selalu kenali asal-usul sebelum melangkah jauh.',
  },
  {
    id: 'carito_day6_dima_bumi_dipijak',
    day: 6,
    title: 'Dima Bumi Dipijak, Di Situ Langik Dijujuang',
    topic: 'Dima Bumi Dipijak Di Situ Langik Dijujuang — rendah hati, menghargai adat setempat, dan etika perantau',
    expectedPoints: [
      'Menghormati dan menyesuaikan diri dengan adat serta aturan di tempat kita berada',
      'Tidak sombong membawa kebiasaan kota/asal saat tinggal di nagari',
      'Rendah hati, mudah beradaptasi, dan membawa nama baik keluarga serta kampung halaman',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Ijal, engkau datang dari Jakarta ke nagari ini, persis seperti perantau Minang yang melangkah ke negeri orang. Untuk itu, ada satu pegangan tua: "Dima Bumi Dipijak, Di Situ Langik Dijujuang."',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Di mana pun kaki kita berpijak, di situlah adat dan aturan setempat wajib kita hormati. Jangan pernah merasa lebih tinggi karena datang dari kota besar, atau meremehkan kebiasaan warga kampung.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'thinking',
        text: 'Kalau kita datang dengan hati terbuka, mau menyapa, mendengar, dan ikut membantu, pintu hati orang-orang di tempat baru akan terbuka lebar menerima kita sebagai keluarga.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'happy',
        text: 'Datuak lihat engkau mulai kerasan di sini. Pertahankan sikap rendah hati itu, baik di nagari ini maupun kelak saat engkau merantau lagi.',
      },
    ],
    question:
      'Menurutmu, Ijal, bagaimana wujud nyata sikap "Dima Bumi Dipijak, Di Situ Langik Dijujuang" saat kita tinggal di lingkungan atau kampung yang baru?',
    retryHint:
      'Bayangkan bagaimana seharusnya sikap seseorang ketika tinggal di tempat baru, Ijal — apakah memaksakan kebiasaan lama atau menghormati adat setempat?',
    softGateConclusion:
      'Benar sekali jika kita ringkas begini, Ijal: "Dima Bumi Dipijak, Di Situ Langik Dijujuang" berarti rendah hati, menghormati adat setempat, dan berbaur tulus di mana pun kita berada.',
  },
  {
    id: 'carito_day7_gotong_royong_alek',
    day: 7,
    title: 'Gotong Royong & Semangat Alek Nagari',
    topic: 'Gotong Royong dan Semangat Alek Nagari — barek samo dipikua, ringan samo dijinjiang',
    expectedPoints: [
      'Kebersamaan dan saling membantu (barek samo dipikua, ringan samo dijinjiang)',
      'Alek Nagari sukses karena kerja sama seluruh warga dan pemuda-pemudi',
      'Mengutamakan kepentingan bersama, musyawarah, dan persatuan nagari',
    ],
    lines: [
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'happy',
        text: 'Alhamdulillah, suasana nagari makin hangat menjelang Alek Nagari! Pagi ini Datuak ingin mengingatkan petuah kebersamaan kita: "Barek samo dipikua, ringan samo dijinjiang."',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'explaining',
        text: 'Yang berat sama-sama dipikul, yang ringan sama-sama dijinjing. Sebuah helat besar seperti Alek Nagari tidak akan pernah berdiri oleh tenaga satu orang saja.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'warm',
        text: 'Ada yang mengolah sawah, ada yang menenun songket, ada yang menyiapkan lapau, dan kalian pemuda-pemudi berlatih silek serta tari gelombang. Semua peran sama mulianya.',
      },
      {
        speaker: 'Datuak Rajo Mudo',
        npcId: 'datuak_rajo_mudo',
        expression: 'proud',
        text: 'Ketika ego dikesampingkan dan semua bahu-membahu, pekerjaan seberat apa pun terasa ringan, dan rasa persaudaraan di nagari makin erat.',
      },
    ],
    question:
      'Menjelang Alek Nagari ini, Ijal, apa arti pepatah "Barek samo dipikua, ringan samo dijinjiang" bagimu dan teman-teman di nagari?',
    retryHint:
      'Ingat bagaimana setiap warga punya peran masing-masing untuk menyukseskan Alek Nagari, Ijal. Nilai kebersamaan apa yang ditekankan pepatah itu?',
    softGateConclusion:
      'Itulah kekuatan nagari kita, Ijal: "Barek samo dipikua, ringan samo dijinjiang" — bergotong royong, saling membantu tanpa memandang kecil-besarnya peran demi persatuan dan suksesnya Alek Nagari.',
  },
];

export function getCaritoForDay(day: number): CaritoSubuhEntry {
  const normalizedDay = Number.isFinite(day) ? Math.max(2, Math.floor(day)) : 2;
  if (normalizedDay > 7) return CARITO_SUBUH_ENTRIES[normalizedDay < 15 ? 2 : normalizedDay < 22 ? 4 : 5];
  const idx = (normalizedDay - 2) % CARITO_SUBUH_ENTRIES.length;
  return CARITO_SUBUH_ENTRIES[idx];
}
