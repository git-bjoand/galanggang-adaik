# Catatan Migrasi Sistem Waktu (`advanceTimeOfDay()` → Real-Time 60 Detik/Jam)

Dokumen ini menjadi catatan cadangan apabila suatu saat sistem waktu ingin dikembalikan (*rollback*) ke mode lama berbasis lompatan fase per aktivitas, atau dijadikan mode hybrid.

---

## 1. Perbandingan Dua Mode Waktu

| Aspek | Mode Lama (Activity-Jump) | Mode Baru (Real-Time 60 dtk/jam) |
| :--- | :--- | :--- |
| **Laju waktu** | Diam di tempat; hanya maju saat selesai mini-game / setor gabah | `1 jam in-game = 60 detik real-time` (`1 menit = 1000 ms`) saat eksplorasi di `OutdoorScene` |
| **Fungsi utama** | `gameState.advanceTimeOfDay()` | `gameState.tickClock(deltaMs, cap)` & `gameState.advanceMinutes(mins, cap)` |
| **Tampilan HUD** | `HARI 1 - PAGI` | `HARI 1 • 06:00 PAGI` (tampil per kelipatan 10 menit) |
| **Interior & Modal** | Tidak berpengaruh | Dijeda otomatis di `RumahGadangScene`, `SurauScene`, saat modal/dialog terbuka, atau saat mini-game |
| **Tengah malam (`24:00`)** | Tidak ada; mentok di `MALAM` sampai tidur | Pukul `24:00` (jika tidak ditahan story) otomatis ketiduran/pingsan ke `SurauScene` dengan stamina `70%` |
| **Kondisi Quest / Story** | Manual | Didukung lewat `questFlags` (`storyTimeLock`, `storyTimeCapMinute`, `allow_all_hours`, `<activity>_anytime`) di `src/data/timeRules.ts` |

---

## 2. Daftar Titik Pemanggil Lama `advanceTimeOfDay()`

Sebelum bermigrasi ke `advanceMinutes()`, `gameState.advanceTimeOfDay()` dipanggil di **6 titik** berikut:
1. `src/scenes/OutdoorScene.ts` — `interactRangkiang()` (setor gabah ke Rangkiang)
2. `src/scenes/OutdoorScene.ts` — `finishSipakMatch()` (selesai Sipak Tekong Phase 2)
3. `src/scenes/TariGelombangScene.ts` — `endSong()` & `returnToNagari()`
4. `src/scenes/PacuKabauScene.ts` — `finishRace()` & `returnToNagari()`
5. `src/scenes/LandikScene.ts` — `finishMatch()` & `returnToNagari()`
6. `src/scenes/SilekScene.ts` — `finishMatch()` & `returnToNagari()`

---

## 3. Cara Mengembalikan (Rollback) ke Mode `advanceTimeOfDay()`

Metode `advanceTimeOfDay()` **tetap dipertahankan** di `src/state/GameState.ts` agar rollback bisa dilakukan cepat tanpa merombak struktur `GameSaveData`:

1. Di `src/scenes/OutdoorScene.ts`:
   - Nonaktifkan pemanggilan `gameState.tickClock(delta, ...)` di `update()`.
   - Nonaktifkan pengecekan `canStartActivity()` jika ingin semua mini-game selalu terbuka kapan saja.
   - Ganti kembali `gameState.advanceMinutes(...)` di `interactRangkiang()` dan `finishSipakMatch()` menjadi `gameState.advanceTimeOfDay()`.
2. Di `TariGelombangScene.ts`, `PacuKabauScene.ts`, `LandikScene.ts`, dan `SilekScene.ts`:
   - Ganti `gameState.advanceMinutes(...)` kembali menjadi `gameState.advanceTimeOfDay()`.
3. *(Opsional)* Di `src/scenes/UIScene.ts`:
   - Ubah format `dayTimeText` dari `HARI X • HH:MM FASE` kembali ke `HARI X - FASE`.
