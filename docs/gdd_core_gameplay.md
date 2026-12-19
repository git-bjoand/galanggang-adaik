# Game Design Document (GDD) — Nagari Pixel: Anak Surau
**Modul 1: Core Gameplay, Dunia Game, & Mini-Games**

| Atribut | Detail |
| :--- | :--- |
| **Judul Kerja** | Nagari Pixel: Anak Surau |
| **Versi Dokumen** | v1.1 |
| **Genre** | 2D Pixel Art Life-Sim, Cultural Adventure, Social AI |
| **Perspektif & Visual** | Top-Down 40° Pixel Art (pedesaan Minangkabau: atap bagonjong, sawah terasering, kincir air) |
| **Platform** | Web Browser (Desktop-first, keyboard + mouse) |
| **Engine & Tools** | Phaser 3, Tiled Map Editor, EasyStar.js (A* Pathfinding) |

---

## 1. Premis & Visi Produk

**Premis:** **Rizal** (16 tahun, SMA kelas 1, Suku Chaniago), anak kota yang bermasalah dengan pergaulan, dikirim orang tuanya saat libur panjang sekolah ke kampung halaman untuk belajar adat sebagai *anak surau* bersama *Inyiak Mamak* sekaligus Pangulu kaumnya (**Datuak Rajo Mudo**) dan nenek kandungnya dari pihak ibu (**Anduang Ros**). Rizal beradaptasi dengan kehidupan nagari, menjalin hubungan sosial dengan 17 warga, dan membantu persiapan puncak acara **Alek Nagari**.

**Tiga Pilar Utama:**
1. **Edukasi Adat yang Terasa di Gameplay:** Nilai *Kato Nan Ampek*, *baso-basi*, *sumbang*, aturan tidur di surau, dan larangan nikah/pacaran *sasuku* diintegrasikan langsung sebagai mekanik game.
2. **AI Gameplay yang Adil:** Mini-game seperti *Sipak Tekong* menggunakan sensor lokal (*Vision Cone* dan *Raycast*) sehingga AI pencari tidak pernah melakukan *cheating* posisi player.
3. **Social AI yang Hidup & Terukur:** Menggabungkan perilaku lokal (jalan-jalan, sapaan cepat, saksi mata gosip) dengan LLM *Structured Output* untuk obrolan bebas, ekspresi avatar dinamis, janjian ketemuan, dan sistem relasi yang terkontrol oleh backend.

---

## 2. Core Gameplay Loop & Siklus Waktu

Satu hari permainan dibagi menjadi **4 fase waktu** yang memengaruhi pencahayaan (*tint* layar), lokasi NPC, dan aktivitas yang tersedia:

| Fase Waktu | Nuansa Visual | Aktivitas Utama & Rutinitas Dunia |
| :--- | :--- | :--- |
| **PAGI** | Cerah hangat, embun sawah | Bangun di Surau, makan di Rumah Gadang, menyapa warga berangkat kerja, *Tanam Padi* bersama Mak Darman, atau jajan di Lapau Tek Yanti. |
| **SIANG** | Terang maksimal | Eksplorasi galeri Rumah Gadang, latihan *Tari Gelombang* bersama Uni Rahmi & Nisa, belajar songket di rumah Niniak Nur. **Nadya** mulai masuk dari jalan desa. |
| **SORE** | Emas jingga (*golden hour*) | Waktu puncak bersosialisasi: *Sipak Tekong* bersama geng Surau, *Malandik* (layangan) di lapangan, *Pacu Kabau*, nongkrong di Lapau, atau janjian jalan sore. |
| **MALAM** | Biru gelap + lampu obor/teras | Latihan *Silek* di halaman Surau bersama Mak Sati, agenda *Meetup* rahasia (rawan *Saksi Mata*), lalu **wajib tidur di Surau** untuk ganti hari. |

### Pemicu Saat Tidur di Surau (End-of-Day Routine)
1. Memulihkan **Stamina** ke 100% dan menaikkan `day + 1`.
2. Mereset kuota kenaikan `daily_gain` (`+6.0`) dan status `greeted_today` untuk seluruh 17 NPC.
3. Mengecek tabel `appointments`: janji yang terlewat otomatis ditandai `MISSED`, menurunkan skor relasi (`-10`), dan menyuntikkan memori kecewa ke NPC terkait.
4. Menyebarkan gosip dari `witnessed_events` ke jaringan Lapau (Uni Fitri) untuk hari berikutnya.
5. Menjalankan **Auto-Save Checkpoint** ke backend (`POST /api/checkpoint/save`).

### Carito Subuh (Sekuens 3-Kedipan Subuh, Cerita Adat & Evaluasi Pemahaman)
Saat Rizal memilih tidur di Surau pada malam hari, transisi menuju hari baru (`Hari + 1`) dijalankan melalui **sekuens sinematik 3 kedipan mata Subuh** di dalam `SurauScene`:

1. **Layar Hitam (Tidur Malam → Subuh, `Hari + 1`):** Stamina pulih ke 100%, rutinitas ganti hari & *auto-save* dieksekusi, lalu muncul narasi transisi Subuh menjelang fajar.
2. **Kedipan 1 — Baru Bangun:** Mata terbuka perlahan dalam cahaya remang Subuh di dalam Surau. **Rizal** dan anak-anak surau (**Farel, Bagas, Rehan, Diki**) sudah terbangun dan berdiri bersiap di area tikar Surau.
3. **Kedipan 2 — Shalat Subuh Berjamaah:** Surau ramai dipadati hampir seluruh warga nagari yang berdiri rapi bersaf menghadap kiblat:
   * **Imam (paling depan):** **Datuak Rajo Mudo**.
   * **Saf Depan (khusus laki-laki):** **Mak Sati, Mak Darman, Uda Hendra, Rizal, Farel, Rehan, Bagas, Diki**.
   * **Saf Belakang (khusus perempuan):** **Anduang Ros, Niniak Nur, Tek Yanti, Uni Fitri, Uni Rahmi, Aulia, Nisa, Intan**.
4. **Kedipan 3 — Berkumpul di Mushala → Mulai *Carito Subuh*:** Cahaya fajar hangat menyinari Surau; jamaah sepuh berangsur pulang sementara **semua pemuda-pemudi** tetap duduk melingkar menghadap **Datuak Rajo Mudo** (**Rizal, Farel, Rehan, Bagas, Diki, Intan, Nisa, Aulia, Uni Rahmi, Uda Hendra**, plus Uni Fitri di sisi samping).
   * **Alur Cerita Deterministik:** **Datuak Rajo Mudo** menyampaikan *carito* (cerita/petuah adat Minangkabau Hari ke-N dari naskah lokal `src/data/caritoSubuh.ts`) secara **statis deterministik** agar substansi budaya tetap akurat dan bebas halusinasi.
   * **Pertanyaan Reflektif Ketik Bebas:** Di akhir sesi, Datuak mengajukan 1 pertanyaan reflektif di kotak dialog yang sama dan dijawab pemain dengan **ketik bebas** (bukan pilihan ganda).
   * **Evaluasi Makna via LLM (`POST /api/carito-eval`):** Jawaban pemain dikirim ke backend untuk dinilai pemahamannya (bukan kecocokan kata persis) dengan 3 status keluaran:
     * `PASS`: Pemain menangkap inti nilai adat → cerita selesai, membuka/melengkapi entri *Buku Adat*, dan memberi bonus `friendship` Datuak (`+3.0`).
     * `PARTIAL`: Jawaban sebagian tepat → Datuak meluruskan atau menambahkan petuah singkat, sesi tetap tuntas (reward parsial `+1.5` / `+1.0`).
     * `RETRY`: Jawaban melenceng atau asal-asalan → Datuak memberi petunjuk halus agar pemain mencoba menjawab ulang.
   * **Mekanik *Soft Gate*:** Pemain tidak pernah mengalami *hard stuck* — jika tetap gagal setelah batas percobaan ulang, Datuak menjelaskan kesimpulannya langsung dan sesi tetap tuntas.
5. **Masuk `06:00 PAGI`:** Sekuens selesai dengan transisi cerah pagi, warga sementara dibersihkan, waktu masuk **`06:00 PAGI`**, dan kontrol penuh kembali ke pemain.

---

## 3. Sistem Stamina, Ekonomi & Ensiklopedia Budaya

* **Stamina (0–100):** Setiap mini-game dan aktivitas fisik (mencangkul, latihan silek, pacu kabau) mengonsumsi 15–25 stamina. Dipulihkan dengan makan di Rumah Gadang (gratis 1x/hari dari Anduang) atau membeli *teh talua*, gorengan, dan kue di **Lapau Tek Yanti**.
* **Uang (`Rp`):** Diperoleh dari hasil panen padi, membantu tugas harian warga, atau memenangkan hadiah *Malandik* dan *Pacu Kabau*. Digunakan untuk membeli makanan Lapau, benang layangan, atau hadiah kecil bagi warga.
* **Buku Adat (Ensiklopedia):** Terbuka secara bertahap saat Rizal berinteraksi dengan objek di dalam Rumah Gadang (foto pahlawan Minang, struktur *Rangkiang*, pakaian adat) atau melalui petuah Datuak dan Niniak Nur. Berfungsi sebagai referensi nyata bagi pemain saat menjawab obrolan adat dengan Aulia atau Datuak.

---

## 4. Spesifikasi Peta Nagari (Tiled Map)

Peta outdoor tunggal (*seamless* dengan transisi pintu untuk interior Rumah Gadang & Surau) disusun dengan **Tiled** berbasis grid tile `32x32 px` (atau `16x16 px` di-scale 2x):

* **Layer Tiled:**
  * `Ground`: Tanah, rumput, air sawah.
  * `Path_Decor`: Jalan setapak, jembatan, kincir air.
  * `Collision_Objects`: Pagar, pohon, dinding rumah (dibaca oleh EasyStar.js dan Raycast).
  * `Roof_Overlay`: Depth di atas sprite karakter agar efek top-down 40° terasa.
  * `Zone_Triggers`: Poligon zona aktivitas NPC & area pintu.
* **Daftar Bangunan & Landmark:**
  1. **Rumah Gadang** (Utara/Pusat Adat — memiliki interior dengan galeri pahlawan & ruang makan).
  2. **Surau / Mushala** (Area tidur pemuda, halaman latihan *Silek*, tempat *auto-save*).
  3. **5 Rumah Warga** (Rumah 1 Kiri Tengah, Rumah 2 Dekat Sawah, Rumah 3 Kanan Atas menyatu dengan **Lapau**, Rumah 4 Kanan Atas 2, Rumah 5 Dekat Rangkiang).
  4. **Lapangan Tengah** (Arena *Sipak Tekong*, *Malandik*, dan titik *Meetup* populer).
  5. **Area Sawah, Kincir Air & Rangkiang** (Arena *Tanam Padi* dan *Pacu Kabau*).
  6. **Gerbang Jalan Masuk Desa** (Titik spawn dan despawn harian untuk tamu dari jorong sebelah).

---

## 5. Struktur Main Quest (Menuju Alek Nagari)

Progres cerita utama berjalan fleksibel (minimal 7 hari permainan hingga puncak acara):

1. **Hari 1 — Perkenalan Nagari:** Datuak menyambut Rizal di Rumah Gadang, menjelaskan aturan tidur di Surau, dan mengenalkan penghuni 5 rumah warga. Rizal berkenalan dengan Mak Sati, geng Surau, dan mulai membuka akses sapaan warga.
2. **Hari 2–3 — Ujian Anak Kota:** Rizal diminta membantu Mak Darman di sawah (*Tanam Padi*), diajak main *Sipak Tekong* oleh Rehan & Farel, dan mulai beririsan dengan **Nadya** di jalur quest.
3. **Hari 4–5 — Persiapan Alek:** Latihan *Silek* malam bersama Mak Sati, latihan *Tari Gelombang* bersama Uni Rahmi & Nisa, serta membantu konsumsi/dekorasi di Lapau & Rumah 4 (Uda Hendra).
4. **Hari 6 — Perlombaan Pra-Alek:** Mengikuti *Malandik* melawan Diki dan *Pacu Kabau* melawan Rehan untuk menghibur warga.
5. **Hari 7+ — Puncak Alek Nagari:** Acara adat digelar di halaman Rumah Gadang dan Lapangan Tengah. Ending dan dialog penutup berubah menyesuaikan skor kedekatan warga, status hubungan romansa (atau status *dunsanak* pasca-twist Nadya), serta kelengkapan Buku Adat.
6. **Milestone Pertengahan — Hari 14 (Twist Sasuku Nadya):** Jika pemain belum menanyakan suku Nadya secara mandiri dan statusnya masih tersembunyi (`suku_revealed === false`) dengan `affection >= 50`, adegan pengungkapan *sasuku* (Chaniago) otomatis terpicu paling lambat pada **Hari 14** (atau lebih cepat begitu `affection >= 80`), agar *plot twist* jatuh pas di pertengahan progres.

---

## 6. Spesifikasi Lengkap 6 Mini-Games

| Mini-Game | Pemberi / Lokasi | Mekanik Gameplay & Kontrol | Kondisi Menang & Reward |
| :--- | :--- | :--- | :--- |
| **1. Sipak Tekong** | Rehan & Farel / Lapangan Tengah (Sore) | Petak umpet kaleng 2D. Player menyepak kaleng, berlari bersembunyi di balik rumah/semak/pagar sebelum AI pencari selesai menghitung, lalu kembali menendang kaleng tanpa terlihat. *(Sistem sapaan otomatis nonaktif saat bermain)*. | Menendang kaleng sebelum tertangkap/disebut AI. Reward: `friendship` geng Surau naik + komentar warga esok hari. |
| **2. Tanam Padi** | Mak Darman / Sawah (Pagi–Siang) | Siklus bertani bertahap: mencangkul petak lumpur (`Space`/`Klik`), membuka aliran kincir air, menanam bibit sesuai ritme, dan memanen saat padi menguning setelah 2 hari. | Minimal 80% petak sawah berhasil panen. Reward: Uang `Rp`, stok beras untuk *Alek*, dan skor Mak Darman. |
| **3. Latihan Silek** | Mak Sati / Halaman Surau (Malam) | *Directional Timing & Counter*. Mak Sati menampilkan kuda-kuda dan arah serangan; player menekan kombinasi arah (`WASD`/Panah) dan tangkis (`Space`) pada jendela waktu yang tepat. | Menyelesaikan 3 rangkaian jurus dengan akurasi minimal 75%. Reward: Membuka jurus adat & respek tinggi Mak Sati. |
| **4. Tari Gelombang** | Uni Rahmi & Nisa / Halaman Rumah Gadang (Siang) | *Rhythm Pattern Game* mengikuti iringan talempong dan gandang. Tombol arah muncul selaras ketukan musik; kesalahan berturut-turut memicu omelan lucu Uni Rahmi. | Mencapai skor harmoni minimal B. Reward: Syarat utama *Alek Nagari* & peningkatan `friendship` Nisa/Uni Rahmi. |
| **5. Malandik** | Diki / Lapangan Tengah (Sore) | Adu layang-layang 2D berbasis tarik-ulur tegangan benang (*tension bar*). Tahan klik/Spasi untuk menarik (memotong benang lawan), lepas untuk mengulur agar benang tidak putus saat angin kencang. | Memutuskan layangan lawan sebelum benang sendiri putus. Reward: Uang jajan, respek Diki, dan akses info gosip bocil. |
| **6. Pacu Kabau** | Mak Darman & Rehan / Lintasan Sawah (Sore) | Balapan kerbau melintasi lintasan lumpur. Player menjaga keseimbangan stamina kerbau (*tap* ritmis, hindari genangan dalam dengan arah kiri-kanan) agar tidak kehabisan napas sebelum garis finis. | Finis urutan pertama melawan Rehan dan Farel. Reward: Hadiah uang besar & reputasi tinggi di seluruh nagari. |

### Detail Teknis AI *Sipak Tekong* (Anti-Cheating)
AI penjaga kaleng (Rehan/Farel) dilarang mengakses koordinat `player.x, player.y` secara langsung untuk mengejar. Deteksi murni menggunakan simulasi indra:
1. **Vision Cone (Kerucut Pandang):** Sudut pandang 70°–90° ke arah hadap sprite AI dengan jarak pandang maksimal `220px`.
2. **Line-of-Sight Raycast:** Jika posisi player masuk ke dalam *Vision Cone*, Phaser menembakkan garis (*ray*) dari AI ke player dan mengecek tabrakan terhadap layer `Collision_Objects` (dinding rumah, pagar, pohon besar). Jika terhalang, AI **tidak melihat** player.
3. **Finite State Machine (FSM) Pencari:**
   * `COUNTING`: Berdiri dekat kaleng, mata tertutup (radius pandang 0).
   * `PATROL`: Bergerak lewat `EasyStar.js` memeriksa titik persembunyian umum (*waypoints*) secara acak.
   * `INVESTIGATE`: Jika player berlari terlalu dekat (`< 65px`, memicu suara langkah) atau terlihat sekilas lalu menghilang, AI menuju **posisi terakhir yang diketahui (*last known position*)**—bukan posisi player saat ini.
   * `CHASE / RETURN_TO_CAN`: Jika Raycast mengonfirmasi visual player jelas, AI meneriakkan nama Rizal lalu berlari balik ke kaleng untuk menggugurkan player.