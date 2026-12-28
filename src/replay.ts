// Keeps the last minute of flight, so any moment can be watched again from any angle, even after a crash.
import { STATE } from './sim/mission';

export const REPLAY_MAX = 60;
export type ReplayCam = 'flown' | 'chase' | 'orbit' | 'ground';
/** One stored moment: time, drone place and turn, camera place, turn and lens, then the loose bits after a crash and what an event needs to be drawn. */
export const F = { t: 0, pos: 1, quat: 4, gimbal: 8, cam: 9, camQ: 12, fov: 16, spin: 17, shown: 18, next: 19, bits: 20, event: 92 };
const SIZE = F.event + STATE, STEP = 1 / 62;

export class Tape {
  private data = new Float32Array(SIZE * REPLAY_MAX * 60);
  private count = 0; private base = 0; private last = -1;
  private get cap() { return this.data.length / SIZE; }
  clear() { this.count = 0; this.last = -1; }
  /** Stores one moment. Times are kept relative to the first one, so they stay exact in a long session. */
  add(time: number, fill: (row: Float32Array) => void) {
    if (!this.count) this.base = time; if (time - this.last < STEP && this.count) return;
    const row = this.row(this.count % this.cap); fill(row); row[0] = time - this.base; this.last = time; this.count++;
  }
  private row(i: number) { return this.data.subarray(i * SIZE, (i + 1) * SIZE); }
  private at(n: number) { return this.row(n % this.cap); }
  private get first() { return Math.max(0, this.count - this.cap); }
  get end() { return this.count ? this.base + this.at(this.count - 1)[0] : 0; }
  get start() { return this.count ? Math.max(this.base + this.at(this.first)[0], this.end - REPLAY_MAX) : 0; }
  get length() { return this.end - this.start; }
  /** The two moments around a time, and how far between them it falls. */
  find(time: number): { a: Float32Array; b: Float32Array; k: number } | null {
    if (this.count < 2) return null;
    const t = time - this.base; let lo = this.first, hi = this.count - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.at(m)[0] <= t) lo = m; else hi = m; }
    const a = this.at(lo), b = this.at(hi); return { a, b, k: Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1))) };
  }
}
