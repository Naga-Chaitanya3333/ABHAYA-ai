class SafetyAudioService {
  private ctx: AudioContext | null = null;
  private sirenOscillator: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenInterval: number | null = null;
  private ringInterval: number | null = null;
  private sirenRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // iOS/autoplay restriction — will resume on next direct gesture
      });
    }
    return this.ctx;
  }

  public startSiren(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (this.sirenRunning) return true;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(780, ctx.currentTime);
      gain.gain.setValueAtTime(0.32, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      let high = false;
      this.sirenInterval = window.setInterval(() => {
        if (!this.ctx || !this.sirenOscillator) return;
        const target = high ? 780 : 1560;
        this.sirenOscillator.frequency.exponentialRampToValueAtTime(
          target,
          this.ctx.currentTime + 0.28
        );
        high = !high;
      }, 320);

      this.sirenOscillator = osc;
      this.sirenGain = gain;
      this.sirenRunning = true;
      return true;
    } catch {
      this.stopSiren();
      return false;
    }
  }

  public stopSiren(): void {
    if (this.sirenInterval !== null) {
      window.clearInterval(this.sirenInterval);
      this.sirenInterval = null;
    }
    if (this.sirenOscillator) {
      try {
        this.sirenOscillator.stop();
        this.sirenOscillator.disconnect();
      } catch {
        // ignore if already stopped
      }
      this.sirenOscillator = null;
    }
    if (this.sirenGain) {
      try {
        this.sirenGain.disconnect();
      } catch {
        // ignore
      }
      this.sirenGain = null;
    }
    this.sirenRunning = false;
  }

  public playCountdownBeep(finalBeep = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(finalBeep ? 1040 : 660, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (finalBeep ? 0.35 : 0.16));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.addEventListener('ended', () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      });
      osc.start();
      osc.stop(ctx.currentTime + (finalBeep ? 0.36 : 0.18));
    } catch {
      // ignore audio restrictions
    }
  }

  public startRingtone(): void {
    this.stopRingtone();
    const chime = () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.14);
          gain.gain.setValueAtTime(0.001, now + idx * 0.14);
          gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.14 + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.38);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.addEventListener('ended', () => {
            try {
              osc.disconnect();
              gain.disconnect();
            } catch {
              // ignore
            }
          });
          osc.start(now + idx * 0.14);
          osc.stop(now + idx * 0.14 + 0.4);
        });
      } catch {
        // ignore audio errors
      }
    };
    chime();
    this.ringInterval = window.setInterval(chime, 2400);
  }

  public stopRingtone(): void {
    if (this.ringInterval !== null) {
      window.clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  public vibrate(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // unsupported
      }
    }
  }
}

export const safetyAudio = new SafetyAudioService();
