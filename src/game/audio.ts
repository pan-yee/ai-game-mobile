export class AudioSystem {
  private ctx: AudioContext | null = null;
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
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlockAndStartBgm(): void {
    this.ensureContext();
    if (!this.bgmEl && typeof Audio !== 'undefined') {
      this.bgmEl = new Audio('./assets/bgm-warring-states.mp3');
      this.bgmEl.loop = true;
      this.bgmEl.volume = 0.34;
    }
    if (this.bgmEl && !this.muted && this.bgmEnabled) {
      this.bgmEl.play().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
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
    if (!ctx) return;

    const now = ctx.currentTime;
    const minGap = sfx === 'bolt' ? 0.09 : sfx === 'clash' ? 0.14 : 0.05;
    if (this.lastSfxTime[sfx] && now - this.lastSfxTime[sfx] < minGap) {
      return;
    }
    this.lastSfxTime[sfx] = now;

    switch (sfx) {
      case 'coin': {
        // Addictive CoinKeep escalating musical chime on rapid gold pickups!
        if (now - this.lastCoinTs < 0.45) {
          this.coinStreak = Math.min(10, this.coinStreak + 1);
        } else {
          this.coinStreak = 0;
        }
        this.lastCoinTs = now;
        const baseFreq = 784 * Math.pow(1.06, this.coinStreak);
        this.tone(ctx, baseFreq, baseFreq * 1.25, 0.085, 'triangle', 0.085);
        break;
      }
      case 'crit':
        this.noiseBurst(ctx, 0.11, 3200, 0.1);
        this.tone(ctx, 1480, 740, 0.09, 'sawtooth', 0.07);
        break;
      case 'ultimate':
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

  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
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
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noiseBurst(ctx: AudioContext, duration: number, filterFreq: number, volume: number): void {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }
}
