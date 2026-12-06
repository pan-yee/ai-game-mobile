import { DEFAULT_SETTINGS, type GameSettings } from './storage';

export type VoiceLineId = `${'baiqi' | 'sunbin' | 'limu'}_${'briefing' | 'ult'}`
  | 'stage1_boulders' | 'stage2_supply' | 'stage3_water' | 'edict_chosen' | 'boss_arrive' | 'victory_cheer';
export type VoiceId = VoiceLineId;

const MAX_VOICES = 16;
// Maximum voice gain is 0.30. Keep the voice bus below 0.44 even at full volume,
// leaving room for the BGM's peak mix level of 0.53.
const SFX_HEADROOM = 0.09;

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private activeVoices = 0;
  private settings = DEFAULT_SETTINGS;
  private musicIntensity = 0.34;
  private voiceEl: HTMLAudioElement | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  muted = false;
  bgmEnabled = true;
  private lastSfxTime: Record<string, number> = {};
  private coinStreak = 0;
  private lastCoinTs = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.masterGain.gain.value = this.settings.masterVolume;
        // Leave headroom even if every scheduled voice peaks at once.
        this.sfxGain.gain.value = this.settings.sfxVolume * SFX_HEADROOM;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  applySettings(settings: GameSettings): void {
    this.settings = { ...settings };
    if (this.ctx && this.masterGain && this.sfxGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : settings.masterVolume, now, 0.015);
      this.sfxGain.gain.setTargetAtTime(settings.sfxVolume * SFX_HEADROOM, now, 0.015);
    }
    if (this.voiceEl) this.voiceEl.volume = this.muted ? 0 : settings.masterVolume * settings.sfxVolume;
    if (this.bgmEl) this.bgmEl.volume = this.musicIntensity * settings.masterVolume * settings.bgmVolume;
  }

  stopVoice(): void {
    this.voiceEl?.pause();
    this.voiceEl = null;
  }

  playVoice(id: VoiceId): void {
    this.stopVoice();
    if (this.muted || typeof Audio === 'undefined') return;
    const voice = new Audio(`./assets/voice/${id}.mp3?v=3.2.0`);
    this.voiceEl = voice;
    voice.volume = this.settings.masterVolume * this.settings.sfxVolume;
    voice.play().catch(() => {});
  }

  playCoinCombo(count = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.masterVolume === 0 || this.settings.sfxVolume === 0) return;
    const now = ctx.currentTime;
    const steps = [0, 2, 5, 7, 10];
    this.coinStreak = now - this.lastCoinTs < 0.65 ? this.coinStreak + 1 : 0;
    for (let i = 0; i < Math.min(count, steps.length); i++) {
      const pitch = 784 * 2 ** (steps[Math.min(steps.length - 1, this.coinStreak + i)] / 12);
      this.tone(ctx, pitch, pitch, 0.10, 'triangle', 0.085, i * 0.026);
    }
    this.coinStreak = Math.min(steps.length - 1, this.coinStreak + count - 1);
    this.lastCoinTs = now;
  }

  unlockAndStartBgm(): void {
    this.ensureContext();
    if (!this.bgmEl && typeof Audio !== 'undefined') {
      this.bgmEl = new Audio('./assets/bgm-warring-states.mp3?v=3.2.0');
      this.bgmEl.loop = true;
      this.applySettings(this.settings);
    }
    if (this.bgmEl && !this.muted && this.bgmEnabled) {
      this.bgmEl.play().catch(() => {});
    }
  }

  updateBattleIntensity(intense: boolean, dt: number): void {
    if (!this.bgmEl) return;
    const target = intense ? 0.53 : 0.34;
    this.musicIntensity += (target - this.musicIntensity) * (1 - Math.exp(-dt * 3));
    this.bgmEl.volume = this.musicIntensity * this.settings.masterVolume * this.settings.bgmVolume;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.stopVoice();
    this.applySettings(this.settings);
    if (this.bgmEl) {
      if (this.muted) {
        this.bgmEl.pause();
      } else if (this.bgmEnabled) {
        this.bgmEl.play().catch(() => {});
      }
    }
    return this.muted;
  }

  play(sfx: string): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.masterVolume === 0 || this.settings.sfxVolume === 0 || this.activeVoices >= MAX_VOICES) return;

    const now = ctx.currentTime;
    const minGap = sfx === 'bolt' ? 0.09 : sfx === 'clash' ? 0.14 : 0.05;
    if (now - (this.lastSfxTime[sfx] ?? -Infinity) < minGap) {
      return;
    }
    this.lastSfxTime[sfx] = now;

    switch (sfx) {
      case 'ram_hit':
        this.tone(ctx, 95, 32, 0.28, 'sine', 0.30);
        this.tone(ctx, 170, 47, 0.18, 'triangle', 0.15, 0.022);
        this.noiseBurst(ctx, 0.13, 780, 0.18);
        this.noiseBurst(ctx, 0.061, 3360, 0.13, 0.036);
        break;
      case 'arrow_volley':
        for (let i = 0; i < 4; i++) {
          this.noiseBurst(ctx, 0.12, 1700 + i * 510, 0.04, i * 0.041, 'bandpass');
          this.tone(ctx, 580 + i * 72, 235, 0.12, 'sine', 0.025, i * 0.041);
        }
        break;
      case 'cheer':
        [196, 246.94, 293.66, 392].forEach((pitch, i) => {
          this.tone(ctx, pitch, pitch * 0.997, 0.54, 'triangle', 0.12, i * 0.08);
          this.tone(ctx, pitch * 2, pitch * 1.995, 0.29, 'sawtooth', 0.023, i * 0.08);
        });
        break;
      case 'caravan':
        [523.25, 659.25, 1046.5].forEach((pitch, i) => {
          this.tone(ctx, pitch, pitch, 0.48, 'sine', 0.12, i * 0.082);
          this.tone(ctx, pitch * 2.76, pitch * 2.75, 0.17, 'sine', 0.04, i * 0.082);
        });
        break;
      case 'sell':
        this.tone(ctx, 830, 735, 0.12, 'triangle', 0.12);
        this.tone(ctx, 1175, 1046, 0.22, 'sine', 0.15, 0.069);
        break;
      case 'forge':
        this.noiseBurst(ctx, 0.06, 5100, 0.15);
        [421, 997, 1741, 2897].forEach((pitch, i) => {
          this.tone(ctx, pitch, pitch * 0.99, 0.46 - i * 0.055, 'sine', 0.11 / (1 + i * 0.45));
        });
        break;
      case 'coin':
        this.playCoinCombo();
        break;
      case 'crit':
        this.noiseBurst(ctx, 0.11, 3200, 0.1);
        this.tone(ctx, 1480, 740, 0.09, 'sawtooth', 0.07);
        break;
      case 'ultimate':
        this.tone(ctx, 86, 36, 0.42, 'sine', 0.27);
        this.tone(ctx, 69, 33, 0.36, 'sine', 0.19, 0.14);
        // Epic Musou bronze gong + thunder chord!
        this.noiseBurst(ctx, 0.45, 900, 0.22);
        this.tone(ctx, 146.8, 73.4, 0.55, 'sawtooth', 0.2);
        this.tone(ctx, 293.6, 587.3, 0.42, 'triangle', 0.16, 0.05);
        this.tone(ctx, 440, 880, 0.48, 'triangle', 0.14, 0.12);
        break;
      case 'boss':
        // Deep dramatic Warring States war horn + double taiko drum!
        this.tone(ctx, 98, 46, 0.3, 'sine', 0.28);
        this.tone(ctx, 98, 46, 0.32, 'sine', 0.28, 0.22);
        this.tone(ctx, 146.8, 196, 0.65, 'sawtooth', 0.14, 0.18);
        this.tone(ctx, 196, 174.6, 0.55, 'triangle', 0.12, 0.52);
        break;
      case 'ui':
        this.tone(ctx, 640, 860, 0.045, 'triangle', 0.06);
        break;
      case 'bolt':
        this.tone(ctx, 880, 320, 0.075, 'triangle', 0.06);
        break;
      case 'catapult':
        this.tone(ctx, 180, 95, 0.16, 'sawtooth', 0.09);
        break;
      case 'boom':
        this.noiseBurst(ctx, 0.28, 380, 0.16);
        this.tone(ctx, 110, 38, 0.25, 'sine', 0.18);
        break;
      case 'clash':
        this.noiseBurst(ctx, 0.09, 2400, 0.07);
        this.tone(ctx, 1200, 520, 0.07, 'square', 0.04);
        break;
      case 'march':
        this.tone(ctx, 150, 110, 0.12, 'sine', 0.11);
        this.tone(ctx, 220, 180, 0.08, 'triangle', 0.06, 0.06);
        break;
      case 'build':
        this.tone(ctx, 523.25, 523.25, 0.08, 'triangle', 0.11);
        this.tone(ctx, 659.25, 659.25, 0.11, 'triangle', 0.11, 0.07);
        this.tone(ctx, 783.99, 783.99, 0.15, 'triangle', 0.12, 0.14);
        break;
      case 'capture':
        // Resonant bronze gong chord
        this.tone(ctx, 220, 215, 0.55, 'triangle', 0.16);
        this.tone(ctx, 330, 328, 0.45, 'sine', 0.12, 0.03);
        this.tone(ctx, 440, 440, 0.4, 'triangle', 0.11, 0.06);
        break;
      case 'alarm':
        this.tone(ctx, 260, 195, 0.24, 'sawtooth', 0.11);
        this.tone(ctx, 230, 165, 0.28, 'sawtooth', 0.11, 0.16);
        break;
      case 'fire':
        this.noiseBurst(ctx, 0.52, 700, 0.18);
        this.tone(ctx, 130, 55, 0.42, 'sawtooth', 0.12);
        break;
      case 'drum':
        this.tone(ctx, 115, 48, 0.2, 'sine', 0.24);
        this.tone(ctx, 115, 48, 0.2, 'sine', 0.24, 0.16);
        this.tone(ctx, 135, 52, 0.3, 'sine', 0.28, 0.32);
        break;
      case 'horn':
        this.tone(ctx, 196, 293.66, 0.36, 'sawtooth', 0.1);
        this.tone(ctx, 293.66, 293.66, 0.32, 'triangle', 0.09, 0.22);
        break;
      case 'victory':
        this.tone(ctx, 392, 392, 0.15, 'triangle', 0.14);
        this.tone(ctx, 493.88, 493.88, 0.15, 'triangle', 0.14, 0.12);
        this.tone(ctx, 587.33, 587.33, 0.2, 'triangle', 0.15, 0.24);
        this.tone(ctx, 783.99, 783.99, 0.45, 'triangle', 0.16, 0.38);
        break;
      case 'defeat':
        this.tone(ctx, 293.66, 277.18, 0.22, 'sawtooth', 0.1);
        this.tone(ctx, 261.63, 220, 0.45, 'sawtooth', 0.1, 0.22);
        break;
    }
  }

  private connectVoice(source: AudioScheduledSourceNode, gain: GainNode, filter?: BiquadFilterNode): void {
    this.activeVoices++;
    gain.connect(this.sfxGain!);
    source.onended = () => {
      this.activeVoices--;
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
  }

  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.activeVoices >= MAX_VOICES) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    this.connectVoice(osc, gain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noiseBurst(ctx: AudioContext, duration: number, filterFreq: number, volume: number, delay = 0, type: BiquadFilterType = 'lowpass'): void {
    if (this.activeVoices >= MAX_VOICES) return;
    const start = ctx.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    src.connect(filter);
    filter.connect(gain);
    this.connectVoice(src, gain, filter);
    src.start(start);
  }
}
