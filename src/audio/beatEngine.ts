// Procedural Web Audio API Upbeat Corporate / Real Estate Instrumental Beat Engine
// 116 BPM modern clean groove (kick, crisp hi-hat, warm electric piano chords, melodic pluck, sub bass)

export class UpbeatBeatEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private intervalId: number | null = null;
  private isPlaying = false;
  private step = 0;
  private baseVolume = 0.28;
  private isDucked = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.baseVolume;

      this.streamDest = this.ctx.createMediaStreamDestination();

      this.bgmGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.streamDest);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getAudioContext(): AudioContext {
    return this.ensureContext();
  }

  public getMasterDestination(): { ctx: AudioContext; destination: GainNode; stream: MediaStream } {
    const ctx = this.ensureContext();
    return {
      ctx,
      destination: this.masterGain!,
      stream: this.streamDest!.stream,
    };
  }

  public setVolume(volume: number): void {
    this.baseVolume = Math.max(0, Math.min(1, volume));
    this.applyGain();
  }

  public setDucked(ducked: boolean): void {
    this.isDucked = ducked;
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.bgmGain || !this.ctx) return;
    const target = this.isDucked ? this.baseVolume * 0.35 : this.baseVolume;
    this.bgmGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  public start(): void {
    const ctx = this.ensureContext();
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.step = 0;
    this.applyGain();

    // 116 BPM -> 16th note duration ~129.3ms
    const stepMs = (60 / 116 / 4) * 1000;
    this.triggerStep(ctx, 0);

    this.intervalId = window.setInterval(() => {
      if (!this.isPlaying || !this.ctx) return;
      this.step = (this.step + 1) % 64;
      this.triggerStep(this.ctx, this.step);
    }, stepMs);
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  public playTransitionSwoosh(): void {
    if (!this.ctx || !this.bgmGain || this.baseVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private triggerStep(ctx: AudioContext, step: number): void {
    if (!this.bgmGain || this.baseVolume <= 0.005) return;
    const now = ctx.currentTime + 0.01;
    const bar = Math.floor(step / 16); // 0..3
    const beatStep = step % 16;

    // 4-on-the-floor warm corporate kick
    if (beatStep % 4 === 0) {
      this.playKick(ctx, now);
    }

    // Crisp offbeat hi-hat
    if (beatStep % 2 === 1) {
      this.playHiHat(ctx, now, beatStep % 4 === 2 ? 0.09 : 0.055);
    }

    // Soft clap on beats 2 and 4
    if (beatStep === 4 || beatStep === 12) {
      this.playClap(ctx, now);
    }

    // Uplifting real-estate corporate chord progression (Fmaj7 -> G6 -> Em7 -> Am9)
    const chords: number[][] = [
      [349.23, 440.0, 523.25, 659.25], // Fmaj7
      [392.0, 493.88, 587.33, 659.25], // G6
      [329.63, 392.0, 493.88, 587.33], // Em7
      [220.0, 329.63, 392.0, 493.88],  // Am9
    ];
    const bassNotes = [87.31, 98.0, 82.41, 110.0]; // F2, G2, E2, A2

    // Chord stab on 0 and syncopated 6, 10
    if (beatStep === 0 || beatStep === 6 || beatStep === 10) {
      const dur = beatStep === 0 ? 0.55 : 0.25;
      const vel = beatStep === 0 ? 0.14 : 0.085;
      this.playChord(ctx, now, chords[bar], dur, vel);
    }

    // Bass groove on 0, 3, 8, 11, 14
    if (beatStep === 0 || beatStep === 3 || beatStep === 8 || beatStep === 11 || beatStep === 14) {
      this.playBass(ctx, now, bassNotes[bar], beatStep === 0 ? 0.28 : 0.16);
    }

    // Bright arpeggio pluck on select steps
    const pluckSteps = [0, 3, 6, 8, 12, 14];
    const pluckIdx = pluckSteps.indexOf(beatStep);
    if (pluckIdx !== -1) {
      const chord = chords[bar];
      const freq = chord[pluckIdx % chord.length] * 2;
      this.playPluck(ctx, now, freq);
    }
  }

  private playKick(ctx: AudioContext, time: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.09);
    gain.gain.setValueAtTime(0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(gain);
    gain.connect(this.bgmGain!);
    osc.start(time);
    osc.stop(time + 0.23);
  }

  private playHiHat(ctx: AudioContext, time: number, level: number): void {
    const bufferSize = Math.floor(ctx.sampleRate * 0.035);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain!);
    noise.start(time);
    noise.stop(time + 0.04);
  }

  private playClap(ctx: AudioContext, time: number): void {
    const bufferSize = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain!);
    noise.start(time);
    noise.stop(time + 0.1);
  }

  private playChord(
    ctx: AudioContext,
    time: number,
    freqs: number[],
    duration: number,
    level: number
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + duration);

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, time);
    chordGain.gain.linearRampToValueAtTime(level / freqs.length, time + 0.02);
    chordGain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    filter.connect(chordGain);
    chordGain.connect(this.bgmGain!);

    freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.02);
    });
  }

  private playBass(ctx: AudioContext, time: number, freq: number, duration: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, time);
    gain.gain.setValueAtTime(0.24, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain!);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private playPluck(ctx: AudioContext, time: number, freq: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.055, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(gain);
    gain.connect(this.bgmGain!);
    osc.start(time);
    osc.stop(time + 0.15);
  }
}

export const beatEngine = new UpbeatBeatEngine();
