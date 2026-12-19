# Nagari Pixel: Anak Surau

**Nagari Pixel: Anak Surau** adalah game **2D Pixel Art Life-Sim, Cultural Adventure, & Social AI** berlatar pedesaan Minangkabau. Dibangun dengan **Phaser 3**, **TypeScript**, **Vite**, dan **EasyStar.js**, game ini memadukan nilai adat Minangkabau ke dalam gameplay harian, mini-game tradisional, serta interaksi sosial warga nagari.

---

## Cerita & Premis

**Rizal** (16 tahun, SMA kelas 1, Suku **Chaniago**) adalah anak kota yang dikirim orang tuanya ke kampung halaman saat libur panjang sekolah untuk belajar adat sebagai *anak surau*. Tinggal di bawah bimbingan *Inyiak Mamak* sekaligus Pangulu kaumnya (**Datuak Rajo Mudo**) dan nenek kandungnya (**Anduang Ros**), Rizal harus beradaptasi dengan kehidupan nagari, mematuhi tata krama *Kato Nan Ampek*, menjalin relasi dengan **17 warga nagari**, dan ikut menyukseskan puncak acara **Alek Nagari**.

---

## Karakter (MC + 17 NPC)

Sistem kekerabatan mengikuti garis keturunan **matrilineal Minangkabau** (suku diturunkan dari ibu).

### Tokoh Utama (MC)

| Nama | Umur | Suku | Peran |
| :--- | :---: | :--- | :--- |
| **Rizal** | 16 | Chaniago | Anak kota yang belajar adat sebagai *anak surau*; makan di Rumah Gadang, tidur di Surau. |

### 4 Karakter Cewek

| Nama | Umur | Suku | Hunian & Peran |
| :--- | :---: | :--- | :--- |
| **Intan** ★ | 15 | Sikumbang | Rumah 1 — Adik kelas SMP yang ceria, sering bantu antar kue ke Lapau dan nonton layangan. |
| **Nisa** ★ | 16 | Koto | Rumah 3 + Lapau — Sebaya Rizal, membantu ibunya di Lapau dan ikut latihan *Tari Gelombang*. |
| **Aulia** ★ | 18 | Piliang | Rumah 5 — Kakak kelas (*gap year*), belajar tenun songket dan gemar riset sejarah Minang. |
| **Nadya** | 16 | `???` | Jorong Sebelah — Anak kota baru pulang yang langsung akrab dengan Rizal; menyimpan rahasia adat tersendiri. |

*(★ = karakter romanceable)*

### Keluarga Inti & Surau

| Nama | Umur | Suku | Hunian & Peran |
| :--- | :---: | :--- | :--- |
| **Datuak Rajo Mudo** | 68 | Chaniago | Rumah Gadang — *Inyiak Mamak* / Pangulu kaum Rizal yang tegas dan sarat *petatah-petitih*. |
| **Anduang Ros** | 64 | Chaniago | Rumah Gadang — Nenek kandung Rizal dari pihak ibu (adik kandung Datuak). |
| **Mak Sati** | 58 | Bodi | Surau — Penjaga Surau sekaligus guru *silek* yang disiplin. |

### Geng Surau

| Nama | Umur | Suku | Hunian & Peran |
| :--- | :---: | :--- | :--- |
| **Farel** | 17 | Jambak | Surau — Anak kota titipan, senior geng Surau yang tengil namun loyal. |
| **Rehan** | 16 | Tanjung | Rumah 2 *(tidur di Surau malam)* — Anak Mak Darman, hiperaktif dan kompetitif. |
| **Bagas** | 14 | Malayu | Surau — Anak kota titipan yang introvert, menjadi informan jadwal warga. |
| **Diki** | 12 | Sikumbang | Rumah 1 *(tidur di Surau malam)* — Adik Intan & Uni Fitri, bocil jago adu layangan. |

### Warga Nagari Lainnya

| Nama | Umur | Suku | Hunian & Peran |
| :--- | :---: | :--- | :--- |
| **Tek Yanti** | 43 | Koto | Rumah 3 + Lapau — Ibu Nisa sekaligus pemilik Lapau Minang. |
| **Uni Fitri** | 30 | Sikumbang | Rumah 1 — Kakak sulung Intan & Diki; pusat gosip nagari. |
| **Mak Darman** | 50 | Guci | Rumah 2 — Ayah Rehan (*urang sumando*), penggarap sawah yang pekerja keras. |
| **Uni Rahmi** | 25 | Chaniago | Rumah 4 — Kakak sepupu *sasuku* Rizal dan pelatih *Tari Gelombang*. |
| **Uda Hendra** | 27 | Jambak | Rumah 4 — Suami (*sumando*) Uni Rahmi, mentor realistis bagi Rizal. |
| **Niniak Nur** | 61 | Piliang | Rumah 5 — Nenek Aulia, pengrajin songket dan penjaga tradisi. |

---

## Fitur Utama & 6 Mini-Games

### Fitur Inti
- **Siklus Waktu 4 Fase (`PAGI`, `SIANG`, `SORE`, `MALAM`)** yang mengubah pencahayaan dunia, rutinitas NPC, dan aktivitas harian; tidur di Surau mengakhiri hari dan memulihkan stamina.
- **Edukasi Adat dalam Gameplay:** Tata krama *Kato Nan Ampek*, *baso-basi* sapaan jalan, larangan *sumbang* & *sasuku*, serta **Buku Adat (Ensiklopedia Budaya Minangkabau)** di Rumah Gadang.
- **Social AI & Relasi Warga:** Interaksi 3 lapis (sapaan cepat di jalan, obrolan bebas berbasis LLM dengan ekspresi avatar dinamis, serta *Main Quest* deterministik), agenda ketemuan (*meetup*), dan sistem saksi mata / gosip.
- **Audio Prosedural Minang:** BGM pentatonis bernuansa *Talempong* dan SFX disintesis langsung lewat Web Audio API.

### 6 Mini-Games Tradisional
1. **Sipak Tekong** *(Lapangan Tengah — Rehan & Farel)*: Petak umpet kaleng dengan AI anti-cheating berbasis *Vision Cone*, *Line-of-Sight Raycast*, pendengaran, dan pathfinding A* (`EasyStar.js`).
2. **Tanam Padi** *(Sawah & Kincir Air — Mak Darman)*: Siklus bertani lengkap mulai dari mencangkul, menanam bibit, membuka kincir air, hingga panen dan menyetor gabah ke *Rangkiang*.
3. **Latihan Silek** *(Halaman Surau — Mak Sati)*: Tantangan ketepatan arah dan tangkisan (*directional timing & sequence*) mengikuti jurus kuda-kuda guru silek.
4. **Tari Gelombang** *(Halaman Rumah Gadang — Uni Rahmi & Nisa)*: Mini-game ritme mengikuti ketukan *talempong* dan *gandang*.
5. **Malandik** *(Lapangan Tengah — Diki)*: Adu layang-layang dengan mekanik tarik-ulur tegangan benang (*tension bar*).
6. **Pacu Kabau** *(Lintasan Sawah — Mak Darman & Rehan)*: Balapan sepasang kerbau di lintasan lumpur sawah.

---

## Cara Menjalankan

Pastikan **Node.js** (v18+ disarankan) sudah terpasang, lalu jalankan di direktori proyek:

```bash
# 1. Install dependencies
npm install

# 2. Jalankan development server (Vite)
npm run dev

# 3. Build produksi (cek TypeScript + bundle Vite)
npm run build

# 4. Preview hasil build (opsional)
npm run preview

# 5. Verifikasi logika inti (opsional)
npm run verify
```

---

## Dokumentasi Proyek

Dokumen desain dan spesifikasi lengkap tersedia di folder [`docs/`](docs/):

- [`docs/gdd_core_gameplay.md`](docs/gdd_core_gameplay.md) — **Modul 1:** Core gameplay loop, siklus waktu, ekonomi, peta nagari, struktur *Main Quest*, dan spesifikasi 6 mini-games.
- [`docs/social_ai_npc_roster.md`](docs/social_ai_npc_roster.md) — **Modul 2:** Roster lengkap 17 NPC, silsilah matrilineal, 3 lapis interaksi, sistem skor relasi, mekanik Nadya, *meetup*, dan sistem gosip.
- [`docs/tech_infrastructure_spec.md`](docs/tech_infrastructure_spec.md) — **Modul 3:** Arsitektur Docker (3 shared containers), skema PostgreSQL, keamanan multi-player, dan kontrak API LLM.
