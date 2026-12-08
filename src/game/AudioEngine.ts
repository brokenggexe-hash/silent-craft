import { SoundMaterial } from './types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private volume = 0.6;
  private muted = false;

  public setSettings(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNoiseBurst(duration: number, freq: number, q: number, gainPeak: number, type: BiquadFilterType = 'bandpass'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.max(256, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    filter.Q.setValueAtTime(q, ctx.currentTime);

    const gain = ctx.createGain();
    const peak = gainPeak * this.volume;
    gain.gain.setValueAtTime(peak, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  private playTone(freqStart: number, freqEnd: number, duration: number, oscType: OscillatorType, gainPeak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), ctx.currentTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak * this.volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  public playStep(mat: SoundMaterial): void {
    switch (mat) {
      case 'stone':
        this.playNoiseBurst(0.06, 950 + Math.random() * 250, 2.2, 0.14);
        break;
      case 'wood':
        this.playTone(170 + Math.random() * 35, 95, 0.06, 'triangle', 0.14);
        break;
      case 'sand':
        this.playNoiseBurst(0.075, 1650 + Math.random() * 350, 1.4, 0.1);
        break;
      case 'water':
        this.playNoiseBurst(0.11, 520 + Math.random() * 180, 1.2, 0.16, 'lowpass');
        break;
      case 'leaves':
        this.playNoiseBurst(0.07, 2100 + Math.random() * 400, 1.8, 0.11);
        break;
      default:
        this.playNoiseBurst(0.065, 680 + Math.random() * 220, 1.6, 0.12);
        break;
    }
  }

  public playMineTick(mat: SoundMaterial): void {
    const pitch = mat === 'stone' ? 620 : mat === 'wood' ? 280 : 420;
    this.playNoiseBurst(0.055, pitch + Math.random() * 160, 2.0, 0.16);
  }

  public playBreak(mat: SoundMaterial): void {
    if (mat === 'glass') {
      this.playTone(1850, 720, 0.11, 'sine', 0.2);
      this.playNoiseBurst(0.14, 3200, 1.2, 0.22, 'highpass');
      return;
    }
    if (mat === 'stone') {
      this.playTone(145, 68, 0.11, 'square', 0.16);
      this.playNoiseBurst(0.12, 820, 1.4, 0.24);
      return;
    }
    if (mat === 'wood') {
      this.playTone(210, 90, 0.1, 'triangle', 0.22);
      this.playNoiseBurst(0.09, 540, 1.5, 0.18);
      return;
    }
    this.playNoiseBurst(0.11, 460 + Math.random() * 140, 1.1, 0.24, 'lowpass');
  }

  public playPlace(mat: SoundMaterial): void {
    const base = mat === 'stone' ? 220 : mat === 'wood' ? 280 : 190;
    this.playTone(base, base * 0.68, 0.075, 'triangle', 0.22);
    this.playNoiseBurst(0.045, base * 2.5, 1.8, 0.1);
  }

  public playHurt(): void {
    this.playTone(190, 75, 0.18, 'sawtooth', 0.22);
    this.playNoiseBurst(0.12, 420, 1.2, 0.2);
  }

  public playEat(): void {
    this.playNoiseBurst(0.08, 920 + Math.random() * 250, 2.0, 0.18);
    this.playTone(340, 220, 0.06, 'triangle', 0.1);
  }

  public playClick(): void {
    this.playTone(620, 480, 0.045, 'square', 0.09);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
