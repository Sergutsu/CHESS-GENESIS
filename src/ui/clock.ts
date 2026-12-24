// ============================================================================
//  CHESS GENESIS — Precision chess clock with Fischer increment.
//  Times stored in milliseconds; a rAF loop drives the display and reports
//  flag-fall and low-time urgency states.
// ============================================================================

import { Color } from "../engine/types";

export interface TimeControl {
  id: string;
  label: string;
  baseMs: number; // 0 => untimed
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControl[] = [
  { id: "untimed", label: "Untimed", baseMs: 0, incrementMs: 0 },
  { id: "bullet", label: "Bullet · 3+2", baseMs: 180_000, incrementMs: 2_000 },
  { id: "blitz", label: "Blitz · 5+3", baseMs: 300_000, incrementMs: 3_000 },
  { id: "rapid", label: "Rapid · 10+5", baseMs: 600_000, incrementMs: 5_000 },
  { id: "classical", label: "Classical · 15+10", baseMs: 900_000, incrementMs: 10_000 },
];

export interface ClockCallbacks {
  onTick?: (times: Record<Color, number>, running: Color | null) => void;
  onFlag?: (color: Color) => void;
}

export class ChessClock {
  times: Record<Color, number>;
  incrementMs: number;
  running: Color | null = null;
  enabled: boolean;
  private last = 0;
  private raf = 0;
  private paused = true;
  private cb: ClockCallbacks;

  constructor(tc: TimeControl, cb: ClockCallbacks = {}) {
    this.enabled = tc.baseMs > 0;
    this.incrementMs = tc.incrementMs;
    this.times = { w: tc.baseMs, b: tc.baseMs };
    this.cb = cb;
  }

  setControl(tc: TimeControl): void {
    this.stopLoop();
    this.enabled = tc.baseMs > 0;
    this.incrementMs = tc.incrementMs;
    this.times = { w: tc.baseMs, b: tc.baseMs };
    this.running = null;
    this.paused = true;
    this.cb.onTick?.(this.times, null);
  }

  // Called when `mover` completes a move: add their increment and start the
  // opponent's clock.
  moveDone(mover: Color): void {
    if (!this.enabled) return;
    this.times[mover] += this.incrementMs;
    this.start(mover === "w" ? "b" : "w");
  }

  start(color: Color): void {
    if (!this.enabled) return;
    this.running = color;
    this.paused = false;
    this.last = performance.now();
    this.ensureLoop();
    this.cb.onTick?.(this.times, this.running);
  }

  pause(): void {
    this.paused = true;
    this.running = null;
    this.cb.onTick?.(this.times, null);
  }

  resume(color: Color): void {
    if (!this.enabled) return;
    this.start(color);
  }

  addTime(color: Color, ms: number): void {
    this.times[color] += ms;
    this.cb.onTick?.(this.times, this.running);
  }

  // Authoritative sync used by online play (host broadcast / guest adopt).
  sync(times: Record<Color, number>, running: Color | null): void {
    this.times = { ...times };
    if (running && this.enabled) {
      this.running = running;
      this.paused = false;
      this.last = performance.now();
      this.ensureLoop();
    } else {
      this.running = null;
      this.paused = true;
    }
    this.cb.onTick?.(this.times, this.running);
  }

  private ensureLoop(): void {
    if (this.raf) return;
    const tick = () => {
      this.raf = 0;
      if (this.paused || !this.running) return;
      const now = performance.now();
      const dt = now - this.last;
      this.last = now;
      const c = this.running;
      this.times[c] = Math.max(0, this.times[c] - dt);
      this.cb.onTick?.(this.times, this.running);
      if (this.times[c] <= 0) {
        this.running = null;
        this.paused = true;
        this.cb.onTick?.(this.times, null);
        this.cb.onFlag?.(c);
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy(): void {
    this.stopLoop();
  }
}

// mm:ss for >= 1 minute, m:ss.t under 20 seconds.
export function formatClock(ms: number): string {
  if (ms <= 0) return "0:00";
  const total = ms / 1000;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  if (total < 20) {
    const tenths = Math.floor((total * 10) % 10);
    return `${m}:${String(s).padStart(2, "0")}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}
