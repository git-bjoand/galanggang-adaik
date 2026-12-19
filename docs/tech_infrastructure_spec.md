# Technical & Infrastructure Specification — Nagari Pixel: Anak Surau

**Modul 3: Arsitektur Docker, Database, Keamanan Multi-Player, & Kontrak API LLM**

## 1. Arsitektur Deployment (Docker Compose — 3 Shared Containers)

Pola *1 container per user* **tidak digunakan** karena Phaser 3 dieksekusi di browser player (*client-side*), sedangkan pembuatan container per akun berisiko *Out of Memory* (50–150 MB RAM per user), memperpanjang waktu login, dan membuka celah keamanan kritis pada akses `docker.sock`.

Sistem dideploy menggunakan **Docker Compose** berisi **3 container bersama** yang melayani seluruh pemain secara bersamaan dengan isolasi data penuh di level database:

```
[Browser Player A] ──┐
[Browser Player B] ──┼──► [Container 1: nagari-frontend (Nginx / Phaser 3)]
[Browser Player N] ──┘              │
                                    ▼ (HTTPS + JWT Bearer Token)
                         [Container 2: nagari-backend (Node.js + Express)]
                            │                                   │
                            ▼ (Query WHERE user_id = JWT.id)    ▼ (Stateless HTTPS Proxy)
                 [Container 3: nagari-db (PostgreSQL)]    [External LLM API]

```

| Container | Image / Stack | Resource Limit Awal | Tanggung Jawab | 
| ----- | ----- | ----- | ----- | 
| **`nagari-frontend`** | `nginx:alpine` (Static Build Vite + Phaser 3) | 0.25 CPU / 128 MB RAM | Menyajikan bundle Phaser 3, peta Tiled, aset pixel art, dan HTML/CSS Chat Overlay. | 
| **`nagari-backend`** | `node:20-alpine` (Express + JWT + Rate Limiter) | 0.50 CPU / 256 MB RAM | Autentikasi, save/load checkpoint, kalkulasi skor *server-authoritative*, dan proxy API LLM (API key aman di `.env`). | 
| **`nagari-db`** | `postgres:16-alpine` *(volume persisten)* | 0.50 CPU / 256 MB RAM | Penyimpanan terisolasi akun, checkpoint harian, state 17 NPC per user, dan jadwal janjian. | 

## 2. Skema Database Relasional (PostgreSQL)

```
CREATE TABLE users (
  id              SERIAL PRIMARY KEY,
  username        VARCHAR(32) UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE checkpoints (
  user_id           INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  day               INTEGER NOT NULL DEFAULT 1,
  time_of_day       VARCHAR(16) NOT NULL DEFAULT 'PAGI',
  money             INTEGER NOT NULL DEFAULT 25000,
  stamina           INTEGER NOT NULL DEFAULT 100,
  quest_flags_json  JSONB NOT NULL DEFAULT '{}',
  paddy_state_json  JSONB NOT NULL DEFAULT '{}',
  culture_book_json JSONB NOT NULL DEFAULT '[]',
  updated_at        TIMESTAMP DEFAULT NOW()
);

CREATE TABLE npc_states (
  user_id               INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  npc_id                VARCHAR(32) NOT NULL,
  has_met               BOOLEAN NOT NULL DEFAULT FALSE,
  friendship            NUMERIC(5,1) NOT NULL DEFAULT 0.0,
  affection             NUMERIC(5,1) NOT NULL DEFAULT 0.0,
  daily_gain            NUMERIC(4,1) NOT NULL DEFAULT 0.0,
  greeted_today         BOOLEAN NOT NULL DEFAULT FALSE,
  suku_revealed         BOOLEAN NOT NULL DEFAULT FALSE,
  memories_json         JSONB NOT NULL DEFAULT '[]',
  witnessed_events_json JSONB NOT NULL DEFAULT '[]',
  PRIMARY KEY (user_id, npc_id)
);

CREATE TABLE appointments (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  npc_id          VARCHAR(32) NOT NULL,
  location        VARCHAR(48) NOT NULL,
  day             INTEGER NOT NULL,
  time_of_day     VARCHAR(16) NOT NULL,
  status          VARCHAR(16) NOT NULL DEFAULT 'PENDING' -- PENDING, DONE, MISSED
);

```

## 3. Keamanan Multi-Player, Isolasi Chat, & Anti-Abuse

1. **Autentikasi & Otorisasi Ketat:**

   * Registrasi/login memakai `username` unik + Password/PIN (di-hash `bcrypt` minimal 10 rounds).

   * Backend menerbitkan **JWT Token** (masa aktif 7 hari).

   * Setiap endpoint dilindungi middleware `verifyToken`. Backend **dilarang membaca `user_id` dari `req.body`**—seluruh query database wajib menggunakan `req.user.id` hasil verifikasi kriptografi JWT.

2. **Isolasi Chat LLM (*Stateless Guarantee*):**

   * API LLM bersifat *stateless* (tidak menyimpan memori antar-request).

   * Backend **dilarang** mendeklarasikan variabel state/riwayat chat di *global scope* file Express. Seluruh perakitan prompt (`NPC_PROFILES[npcId]` + baris `npc_states` dari DB + `sessionHistory` 6 pesan dari client) wajib berada di *local function scope* per HTTP request.

3. **Server-Authoritative & Proteksi Kuota API:**

   * Semua penghitungan perubahan `friendship`, `affection`, *Daily Cap (+6.0)*, *Soft Cap Sapaan (30)*, dan pengecekan *Sasuku Twist 80%* dieksekusi di backend. Frontend hanya menerima hasil akhir untuk merender UI dan *damage pop-up*.

   * **Rate Limiting:** Maksimal **15–20 request per menit per akun** (`express-rate-limit` berbasis `req.user.id`) pada `POST /api/chat`.

   * **Validasi Input:** Maksimal **200 karakter** per pesan player; `sessionHistory` dari browser dipotong keras (`slice(-6)`) di backend untuk mencegah manipulasi panjang token.

## 4. Kontrak API Backend (REST)

| Method & Endpoint | Auth | Payload Request | Respons Utama | 
| ----- | ----- | ----- | ----- | 
| `POST /api/auth/register` | Publik | `{ username, password }` | `{ token, user }` + inisialisasi otomatis baris `checkpoints` & 17 baris `npc_states` | 
| `POST /api/auth/login` | Publik | `{ username, password }` | `{ token, user }` | 
| `GET /api/checkpoint` | JWT | — | `{ checkpoint, npcStates, pendingAppointments }` | 
| `POST /api/checkpoint/save` | JWT | `{ day, timeOfDay, money, stamina, questFlags, paddyState, cultureBook }` | `{ saved: true, missedAppointments, gossipUpdates }` | 
| `POST /api/npc/greet` | JWT | `{ npcId, action: "REPLIED" | "IGNORED" }` | `{ friendship, scoreDelta, popupText }` *(cek soft cap 30 & penalti Kato Mandaki)* | 
| `POST /api/npc/witness` | JWT | `{ witnessNpcId, targetNpcId, fact, day }` | `{ recorded: true }` | 
| `POST /api/chat` | JWT | `{ npcId, playerMessage, sessionHistory, worldContext }` | `{ reply, expression, scoreDelta, affectionDelta, friendship, affection, twistEvent, meetup }` | 

## 5. Kontrak JSON LLM & Manajemen Biaya Token

### Skema JSON Output Wajib dari LLM (`response_format` / Structured Output)

```
{
  "reply": "string (maks 2-3 kalimat natural sesuai personality NPC)",
  "social_impact": "SUMBANG_BERAT | HOSTILE | SUMBANG | RUDE | AWKWARD | BANTER | FLAT | WARM | DEEP",
  "romance_impact": "CREEPY | NONE | INVALID | FLUTTER | DEEP_ROMANCE",
  "expression": "neutral | happy | laugh | blush | surprised | awkward | annoyed | sad",
  "memory_worthy": "string ringkas maks 1 kalimat atau null jika hanya basa-basi",
  "player_asked_suku": false,
  "meetup_request": {
    "accepted": false,
    "location": "lapangan_tengah | lapau | rumah_gadang | kincir_air | null",
    "time_of_day": "SORE | MALAM | null",
    "day": 1
  }
}

```

### Alur Perakitan Prompt & Kontrol Biaya

* **Urutan Prompt (dioptimalkan untuk *Prompt Caching*):**

  1. *System Prompt Global* (\~350 token, statis — aturan bahasa Minang-Indonesia, *Kato Nan Ampek*, *Manggia Namo Apak*, aturan anti-*prompt injection*, dan skema JSON).

  2. *Profil Statis NPC* (\~200 token, statis — identitas, umur, suku, keluarga, *personality prompt* `preReveal`/`postReveal`).

  3. *Konteks Dinamis* (\~150 token — tier sikap saat ini, waktu, lokasi, maks 8 ringkasan memori, dan gosip `witnessed_events` yang belum disebut).

  4. *Sliding Window* (\~350 token — maksimal 6 pesan terakhir dari sesi chat aktif).

  5. *Pesan Player* (\~30 token).

* **Estimasi Biaya (Model Kelas Ringan/Fast):** Sekitar 1.100–1.500 token input + \~120 token output per chat (\~**\$0.0002–$0.0004** atau **Rp 4–Rp 7** per pesan).

* **Fallback Error Handling:** Jika API LLM *timeout* (`> 8 detik`) atau mengembalikan JSON rusak, backend mengembalikan respons *graceful fallback* lokal (contoh: `"Sebentar ya Zal, aku lagi agak bingung mau jawab apa..."`, `expression: "awkward"`, delta `0`) tanpa memutus sesi game atau mengubah skor.

## 6. Roadmap Eksekusi (2 Gelombang)

### Wave 1 — Core Loop, Social AI, & MVP

1. Setup `docker-compose.yml`, skema PostgreSQL, Express Auth JWT, dan endpoint `/api/chat` + `/api/npc/greet`.

2. Build peta dasar nagari di Tiled, pergerakan Rizal, serta FSM + EasyStar.js untuk **8 Core Cast** (Datuak, Anduang, Mak Sati, Farel, Rehan, Tek Yanti, Nisa, Nadya).

3. Integrasi HTML Chat Overlay (ephemeral cache, 8 avatar, damage pop-up, cap sapaan 30) dan mini-game **Sipak Tekong** (Vision Cone + Raycast).

### Wave 2 — Full Nagari, Twist 80%, & Polish

1. Penambahan **9 NPC Pelengkap** (Intan, Aulia, Uni Fitri, Diki, Bagas, Mak Darman, Uni Rahmi, Uda Hendra, Niniak Nur).

2. Aktivasi penuh sistem **Saksi Mata/Gosip**, **Janjian Ketemuan**, *Manggia Namo Apak*, dan cutscene **Sasuku Heartbreak 80% Nadya**.

3. Implementasi 5 mini-game tersisa (*Tanam Padi, Latihan Silek, Tari Gelombang, Malandik, Pacu Kabau*) serta *balancing* ekonomi Lapau dan ending *Alek Nagari*.