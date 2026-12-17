/**
 * Procedural 8-bit Web Audio API sound effects engine.
 * Zero external audio assets or third-party dependencies.
 */

const STORAGE_KEY = 'gtw_sound_muted';

type BrowserWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

interface ToneOptions {
  type: OscillatorType;
  startFreq: number;
  endFreq?: number;
  startOffset?: number;
  duration: number;
  volume?: number;
  stepped?: boolean;
}

class SoundEffectsEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    this.muted = this.readStoredMute();
  }

  private readStoredMute(): boolean {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return false;
      }
      return window.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private writeStoredMute(value: boolean): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
      }
    } catch {
      // Ignore storage failures in restricted environments
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (typeof window === 'undefined') return null;
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as BrowserWindow).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Ignore resume failures in headless/restricted browsers
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
    const now = ctx.currentTime + (opts.startOffset ?? 0);
    const duration = Math.max(0.015, opts.duration);
    const volume = opts.volume ?? 0.1;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, now);

    if (opts.endFreq !== undefined && opts.endFreq !== opts.startFreq) {
      if (opts.stepped) {
        osc.frequency.setValueAtTime(opts.endFreq, now + duration * 0.45);
      } else {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.endFreq),
          now + duration
        );
      }
    }

    const attack = Math.min(0.005, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playSafe(fn: (ctx: AudioContext) => void): void {
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      fn(ctx);
    } catch {
      // Never throw in headless or audio-restricted environments
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.writeStoredMute(muted);
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    return next;
  }

  /** Short 45ms square wave blip (660Hz -> 880Hz). */
  public playClick(): void {
    this.playSafe(ctx => {
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 660,
        endFreq: 880,
        duration: 0.045,
        volume: 0.09,
        stepped: true,
      });
    });
  }

  /** Crisp 55ms triangle + square tick (520Hz -> 640Hz). */
  public playTabSwitch(): void {
    this.playSafe(ctx => {
      this.scheduleTone(ctx, {
        type: 'triangle',
        startFreq: 520,
        endFreq: 640,
        duration: 0.055,
        volume: 0.09,
        stepped: true,
      });
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 520,
        endFreq: 640,
        duration: 0.05,
        volume: 0.045,
        stepped: true,
      });
    });
  }

  /** Delicate high square sparkle (987Hz -> 1318Hz, 70ms, low volume 0.05). */
  public playCanvasSpark(): void {
    this.playSafe(ctx => {
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 987,
        endFreq: 1318,
        duration: 0.07,
        volume: 0.05,
        stepped: true,
      });
    });
  }

  /** Rising 2-note arcane chirp (440Hz -> 660Hz, 110ms total). */
  public playSend(): void {
    this.playSafe(ctx => {
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 440,
        startOffset: 0,
        duration: 0.055,
        volume: 0.09,
      });
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 660,
        startOffset: 0.055,
        duration: 0.055,
        volume: 0.1,
      });
    });
  }

  /** Mystical 3-note chime whose pitch brightens slightly with closenessPercent. */
  public playReceive(closenessPercent = 0): void {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(closenessPercent) ? closenessPercent : 0));
    const pitchScale = 1 + (clamped / 100) * 0.16;
    const notes = [392, 523, 659];

    this.playSafe(ctx => {
      notes.forEach((baseFreq, index) => {
        const freq = baseFreq * pitchScale;
        const offset = index * 0.065;
        const duration = index === notes.length - 1 ? 0.14 : 0.085;
        this.scheduleTone(ctx, {
          type: 'triangle',
          startFreq: freq,
          startOffset: offset,
          duration,
          volume: 0.11,
        });
        this.scheduleTone(ctx, {
          type: 'square',
          startFreq: freq,
          startOffset: offset,
          duration: duration * 0.8,
          volume: 0.035,
        });
      });
    });
  }

  /** Classic 8-bit RPG treasure fanfare (C5 -> E5 -> G5 -> C6). */
  public playUnlock(): void {
    const arpeggio = [
      { freq: 523, offset: 0, duration: 0.085 },
      { freq: 659, offset: 0.075, duration: 0.085 },
      { freq: 784, offset: 0.15, duration: 0.085 },
      { freq: 1046, offset: 0.225, duration: 0.26 },
    ];

    this.playSafe(ctx => {
      for (const note of arpeggio) {
        this.scheduleTone(ctx, {
          type: 'square',
          startFreq: note.freq,
          startOffset: note.offset,
          duration: note.duration,
          volume: 0.1,
        });
        this.scheduleTone(ctx, {
          type: 'triangle',
          startFreq: note.freq * 0.5,
          startOffset: note.offset,
          duration: note.duration,
          volume: 0.05,
        });
      }
    });
  }

  /** Descending 2-tone retro buzz (220Hz -> 165Hz, sawtooth/square, 180ms). */
  public playFail(): void {
    this.playSafe(ctx => {
      this.scheduleTone(ctx, {
        type: 'sawtooth',
        startFreq: 220,
        startOffset: 0,
        duration: 0.085,
        volume: 0.08,
      });
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 220,
        startOffset: 0,
        duration: 0.085,
        volume: 0.045,
      });
      this.scheduleTone(ctx, {
        type: 'sawtooth',
        startFreq: 165,
        startOffset: 0.085,
        duration: 0.095,
        volume: 0.085,
      });
      this.scheduleTone(ctx, {
        type: 'square',
        startFreq: 165,
        startOffset: 0.085,
        duration: 0.095,
        volume: 0.045,
      });
    });
  }

  /** Crisp 3-step rewind sweep (660Hz -> 440Hz -> 330Hz). */
  public playReset(): void {
    const steps = [660, 440, 330];
    this.playSafe(ctx => {
      steps.forEach((freq, idx) => {
        this.scheduleTone(ctx, {
          type: 'square',
          startFreq: freq,
          startOffset: idx * 0.055,
          duration: 0.06,
          volume: 0.09,
        });
      });
    });
  }
}

export const soundFX = new SoundEffectsEngine();
