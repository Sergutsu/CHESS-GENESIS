// ============================================================================
//  CHESS GENESIS — Synthesized tactile audio (pure Web Audio API, no files).
//  - place:   crisp solid-wood piece click
//  - capture: weighted thud
//  - check:   resonant brass chime
//  - drawTick: mechanical ceremony click
//  - seal:    gilded medallion ring
//  - castle:  double wooden click
//  - end:     solemn bell
// ============================================================================

type SoundName =
  | "place"
  | "capture"
  | "check"
  | "drawTick"
  | "seal"
  | "castle"
  | "end"
  | "error";

class AudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  // White-noise burst used to craft the wooden transients.
  private noise(ctx: AudioContext, dur: number): AudioBufferSourceNode {
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.start();
    src.stop(ctx.currentTime + dur);
    return src;
  }

  private wood(ctx: AudioContext, weight = 1): void {
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5 * weight, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    gain.connect(ctx.destination);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1700 - 500 * (weight - 1);
    bp.Q.value = 1.6;
    bp.connect(gain);
    this.noise(ctx, 0.08).connect(bp);

    // low body thump
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220 - 60 * (weight - 1), t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.06);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.28 * weight, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(og).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  private bell(
    ctx: AudioContext,
    freqs: number[],
    dur: number,
    vol: number,
    type: OscillatorType = "sine"
  ): void {
    const t = ctx.currentTime;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  play(name: SoundName): void {
    const ctx = this.ensure();
    if (!ctx) return;
    switch (name) {
      case "place":
        this.wood(ctx, 1);
        break;
      case "capture":
        this.wood(ctx, 1.55);
        break;
      case "castle":
        this.wood(ctx, 1.1);
        window.setTimeout(() => !this.muted && this.wood(ctx, 0.95), 90);
        break;
      case "check":
        this.bell(ctx, [659.25, 987.77, 1318.5], 0.9, 0.12);
        break;
      case "drawTick":
        this.wood(ctx, 0.85);
        break;
      case "seal":
        this.bell(ctx, [523.25, 783.99, 1046.5, 1567.98], 1.4, 0.09);
        break;
      case "end":
        this.bell(ctx, [392, 587.33, 783.99], 2.2, 0.1);
        break;
      case "error":
        this.bell(ctx, [196, 233.08], 0.3, 0.07, "triangle");
        break;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }
}

export const audio = new AudioEngine();
