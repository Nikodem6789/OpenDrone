// Tracks and flights as short text, small enough for a link. Everything is in the link itself, so nothing has to be stored anywhere.
import type { CraftId } from './sim/craft';
import type { MapId } from './sim/maps';
import type { GateKind, Track, TrackGate, V, Way } from './sim/track';

// These lists are part of the format. Only ever add to the end.
const MAPS: MapId[] = ['valley', 'city', 'canyon', 'island', 'peak', 'works', 'house'], CRAFTS: CraftId[] = ['atom', 'mini4', 'mavic4', 'neo', 'avata2', 'fpv', 'racer', 'whoop'], KINDS: GateKind[] = ['square', 'ring', 'dive', 'flag'];
const VERSION = 1, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), TURN = Math.PI * 2;

/** One flown race: who, how long, the time at every gate, and where the drone was at regular moments. */
export interface Flown { name: string; time: number; splits: number[]; every: number; path: number[] }
/** What a link holds. id: one of the game's own tracks. track: one that somebody built. */
export interface Shared { craft: CraftId; id: string | null; track: Track | null; run: Flown | null }
/** Seconds between two points of a flown path, chosen so that a link stays short. */
export const paceOf = (time: number) => Math.max(0.25, Math.ceil((time / 420) * 100) / 100);

class Out {
  b: number[] = [];
  u8(v: number) { this.b.push(clamp(Math.round(v), 0, 255)); } u16(v: number) { const n = clamp(Math.round(v), 0, 65535); this.b.push(n >> 8, n & 255); } i16(v: number) { this.u16(clamp(Math.round(v), -32768, 32767) + 32768); } i8(v: number) { this.b.push(clamp(Math.round(v), -127, 127) + 128); }
  text(s: string, most: number) { let q = new TextEncoder().encode(s); while (q.length > most) { s = [...s].slice(0, -1).join(''); q = new TextEncoder().encode(s); } this.b.push(q.length, ...q); }
}
class In {
  i = 0; constructor(readonly b: Uint8Array) {}
  u8() { if (this.i >= this.b.length) throw Error('short'); return this.b[this.i++]; } u16() { return this.u8() * 256 + this.u8(); } i16() { return this.u16() - 32768; } i8() { return this.u8() - 128; }
  text() { const n = this.u8(); if (this.i + n > this.b.length) throw Error('short'); return new TextDecoder().decode(this.b.subarray(this.i, (this.i += n))).replace(/[\u0000-\u001f<>]/g, ''); }
}
const sum = (b: ArrayLike<number>, n: number) => { let s = 7; for (let i = 0; i < n; i++) s = (s * 31 + b[i]) % 65521; return s % 256; };

export function pack(s: Shared): string {
  const o = new Out(); o.u8(VERSION); o.u8((s.track ? 1 : 0) | (s.run ? 2 : 0)); o.u8(CRAFTS.indexOf(s.craft));
  if (s.track) {
    const t = s.track, turn = (a: number) => Math.round((((a % TURN) + TURN) % TURN) / TURN * 256) % 256; o.u8(MAPS.indexOf(t.map)); o.u8(t.laps | (t.loop ? 128 : 0)); o.text(t.name, 40); o.i16(t.start.x * 10); o.i16(t.start.z * 10); o.u8(turn(t.start.a)); o.u8(t.gates.length);
    for (const g of t.gates) { o.u8(KINDS.indexOf(g.kind) | (g.turn > 0 ? 4 : 0) | (clamp(Math.round(g.r / 0.2), 1, 31) << 3)); o.i16(g.x * 10); o.i16(g.z * 10); o.u8(g.y * 4); o.u8(turn(g.a)); }
  } else o.text(s.id ?? '', 20);
  if (s.run) {
    const r = s.run, n = Math.min(500, Math.floor(r.path.length / 3)); o.text(r.name, 24); o.u16(Math.round(r.time * 100) >> 16); o.u16(Math.round(r.time * 100) & 65535); o.u8(r.splits.length); let was = 0; for (const t of r.splits) { const d = Math.round(t * 100) - was; o.u16(d); was += d; }
    // Only the way from one point to the next is written down. What rounding leaves over goes into the next step.
    o.u16(r.every * 100); o.u16(n); const at = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = Math.round(r.path[i * 3 + k] * 10); if (!i) { o.i16(v); at[k] = v; } else { const d = clamp(v - at[k], -127, 127); o.i8(d); at[k] += d; } }
  }
  o.u8(sum(o.b, o.b.length)); let t = ''; for (const v of o.b) t += String.fromCharCode(v); return btoa(t).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
/** Reads a link or just its code. Null when it is damaged or not ours. */
export function unpack(text: string): Shared | null {
  try {
    const code = (/#go=([\w-]+)/.exec(text)?.[1] ?? text.trim()).replaceAll('-', '+').replaceAll('_', '/'); if (code.length < 8 || code.length > 9000) return null; const raw = atob(code), b = Uint8Array.from(raw, (c) => c.charCodeAt(0)); if (sum(b, b.length - 1) !== b[b.length - 1]) return null;
    const i = new In(b.subarray(0, b.length - 1)); if (i.u8() !== VERSION) return null; const flags = i.u8(), craft = CRAFTS[i.u8()]; if (!craft) return null; let track: Track | null = null, id: string | null = null, run: Flown | null = null;
    if (flags & 1) {
      const map = MAPS[i.u8()], l = i.u8(), name = i.text() || 'A track', start = { x: i.i16() / 10, z: i.i16() / 10, a: (i.u8() / 256) * TURN }, n = i.u8(); if (!map || !n || !(l & 127) || (l & 127) > 9) return null;
      const gates = Array.from({ length: n }, (): TrackGate => { const k = i.u8(), x = i.i16() / 10, z = i.i16() / 10, y = i.u8() / 4, a = (i.u8() / 256) * TURN; return { kind: KINDS[k & 3], turn: k & 4 ? 1 : -1, r: (k >> 3) * 0.2, x, z, y, a }; }); if (gates.some((g) => Math.hypot(g.x, g.z) > 1200)) return null; track = { id: `own.${sum(b, b.length).toString(36)}${b.length.toString(36)}`, name, map, laps: l & 127, loop: !!(l & 128), start, gates, via: [] };
    } else id = i.text();
    if (flags & 2) {
      const name = i.text() || 'Someone', time = (i.u16() * 65536 + i.u16()) / 100, m = i.u8(), splits: number[] = []; let t = 0; for (let k = 0; k < m; k++) splits.push((t += i.u16()) / 100); const every = i.u16() / 100, n = i.u16(), path: number[] = [], at = [0, 0, 0]; if (!(every >= 0.05) || n < 2 || !(time > 0)) return null;
      for (let k = 0; k < n; k++) for (let q = 0; q < 3; q++) { at[q] = k ? at[q] + i.i8() : i.i16(); path.push(at[q] / 10); } run = { name, time, splits, every, path };
    }
    return { craft, id, track, run };
  } catch { return null; }
}

/** A flown path to race against. It moves smoothly between the stored points. */
export class Trace implements Way {
  readonly gates: number[]; readonly time: number; private n: number;
  constructor(private run: Flown) { this.gates = run.splits; this.time = run.time; this.n = run.path.length / 3; }
  at(t: number): V {
    const p = this.run.path, n = this.n, u = clamp(t / this.run.every, 0, n - 1), i = Math.min(n - 2, Math.floor(u)), k = u - i, a = Math.max(0, i - 1), d = Math.min(n - 1, i + 2);
    const f = (o: number) => { const p0 = p[a * 3 + o], p1 = p[i * 3 + o], p2 = p[i * 3 + 3 + o], p3 = p[d * 3 + o]; return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0))); }; return { x: f(0), y: f(1), z: f(2) };
  }
}
const PUBLIC = 'https://nikodem6789.github.io/OpenDrone/';
/** The address that opens this in any browser. */
export const linkTo = (s: Shared) => `${location.protocol === 'https:' && !location.pathname.endsWith('.html') ? location.origin + location.pathname : PUBLIC}#go=${pack(s)}`;
