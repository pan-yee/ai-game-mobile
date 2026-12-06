import { DEFAULT_SETTINGS, type GameSettings } from './storage';

export type VoiceLineId = `${'baiqi' | 'sunbin' | 'limu'}_${'briefing' | 'ult'}`
  | 'stage1_boulders' | 'stage2_supply' | 'stage3_water' | 'edict_chosen' | 'boss_arrive' | 'victory_cheer';
export type VoiceId = VoiceLineId;

const MAX_VOICES = 16;
// DynamicsCompressorNode protects peaks cleanly so combat SFX stay punchy alongside BGM
const SFX_HEADROOM = 0.34;

export type CombatIntensity = 'calm' | 'battle' | 'boss' | 'victory';

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private activeVoices = 0;
  private settings = DEFAULT_SETTINGS;
  private musicIntensity = 0.34;
  private combatIntensity: CombatIntensity = 'calm';
  private victoryPending = false;
  private musicPaused = false;
  private unlocked = false;
  private musicGain: GainNode | null = null;
  private ambient: AudioBufferSourceNode | null = null;
  private ambientBuffer: AudioBuffer | null = null;
  private nextBeat = 0;
  private beat = 0;
  private voiceEl: HTMLAudioElement | null = null;
  private voiceDuck = 1;
  private bgmEl: HTMLAudioElement | null = null;
  private bossBgmEl: HTMLAudioElement | null = null;
  private bossMix = 0;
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
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 12;
          comp.ratio.value = 6;
          comp.attack.value = 0.004;
          comp.release.value = 0.16;
          this.sfxGain.connect(comp);
          comp.connect(this.masterGain);
        } else {
          this.sfxGain.connect(this.masterGain);
        }
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.musicGain.connect(this.masterGain);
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
    this.syncMusic();
  }

  stopVoice(): void {
    this.voiceEl?.pause();
    this.voiceEl = null;
    this.voiceDuck = 1;
  }

  playVoice(id: VoiceId): void {
    this.stopVoice();
    if (this.muted || typeof Audio === 'undefined') return;
    const voice = new Audio(`./assets/voice/${id}.mp3?v=6.0.0`);
    this.voiceEl = voice;
    this.voiceDuck = 0.38;
    voice.volume = this.settings.masterVolume * this.settings.sfxVolume;
    const restoreDuck = () => {
      if (this.voiceEl === voice) {
        this.voiceEl = null;
        this.voiceDuck = 1;
        this.syncMusic();
      }
    };
    voice.addEventListener('ended', restoreDuck, { once: true });
    voice.addEventListener('error', restoreDuck, { once: true });
    this.syncMusic();
    voice.play().catch(restoreDuck);
  }

  playCoinCombo(count = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.masterVolume === 0 || this.settings.sfxVolume === 0) return;
    const now = ctx.currentTime;
    // Rising Warring States pentatonic scale (宫商角徵羽 + high 宫商) with metallic bell shimmer
    const steps = [0, 2, 4, 7, 9, 12, 14];
    this.coinStreak = now - this.lastCoinTs < 0.72 ? this.coinStreak + 1 : 0;
    for (let i = 0; i < Math.min(count, 4); i++) {
      const pitch = 784 * 2 ** (steps[Math.min(steps.length - 1, this.coinStreak + i)] / 12);
      this.tone(ctx, pitch, pitch * 1.01, 0.11, 'triangle', 0.085, i * 0.026);
      this.tone(ctx, pitch * 2.0, pitch * 2.0, 0.075, 'sine', 0.032, i * 0.026);
    }
    this.coinStreak = Math.min(steps.length - 1, this.coinStreak + count - 1);
    this.lastCoinTs = now;
  }

  unlockAndStartBgm(): void {
    this.unlocked = true;
    this.ensureContext();
    if (!this.bgmEl && typeof Audio !== 'undefined') {
      this.bgmEl = new Audio('./assets/bgm-warring-states.mp3?v=6.0.0');
      this.bgmEl.loop = true;
      this.applySettings(this.settings);
    }
    if (!this.bossBgmEl && typeof Audio !== 'undefined') {
      this.bossBgmEl = new Audio('./assets/bgm-boss-war.mp3?v=6.0.0');
      this.bossBgmEl.loop = true;
      this.bossBgmEl.preload = 'auto';
      this.bossBgmEl.volume = 0;
    }
    this.syncMusic();
  }

  setCombatIntensity(state: CombatIntensity): void {
    if (state === this.combatIntensity) return;
    this.combatIntensity = state;
    this.victoryPending = state === 'victory';
    this.beat = 0;
    this.nextBeat = 0;
    this.syncMusic();
  }

  setMusicPaused(paused: boolean): void {
    if (this.musicPaused === paused) return;
    this.musicPaused = paused;
    this.syncMusic();
  }

  private get musicAudible(): boolean {
    return this.unlocked && this.bgmEnabled && !this.muted && !this.musicPaused &&
      this.settings.bgmVolume > 0 && this.settings.masterVolume > 0;
  }

  private syncMusic(): void {
    const audible = this.musicAudible;
    const useBossTrack = this.combatIntensity === 'boss';
    if (useBossTrack && audible && !this.bossBgmEl && typeof Audio !== 'undefined') {
      this.bossBgmEl = new Audio('./assets/bgm-boss-war.mp3?v=6.0.0');
      this.bossBgmEl.loop = true;
      this.bossBgmEl.volume = 0;
    }
    const baseVol = this.musicIntensity * this.settings.masterVolume * this.settings.bgmVolume * this.voiceDuck;
    if (this.bgmEl) {
      const mainVol = audible ? Math.max(0, baseVol * (1 - this.bossMix)) : 0;
      this.bgmEl.volume = Math.min(1, mainVol);
      if (audible && mainVol > 0.005) {
        if (this.bgmEl.paused) this.bgmEl.play().catch(() => {});
      } else if (!audible || this.bossMix >= 0.99) {
        this.bgmEl.pause();
      }
    }
    if (this.bossBgmEl) {
      const bossVol = audible ? Math.max(0, baseVol * 1.12 * this.bossMix) : 0;
      this.bossBgmEl.volume = Math.min(1, bossVol);
      if (audible && (useBossTrack || bossVol > 0.005)) {
        if (this.bossBgmEl.paused) this.bossBgmEl.play().catch(() => {});
      } else {
        this.bossBgmEl.pause();
      }
    }
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (!ctx || !bus) return;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(audible ? this.settings.bgmVolume * 0.22 * this.voiceDuck : 0, ctx.currentTime, 0.06);
    if (!audible) {
      this.ambient?.stop();
      this.ambient = null;
      return;
    }
    if (this.ambient) return;
    if (!this.ambientBuffer) {
      const sampleRate = 12000;
      const buffer = ctx.createBuffer(1, sampleRate * 8, sampleRate);
      const data = buffer.getChannelData(0);
      let wind = 0;
      let crackle = 0;
      for (let i = 0; i < data.length; i++) {
        const noise = Math.random() * 2 - 1;
        wind += (noise - wind) * 0.028;
        if (Math.abs(noise) > 0.998 && Math.random() < 0.35) crackle = noise * 0.14;
        crackle *= 0.83;
        const edge = Math.min(1, i / 700, (data.length - 1 - i) / 700);
        data[i] = edge * (wind * (0.11 + 0.045 * Math.sin(i / 15000)) + crackle);
      }
      this.ambientBuffer = buffer;
    }
    const source = ctx.createBufferSource();
    source.buffer = this.ambientBuffer;
    source.loop = true;
    source.connect(bus);
    source.onended = () => source.disconnect();
    source.start();
    this.ambient = source;
  }

  updateCombatAudio(dt: number): void {
    const state = this.combatIntensity;
    const target = { calm: 0.32, battle: 0.42, boss: 0.5, victory: 0.24 }[state];
    this.musicIntensity += (target - this.musicIntensity) * (1 - Math.exp(-dt * 3));
    const targetBossMix = state === 'boss' ? 1 : 0;
    this.bossMix += (targetBossMix - this.bossMix) * (1 - Math.exp(-dt * 2.2));
    if (Math.abs(targetBossMix - this.bossMix) < 0.01) this.bossMix = targetBossMix;
    const baseVol = this.musicIntensity * this.settings.masterVolume * this.settings.bgmVolume * this.voiceDuck;
    if (this.bgmEl) {
      const mainVol = this.musicAudible ? Math.min(1, baseVol * (1 - this.bossMix)) : 0;
      this.bgmEl.volume = mainVol;
      if (this.musicAudible && mainVol > 0.005 && this.bgmEl.paused) this.bgmEl.play().catch(() => {});
      else if (mainVol <= 0.002 && !this.bgmEl.paused) this.bgmEl.pause();
    }
    if (this.bossBgmEl) {
      const bossVol = this.musicAudible ? Math.min(1, baseVol * 1.12 * this.bossMix) : 0;
      this.bossBgmEl.volume = bossVol;
      if (this.musicAudible && bossVol > 0.005 && this.bossBgmEl.paused) this.bossBgmEl.play().catch(() => {});
      else if (bossVol <= 0.002 && !this.bossBgmEl.paused) this.bossBgmEl.pause();
    }
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (!this.musicAudible || !ctx || ctx.state !== 'running' || !bus) return;
    if (state === 'victory' && this.victoryPending) {
      this.victoryPending = false;
      [196, 246.94, 293.66, 392].forEach((pitch, i) => this.brass(ctx, bus, pitch, 0.9, i * 0.075));
    }
    if (state === 'calm' || state === 'victory' || ctx.currentTime < this.nextBeat) return;
    const boss = state === 'boss';
    const accent = this.beat % 4 === 0;
    const pitch = accent ? 88 : 66;
    this.tone(ctx, pitch, 30, accent ? 0.37 : 0.22, 'sine', accent ? 0.25 : 0.13, 0, bus);
    this.tone(ctx, pitch * 2.4, 58, 0.12, 'triangle', 0.045, 0, bus);
    if (accent && this.beat % (boss ? 8 : 16) === 0) this.brass(ctx, bus, boss ? 110 : 146.83, 0.72, 0.06);
    this.beat++;
    this.nextBeat = ctx.currentTime + (boss ? 0.34 : 0.62);
  }

  private brass(ctx: AudioContext, bus: GainNode, pitch: number, duration: number, delay: number): void {
    this.tone(ctx, pitch * 0.97, pitch, duration, 'triangle', 0.13, delay, bus, 0.075);
    this.tone(ctx, pitch * 1.99, pitch * 2, duration * 0.78, 'sawtooth', 0.035, delay, bus, 0.095);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.stopVoice();
    this.applySettings(this.settings);
    if (!this.muted && this.unlocked) this.ensureContext();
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
        // Punchy sub-bass impact + crisp bronze-steel blade ring
        this.tone(ctx, 130, 46, 0.12, 'sine', 0.19);
        this.noiseBurst(ctx, 0.11, 3400, 0.12);
        this.tone(ctx, 1680, 820, 0.10, 'sawtooth', 0.075);
        this.tone(ctx, 2240, 2120, 0.14, 'sine', 0.045, 0.012);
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
      case 'draft_pick':
        // Warm Warring States bronze chime pentatonic triad on roguelike card selection
        this.tone(ctx, 523.25, 523.25, 0.14, 'triangle', 0.10);
        this.tone(ctx, 659.25, 659.25, 0.16, 'triangle', 0.11, 0.055);
        this.tone(ctx, 783.99, 1046.5, 0.24, 'sine', 0.12, 0.11);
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
        this.tone(ctx, 63, 27, 0.43, 'sine', 0.24);
        this.noiseBurst(ctx, 0.16, 920, 0.14, 0.034, 'bandpass');
        break;
      case 'clash':
        this.noiseBurst(ctx, 0.09, 2400, 0.07);
        this.tone(ctx, 1200, 520, 0.07, 'square', 0.04);
        this.tone(ctx, 382, 233, 0.16, 'triangle', 0.17);
        this.tone(ctx, 1789, 1742, 0.19, 'sine', 0.085);
        this.tone(ctx, 2479, 2411, 0.14, 'sine', 0.047);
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
    delay = 0,
    bus?: GainNode,
    attack = 0.015
  ): void {
    if (!bus && this.activeVoices >= MAX_VOICES) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    if (bus) {
      gain.connect(bus);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    } else {
      this.connectVoice(osc, gain);
    }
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
