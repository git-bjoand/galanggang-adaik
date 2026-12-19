export interface CultureEntry {
  id: string;
  title: string;
  subtitle: string;
  category: 'pakaian' | 'pahlawan' | 'adat' | 'musik' | 'arsitektur';
  textureKey: string;
  description: string;
  funFact: string;
  hasAdatPreview?: boolean;
}

export const CULTURE_ENTRIES: readonly CultureEntry[] = [
  {
    id: 'pakaian_adat',
    title: 'Pakaian Adat Minangkabau',
    subtitle: 'Baju Kurung Basiba, Tangkuluak Tanduak, Saluak & Songket',
    category: 'pakaian',
    textureKey: 'culture-pakaian_adat',
    description:
      'Busana tradisional Bundo Kanduang terdiri dari Baju Kurung Basiba yang longgar dan anggun, penutup kepala Tangkuluak Tanduak menyerupai atap gonjong, serta kain Songket Pandai Sikek bertenun benang emas. Kaum laki-laki mengenakan Saluak atau Deta, baju teluk belanga hitam, dan sarung songket.',
    funFact:
      'Bentuk Tangkuluak Tanduak melambangkan tanduk kerbau sekaligus kehormatan perempuan sebagai penjaga harta pusaka Minangkabau.',
    hasAdatPreview: true,
  },
  {
    id: 'hero_hatta',
    title: 'Drs. Mohammad Hatta',
    subtitle: 'Proklamator & Bapak Koperasi Indonesia (Bukittinggi, 1902)',
    category: 'pahlawan',
    textureKey: 'culture-hero_hatta',
    description:
      'Lahir di Bukittinggi, Bung Hatta adalah Wakil Presiden pertama Republik Indonesia dan tokoh pergerakan kemerdekaan yang dikenal disiplin, jujur, dan teguh pada prinsip kerakyatan serta ekonomi koperasi.',
    funFact:
      'Sejak muda, Bung Hatta gemar membaca dan pernah membawa peti-peti berisi ribuan buku ke tempat pengasingannya.',
  },
  {
    id: 'hero_bonjol',
    title: 'Tuanku Imam Bonjol',
    subtitle: 'Pahlawan Perang Padri (Bonjol, Pasaman, 1772)',
    category: 'pahlawan',
    textureKey: 'culture-hero_bonjol',
    description:
      'Bernama asli Muhammad Shahab, Tuanku Imam Bonjol memimpin perjuangan rakyat Minangkabau melawan kolonialisme Belanda dalam Perang Padri (1803–1837) dari benteng pertahanan di Bukit Tajadi, Bonjol.',
    funFact:
      'Semangat musyawarah Perang Padri melahirkan konsensus luhur: "Adat basandi syarak, syarak basandi Kitabullah."',
  },
  {
    id: 'hero_rasuna',
    title: 'Hj. Rangkayo Rasuna Said',
    subtitle: 'Singa Betina Pergerakan Kemerdekaan (Maninjau, 1910)',
    category: 'pahlawan',
    textureKey: 'culture-hero_rasuna',
    description:
      'Orator ulung dan jurnalis asal Danau Maninjau yang gigih memperjuangkan kemerdekaan Indonesia serta emansipasi pendidikan bagi kaum perempuan melalui surat kabar Raya dan organisasi PERMI.',
    funFact:
      'Keberanian pidatonya melawan penjajahan membuatnya menjadi salah satu tokoh perempuan pertama yang dipenjara karena delik bicara.',
  },
  {
    id: 'hero_rohana',
    title: 'Rohana Kudus',
    subtitle: 'Jurnalis Perempuan Pertama Indonesia (Koto Gadang, 1884)',
    category: 'pahlawan',
    textureKey: 'culture-hero_rohana',
    description:
      'Pendiri sekolah Kerajinan Amai Setia di Koto Gadang dan pemimpin redaksi surat kabar perempuan pertama di Indonesia, Soenting Melajoe (1912), yang membuka jalan literasi bagi perempuan Nusantara.',
    funFact:
      'Keterampilan menyulam, membaca, dan menulis yang ia ajarkan membantu perempuan Minang mandiri secara ekonomi.',
  },
  {
    id: 'hero_agus_salim',
    title: 'H. Agus Salim',
    subtitle: 'The Grand Old Man — Diplomat Ulung (Koto Gadang, 1884)',
    category: 'pahlawan',
    textureKey: 'culture-hero_agus_salim',
    description:
      'Diplomat karismatik yang menguasai lebih dari tujuh bahasa asing dan berjasa besar meraih pengakuan kedaulatan Republik Indonesia di forum internasional dan negara-negara Timur Tengah.',
    funFact:
      'Dikenal hidup sangat sederhana meski menjabat Menteri Luar Negeri, dengan prinsip "Leiden is lijden" (memimpin adalah menderita).',
  },
  {
    id: 'hero_sjahrir',
    title: 'Sutan Sjahrir',
    subtitle: 'Perdana Menteri Pertama RI (Padang Panjang, 1909)',
    category: 'pahlawan',
    textureKey: 'culture-hero_sjahrir',
    description:
      'Pemikir demokrasi dan perintis diplomasi kemerdekaan Indonesia. Sutan Sjahrir memimpin kabinet parlementer pertama Republik Indonesia dan memperjuangkan kedaulatan di Dewan Keamanan PBB.',
    funFact:
      'Di usia 36 tahun, Sutan Sjahrir tercatat sebagai salah satu perdana menteri termuda di dunia pada masanya.',
  },
  {
    id: 'carano_sirih',
    title: 'Carano & Siriah',
    subtitle: 'Simbol Penyambutan Tamu & Adat Baso-Basi',
    category: 'adat',
    textureKey: 'culture-carano_sirih',
    description:
      'Carano adalah wadah kuningan berkaki yang berisi daun sirih, pinang, gambir, kapur, dan tembakau. Menyorongkan carano dalam Tari Pasambahan adalah lambang ketulusan hati dan penghormatan tertinggi kepada tamu.',
    funFact:
      'Perpaduan rasa sirih, pinang, kapur, dan gambir melambangkan keharmonisan masyarakat meski berbeda karakter.',
  },
  {
    id: 'alat_musik',
    title: 'Alat Musik Tradisional Minang',
    subtitle: 'Talempong, Saluang, dan Gandang',
    category: 'musik',
    textureKey: 'culture-alat_musik',
    description:
      'Talempong berupa bonang kecil berbahan kuningan yang dimainkan berpasangan (pacik atau duduak) menghasilkan irama rancak. Saluang adalah seruling bambu talang dengan teknik napas bersambung, diiringi tabuhan dinamis Gandang Tambua atau Gandang Tasa.',
    funFact:
      'Irama Talempong Pacik yang rancak selalu mengiringi arak-arakan adat, Tari Gelombang, dan pesta nagari.',
  },
  {
    id: 'tonggak_tuo',
    title: 'Tonggak Tuo & Ukiran Rumah Gadang',
    subtitle: 'Arsitektur Tahan Gempa & Filosofi Alam Takambang Jadi Guru',
    category: 'arsitektur',
    textureKey: 'culture-tonggak_tuo',
    description:
      'Tonggak Tuo adalah tiang utama Rumah Gadang yang dipasang pertama kali dengan upacara adat. Struktur pasak kayu tanpa paku dan batu sandi membuat Rumah Gadang lentur terhadap gempa, sementara ukiran seperti Kaluak Paku dan Pucuak Rabuang penuh nasihat hidup.',
    funFact:
      'Motif "Pucuak Rabuang" (rebung bambu) berarti berguna sejak muda hingga tua—seperti rebung yang enak dimakan dan bambu tua yang kokoh.',
  },
];

export function getCultureEntry(id: string): CultureEntry | undefined {
  return CULTURE_ENTRIES.find((entry) => entry.id === id);
}
