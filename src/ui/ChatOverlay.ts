import './chatOverlay.css';
import {
  getNpcProfile,
  resolveNpcExpression,
  type NpcProfile,
} from '../data/npcProfiles';
import {
  FRIENDSHIP_MAX,
  FRIENDSHIP_MIN,
  type NpcSocialState,
} from '../state/SocialState';

export interface ChatActionChip {
  label: string;
  variant?: 'primary' | 'secondary' | 'suku' | 'close';
  disabled?: boolean;
  onClick: () => void;
}

export interface ChatWorldContext {
  day?: number;
  timePhase?: string;
  timeOfDay?: string;
  location?: string;
  weather?: string;
  recentGossip?: string[];
  activeQuest?: string;
  recentActivity?: string;
}

export interface ChatOverlayOpenOptions {
  npcId: string;
  initialMessage?: string;
  actionChip?: ChatActionChip;
  actionChips?: ChatActionChip[];
  worldContext?: ChatWorldContext;
  onClose?: () => void;
}

export interface ChatSessionTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatApiResponse {
  reply: string;
  expression?: string;
  socialImpact?: string;
  romanceImpact?: string;
  scoreDelta?: number;
  affectionDelta?: number;
  friendship?: number;
  affection?: number;
  dailyGain?: number;
  sukuRevealed?: boolean;
  memoryWorthy?: string | null;
  twistEvent?: boolean | string | { triggered?: boolean; type?: string; message?: string } | null;
  meetup?: { location?: string; timePhase?: string; time_of_day?: string; day?: number; note?: string } | null;
  llmMode?: string;
}

export interface DialogDockBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DialogInputDockOptions {
  npcId: string;
  npcName: string;
  canvas: HTMLCanvasElement;
  logicalBounds: DialogDockBounds;
  chips: ChatActionChip[];
  autoFocus?: boolean;
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (playerMessage: string) => void;
  onEscape: () => void;
  onFocusChange?: (focused: boolean) => void;
}

export const MAX_CHAT_INPUT_LENGTH = 200;
const CHAT_TIMEOUT_MS = 18000;
const LOGICAL_VIEW_W = 640;
const LOGICAL_VIEW_H = 360;

export function formatSignedDelta(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

export function isTwistEventActive(twist: ChatApiResponse['twistEvent']): boolean {
  if (!twist) return false;
  if (typeof twist === 'boolean') return twist;
  if (typeof twist === 'string') return twist.trim().length > 0;
  if (typeof twist === 'object') return twist.triggered !== false;
  return false;
}

function getRizalCallName(profile: NpcProfile): string {
  switch (profile.id) {
    case 'datuak_rajo_mudo':
    case 'anduang_ros':
    case 'uni_rahmi':
      return 'Ijal';
    case 'diki':
    case 'intan':
    case 'bagas':
      return 'Bang Rizal';
    case 'mak_sati':
    case 'mak_darman':
      return 'Nak';
    case 'rehan':
    case 'farel':
    case 'nadya':
    case 'uda_hendra':
    case 'tek_yanti':
      return 'Zal';
    default:
      return 'Rizal';
  }
}

function runLocalFallback(
  profile: NpcProfile,
  playerMessage: string,
  currentState: NpcSocialState,
  worldContext?: ChatWorldContext
): ChatApiResponse {
  const lower = playerMessage.toLowerCase();
  const isNadya = profile.id === 'nadya';
  const isRehan = profile.id === 'rehan';

  const askedSuku = /\bsuku\b|\bchaniago\b|\bsasuku\b|\bmarga\b/.test(lower);
  const rudeWords = /\b(lu|loe|gue|gw|bodoh|goblok|bacot|anjing|bangsat|diam lu)\b/.test(lower);
  const warmWords =
    /\b(terima kasih|makasih|tolong|halo|assalamualaikum|sehat|semangat|keren|hebat|bantu|ajarin|cerita|bagus|suka|cantik|manis|adat|minang|silek|tari|songket)\b/.test(
      lower
    );
  const flirtyWords = /\b(cantik|manis|kangen|suka kamu|sayang|jalan berdua|naksir|pacar|imut)\b/.test(
    lower
  );

  // Nadya Sasuku twist (Early Dodge or Auto-Trigger)
  if (isNadya && !currentState.sukuRevealed) {
    const autoTrigger =
      currentState.affection >= 80 ||
      ((worldContext?.day ?? 1) >= 14 && currentState.affection >= 50);

    if (askedSuku || autoTrigger) {
      const penalty = currentState.affection > 0 ? -currentState.affection : -80;
      return {
        reply: askedSuku
          ? 'Hah? Suku aku? Ibu aku orang Chaniago sih, Zal... Tunggu—kamu juga Chaniago?! Waduh, kita sasuku dong!! Untung ketahuan sekarang ya...'
          : 'Eh Zal, bentar deh... dari kemarin kita dekat banget tapi aku belum pernah tanya. Kamu sukunya apa? Chaniago?! Seriusan?! Aku juga Chaniago dari garis ibu!! Ya ampun, kita sasuku, Zal!!',
        expression: resolveNpcExpression(profile.id, 'surprised'),
        socialImpact: 'DEEP',
        romanceImpact: 'INVALID',
        scoreDelta: 0,
        affectionDelta: penalty,
        friendship: currentState.friendship,
        affection: 0,
        dailyGain: currentState.dailyGain,
        sukuRevealed: true,
        memoryWorthy: 'Terbongkar bahwa Nadya dan Rizal sama-sama bersuku Chaniago (sasuku).',
        twistEvent: true,
        llmMode: 'offline_fallback',
      };
    }
  }

  // Rehan Manggia Namo Apak ("Darman")
  if (isRehan && /\bdarman\b/.test(lower)) {
    return {
      reply:
        'WOI ZAL! Bawa-bawa nama apak aku segala! Awas kau ya, nanti di lapangan Sipak Tekong aku incar duluan!',
      expression: resolveNpcExpression(profile.id, 'laugh'),
      socialImpact: 'BANTER',
      romanceImpact: 'NONE',
      scoreDelta: 0,
      affectionDelta: 0,
      friendship: currentState.friendship,
      affection: currentState.affection,
      dailyGain: currentState.dailyGain,
      sukuRevealed: currentState.sukuRevealed,
      llmMode: 'offline_fallback',
    };
  }

  // Kato Mandaki penalty for elders
  if (profile.isElder && rudeWords) {
    const delta = -5.0;
    return {
      reply:
        'Astaghfirullah, Buyuang! Jago muluik tu. Kato Mandaki ka urang tuo jan sampai lupo di ranah Minang ko!',
      expression: resolveNpcExpression(profile.id, 'scolding'),
      socialImpact: 'SUMBANG',
      romanceImpact: 'NONE',
      scoreDelta: delta,
      affectionDelta: 0,
      friendship: Math.max(FRIENDSHIP_MIN, currentState.friendship + delta),
      affection: currentState.affection,
      dailyGain: currentState.dailyGain,
      sukuRevealed: currentState.sukuRevealed,
      llmMode: 'offline_fallback',
    };
  }

  // General warm / flirty / flat response
  const remainingDaily = Math.max(0, 6 - currentState.dailyGain);
  const rawScoreDelta = warmWords ? 1.5 : 0.4;
  const multiplier = isNadya && !currentState.sukuRevealed ? 1.4 : 1.0;
  let appliedDelta = Math.min(remainingDaily, Math.round(rawScoreDelta * multiplier * 10) / 10);

  let affectionDelta = 0;
  let romanceImpact = 'NONE';
  let expression = warmWords ? 'happy' : 'neutral';

  if (profile.romanceable && !currentState.sukuRevealed && flirtyWords) {
    if (currentState.friendship >= 25 || isNadya) {
      const affMult = isNadya ? 1.5 : 1.0;
      affectionDelta = Math.round(2.0 * affMult * 10) / 10;
      romanceImpact = 'FLUTTER';
      expression = 'blush';
    } else {
      affectionDelta = 0;
      romanceImpact = 'CREEPY';
      expression = 'annoyed';
    }
  }

  let nextFriendship = Math.min(
    FRIENDSHIP_MAX,
    Math.round((currentState.friendship + appliedDelta) * 10) / 10
  );
  const nextAffection = Math.min(
    100,
    Math.round((currentState.affection + affectionDelta) * 10) / 10
  );

  const tod = String(worldContext?.timeOfDay ?? worldContext?.timePhase ?? 'SIANG').toUpperCase();
  const loc = worldContext?.location ?? 'Nagari';
  const day = worldContext?.day ?? 1;
  const lastMemory =
    currentState.memories.length > 0
      ? currentState.memories[currentState.memories.length - 1]
      : null;
  const callName = getRizalCallName(profile);
  const tier =
    currentState.friendship >= 80
      ? 4
      : currentState.friendship >= 50
        ? 3
        : currentState.friendship >= 25
          ? 2
          : 1;

  const isGreetingTopic = /\b(halo|hai|assalamualaikum|apa kabar|kabar|pagi|siang|sore|malam)\b/.test(lower);
  const isFamilyTopic = /\b(keluarga|ibu|ayah|orang tua|kampung|rumah|adat|suku)\b/.test(lower);
  const isActivityTopic = /\b(sawah|padi|sipak|tari|silek|layangan|landik|kerbau|pacu|alek|lapau|makan|latihan)\b/.test(lower);
  const isDoingTopic = /\b(ngapain|sibuk|kegiatan|kerja|aktivitas|disini|di sini)\b/.test(lower);
  const isFoodTopic = /\b(lapar|makan|nasi|lapau|jajan|minum|teh|kopi|gorengan)\b/.test(lower);
  const isTiredTopic = /\b(capek|lelah|ngantuk|tidur|istirahat|malam)\b/.test(lower);
  const isQuestTopic = /\b(misi|tugas|bantu|quest|alek|persiapan)\b/.test(lower);
  const isCityTopic = /\b(kota|jakarta|sinyal|wifi|hp|game|sekolah|bosan|gabut)\b/.test(lower);

  const pickVaried = (options: readonly string[]): string => {
    let hash = day * 17 + Math.round(currentState.friendship);
    for (let i = 0; i < lower.length; i++) {
      hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
    }
    return options[hash % options.length] ?? options[0];
  };

  const timeGreeting =
    tod === 'PAGI'
      ? 'pagi-pagi begini'
      : tod === 'SIANG'
        ? 'siang terik begini'
        : tod === 'SORE'
          ? 'sore-sore gini'
          : 'malam-malam begini';

  const isApology = /\b(maaf|minta maaf|sorry|menyesal|khilaf)\b/.test(lower);
  const isNegativeMood = currentState.friendship < 0;
  const isHostileMood = currentState.friendship <= -26;

  let reply: string;
  if (isNegativeMood && isApology) {
    appliedDelta = Math.min(1.5, Math.max(0, 6.0 - currentState.dailyGain));
    nextFriendship = Math.max(-50, Math.min(100, Math.round((currentState.friendship + appliedDelta) * 10) / 10));
    expression = isHostileMood ? 'thinking' : 'neutral';
    reply = isHostileMood
      ? profile.isElder
        ? `Hmm. Baiklah ${callName}, buktikan lewat perbuatan, jangan cuma minta maaf.`
        : `Ya udah, aku denger maafmu, ${callName}. Jangan ulangi lagi.`
      : profile.isElder
        ? `Syukurlah kau mau minta maaf, ${callName}. Jaga sikapmu mulai sekarang.`
        : `Ya sudah, aku maafkan, ${callName}. Lain kali lebih sopan ya.`;
  } else if (isNegativeMood && romanceImpact !== 'CREEPY' && !isFamilyTopic) {
    appliedDelta = 0;
    nextFriendship = currentState.friendship;
    expression = profile.id === 'datuak_rajo_mudo' ? 'stern' : 'annoyed';
    reply = isHostileMood
      ? profile.isElder
        ? pickVaried([
            `Cukup, ${callName}. Kalau tidak ada perlu penting, silakan pergi.`,
            `Tidak usah berbasa-basi. Perbaiki dulu sikapmu, ${callName}.`,
          ])
        : pickVaried([
            `Oh, masih berani nyapa juga, ${callName}? Singkat aja ya.`,
            `Aku lagi males basa-basi sama kamu sekarang.`,
          ])
      : profile.isElder
        ? pickVaried([
            `Ya, ada perlu apa, ${callName}?`,
            `Hmm. Singkat saja, saya sedang sibuk.`,
          ])
        : pickVaried([
            `Ya. Ada apa, ${callName}?`,
            `Hmm. Aku lagi kurang mood ngobrol panjang.`,
          ]);
  } else if (romanceImpact === 'FLUTTER') {
    reply =
      tier >= 3
        ? `Ih, ${callName}... ngomong gitu bikin salah tingkah aja di ${loc} ${timeGreeting}.`
        : `Eh, bisa aja kamu ngomong gitu, ${callName}... jadi agak malu kan.`;
  } else if (romanceImpact === 'CREEPY') {
    reply = `Eh, baru juga kenal, ${callName}. Santai dulu ya ngobrolnya, jangan gombal buru-buru.`;
  } else if (isFamilyTopic && tier >= 3 && !isNadya) {
    reply =
      profile.isElder
        ? `Syukurlah kau bertanya soal keluarga dan adat, ${callName}. Urang Minang berpegang pada kaum dan amanah mamak.`
        : `Kalau soal keluarga dan adat di ${loc}, aku senang bisa cerita terbuka sama ${callName}. Apalagi sudah dekat begini.`;
  } else if (isActivityTopic) {
    const actHint = worldContext?.recentActivity
      ? ` Tadi aku dengar soal ${worldContext.recentActivity}.`
      : '';
    reply = profile.isElder
      ? `Bagus, ${callName}, kegiatan nagari memang harus dijalani sungguh-sungguh di hari ke-${day} ini.${actHint}`
      : `Seru juga bahas kegiatan ${timeGreeting} di ${loc}, ${callName}!${actHint}`;
  } else if (isGreetingTopic && currentState.hasMet && lastMemory) {
    reply = profile.isElder
      ? `Waalaikumussalam, ${callName}. Masih teringat obrolan kita kemarin soal "${lastMemory.slice(0, 60)}".`
      : `Eh ${callName}, ketemu lagi di ${loc}! Masih ingat nggak waktu kita bahas soal "${lastMemory.slice(0, 52)}"?`;
  } else if (warmWords) {
    if (tier >= 4) {
      reply = profile.isElder
        ? `Terima kasih banyak, ${callName}. Hati tua ini tenang melihat budimu makin matang di hari ke-${day}.`
        : `Makasih banyak, ${callName}! Rasanya selalu nyaman ngobrol panjang sama kamu ${timeGreeting}.`;
    } else if (tier >= 2) {
      reply = profile.isElder
        ? `Bagus tutur katamu, ${callName}. Jaga terus semangatmu belajar di nagari.`
        : `Makasih, ${callName}! Enak ya ngobrol santai di ${loc} ${timeGreeting}.`;
    } else {
      reply = profile.isElder
        ? `Alhamdulillah, sopan juga kau, ${callName}. Pelan-pelan kenali adat kita di nagari ini.`
        : `Makasih ya, ${callName}. Senang mulai kenal dan ngobrol sama kamu.`;
    }
  } else if (isDoingTopic) {
    reply = profile.isElder
      ? pickVaried([
          `Lagi menikmati udara di ${loc} saja, ${callName}. Sekalian memantau keadaan nagari hari ke-${day} ini.`,
          `Biasa, ${callName}, menjaga rutinitas ${timeGreeting} di ${loc}. Ada yang ingin kau tanyakan?`,
        ])
      : pickVaried([
          `Lagi santai aja di ${loc} ${timeGreeting}, ${callName}. Kamu sendiri habis keliling ke mana?`,
          `Cuma lihat-lihat suasana ${loc} nih, ${callName}. Tumben mampir, ada apa?`,
        ]);
  } else if (isFoodTopic) {
    reply = profile.isElder
      ? `Kalau sudah lapar, singgahlah ke Lapau Tek Yanti di luar sana, ${callName}. Nasi Kapau hangat bisa memulihkan tenagamu.`
      : pickVaried([
          `Duh, jadi pengen jajan di Lapau Tek Yanti nih, ${callName}! Katanya Nasi Kapau hari ini mantap.`,
          `Kalau tenaga mulai turun, beli makanan di Tek Yanti aja di depan Lapau, ${callName}.`,
        ]);
  } else if (isTiredTopic) {
    reply = profile.isElder
      ? `Kalau badan sudah letih, pulanglah ke Surau saat malam tiba (${callName}, istirahat minimal pukul 18:30).`
      : `Jangan dipaksa terus, ${callName}! Nanti malam istirahat di Surau sebelum pukul 24:00 biar stamina balik penuh.`;
  } else if (isQuestTopic) {
    const qHint = worldContext?.activeQuest
      ? ` Sekarang kabarnya kamu lagi fokus ke "${worldContext.activeQuest}", ya?`
      : '';
    reply = profile.isElder
      ? `Menjalankan amanah di nagari itu butuh kesabaran, ${callName}.${qHint}`
      : `Semangat terus buat kegiatan di nagari, ${callName}!${qHint} Cek aja Jurnal kalau lupa tujuan.`;
  } else if (isCityTopic) {
    reply = profile.isElder
      ? `Hidup di kampung memang beda dengan kota, ${callName}, tapi justru ketenangan nagari inilah yang mendewasakan diri.`
      : pickVaried([
          `Haha, di sini memang nggak ada sinyal sekencang kota, ${callName}, tapi seru juga kan suasana kampungnya?`,
          `Santai aja, ${callName}, lama-lama juga betah nggak pegang HP terus di ${loc}.`,
        ]);
  } else if (tier >= 3 && lastMemory) {
    reply = profile.isElder
      ? `Begitu ya, ${callName}. Sejalan dengan yang pernah kita bicarakan sebelumnya di nagari.`
      : `Iya juga ya, ${callName}. Jadi ingat obrolan kita waktu itu soal "${lastMemory.slice(0, 50)}".`;
  } else {
    reply = profile.isElder
      ? pickVaried([
          `Hmm, begitu rupanya, ${callName}. Pelajari baik-baik hidup di nagari selama hari ke-${day} ini.`,
          `Menarik juga pandanganmu, ${callName}. Ambil hikmahnya perlahan-lahan ya.`,
          `Baiklah, ${callName}. Setiap hari di ranah Minang ini selalu punya cerita sendiri.`,
        ])
      : pickVaried([
          `Oh gitu ya, ${callName}! Lumayan seru juga dengar ceritamu ${timeGreeting}.`,
          `Wah, bisa gitu juga ya, ${callName}. Terus habis ini kamu mau ke mana?`,
          `Haha, iya juga sih, ${callName}. Di ${loc} hari ke-${day} ini memang lagi ramai suasana.`,
        ]);
  }

  return {
    reply,
    expression: resolveNpcExpression(profile.id, expression),
    socialImpact: isNegativeMood && isApology ? 'WARM' : warmWords && !isNegativeMood ? 'WARM' : 'FLAT',
    romanceImpact,
    scoreDelta: appliedDelta,
    affectionDelta,
    friendship: nextFriendship,
    affection: nextAffection,
    dailyGain: Math.round((currentState.dailyGain + appliedDelta) * 10) / 10,
    sukuRevealed: currentState.sukuRevealed,
    llmMode: 'offline_fallback',
  };
}

export async function requestNpcChat(params: {
  npcId: string;
  playerMessage: string;
  worldContext: ChatWorldContext;
  socialStateSnapshot: NpcSocialState;
  sessionHistory: ChatSessionTurn[];
  signal?: AbortSignal;
}): Promise<ChatApiResponse> {
  const profile = getNpcProfile(params.npcId);
  const sanitized = params.playerMessage.trim().slice(0, MAX_CHAT_INPUT_LENGTH);
  const cappedHistory = params.sessionHistory.slice(-6);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const timePhase = params.worldContext.timePhase ?? params.worldContext.timeOfDay ?? 'SIANG';
  const payloadWorldContext = {
    day: params.worldContext.day ?? 1,
    timePhase,
    timeOfDay: timePhase,
    location: params.worldContext.location ?? 'Nagari Minang',
    activeQuest: params.worldContext.activeQuest,
    recentActivity: params.worldContext.recentActivity,
  };

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        npcId: params.npcId,
        playerMessage: sanitized,
        worldContext: payloadWorldContext,
        socialState: params.socialStateSnapshot,
        npcState: params.socialStateSnapshot,
        sessionHistory: cappedHistory,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as ChatApiResponse;
    if (data.llmMode === 'offline_fallback' || data.llmMode === 'fallback') {
      console.warn('[Chat] Server returned fallback mode:', data.llmMode);
    }
    return {
      ...data,
      expression: resolveNpcExpression(params.npcId, data.expression ?? 'neutral'),
    };
  } catch (err) {
    if (params.signal?.aborted) {
      throw err;
    }
    console.warn('[Chat] Gagal terhubung ke backend /api/chat, memakai balasan lokal sementara:', err);
    if (!profile) {
      return {
        reply: 'Sebentar ya Zal, coba ulangi sebentar lagi...',
        expression: 'neutral',
        scoreDelta: 0,
        affectionDelta: 0,
        llmMode: 'offline_fallback',
      };
    }
    return runLocalFallback(profile, sanitized, params.socialStateSnapshot, payloadWorldContext);
  } finally {
    window.clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Repurposed inline Dialog-Box Input Dock mounted directly over the bottom band
 * of UIScene's Phaser dialog box (no separate popup chat window).
 */
class DialogInputDockController {
  private rootEl: HTMLDivElement | null = null;
  private chipsEl: HTMLDivElement | null = null;
  private formEl: HTMLFormElement | null = null;
  private inputEl: HTMLInputElement | null = null;
  private counterEl: HTMLSpanElement | null = null;
  private sendBtn: HTMLButtonElement | null = null;

  private openFlag = false;
  private busyFlag = false;
  private focusedFlag = false;
  private activeOptions: DialogInputDockOptions | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private boundReposition = () => this.reposition();

  private ensureMounted(): void {
    if (this.rootEl) return;

    const mountTarget = document.getElementById('app') ?? document.body;

    const root = document.createElement('div');
    root.className = 'np-dialog-dock';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Balas dialog NPC');

    root.innerHTML = `
      <div class="np-dock-chips"></div>
      <form class="np-dock-form" autocomplete="off">
        <div class="np-dock-input-wrap">
          <input
            type="text"
            class="np-dock-input"
            maxlength="${MAX_CHAT_INPUT_LENGTH}"
            placeholder="Ketik balasan..."
          />
          <span class="np-dock-counter">0/${MAX_CHAT_INPUT_LENGTH}</span>
        </div>
        <button type="submit" class="np-dock-send">Kirim</button>
      </form>
    `;

    mountTarget.appendChild(root);

    this.rootEl = root;
    this.chipsEl = root.querySelector('.np-dock-chips');
    this.formEl = root.querySelector('.np-dock-form');
    this.inputEl = root.querySelector('.np-dock-input');
    this.counterEl = root.querySelector('.np-dock-counter');
    this.sendBtn = root.querySelector('.np-dock-send');

    // Prevent clicks on the dock from passing through to the Phaser canvas
    const stopPointer = (ev: Event) => ev.stopPropagation();
    root.addEventListener('pointerdown', stopPointer);
    root.addEventListener('mousedown', stopPointer);
    root.addEventListener('click', stopPointer);

    // Full keyboard isolation while typing inside the dock
    if (this.inputEl) {
      this.inputEl.addEventListener('focus', () => {
        this.focusedFlag = true;
        this.activeOptions?.onFocusChange?.(true);
      });

      this.inputEl.addEventListener('blur', () => {
        this.focusedFlag = false;
        this.activeOptions?.onFocusChange?.(false);
      });

      this.inputEl.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          this.inputEl?.blur();
          this.activeOptions?.onEscape();
          return;
        }
        ev.stopPropagation();
      });

      this.inputEl.addEventListener('keyup', (ev: KeyboardEvent) => {
        // Allow keyup to reach Phaser so movement keys never remain stuck as isDown=true.
        if (ev.key === 'Escape') {
          ev.stopPropagation();
        }
      });

      this.inputEl.addEventListener('keypress', (ev: KeyboardEvent) => {
        ev.stopPropagation();
      });

      this.inputEl.addEventListener('input', () => {
        this.updateCounter();
      });
    }

    // Also isolate Escape on focused chip/send buttons inside dock
    root.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.activeOptions?.onEscape();
      } else if (document.activeElement && root.contains(document.activeElement)) {
        ev.stopPropagation();
      }
    });

    this.formEl?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!this.inputEl || this.busyFlag) return;
      const text = this.inputEl.value.trim();
      if (!text) return;
      this.inputEl.value = '';
      this.updateCounter();
      this.activeOptions?.onSubmit(text);
    });
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public isInputFocused(): boolean {
    return this.openFlag && (this.focusedFlag || document.activeElement === this.inputEl);
  }

  public open(options: DialogInputDockOptions): void {
    this.ensureMounted();

    const wasCanvas = this.activeOptions?.canvas;
    this.activeOptions = options;
    this.openFlag = true;
    this.busyFlag = false;

    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.disabled = false;
      this.inputEl.placeholder = options.placeholder ?? `Ketik balasan ke ${options.npcName}...`;
      this.updateCounter();
    }
    if (this.sendBtn) {
      this.sendBtn.disabled = false;
      this.sendBtn.textContent = options.submitLabel ?? 'Kirim';
    }

    this.renderChips(options.chips);
    this.reposition();
    this.rootEl?.classList.add('is-open');

    window.removeEventListener('resize', this.boundReposition);
    window.addEventListener('resize', this.boundReposition);

    if (wasCanvas !== options.canvas) {
      this.resizeObserver?.disconnect();
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.reposition());
        this.resizeObserver.observe(options.canvas);
      }
    }

    if (options.autoFocus) {
      window.setTimeout(() => {
        if (this.openFlag && this.activeOptions === options && !this.busyFlag) {
          this.inputEl?.focus();
        }
      }, 60);
    }
  }

  public updateChips(chips: ChatActionChip[]): void {
    if (!this.openFlag) return;
    if (this.activeOptions) {
      this.activeOptions.chips = chips;
    }
    this.renderChips(chips);
  }

  public setBusy(busy: boolean): void {
    this.busyFlag = busy;
    if (this.inputEl) {
      this.inputEl.disabled = busy;
    }
    if (this.sendBtn) {
      this.sendBtn.disabled = busy;
      this.sendBtn.textContent = busy ? '...' : (this.activeOptions?.submitLabel ?? 'Kirim');
    }
    if (this.chipsEl) {
      const buttons = this.chipsEl.querySelectorAll<HTMLButtonElement>('.np-dock-chip');
      buttons.forEach((btn) => {
        if (!btn.classList.contains('is-close')) {
          btn.disabled = busy;
        }
      });
    }
  }

  public focusInput(): void {
    if (!this.openFlag || this.busyFlag) return;
    this.inputEl?.focus();
  }

  public reposition(): void {
    if (!this.rootEl || !this.activeOptions) return;
    const { canvas, logicalBounds } = this.activeOptions;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const left = rect.left + (logicalBounds.x / LOGICAL_VIEW_W) * rect.width;
    const top = rect.top + (logicalBounds.y / LOGICAL_VIEW_H) * rect.height;
    const width = (logicalBounds.width / LOGICAL_VIEW_W) * rect.width;
    const height = (logicalBounds.height / LOGICAL_VIEW_H) * rect.height;
    const scale = Math.max(0.52, Math.min(1.5, rect.width / 1280));

    this.rootEl.style.left = `${left}px`;
    this.rootEl.style.top = `${top}px`;
    this.rootEl.style.width = `${width}px`;
    this.rootEl.style.height = `${height}px`;
    this.rootEl.style.setProperty('--dock-scale', scale.toFixed(4));
  }

  public close(): void {
    if (!this.openFlag) return;

    const prevFocusCb = this.activeOptions?.onFocusChange;
    const wasFocused = this.isInputFocused();

    this.openFlag = false;
    this.busyFlag = false;
    this.focusedFlag = false;
    this.activeOptions = null;

    window.removeEventListener('resize', this.boundReposition);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.rootEl?.classList.remove('is-open');

    if (this.chipsEl) {
      this.chipsEl.innerHTML = '';
    }
    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.disabled = false;
      this.inputEl.blur();
      this.updateCounter();
    }
    if (this.sendBtn) {
      this.sendBtn.disabled = false;
      this.sendBtn.textContent = 'Kirim';
    }

    if (wasFocused) {
      prevFocusCb?.(false);
    }
  }

  private renderChips(chips: ChatActionChip[]): void {
    if (!this.chipsEl) return;
    this.chipsEl.innerHTML = '';

    for (const chip of chips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const variantClass =
        chip.variant === 'primary'
          ? ' is-primary'
          : chip.variant === 'suku'
            ? ' is-suku'
            : chip.variant === 'close'
              ? ' is-close'
              : '';
      btn.className = `np-dock-chip${variantClass}`;
      btn.textContent = chip.label;
      btn.disabled = Boolean(chip.disabled || (this.busyFlag && chip.variant !== 'close'));
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        chip.onClick();
      });
      this.chipsEl.appendChild(btn);
    }
  }

  private updateCounter(): void {
    if (!this.inputEl || !this.counterEl) return;
    this.counterEl.textContent = `${this.inputEl.value.length}/${MAX_CHAT_INPUT_LENGTH}`;
  }
}

export const chatOverlay = new DialogInputDockController();
