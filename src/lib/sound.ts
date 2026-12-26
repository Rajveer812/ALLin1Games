const MUTE_KEY = 'squadplay_sfx_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = localStorage.getItem(MUTE_KEY) === '1';

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('touchstart', unlock, { passive: true });
      window.addEventListener('pointerdown', unlock, { passive: true });
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(val: boolean) {
    this.muted = val;
    localStorage.setItem(MUTE_KEY, val ? '1' : '0');
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.08, delaySec = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  playDiceRoll() {
    this.tone(320, 0.05, 'triangle', 0.06, 0);
    this.tone(440, 0.05, 'triangle', 0.06, 0.05);
    this.tone(580, 0.08, 'sine', 0.07, 0.1);
  }

  playMove() {
    this.tone(520, 0.08, 'sine', 0.07, 0);
  }

  playUnoCard() {
    this.tone(420, 0.07, 'triangle', 0.07, 0);
    this.tone(630, 0.09, 'sine', 0.06, 0.04);
  }

  playUnoShout() {
    this.tone(587, 0.12, 'sawtooth', 0.07, 0);
    this.tone(880, 0.22, 'triangle', 0.09, 0.11);
  }

  playBingoBall() {
    this.tone(660, 0.08, 'sine', 0.07, 0);
    this.tone(880, 0.14, 'sine', 0.07, 0.07);
  }

  playDaub() {
    this.tone(480, 0.06, 'sine', 0.06, 0);
  }

  playPing() {
    this.tone(740, 0.09, 'sine', 0.05, 0);
  }

  playPenFlick() {
    this.tone(240, 0.06, 'triangle', 0.08, 0);
    this.tone(420, 0.08, 'sine', 0.06, 0.03);
  }

  playKnockOff() {
    this.tone(360, 0.08, 'sawtooth', 0.07, 0);
    this.tone(180, 0.16, 'triangle', 0.08, 0.06);
  }

  playWinFanfare() {
    this.tone(523.25, 0.14, 'triangle', 0.09, 0);
    this.tone(659.25, 0.14, 'triangle', 0.09, 0.12);
    this.tone(783.99, 0.14, 'triangle', 0.09, 0.24);
    this.tone(1046.5, 0.35, 'triangle', 0.11, 0.36);
  }
}

export const sound = new SoundEngine();
