// Minang pentatonic Talempong tuning (D5, E5, F#5, A5, B5, D6)
const TALEMPONG_FREQS = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

// Background music tracks (served from public/assets/audio/bgm)
export const BGM_TRACKS = {
  nagari: 'assets/audio/bgm/bansi.mp3',
  malam: 'assets/audio/bgm/suaraJangkrikMalam.mp3',
  silek: 'assets/audio/bgm/soundSIlat.mp3',
  pacu: 'assets/audio/bgm/soundPacuJawi.mp3',
  tari: 'assets/audio/bgm/tariGelombang.mp3',
  angin: 'assets/audio/bgm/suaroAngin.mp3',
} as const;
const BGM_TRACK_VOLUME: Record<keyof typeof BGM_TRACKS, number> = {
  nagari: 0.2,
  malam: 0.95,
  silek: 0.38,
  pacu: 0.38,
  tari: 0.5,
  angin: 0.42,
};
// Only the looping ambient tracks loop; the rhythm-game track plays once
// and is stopped when the chart ends.
const BGM_TRACK_LOOP: Record<keyof typeof BGM_TRACKS, boolean> = {
  nagari: true,
  malam: true,
  silek: true,
  pacu: true,
  tari: false,
  angin: true,
};

// One-shot sound effects loaded from mp3 (pooled so rapid taps overlap cleanly)
export const SFX_TRACKS = {
  whip: 'assets/audio/bgm/pecutJawi.mp3',
} as const;
const SFX_TRACK_VOLUME: Record<keyof typeof SFX_TRACKS, number> = {
  whip: 0.5,
};
const SFX_POOL_MAX = 6;

// Continuous footstep loop played while the player character walks (WASD / arrows)
const FOOTSTEP_TRACK = 'assets/audio/bgm/suaraKaki.mp3';
const FOOTSTEP_VOLUME = 0.55;
const FOOTSTEP_SPRINT_RATE = 1.35;
const FOOTSTEP_STOP_GRACE_MS = 90;

// Calm nagari BGM motif (step -> pitchIdx or null) — fallback when the mp3 cannot play
const BGM_MELODY: Array<number | null> = [
  0, null, 2, 3, 4, null, 3, 2,
  1, null, 2, 0, 3, null, 2, null,
  0, 2, 4, null, 5, 4, 3, 2,
  1, null, 0, 2, 0, null, null, null,
];

export type RhythmJudgment = 'PERFECT' | 'GOOD' | 'MISS';

export type BgmTrack = keyof typeof BGM_TRACKS;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private bgmRunning = false;
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmTrackUrl: string | null = null;
  private bgmTrack: BgmTrack = 'nagari';
  private bgmWanted = false;
  private bgmAudioFailed = false;
  private footstepAudio: HTMLAudioElement | null = null;
  private footstepWanted = false;
  private footstepStopTimer: ReturnType<typeof setTimeout> | null = null;
  private sfxPools = new Map<keyof typeof SFX_TRACKS, HTMLAudioElement[]>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
    // Retry the background track after the first user gesture unlocks audio.
    if (this.bgmWanted && this.bgmAudio && !this.bgmAudioFailed && this.bgmAudio.paused) {
      this.tryPlayTrack();
    }
    if (this.footstepWanted && this.footstepAudio && this.footstepAudio.paused) {
      void this.footstepAudio.play().catch(() => {
        // Ignore; a later gesture retries.
      });
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.45,
        this.ctx.currentTime,
        0.02,
      );
    }
    if (this.bgmAudio) {
      const vol = BGM_TRACK_VOLUME[this.bgmTrack];
      this.bgmAudio.volume = muted ? 0 : vol;
    }
    if (this.footstepAudio) {
      this.footstepAudio.volume = muted ? 0 : FOOTSTEP_VOLUME;
    }
    if (muted) {
      for (const pool of this.sfxPools.values()) {
        for (const el of pool) {
          el.pause();
        }
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Play a one-shot mp3 SFX (e.g. whip crack). Uses a small round-robin pool so
   * rapid taps overlap instead of restarting the same element.
   * Returns false when the asset is unavailable (caller may play a synth fallback).
   */
  playSfxFile(id: keyof typeof SFX_TRACKS, volumeScale = 1): boolean {
    if (this.muted) return false;
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

    let pool = this.sfxPools.get(id);
    if (!pool) {
      pool = [];
      this.sfxPools.set(id, pool);
    }

    let el = pool.find((a) => a.paused || a.ended);
    if (!el) {
      if (pool.length >= SFX_POOL_MAX) {
        el = pool[0];
      } else {
        el = new Audio(SFX_TRACKS[id]);
        el.preload = 'auto';
        el.addEventListener('error', () => {
          const idx = pool!.indexOf(el!);
          if (idx >= 0) pool!.splice(idx, 1);
        });
        pool.push(el);
      }
    }

    try {
      el.volume = Math.min(1, SFX_TRACK_VOLUME[id] * volumeScale);
      el.currentTime = 0;
      const p = el.play();
      if (p) {
        void p.catch(() => {
          // Autoplay blocked or asset failed; stay silent, synth fallback may run.
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  getContextTime(): number {
    if (this.ctx) {
      return this.ctx.currentTime;
    }
    if (typeof performance !== 'undefined') {
      return performance.now() / 1000;
    }
    return Date.now() / 1000;
  }

  startBgm(track: BgmTrack = 'nagari'): void {
    const url = BGM_TRACKS[track];
    this.bgmWanted = true;
    this.bgmTrack = track;
    if (this.bgmAudio && this.bgmTrackUrl === url) {
      if (this.bgmAudio.paused) {
        this.tryPlayTrack();
      }
      return;
    }
    // Switching track: drop the previous element and load the new one.
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio = null;
    }
    this.bgmAudioFailed = false;
    this.bgmTrackUrl = url;
    if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      const audio = new Audio(url);
      audio.loop = BGM_TRACK_LOOP[track];
      audio.preload = 'auto';
      audio.volume = this.muted ? 0 : BGM_TRACK_VOLUME[track];
      audio.addEventListener('error', () => {
        this.bgmAudioFailed = true;
        this.bgmAudio = null;
        this.bgmTrackUrl = null;
        // Looping ambient tracks fall back to the procedural melody; the
        // rhythm-game track is handled by the scene (it owns its own synth
        // accompaniment timed to the beatmap).
        if (this.bgmWanted && BGM_TRACK_LOOP[this.bgmTrack]) {
          this.startProceduralBgm();
        }
      });
      this.bgmAudio = audio;
      this.tryPlayTrack();
      return;
    }
    this.startProceduralBgm();
  }

  /** Start Nagari ambient BGM for the given phase: daytime bansi or night crickets. */
  startNagariBgm(timeOfDay: 'PAGI' | 'SIANG' | 'SORE' | 'MALAM'): void {
    this.startBgm(timeOfDay === 'MALAM' ? 'malam' : 'nagari');
  }

  /** Switch between daytime bansi and night crickets when timeOfDay changes without interrupting minigame BGM. */
  syncNagariBgm(timeOfDay: 'PAGI' | 'SIANG' | 'SORE' | 'MALAM'): void {
    if (!this.bgmWanted) return;
    if (this.bgmTrack !== 'nagari' && this.bgmTrack !== 'malam') return;
    const desired: BgmTrack = timeOfDay === 'MALAM' ? 'malam' : 'nagari';
    if (this.bgmTrack !== desired) {
      this.startBgm(desired);
    }
  }

  /**
   * Playback position of the currently loaded BGM track in milliseconds, or null
   * when no real track is loaded (procedural fallback / asset missing).
   * Rhythm mini-games use this to lock their note clock to the actual audio.
   */
  getBgmPlaybackMs(): number | null {
    const audio = this.bgmAudio;
    if (!audio || this.bgmAudioFailed) return null;
    return audio.currentTime * 1000;
  }

  /** True while the loaded BGM element is actively playing (not paused/ended). */
  isBgmPlaying(): boolean {
    const audio = this.bgmAudio;
    if (!audio || this.bgmAudioFailed) return false;
    return !audio.paused && !audio.ended;
  }

  /**
   * Adjust playback speed of the looping BGM (e.g. wind track rising during a
   * gust). Values near 1 keep the pitch natural.
   */
  setBgmRate(rate: number): void {
    const audio = this.bgmAudio;
    if (!audio || this.bgmAudioFailed) return;
    const clamped = Math.min(2, Math.max(0.5, rate));
    if (audio.playbackRate !== clamped) {
      audio.playbackRate = clamped;
    }
  }

  private tryPlayTrack(): void {
    const audio = this.bgmAudio;
    if (!audio || this.bgmAudioFailed) return;
    const playPromise = audio.play();
    if (playPromise) {
      void playPromise
        .then(() => {
          // Real track is playing; stop the procedural fallback if it was running.
          this.stopProceduralBgm();
        })
        .catch(() => {
          // Autoplay may be blocked before a gesture; procedural fallback keeps audio alive.
          if (BGM_TRACK_LOOP[this.bgmTrack]) {
            this.startProceduralBgm();
          }
        });
    }
  }

  private startProceduralBgm(): void {
    if (this.bgmRunning || !this.bgmWanted) return;
    if (this.bgmAudio && !this.bgmAudioFailed && !this.bgmAudio.paused) return;
    this.bgmRunning = true;
    const stepMs = 310; // Gentle ~97 BPM eighth-note pulse
    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const step = this.bgmStep % BGM_MELODY.length;
      const pitch = BGM_MELODY[step];
      const now = this.ctx.currentTime + 0.02;
      if (pitch !== null) {
        this.playTalempongNote(pitch, now, 0.36, 0.14);
      }
      if (step % 4 === 0) {
        this.playGandangBeat(step % 8 === 0, now, 0.14);
      }
      this.bgmStep = (this.bgmStep + 1) % BGM_MELODY.length;
    }, stepMs);
  }

  private stopProceduralBgm(): void {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  stopBgm(): void {
    this.bgmWanted = false;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      try {
        this.bgmAudio.currentTime = 0;
      } catch {
        // Ignore reset errors before metadata is loaded.
      }
    }
    this.stopProceduralBgm();
  }

  /**
   * Start / stop the looping footstep track (suaraKaki.mp3) while the player
   * walks. Uses a short stop grace window so high-refresh displays (>60 Hz)
   * where Phaser's 60 Hz fixed-step physics skips intermediate render frames
   * don't pause/reset the audio every other frame.
   */
  setFootsteps(active: boolean, sprinting = false): void {
    if (active) {
      if (this.footstepStopTimer !== null) {
        clearTimeout(this.footstepStopTimer);
        this.footstepStopTimer = null;
      }
      if (!this.footstepAudio) {
        if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
        const audio = new Audio(FOOTSTEP_TRACK);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = this.muted ? 0 : FOOTSTEP_VOLUME;
        audio.addEventListener('error', () => {
          this.footstepAudio = null;
          this.footstepWanted = false;
        });
        this.footstepAudio = audio;
      }
      const rate = sprinting ? FOOTSTEP_SPRINT_RATE : 1;
      if (this.footstepAudio.playbackRate !== rate) {
        this.footstepAudio.playbackRate = rate;
      }
      this.footstepWanted = true;
      if (this.footstepAudio.paused) {
        void this.footstepAudio.play().catch(() => {
          // Autoplay blocked until a gesture; unlock() retries.
        });
      }
    } else {
      if (!this.footstepWanted || this.footstepStopTimer !== null) return;
      this.footstepStopTimer = setTimeout(() => {
        this.footstepStopTimer = null;
        this.footstepWanted = false;
        if (this.footstepAudio && !this.footstepAudio.paused) {
          this.footstepAudio.pause();
        }
      }, FOOTSTEP_STOP_GRACE_MS);
    }
  }

  playTalempongNote(
    pitchIdx: number,
    when?: number,
    duration = 0.42,
    volume = 0.28,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = Math.max(ctx.currentTime, when ?? ctx.currentTime);
    const freq =
      TALEMPONG_FREQS[
      ((Math.floor(pitchIdx) % TALEMPONG_FREQS.length) +
        TALEMPONG_FREQS.length) %
      TALEMPONG_FREQS.length
      ];

    // Bronze bonang fundamental + metallic overtone
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    const gain2 = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.74, t);

    gain1.gain.setValueAtTime(0.001, t);
    gain1.gain.linearRampToValueAtTime(volume, t + 0.006);
    gain1.gain.exponentialRampToValueAtTime(0.0008, t + duration);

    gain2.gain.setValueAtTime(0.001, t);
    gain2.gain.linearRampToValueAtTime(volume * 0.42, t + 0.004);
    gain2.gain.exponentialRampToValueAtTime(0.0008, t + duration * 0.45);

    osc1.connect(gain1);
    osc2.connect(gain2);
    gain1.connect(this.masterGain);
    gain2.connect(this.masterGain);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + duration + 0.02);
    osc2.stop(t + duration * 0.5 + 0.02);
  }

  playGandangBeat(accent: boolean, when?: number, volume = 0.32): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = Math.max(ctx.currentTime, when ?? ctx.currentTime);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 148 : 112, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 54 : 46, t + 0.14);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(accent ? volume : volume * 0.72, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);

    if (accent && this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, t);
      filter.Q.value = 1.5;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(volume * 0.3, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.06);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.25,
    delay = 0,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    }
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    volume = 0.22,
    delay = 0,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  sfxInteract(): void {
    this.playTone(520, 680, 0.08, 'triangle', 0.2);
    this.playTone(780, 880, 0.07, 'sine', 0.14, 0.04);
  }

  sfxThrow(): void {
    this.playNoise(0.18, 'bandpass', 900, 320, 0.24);
    this.playTone(420, 190, 0.16, 'sine', 0.14);
  }

  sfxCanHit(strong = true): void {
    const base = strong ? 920 : 680;
    this.playNoise(strong ? 0.26 : 0.14, 'highpass', 1800, 900, strong ? 0.34 : 0.2);
    this.playTone(base, base * 0.65, 0.18, 'square', 0.18);
    this.playTone(base * 1.47, base * 1.1, 0.22, 'triangle', 0.16, 0.04);
    if (strong) {
      this.playTone(base * 0.85, base * 0.5, 0.2, 'square', 0.14, 0.09);
    }
  }

  sfxCanMiss(): void {
    this.playTone(150, 75, 0.14, 'sine', 0.24);
    this.playNoise(0.1, 'lowpass', 450, 180, 0.18);
  }

  sfxAlert(): void {
    this.playTone(587, 880, 0.11, 'square', 0.2);
    this.playTone(880, 1175, 0.16, 'square', 0.22, 0.09);
  }

  sfxInvestigate(): void {
    this.playTone(440, 520, 0.12, 'triangle', 0.2);
    this.playTone(520, 659, 0.16, 'triangle', 0.2, 0.11);
  }

  sfxTag(): void {
    this.playGandangBeat(true);
    this.playTone(740, 1175, 0.12, 'triangle', 0.26, 0.02);
    this.playTone(988, 1318, 0.18, 'triangle', 0.22, 0.1);
  }

  sfxHoe(): void {
    this.playNoise(0.14, 'lowpass', 620, 220, 0.28);
    this.playTone(160, 70, 0.12, 'sawtooth', 0.16);
  }

  sfxWater(): void {
    this.playNoise(0.32, 'bandpass', 700, 1600, 0.2);
    this.playTone(440, 620, 0.09, 'sine', 0.14, 0.02);
    this.playTone(580, 820, 0.09, 'sine', 0.14, 0.1);
    this.playTone(740, 980, 0.11, 'sine', 0.14, 0.18);
  }

  sfxHarvest(): void {
    this.playNoise(0.14, 'highpass', 2200, 1200, 0.2);
    this.playTalempongNote(2, undefined, 0.2, 0.22);
    this.playTalempongNote(4, this.getContextTime() + 0.08, 0.28, 0.22);
  }

  sfxCoin(): void {
    this.playTone(987.77, 987.77, 0.09, 'sine', 0.24);
    this.playTone(1318.5, 1318.5, 0.22, 'sine', 0.26, 0.075);
  }

  sfxBuffalo(): void {
    this.playTone(135, 82, 0.14, 'sawtooth', 0.18);
    this.playNoise(0.1, 'bandpass', 500, 260, 0.22, 0.03);
  }

  sfxWind(): void {
    this.playNoise(0.55, 'bandpass', 380, 1100, 0.24);
  }

  sfxSnap(): void {
    this.playNoise(0.08, 'highpass', 2400, 900, 0.35);
    this.playTone(1100, 240, 0.11, 'sawtooth', 0.24);
  }

  sfxSilekHit(good = true): void {
    if (good) {
      this.playNoise(0.09, 'bandpass', 1400, 600, 0.22);
      this.playGandangBeat(true);
      this.playTone(659, 880, 0.12, 'triangle', 0.2, 0.03);
    } else {
      this.playTone(190, 120, 0.18, 'sawtooth', 0.22);
    }
  }

  sfxSleep(): void {
    const now = this.getContextTime();
    this.playTalempongNote(4, now, 0.45, 0.18);
    this.playTalempongNote(3, now + 0.18, 0.45, 0.18);
    this.playTalempongNote(2, now + 0.36, 0.5, 0.18);
    this.playTalempongNote(0, now + 0.54, 0.75, 0.2);
  }

  sfxRhythmHit(judgment: RhythmJudgment): void {
    if (judgment === 'PERFECT') {
      this.playTone(1174.66, 1318.5, 0.1, 'sine', 0.18);
    } else if (judgment === 'GOOD') {
      this.playTone(880, 880, 0.09, 'triangle', 0.14);
    } else {
      this.playTone(165, 110, 0.12, 'sawtooth', 0.18);
    }
  }
}

export const audioEngine = new AudioEngine();
