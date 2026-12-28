// A race: laps through the gates against other pilots. No graphics.
import type { Vector3 } from 'three';
import { levelSpeed, type Quad } from './craft';
import { NOTHING, STATE, clock, type Cue, type Flying, type Mission, type Outcome, type Spawn, type Stars } from './mission';
import { rng } from './noise';
import { Line, course, floorAt, middle, passes, scaleOf, through, type Hand, type Track, type TrackGate, type V, type Way } from './track';

/** Someone you race against. Each one flies the same drone in a different way. */
export interface Pilot { name: string; color: number; about: string; /** Top speed, cornering and acceleration compared to a good pilot. */ top: number; grip: number; push: number; /** How far the line wanders, 0 to 1. */ wide: number; /** How likely a crash is in one race. */ risk: number }
export const PILOTS: Pilot[] = [
  { name: 'Hummingbird', color: 0xff3d9a, about: 'Smooth and never in a hurry', top: 0.94, grip: 1.12, push: 0.95, wide: 0.3, risk: 0.08 },
  { name: 'Turbo', color: 0xff6a1a, about: 'Flat out on the straights, wide in the bends', top: 1.18, grip: 0.84, push: 1.15, wide: 1, risk: 0.2 },
  { name: 'Zero', color: 0xe8eeff, about: 'Makes no mistakes', top: 1, grip: 1, push: 1, wide: 0.1, risk: 0 },
  { name: 'Rebar', color: 0xd23b2f, about: 'Fast, and often in the bushes', top: 1.1, grip: 1.05, push: 1.1, wide: 0.9, risk: 0.55 },
  { name: 'Comet', color: 0x18c8ff, about: 'Starts slowly, ends quickly', top: 1.08, grip: 1.04, push: 0.8, wide: 0.5, risk: 0.12 },
  { name: 'Props', color: 0x3ddc6a, about: 'Buys propellers by the box', top: 1, grip: 0.92, push: 1.05, wide: 0.8, risk: 0.35 },
  { name: 'Pixel', color: 0x9a6bff, about: 'Learned it all in a simulator', top: 0.98, grip: 1.1, push: 1.05, wide: 0.5, risk: 0.18 },
  { name: 'Gramps', color: 0xd9a066, about: 'Flew kites before you were born', top: 0.9, grip: 1.02, push: 0.9, wide: 0.4, risk: 0.05 },
];
export const MOST_RIVALS = 7;
/** Where things are in the numbers a race is drawn from. */
export const AT = { tau: 0, fall: MOST_RIVALS, next: MOST_RIVALS * 2, wait: MOST_RIVALS * 2 + 1, time: MOST_RIVALS * 2 + 2 };
/** What a very good pilot gets out of a drone. */
export const handOf = (c: Pick<Quad, 'power' | 'drag' | 'flow'>): Hand => { const most = 9.81 * Math.sqrt((1 + c.power) ** 2 - 1); return { top: levelSpeed(c) * 0.86, grip: Math.min(46, most * 0.5), push: Math.min(32, most * 0.36) }; };
/** Seconds a very good pilot needs for a race. */
export const par = (t: Track, c: Pick<Quad, 'power' | 'drag' | 'flow'>) => new Line(t, handOf(c)).time;

export interface Field {
  /** Numbers in PILOTS. */ pilots: number[];
  /** How good each one is: 1 finishes in the time of a very good pilot, 0.5 needs twice as long. */ marks: number[];
  /** How much they wait for you or catch up, 0 to 0.3. */ band: number; seed: number;
  /** What you are called in the standings. */ me?: string;
  /** Recorded flights that take part as well. */ ghosts?: { name: string; color: number; way: Way }[];
}
/** Seconds between two points of the path that is kept of your flight. */
export const TRACE = 0.05;
const START = 4.4, DOWN = 2.6, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const ORDER = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

export class Race implements Mission {
  readonly state = new Float32Array(STATE); readonly start: Spawn; readonly brief: string;
  readonly course: TrackGate[]; readonly lines: Way[]; readonly pilots: Pick<Pilot, 'name' | 'color'>[];
  /** Where you were, twenty times a second. */ readonly trace: number[] = [];
  wait = START; time = 0; next = 0; outcome: Outcome | null = null;
  /** Seconds at each gate, and when each rival was there. */
  readonly splits: number[] = []; readonly seen: number[][]; readonly done: (number | null)[];
  private tau: number[]; private rate: number[]; private react: number[]; private slips: number[][]; private warm: number[]; private free: boolean[]; private base: Line; private place = 1; private told = -9; private band: number; private last = 0; private me: string;

  constructor(readonly track: Track, craft: Pick<Quad, 'power' | 'drag' | 'flow'>, field: Field) {
    const r = rng(field.seed), hand = handOf(craft), k = scaleOf(track), n = Math.min(MOST_RIVALS, field.pilots.length), mine = Math.floor(n / 2), wander = Math.min(1.1, Math.max(0.1, (Math.min(...track.gates.map((g) => g.r)) - 1.1 * k) * 0.5));
    this.course = course(track); this.me = field.me ?? 'You'; this.band = field.band; this.base = new Line(track, hand); const cast = field.pilots.slice(0, n).map((i) => PILOTS[i % PILOTS.length]), ghosts = (field.ghosts ?? []).slice(0, MOST_RIVALS - n); this.pilots = [...cast, ...ghosts];
    this.start = { ...track.start, y: 0, hover: false };
    this.lines = cast.map((p, i): Way => {
      const slot = ((i < mine ? i : i + 1) - mine) * 1.7 * k, a = r() * 6.28, b = r() * 6.28, far = 85 * k + r() * 40 * k, near = 34 * k + r() * 12 * k, w = wander * p.wide;
      return new Line(track, { top: hand.top * p.top, grip: hand.grip * p.grip, push: hand.push * p.push }, (s) => slot * Math.exp(-((s / (16 * k)) ** 2)) + w * (0.65 * Math.sin((s / far) * 6.28 + a) + 0.35 * Math.sin((s / near) * 6.28 + b)) * Math.min(1, s / (30 * k)));
    });
    this.rate = this.lines.map((l, i) => (l.time * field.marks[i]) / this.base.time); for (const g of ghosts) { this.lines.push(g.way); this.rate.push(1); } this.free = this.lines.map((_, i) => i < n); this.tau = this.lines.map(() => 0); this.warm = this.lines.map(() => 1); this.done = this.lines.map(() => null); this.seen = this.lines.map(() => []);
    this.react = this.lines.map((_, i) => (i < n ? 0.12 + r() * 0.4 : 0)); this.slips = [...cast, ...ghosts.map(() => ({ risk: 0 }))].map((p, i) => (r() < p.risk ? [this.lines[i].time * (0.18 + r() * 0.68)] : []));
    this.brief = `${track.loop ? `${track.laps} laps, ${track.gates.length} gates` : `${track.gates.length} gates to the finish`}`; this.write();
  }
  /** Gates passed, and how far it is to the next one as a share between 0 and 1. */
  private far(i: number) { const g = this.lines[i].gates, j = this.seen[i].length, from = j ? g[j - 1] : 0; return j >= g.length ? j : j + clamp((this.tau[i] - from) / (g[j] - from), 0, 0.999); }
  private mine(p: V) { const j = this.next, m = this.base.marks; if (j >= m.length) return j; const q = middle(this.course[j]), len = m[j] - (j ? m[j - 1] : 0); return j + clamp(1 - Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / len, 0, 0.999); }
  /** The time of a race line at a number of gates and a bit. */
  private when(l: Way, far: number) { const j = Math.min(l.gates.length - 1, Math.floor(far)), a = j ? l.gates[j - 1] : 0; return a + (l.gates[j] - a) * (far - j); }

  step(from: Vector3, f: Flying, dt: number): Cue[] {
    if (this.outcome) return NOTHING; const out: Cue[] = [];
    if (this.wait > 0) {
      const was = Math.ceil(this.wait); this.wait = Math.max(0, this.wait - dt); const now = Math.ceil(this.wait); if (!now) out.push({ sound: 'gogo', big: 'Go!' }); else if (now !== was && now <= 3) out.push({ sound: 'beep', big: String(now) }); this.write(); return out;
    }
    this.time += dt; const me = this.last = this.mine(f.pos); if (this.time >= (this.trace.length / 3) * TRACE) this.trace.push(f.pos.x, f.pos.y, f.pos.z);
    this.lines.forEach((l, i) => {
      if (this.time < this.react[i]) return; const s = this.state, k = AT.fall + i;
      if (s[k] > 0) { s[k] += dt / DOWN; if (s[k] >= 1) { s[k] = 0; this.warm[i] = 0.15; } return; }
      this.warm[i] = Math.min(1, this.warm[i] + dt * 0.8); const gap = this.when(l, me) - this.tau[i]; // above zero: you are ahead
      this.tau[i] += dt * this.rate[i] * this.warm[i] * (1 + (this.done[i] === null && this.free[i] ? clamp(gap * 0.07, -this.band, this.band) : 0));
      while (this.seen[i].length < l.gates.length && this.tau[i] >= l.gates[this.seen[i].length]) this.seen[i].push(this.time);
      if (this.done[i] === null && this.seen[i].length === l.gates.length) this.done[i] = this.time;
      if (this.slips[i].length && this.tau[i] >= this.slips[i][0]) { this.slips[i].shift(); s[k] = 0.001; if (this.far(i) > me - 2) out.push({ say: `${this.pilots[i].name} crashed` }); }
    });
    const g = this.course[this.next];
    if (passes(g, from, f.pos)) {
      const j = this.next++, lap = this.track.gates.length; this.splits.push(this.time);
      if (this.next === this.course.length) { this.finish(); out.push({ sound: 'medal', k: this.outcome!.stars }); this.write(); return out; }
      const [text, good] = this.gap(j); out.push({ sound: 'ring', k: j % 10, split: text, good });
      if (this.track.loop && this.next % lap === 0) { const left = this.track.laps - this.next / lap; out.push({ big: left === 1 ? 'Last lap' : `Lap ${this.next / lap + 1} of ${this.track.laps}`, sound: 'lap' }); }
    } else if (this.time - this.told > 3 && this.past(g, from, f.pos)) { this.told = this.time; out.push({ sound: 'miss', say: 'You missed the gate. Turn around' }); }
    const place = 1 + this.lines.filter((_, i) => this.done[i] !== null || this.far(i) > me).length; if (place !== this.place) this.place = place;
    this.write(); return out;
  }
  /** Flew by the gate on the outside, or went on to the one after it. */
  private past(g: TrackGate, a: V, b: V) {
    const n = this.course[this.next + 1]; if (n && passes(n, a, b)) return true; if (g.kind === 'dive') return false; const f = through(g), m = middle(g), d = (p: V) => (p.x - m.x) * f.x + (p.z - m.z) * f.z; return d(a) < 0 && d(b) >= 0 && Math.hypot(b.x - m.x, b.y - m.y, b.z - m.z) < g.r + 9 * Math.min(1, scaleOf(this.track) * 1.2);
  }
  /** How far ahead or behind you are at a gate, against the pilot next to you. */
  private gap(j: number): [string, boolean] {
    const list = this.lines.map((l, i) => ({ name: this.pilots[i].name, t: this.seen[i][j] ?? this.time + Math.max(0.01, (l.gates[j] - this.tau[i]) / Math.max(0.05, this.rate[i])) - 0 })).map((q) => ({ ...q, d: this.time - q.t }));
    const ahead = list.filter((q) => q.d > 0).sort((a, b) => a.d - b.d)[0], behind = list.filter((q) => q.d <= 0).sort((a, b) => b.d - a.d)[0]; if (ahead) return [`+${ahead.d.toFixed(2)} ${ahead.name}`, false]; return behind ? [`-${Math.abs(behind.d).toFixed(2)} ${behind.name}`, true] : [clock(this.time), true];
  }
  private finish() {
    const n = this.lines.length, all = [{ name: this.me, color: 0xffc928, t: this.time, you: true }, ...this.lines.map((l, i) => ({ name: this.pilots[i].name, color: this.pilots[i].color, t: this.done[i] ?? this.time + Math.max(0.05, (l.time - this.tau[i]) / Math.max(0.05, this.rate[i])), you: false }))].sort((a, b) => a.t - b.t), rank = all.findIndex((q) => q.you) + 1;
    this.place = rank; const stars = (n ? Math.max(0, 4 - rank) : 3) as Stars, lap = this.track.gates.length, laps = this.track.loop ? Array.from({ length: this.track.laps }, (_, i) => this.splits[(i + 1) * lap - 1] - (i ? this.splits[i * lap - 1] : 0)) : [];
    this.outcome = { stars, title: rank === 1 ? 'You won!' : `You came ${ORDER[rank]}`, text: laps.length > 1 ? `Best lap ${clock(Math.min(...laps))}` : '', value: this.time, better: 'low', show: (v) => clock(v), table: all.map((q) => ({ name: q.name, color: q.color, time: clock(q.t), you: q.you })) };
  }
  private write() { const s = this.state; this.tau.forEach((t, i) => (s[AT.tau + i] = t)); s[AT.next] = this.next; s[AT.wait] = this.wait; s[AT.time] = this.time; }

  back(): Spawn {
    if (!this.next) return { ...this.start, y: floorAt(this.start.x, this.start.z) + 1.6 * Math.max(0.6, scaleOf(this.track)), hover: true }; const g = this.course[this.next - 1], m = middle(g), to = middle(this.course[this.next]), f = through(g), k = scaleOf(this.track);
    return { x: m.x + f.x * 2 * k, y: m.y + (g.kind === 'dive' ? -1.4 * k : 0), z: m.z + f.z * 2 * k, a: Math.atan2(to.x - m.x, -(to.z - m.z)), hover: true };
  }
  get target() { return this.next < this.course.length ? middle(this.course[this.next]) : null; }
  /** Everyone in the order they are in right now. */
  get order(): { name: string; color: number; you: boolean; done: boolean }[] {
    const all = [{ name: this.me, color: 0xffc928, you: true, done: !!this.outcome, far: this.last, t: this.time }, ...this.pilots.map((p, i) => ({ name: p.name, color: p.color, you: false, done: this.done[i] !== null, far: this.far(i), t: this.done[i] ?? 1e9 }))]; return all.sort((a, b) => (a.done && b.done ? a.t - b.t : a.done !== b.done ? (a.done ? -1 : 1) : b.far - a.far));
  }
  /** Where rival number i is. */
  spot(i: number): V { return this.lines[i].at(this.tau[i]); }
  get rank() { return this.place; }
  get lap() { return Math.min(this.track.laps, Math.floor(this.next / this.track.gates.length) + 1); }
  get line() { const n = this.lines.length + 1; return [n > 1 && `${ORDER[this.place]} of ${n}`, this.track.loop ? `Lap ${this.lap}/${this.track.laps}` : `Gate ${Math.min(this.next + 1, this.course.length)}/${this.course.length}`, clock(this.time, 1)].filter(Boolean).join('   '); }
}
