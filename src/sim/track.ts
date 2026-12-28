// Race tracks: gates flown in order and in laps, and the fastest line through them. No graphics.
import { WATER_Y, terrain } from './layout';
import type { MapId } from './maps';

export interface V { x: number; y: number; z: number }
/** ring and square stand upright, dive lies flat and you drop through it, flag is a pole you fly around. */
export type GateKind = 'ring' | 'square' | 'dive' | 'flag';
/** y is the height of its middle above the ground or water, r half its width, a the heading you fly through it. turn: the pole of a flag stays on your right (1) or on your left (-1). */
export interface TrackGate { kind: GateKind; x: number; y: number; z: number; r: number; a: number; turn: 1 | -1; /** It hangs in a door, a window or in the air, without legs. */ bare?: boolean }
/** A point only the rivals steer by, to get around something between two gates. Heights work as for gates. */
export interface Via { before: number; x: number; y: number; z: number }
export interface Track { id: string; name: string; map: MapId; laps: number; /** The last gate leads back to the first. */ loop: boolean; start: { x: number; z: number; a: number }; gates: TrackGate[]; via: Via[] }

/** What a track is written down as: x, z, height, and what is different from a standing square of 2.8 m. A number for via marks a point that is not a gate. */
export type Mark = [x: number, z: number, y: number, more?: Partial<Pick<TrackGate, 'kind' | 'r' | 'a' | 'turn' | 'bare'>> & { via?: boolean }];
/** Heights, sizes and headings that were left out are filled in. A gate faces halfway between where you come from and where you go. */
export function track(id: string, name: string, map: MapId, laps: number, start: [x: number, z: number, a?: number], marks: Mark[], loop = laps > 1): Track {
  const gates: TrackGate[] = [], via: Via[] = [], n = marks.length, flat = (a: Mark | [number, number], b: Mark | [number, number]) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  marks.forEach((m, i) => {
    const [x, z, y, q = {}] = m; if (q.via) { via.push({ before: gates.length, x, y, z }); return; }
    const p = i ? marks[i - 1] : loop ? marks[n - 1] : ([start[0], start[1]] as [number, number]), next = i < n - 1 ? marks[i + 1] : loop ? marks[0] : null, into = flat(p, m), out = next ? flat(m, next) : into;
    let [dx, dz] = [into[0] + out[0], into[1] + out[1]]; if (Math.hypot(dx, dz) < 0.2) [dx, dz] = into;
    gates.push({ kind: q.kind ?? 'square', x, y, z, r: q.r ?? (q.kind === 'ring' ? 3 : 2.8), a: q.a ?? Math.atan2(dx, -dz), turn: q.turn ?? 1, ...(q.bare ? { bare: true } : {}) });
  });
  const f = flat(start as [number, number], marks[0]); return { id, name, map, laps, loop, start: { x: start[0], z: start[1], a: start[2] ?? Math.atan2(f[0], -f[1]) }, gates, via };
}

export const floorAt = (x: number, z: number) => Math.max(WATER_Y, terrain(x, z));
/** Middle of the opening in the world. For a flag this is where the fast line passes the pole. */
export function middle(g: TrackGate): V { const k = g.kind === 'flag' ? -g.turn * 2.2 : 0; return { x: g.x + Math.cos(g.a) * k, y: floorAt(g.x, g.z) + g.y, z: g.z + Math.sin(g.a) * k }; }
/** The way you fly through a gate. */
export const through = (g: TrackGate): V => (g.kind === 'dive' ? { x: 0, y: -1, z: 0 } : { x: Math.sin(g.a), y: 0, z: -Math.cos(g.a) });
/** True when moving from a to b passes the gate. Both ways count, so a missed gate can be flown from behind. */
export function passes(g: TrackGate, a: V, b: V): boolean {
  const f = through(g), y = floorAt(g.x, g.z) + (g.kind === 'flag' ? 0 : g.y), d = (p: V) => (p.x - g.x) * f.x + (p.y - y) * f.y + (p.z - g.z) * f.z, p = d(a), q = d(b); if (p * q > 0 || p === q) return false;
  const t = p / (p - q), x = a.x + (b.x - a.x) * t - g.x, h = a.y + (b.y - a.y) * t - y, z = a.z + (b.z - a.z) * t - g.z, side = x * Math.cos(g.a) + z * Math.sin(g.a);
  if (g.kind === 'flag') return side * -g.turn > 0 && Math.abs(side) < 16 && h > -1 && h < 16;
  const up = g.kind === 'dive' ? x * Math.sin(g.a) - z * Math.cos(g.a) : h; return g.kind === 'ring' ? Math.hypot(side, up) < g.r : Math.abs(side) < g.r && Math.abs(up) < g.r;
}
/** All gates of a race in the order you fly them. */
export const course = (t: Track): TrackGate[] => Array.from({ length: t.laps }, () => t.gates).flat();
/** Pipes of the gates, as pairs of end points, to bump into. */
export function pipes(g: TrackGate): { a: V; b: V }[] {
  const y = floorAt(g.x, g.z), c = Math.cos(g.a), s = Math.sin(g.a), at = (u: number, v: number): V => (g.kind === 'dive' ? { x: g.x + c * u + s * v, y: y + g.y, z: g.z + s * u - c * v } : { x: g.x + c * u, y: y + g.y + v, z: g.z + s * u }), r = g.r;
  if (g.kind === 'flag') return [{ a: { x: g.x, y, z: g.z }, b: { x: g.x, y: y + 6, z: g.z } }];
  if (g.kind === 'ring') { const n = 14, p = (i: number) => at(Math.cos((i / n) * 6.28319) * r, Math.sin((i / n) * 6.28319) * r); return [...Array.from({ length: n }, (_, i) => ({ a: p(i), b: p(i + 1) })), ...(g.y > r + 0.1 && !g.bare ? [{ a: at(0, -r), b: at(0, -g.y) }] : [])]; }
  const k = [at(-r, -r), at(r, -r), at(r, r), at(-r, r)], frame = k.map((q, i) => ({ a: q, b: k[(i + 1) % 4] })), down = (q: V) => ({ a: q, b: { x: q.x, y: floorAt(q.x, q.z), z: q.z } });
  return [...frame, ...(g.bare ? [] : g.kind === 'dive' ? k.map(down) : g.y > r + 0.1 ? [down(k[0]), down(k[1])] : [])];
}

/** 1 on a normal track, less where the gates are small, as in a house. */
export const scaleOf = (t: Track) => Math.max(0.15, Math.min(1.2, Math.min(...t.gates.map((g) => (g.kind === 'flag' ? 9 : g.r)), 3.4) / 2.8));

/** What a pilot gets out of a drone: top speed, how hard it turns, and how hard it speeds up and brakes, in m/s and m/s². */
export interface Hand { top: number; grip: number; push: number }
/** Somewhere to be at any time: a planned line, or a flight that was recorded. */
export interface Way { at(time: number): V; /** When it passes each gate. */ readonly gates: number[]; readonly time: number }
/** The way through a whole race, with the time at every point of it. */
export class Line implements Way {
  readonly n: number; private p: Float32Array; private t: Float32Array;
  /** When it passes each gate, and how far along that is. */
  readonly gates: number[] = []; readonly marks: number[] = [];
  get time() { return this.gates[this.gates.length - 1]; }

  /** side shifts the line: how far to the right, for a distance flown. */
  constructor(track: Track, hand: Hand, side: (s: number) => number = () => 0) {
    const STEP = 0.8 * Math.min(1, scaleOf(track));
    const nodes: { p: V; f: V; gate: boolean }[] = [{ p: { ...track.start, y: floorAt(track.start.x, track.start.z) + 0.1 }, f: { x: Math.sin(track.start.a), y: 0.35, z: -Math.cos(track.start.a) }, gate: false }], up = (q: { x: number; y: number; z: number }) => ({ x: q.x, y: floorAt(q.x, q.z) + q.y, z: q.z });
    for (let lap = 0; lap < track.laps; lap++) track.gates.forEach((g, i) => { for (const v of track.via) if (v.before === i) nodes.push({ p: up(v), f: { x: 0, y: 0, z: 0 }, gate: false }); nodes.push({ p: middle(g), f: through(g), gate: true }); });
    // Beyond the finish: straight on, up a little, and stop.
    const last = nodes[nodes.length - 1]; const out = 16 * Math.min(1, scaleOf(track)), end = { x: last.p.x + last.f.x * out, y: last.p.y + (last.f.y ? -1 : out * 0.18), z: last.p.z + last.f.z * out }; nodes.push({ p: end, f: last.f, gate: false });
    nodes.forEach((q, i) => { if (q.f.x || q.f.y || q.f.z) return; const a = nodes[i - 1].p, b = nodes[i + 1].p, l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1; q.f = { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l }; });
    const raw: number[] = [], at: number[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i], b = nodes[i + 1], L = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z), m = Math.max(4, Math.ceil(L / STEP));
      for (let j = 0; j < m; j++) { const u = j / m, h1 = u * u * (3 - 2 * u), h0 = 1 - h1, g0 = u * (1 - u) ** 2 * L, g1 = -u * u * (1 - u) * L; for (const k of ['x', 'y', 'z'] as const) raw.push(a.p[k] * h0 + b.p[k] * h1 + a.f[k] * g0 + b.f[k] * g1); }
      if (b.gate) at.push(raw.length / 3);
    }
    raw.push(end.x, end.y, end.z);
    const n = this.n = raw.length / 3, p = this.p = Float32Array.from(raw), d = new Float32Array(n), v = new Float32Array(n), t = this.t = new Float32Array(n); let sx = Math.cos(track.start.a), sz = Math.sin(track.start.a), run = 0;
    const gap = (i: number, j: number) => Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), x = raw[b * 3] - raw[a * 3], z = raw[b * 3 + 2] - raw[a * 3 + 2], l = Math.hypot(x, z); if (l > 0.25) { const k = 0.3; sx += (-z / l - sx) * k; sz += (x / l - sz) * k; const q = Math.hypot(sx, sz) || 1; sx /= q; sz /= q; } if (i) run += Math.hypot(raw[i * 3] - raw[i * 3 - 3], raw[i * 3 + 1] - raw[i * 3 - 2], raw[i * 3 + 2] - raw[i * 3 - 1]); const o = side(run); p[i * 3] += sx * o; p[i * 3 + 2] += sz * o; }
    // How fast each bend can be flown, then what speeding up and braking leave of that.
    for (let i = 1; i < n; i++) d[i] = gap(i, i - 1);
    for (let i = 1; i < n - 1; i++) { const a = [0, 1, 2].map((k) => (p[i * 3 + k] - p[i * 3 - 3 + k]) / (d[i] || 1)), b = [0, 1, 2].map((k) => (p[i * 3 + 3 + k] - p[i * 3 + k]) / (d[i + 1] || 1)), bend = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / Math.max(0.2, (d[i] + d[i + 1]) / 2); v[i] = Math.min(hand.top, Math.sqrt(hand.grip / Math.max(1e-4, bend))); }
    const smooth = v.slice(); for (let i = 2; i < n - 2; i++) smooth[i] = Math.min(v[i], (v[i - 2] + v[i - 1] + v[i] + v[i + 1] + v[i + 2]) / 5); v.set(smooth); v[0] = 0.6; v[n - 1] = 0.6;
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * hand.push * (1 - v[i - 1] / (hand.top * 1.08)) * d[i]));
    for (let i = n - 2; i > 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * hand.push * 0.9 * d[i + 1]));
    for (let i = 1; i < n; i++) t[i] = t[i - 1] + (2 * d[i]) / Math.max(0.5, v[i] + v[i - 1]);
    let far = 0, g = 0; for (let i = 0; i < n; i++) { far += d[i]; if (i === at[g]) { this.gates.push(t[i]); this.marks.push(far); g++; } }
  }
  private index(t: number) { let a = 0, b = this.n - 1; if (t <= 0) return 0; if (t >= this.t[b]) return b - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.t[m] <= t) a = m; else b = m; } return a; }
  /** The place at a time. Curves stay round between the stored points. */
  at(time: number): V {
    const i = this.index(time), p = this.p, k = Math.max(0, Math.min(1, (time - this.t[i]) / (this.t[i + 1] - this.t[i] || 1))), a = Math.max(0, i - 1), d = Math.min(this.n - 1, i + 2);
    const f = (o: number) => { const p0 = p[a * 3 + o], p1 = p[i * 3 + o], p2 = p[i * 3 + 3 + o], p3 = p[d * 3 + o]; return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0))); }; return { x: f(0), y: f(1), z: f(2) };
  }
  /** Every point of it, for tests and drawings. */
  *points(): Generator<V & { t: number }> { for (let i = 0; i < this.n; i++) yield { x: this.p[i * 3], y: this.p[i * 3 + 1], z: this.p[i * 3 + 2], t: this.t[i] }; }
}
