// Work for a drone: filming, catching, carrying, searching, checking and putting out fires. No graphics.
import { Vector3 } from 'three';
import { MAP, WATER_Y, isWater } from './layout';
import type { MapId } from './maps';
import { NOTHING, STATE, clock, type Cue, type Flying, type Mark, type Mission, type Outcome, type Spawn, type Stars, type World } from './mission';
import { rng } from './noise';
import { Line, floorAt, track, type Hand, type Mark as Point, type V } from './track';

/** Seconds, or whatever else counts, for three, two and one star. */
type Goals = [number, number, number];
interface Base { goals: Goals; limit: number }
export type Subject = 'car' | 'boat' | 'skier';
export interface ChaseSpec extends Base { type: 'chase'; subject: Subject; way: [x: number, z: number][]; hand: Hand }
export interface CatchSpec extends Base { type: 'catch'; loops: Point[][]; hand: Hand; start: Spawn }
export interface ParcelSpec extends Base { type: 'parcel'; depot: { x: number; z: number }; drops: { x: number; z: number; r: number; name: string }[] }
export interface SearchSpec extends Base { type: 'search'; area: { x: number; z: number; r: number }; people: number; animals: number; start: { x: number; z: number; a: number } }
export interface InspectSpec extends Base { type: 'inspect'; spots: { x: number; y: number; z: number; /** Which way it faces. */ a: number; name: string; found: string }[]; start: { x: number; z: number; a: number } }
export interface FireSpec extends Base { type: 'fire'; area: { x: number; z: number; r: number }; fires: number; more: number; start: { x: number; z: number; a: number } }
export interface BalloonSpec extends Base { type: 'balloons'; area: { x: number; z: number; r: number }; count: number; gold: number; /** Places to choose from, when they cannot be just anywhere. */ spots?: [number, number, number][]; /** Smaller than the usual ones. */ size?: number }
export type JobSpec = ChaseSpec | CatchSpec | ParcelSpec | SearchSpec | InspectSpec | FireSpec | BalloonSpec;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), up = (p: { x: number; z: number }, y: number): V => ({ x: p.x, y: floorAt(p.x, p.z) + y, z: p.z }), away = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Angle in degrees between where the camera looks and a point. */
const off = (f: Flying, p: V) => { const x = p.x - f.pos.x, y = p.y - f.pos.y, z = p.z - f.pos.z, l = Math.hypot(x, y, z) || 1; return Math.acos(clamp((x * f.look.x + y * f.look.y + z * f.look.z) / l, -1, 1)) * 57.3; };
const list = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export abstract class Job implements Mission {
  readonly state = new Float32Array(STATE); wait = 3.4; time = 0; outcome: Outcome | null = null; abstract readonly start: Spawn; abstract readonly brief: string; readonly button?: string; readonly thermal?: boolean; readonly area?: { x: number; z: number; r: number }; protected out: Cue[] = []; protected at: Spawn | null = null; private calm = 0;
  constructor(protected spec: Base, protected world: World) {}
  step(from: Vector3, f: Flying, dt: number): Cue[] {
    if (this.outcome) return NOTHING; this.out = [];
    if (this.wait > 0) { const was = Math.ceil(this.wait); this.wait = Math.max(0, this.wait - dt); const now = Math.ceil(this.wait); if (!now) this.out.push({ sound: 'gogo', big: 'Go!' }); else if (now !== was) this.out.push({ sound: 'beep', big: String(now) }); this.before(f, dt); }
    else {
      this.time += dt; this.run(from, f, dt); if (!this.outcome && this.time >= this.spec.limit) this.late(); const left = this.spec.limit - this.time; if (!this.outcome && left < 10 && Math.ceil(left) !== Math.ceil(left + dt)) this.out.push({ sound: 'beep' });
      // After a crash it goes on from the last place where the drone was flying well.
      const k = MAP.tight ? 0.14 : 1; if (f.flying && f.agl > 3 * k && (this.calm += dt) > 0.5) { this.calm = 0; if (this.world.room(f.pos) > 2.5 * k) this.at = { x: f.pos.x, y: f.pos.y + k * 0.7, z: f.pos.z, a: f.yaw, hover: true }; }
    }
    this.write(); return this.out;
  }
  protected abstract run(from: Vector3, f: Flying, dt: number): void;
  protected before(_f: Flying, _dt: number) {}
  protected abstract write(): void;
  protected late() { this.end(0, 'Time is up', this.done()); }
  /** What was done so far, in words. */
  protected abstract done(): string;
  protected end(stars: number, title: string, text: string, value = this.time, better: 'low' | 'high' = 'low', show: (v: number) => string = (v) => clock(v)) { this.outcome = { stars: stars as Stars, title, text, value: stars ? value : 0, better, show }; this.out.push({ sound: 'medal', k: stars }); }
  /** Everything is done: the quicker, the more stars. */
  protected quick(title: string, text: string) { this.end(this.spec.goals.filter((g) => this.time <= g).length || 1, title, text); }
  back(): Spawn { const s = this.at ?? this.start; return s.hover ? s : { ...s, y: floorAt(s.x, s.z) + 3, hover: true }; }
  get left() { return Math.max(0, this.spec.limit - this.time); }
  get target(): V | null { return null; }
  get line() { return clock(this.time, 1); }
}

/** Something drives, sails or skis along a path, and you keep it in the picture. */
export class Chase extends Job {
  readonly start: Spawn; readonly brief: string; readonly way: Line; readonly subject: Subject; tau = 0; good = 0; private q = 0; private why = '';
  constructor(protected spec: ChaseSpec, world: World, map: MapId) {
    super(spec, world); const [a, ...rest] = spec.way; this.subject = spec.subject; this.way = new Line(track('way', '', map, 1, [a[0], a[1]], rest.map(([x, z]): Point => [x, z, 0.4, { kind: 'ring', r: 5 }]), false), spec.hand);
    const p = this.on(0), h = Math.atan2(rest[0][0] - a[0], -(rest[0][1] - a[1])); this.start = { x: p.x - Math.sin(h) * 11, y: p.y + 3.6, z: p.z + Math.cos(h) * 11, a: h, hover: true }; this.brief = `Keep the ${spec.subject} in the middle of the picture, 5 to 20 m away`;
  }
  /** Where it is at a time, always on the ground or on the water. */
  on(t: number): V { const p = this.way.at(t); return { x: p.x, y: floorAt(p.x, p.z), z: p.z }; }
  protected run(_: Vector3, f: Flying, dt: number) {
    const p = this.on(this.tau), c = { x: p.x, y: p.y + 0.9, z: p.z }, d = away(f.pos, c), a = off(f, c), hidden = this.world.blocked(f.pos, c); this.tau += dt * (d > 30 ? clamp(1 - (d - 30) / 45, 0.35, 1) : d < 7 ? 1.12 : 1);
    this.q = hidden ? 0 : clamp((42 - d) / 20) * clamp((d - 2) / 3) * clamp((40 - a) / 22); this.good += this.q * dt; this.why = this.q > 0.8 ? '' : hidden ? 'Something is in the way' : d > 24 ? 'Too far away' : a > 20 ? 'Get it back into the picture' : d < 5 ? 'Too close' : '';
    if (this.tau >= this.way.time) { const v = this.share; this.end(this.spec.goals.filter((g) => v >= g).length, v >= this.spec.goals[2] ? 'That is a wrap!' : 'Not enough good footage', this.done(), v, 'high', (n) => `${Math.round(n)}%`); }
  }
  private get share() { return (this.good / Math.max(1, this.time)) * 100; }
  protected done() { return `${Math.round(this.share)}% of the film can be used`; }
  protected write() { this.state[0] = this.tau; this.state[1] = this.q; }
  back(): Spawn { const a = this.on(Math.max(0, this.tau - 1.2)), b = this.on(this.tau + 0.2), h = Math.atan2(b.x - a.x, -(b.z - a.z)); return { x: a.x, y: a.y + 5, z: a.z, a: h, hover: true }; }
  get target() { const p = this.on(this.tau); return { x: p.x, y: p.y + 0.9, z: p.z }; }
  get marks(): Mark[] { return [{ at: this.target, r: 2.6, tone: this.q > 0.75 ? 'good' : this.q > 0.25 ? 'go' : 'bad' }]; }
  get line() { return `Film ${Math.round(this.share)}%   ${Math.round(clamp(this.tau / this.way.time) * 100)}% done`; }
  get note() { return this.why || undefined; }
}

/** Somebody flies where they must not. Stay behind them until the net has a lock. */
export class Catch extends Job {
  readonly start: Spawn; readonly brief: string; readonly ways: Line[]; tau = 0; fill = 0; n = 0; private fall = 0;
  constructor(protected spec: CatchSpec, world: World, map: MapId) { super(spec, world); this.ways = spec.loops.map((l, i) => new Line(track('loop', '', map, 9, [l[0][0], l[0][1]], l, true), { top: spec.hand.top * (1 + i * 0.12), grip: spec.hand.grip * (1 + i * 0.12), push: spec.hand.push })); this.start = spec.start; this.brief = 'Stay close behind it and keep it in the middle until the net is ready'; }
  private get at1() { return this.ways[this.n]?.at(this.tau + 2); }
  protected run(_: Vector3, f: Flying, dt: number) {
    if (this.fall > 0) { this.fall += dt; if (this.fall > 2.6) { this.fall = 0; this.fill = 0; this.tau = 0; this.n++; if (this.n === this.ways.length) { this.quick(this.n > 1 ? 'All caught!' : 'Caught!', this.done()); this.n--; this.fall = 9; } } return; }
    const p = this.at1!, d = away(f.pos, p), a = off(f, p), was = this.fill; this.tau += dt * (d < 9 ? 1.18 : d > 40 ? clamp(1 - (d - 40) / 60, 0.4, 1) : 1); const on = d < 15 && a < 17 && !this.world.blocked(f.pos, p); this.fill = clamp(this.fill + (on ? dt / 1.8 : -dt / 5));
    if (on && Math.floor(this.fill * 5) > Math.floor(was * 5)) this.out.push({ sound: 'beep' }); if (this.fill >= 1) { this.fall = 0.01; this.out.push({ sound: 'snap' }, { sound: 'done', big: 'Got it!', say: this.ways.length > 1 ? `${this.n + 1} of ${this.ways.length} caught` : undefined }); }
  }
  protected done() { return `${this.n} of ${this.ways.length} caught`; }
  protected write() { this.state.set([this.tau + 2, this.fill, this.n, this.fall]); }
  get target() { return this.fall ? null : this.at1 ?? null; }
  get marks(): Mark[] { const p = this.target; return p ? [{ at: p, r: 1.1, tone: this.fill > 0.02 ? 'good' : 'go', fill: this.fill }] : []; }
  get line() { return `${this.n}/${this.ways.length} caught   ${clock(this.time, 1)}`; }
}

export const ROPE = 3.2;
/** A parcel hangs below the drone and swings. Set it down gently where it belongs. */
export class Parcels extends Job {
  readonly start: Spawn; readonly brief = 'Lower the hook over a parcel, carry it to the marked place and set it down gently'; readonly pull = new Vector3(); readonly hook = new Vector3(); private v = new Vector3(); on = -1; private still = 0; private hits = 0; private high = 9;
  readonly items: { x: number; y: number; z: number; done: boolean; whole: number }[];
  constructor(protected spec: ParcelSpec, world: World) {
    super(spec, world); const d = spec.depot; this.items = spec.drops.map((_, i) => ({ x: d.x + (i - (spec.drops.length - 1) / 2) * 1.6, y: floorAt(d.x, d.z) + 0.25, z: d.z, done: false, whole: 1 })); this.start = { x: d.x, y: floorAt(d.x, d.z) + 7, z: d.z + 9, a: 0, hover: true }; this.hook.set(this.start.x, this.start.y - ROPE, this.start.z);
  }
  protected before(f: Flying, dt: number) { this.swing(f, dt); }
  private swing(f: Flying, dt: number) {
    const p = this.hook, v = this.v, top = f.pos, load = this.on >= 0, w = this.world; if (away(p, top) > ROPE * 2.5) { p.set(top.x, top.y - ROPE, top.z); v.copy(f.vel); }
    v.y -= 9.81 * dt; v.addScaledVector(v.clone().sub(w.wind), -(load ? 0.3 : 0.7) * dt); p.addScaledVector(v, dt); this.pull.set(0, 0, 0);
    const n = p.clone().sub(top), l = n.length(); if (l > ROPE) { n.divideScalar(l); p.copy(top).addScaledVector(n, ROPE); const out = v.clone().sub(f.vel).dot(n); if (out > 0) v.addScaledVector(n, -out); if (load) this.pull.set(n.x, 0, n.z).multiplyScalar(9.81 * 0.35); }
    const half = load ? 0.25 : 0.08, wet = isWater(p.x, p.z), low = Math.max(w.floor(p.x, p.y + 0.4, p.z), wet ? WATER_Y - 0.4 : -99) + half; this.high = p.y - low;
    if (p.y < low) { if (load && -v.y > 3.2) this.knock((-v.y - 2.6) * 0.16); p.y = low; if (v.y < 0) v.y = 0; const k = Math.max(0, 1 - 7 * dt); v.x *= k; v.z *= k; }
    else if (load && w.hit(p, 0.24)) { const s = v.length(); if (s > 2.2) this.knock(s * 0.06); v.multiplyScalar(-0.3); p.addScaledVector(v, dt * 4); }
  }
  /** The parcel took a knock. */
  private knock(k: number) { const q = this.items[this.on]; if (!q || this.time - this.hits < 0.4) return; this.hits = this.time; q.whole = clamp(q.whole - k); this.out.push({ sound: 'bump', k: 0.8, say: q.whole > 0 ? 'Careful, the parcel took a knock' : undefined }); if (q.whole <= 0) this.lose('The parcel broke. Fetch the next one'); }
  private lose(say: string) { const q = this.items[this.on], d = this.spec.depot; q.whole = 1; q.x = d.x + (this.on - (this.items.length - 1) / 2) * 1.6; q.z = d.z; q.y = floorAt(d.x, d.z) + 0.25; this.on = -1; this.out.push({ sound: 'crack', say }); }
  protected run(_: Vector3, f: Flying, dt: number) {
    this.swing(f, dt); const p = this.hook;
    if (this.on < 0) { this.items.forEach((q, i) => { if (this.on < 0 && !q.done && Math.hypot(p.x - q.x, p.z - q.z) < 0.9 && p.y - q.y < 0.75) { this.on = i; p.set(q.x, q.y, q.z); this.still = 0; this.out.push({ sound: 'grab', say: `For ${this.spec.drops[i].name}` }); } }); return; }
    const q = this.items[this.on], to = this.spec.drops[this.on]; Object.assign(q, { x: p.x, y: p.y, z: p.z }); if (isWater(p.x, p.z) && p.y < WATER_Y + 0.05) { this.lose('The parcel sank. Fetch the next one'); return; }
    const there = Math.hypot(p.x - to.x, p.z - to.z) < to.r && this.high < 0.3; this.still = there && this.v.length() < 1.3 ? this.still + dt : 0; if (this.still > 0.3) { q.done = true; this.on = -1; const n = this.items.filter((k) => k.done).length; this.out.push({ sound: 'done', big: n < this.items.length ? 'Delivered!' : undefined, say: `${n} of ${this.items.length} delivered` }); if (n === this.items.length) this.quick('Everything delivered!', this.done()); }
  }
  protected done() { const d = this.items.filter((q) => q.done); return d.length ? `${d.length} of ${this.items.length} delivered, ${Math.round((d.reduce((s, q) => s + q.whole, 0) / d.length) * 100)}% unharmed` : 'Nothing delivered'; }
  protected write() { const s = this.state; s.set([this.hook.x, this.hook.y, this.hook.z, this.on]); this.items.forEach((q, i) => s.set([q.x, q.y, q.z, q.done ? 2 : this.on === i ? 1 : 0], 4 + i * 4)); }
  get target() { if (this.on >= 0) { const d = this.spec.drops[this.on]; return { x: d.x, y: this.world.floor(d.x, this.hook.y + 30, d.z) + 0.3, z: d.z }; } const q = this.items.find((k) => !k.done); return q ? { x: q.x, y: q.y, z: q.z } : null; }
  get line() { return `${this.items.filter((q) => q.done).length}/${this.items.length} delivered   ${clock(this.time, 1)}`; }
  get note() { const t = this.target; return t && Math.hypot(t.x - this.hook.x, t.z - this.hook.z) < 14 ? `${this.on >= 0 ? 'Parcel' : 'Hook'} ${this.high.toFixed(1)} m above the ground` : this.on >= 0 ? `To ${this.spec.drops[this.on].name}` : undefined; }
}

/** People are lost. A thermal camera sees how warm they are. */
export class Search extends Job {
  readonly start: Spawn; readonly brief: string; readonly people: V[]; readonly animals: V[]; readonly found: boolean[]; readonly thermal = true; readonly button = 'Report a find'; readonly area; private hint = new Set<number>();
  constructor(protected spec: SearchSpec, world: World, seed: number) {
    super(spec, world); this.area = spec.area; const r = rng(seed), used: V[] = [], put = (): V => { for (let i = 0; i < 400; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * spec.area.r, x = spec.area.x + Math.cos(a) * q, z = spec.area.z + Math.sin(a) * q, p = up({ x, z }, 0); if (isWater(x, z) || used.some((u) => away(u, p) < 24) || world.room({ x, y: p.y + 1.6, z }) < 1.3 || world.floor(x, p.y + 60, z) > p.y + 0.5 || world.blocked({ x, y: p.y + 1, z }, { x, y: p.y + 40, z }) || (i < 300 && world.blocked({ x, y: p.y + 1, z }, { x: x + 12, y: p.y + 24, z: z + 12 }))) continue; used.push(p); return p; } return up(spec.area, 0); };
    this.people = Array.from({ length: spec.people }, put); this.animals = Array.from({ length: spec.animals }, put); this.found = this.people.map(() => false); this.start = { x: spec.start.x, y: floorAt(spec.start.x, spec.start.z) + 22, z: spec.start.z, a: spec.start.a, hover: true }; this.brief = `${list(spec.people, 'hiker')} did not come home. Find them with the thermal camera and report each one`;
  }
  protected run(_: Vector3, f: Flying) { this.people.forEach((p, i) => { if (!this.found[i] && !this.hint.has(i) && Math.hypot(p.x - f.pos.x, p.z - f.pos.z) < 26) { this.hint.add(i); this.out.push({ sound: 'note', say: 'Somebody is calling for help close by' }); } }); }
  act(f: Flying): Cue[] {
    if (this.wait > 0 || this.outcome) return NOTHING; const all = [...this.people.map((p, i) => ({ p, i, person: true })), ...this.animals.map((p, i) => ({ p, i, person: false }))].map((q) => ({ ...q, c: { x: q.p.x, y: q.p.y + 0.8, z: q.p.z } })).filter((q) => !(q.person && this.found[q.i]) && away(f.pos, q.c) < 70 && off(f, q.c) < 13).sort((a, b) => off(f, a.c) - off(f, b.c)), q = all.find((k) => !this.world.blocked(f.pos, k.c));
    if (!q) return [{ sound: 'miss', say: all.length ? 'Something is in the way' : 'Nobody there. Get them into the middle of the picture' }]; if (!q.person) { this.time += 5; return [{ sound: 'miss', say: 'That is a deer. 5 seconds lost' }]; }
    this.found[q.i] = true; const n = this.found.filter(Boolean).length; if (n === this.found.length) { this.out = []; this.quick('Everybody is safe!', this.done()); return [{ sound: 'medal', k: this.outcome!.stars }]; } return [{ sound: 'done', big: 'Found!', say: `${n} of ${this.found.length} found. Help is on the way` }];
  }
  protected done() { return `${this.found.filter(Boolean).length} of ${this.found.length} found`; }
  protected write() { this.found.forEach((f, i) => (this.state[i] = f ? 1 : 0)); }
  get target() { return null; }
  get marks(): Mark[] { return this.people.flatMap((p, i): Mark[] => (this.found[i] ? [{ at: { x: p.x, y: p.y + 0.8, z: p.z }, r: 1.6, tone: 'good', text: 'Found' }] : [])); }
  get line() { return `${this.found.filter(Boolean).length}/${this.found.length} found   ${clock(this.time, 1)}`; }
  get note() { return this.time < 12 ? 'Warm things glow in the thermal picture' : undefined; }
}

/** Photos of places that nobody can climb to. */
export class Inspect extends Job {
  readonly start: Spawn; readonly brief = 'Take a sharp photo of every marked spot, from close by and from the right side'; readonly button = 'Take the photo'; readonly spots: { p: V; a: number; name: string; found: string; done: boolean }[];
  constructor(protected spec: InspectSpec, world: World) { super(spec, world); this.spots = spec.spots.map((s) => ({ p: up(s, s.y), a: s.a, name: s.name, found: s.found, done: false })); const s = spec.start; this.start = { x: s.x, y: floorAt(s.x, s.z) + 3, z: s.z, a: s.a, hover: true }; }
  protected run() {}
  act(f: Flying): Cue[] {
    if (this.wait > 0 || this.outcome) return NOTHING; const s = this.spots.filter((q) => !q.done).sort((a, b) => away(a.p, f.pos) - away(b.p, f.pos))[0]; if (!s) return NOTHING; const d = away(s.p, f.pos), no = (say: string): Cue[] => [{ sound: 'miss', say }], face = ((f.pos.x - s.p.x) * Math.sin(s.a) - (f.pos.z - s.p.z) * Math.cos(s.a)) / Math.max(0.5, Math.hypot(f.pos.x - s.p.x, f.pos.z - s.p.z));
    if (d > 45) return no('Fly to one of the marks first'); if (off(f, s.p) > 14) return no('Get the mark into the middle of the picture'); if (d > 17) return no('Too far away. Get closer than 15 m'); if (face < 0.25) return no('Not from this side. Fly around it'); if (this.world.blocked(f.pos, s.p) && d > 2.5) return no('Something is in the way'); if (f.vel.length() > 3.5) return no('Too fast, the photo is blurred');
    s.done = true; const n = this.spots.filter((q) => q.done).length; if (n === this.spots.length) { this.quick('All checked!', this.done()); return [{ sound: 'medal', k: this.outcome!.stars }]; } return [{ sound: 'done', say: `${n} of ${this.spots.length}. ${s.name}: ${s.found}` }];
  }
  protected done() { return `${this.spots.filter((q) => q.done).length} of ${this.spots.length} photos`; }
  protected write() { this.spots.forEach((s, i) => (this.state[i] = s.done ? 1 : 0)); }
  get target() { return null; }
  get marks(): Mark[] { return this.spots.flatMap((s): Mark[] => (s.done ? [] : [{ at: s.p, r: 1.3, tone: 'go', text: s.name }])); }
  get line() { return `${this.spots.filter((q) => q.done).length}/${this.spots.length} photos   ${clock(this.time, 1)}`; }
}

const GULP = 1 / 3, BLOBS = 3, MOST_FIRES = 10;
/** The wood is burning. Fetch water from the lake and drop it from above. */
export class Fires extends Job {
  readonly start: Spawn; readonly brief = 'Fly low over the lake to fill the tank, then drop the water on the fires'; readonly button = 'Drop water'; readonly fires: { p: V; power: number; lit: boolean }[]; tank = 1; private blobs: { p: Vector3; v: Vector3; on: boolean }[] = Array.from({ length: BLOBS }, () => ({ p: new Vector3(), v: new Vector3(), on: false })); private next = 24; private sip = 0;
  constructor(protected spec: FireSpec, world: World, seed: number) {
    super(spec, world); const r = rng(seed), A = spec.area; this.fires = []; for (let i = 0; i < 500 && this.fires.length < Math.min(MOST_FIRES, spec.fires + spec.more); i++) { const a = r() * 6.283, q = Math.sqrt(r()) * A.r, x = A.x + Math.cos(a) * q, z = A.z + Math.sin(a) * q; if (isWater(x, z) || this.fires.some((f) => Math.hypot(f.p.x - x, f.p.z - z) < 13)) continue; const n = this.fires.length; this.fires.push({ p: up({ x, z }, 0), power: n < spec.fires ? 0.7 + r() * 0.3 : 0, lit: n < spec.fires }); }
    this.start = { x: spec.start.x, y: floorAt(spec.start.x, spec.start.z) + 12, z: spec.start.z, a: spec.start.a, hover: true };
  }
  protected run(_: Vector3, f: Flying, dt: number) {
    for (const q of this.fires) if (q.lit && q.power > 0) q.power = Math.min(1, q.power + dt * 0.008); const burning = this.fires.filter((q) => q.power > 0);
    if ((this.next -= dt) <= 0) { this.next = 24; const n = this.fires.find((q) => !q.lit); if (n && burning.length) { n.lit = true; n.power = 0.45; this.out.push({ sound: 'care', say: 'The fire is spreading' }); } }
    if (isWater(f.pos.x, f.pos.z) && f.pos.y - WATER_Y < 5 && this.tank < 1) { const was = this.tank; this.tank = Math.min(1, this.tank + dt / 1.7); if ((this.sip -= dt) <= 0) { this.sip = 0.5; this.out.push({ sound: 'gulp' }); } if (this.tank >= 1 && was < 1) this.out.push({ sound: 'good', say: 'The tank is full' }); }
    for (const b of this.blobs) if (b.on) { b.v.y -= 9.81 * dt; b.v.multiplyScalar(1 - 0.12 * dt); b.p.addScaledVector(b.v, dt); const low = this.world.floor(b.p.x, b.p.y + 0.5, b.p.z), tree = this.world.hit(b.p, 0.3); if (b.p.y > Math.max(low, isWater(b.p.x, b.p.z) ? WATER_Y : -99) + 0.2 && !tree) continue; b.on = false; let hit = false; for (const q of this.fires) { const d = Math.hypot(q.p.x - b.p.x, q.p.z - b.p.z); if (q.power <= 0 || d > 8) continue; hit = true; q.power -= 0.85 * clamp((8 - d) / 4.5); if (q.power <= 0.05) { q.power = 0; const n = this.fires.filter((k) => k.power > 0).length; this.out.push({ sound: 'done', say: n ? `Out! ${n} still burning` : undefined }); } } this.out.push({ sound: hit ? 'steam' : 'splash', k: 0.6 }); }
    if (this.fires.every((q) => q.power <= 0)) this.quick('The fire is out!', this.done());
  }
  act(f: Flying): Cue[] { if (this.wait > 0 || this.outcome) return NOTHING; const b = this.blobs.find((q) => !q.on); if (this.tank < GULP - 0.01 || !b) return [{ sound: 'miss', say: 'The tank is empty. Fly low over the lake' }]; this.tank = Math.max(0, this.tank - GULP); b.on = true; b.p.copy(f.pos); b.p.y -= 0.4; b.v.copy(f.vel); return [{ sound: 'pour' }]; }
  protected done() { const n = this.fires.filter((q) => q.lit).length; return `${this.fires.filter((q) => q.lit && q.power <= 0).length} of ${n} fires out`; }
  protected write() { const s = this.state; this.fires.forEach((q, i) => (s[i] = q.power)); s[MOST_FIRES] = this.tank; this.blobs.forEach((b, i) => s.set([b.p.x, b.p.y, b.p.z, b.on ? 1 : 0], MOST_FIRES + 1 + i * 4)); }
  static at = { tank: MOST_FIRES, blob: MOST_FIRES + 1, blobs: BLOBS };
  get target() { return null; }
  get marks(): Mark[] { return this.fires.flatMap((q): Mark[] => (q.power > 0 ? [{ at: { x: q.p.x, y: q.p.y + 2, z: q.p.z }, r: 3, tone: 'bad', fill: q.power }] : [])); }
  get line() { return `${this.fires.filter((q) => q.power > 0).length} burning   Water ${Math.round(this.tank * 100)}%   ${clock(this.time, 1)}`; }
  get note() { return this.tank < GULP - 0.01 ? 'Fetch water: fly lower than 5 m over the lake' : undefined; }
}

/** Balloons got away from a party. */
export class Balloons extends Job {
  readonly start: Spawn; readonly brief: string; readonly list: { x: number; y: number; z: number; gold: boolean; ph: number }[]; readonly popped: boolean[]; score = 0; readonly size: number;
  constructor(protected spec: BalloonSpec, world: World, seed: number) {
    super(spec, world); const r = rng(seed); this.list = []; const A = spec.area; this.size = spec.size ?? 1; if (spec.spots) for (const l = [...spec.spots]; l.length && this.list.length < spec.count; ) { const [x, y, z] = l.splice(Math.floor(r() * l.length), 1)[0]; this.list.push({ x, y, z, gold: this.list.length < spec.gold, ph: r() * 6.28 }); } else for (let i = 0; i < 900 && this.list.length < Math.min(44, spec.count); i++) { const a = r() * 6.283, q = 8 + Math.sqrt(r()) * (A.r - 8), x = A.x + Math.cos(a) * q, z = A.z + Math.sin(a) * q, y = floorAt(x, z) + 2.5 + r() * 11; if (world.room({ x, y, z }) < 2.4 || this.list.some((b) => away(b, { x, y, z }) < 5)) continue; this.list.push({ x, y, z, gold: this.list.length < spec.gold, ph: r() * 6.28 }); }
    this.popped = this.list.map(() => false); this.start = { x: A.x, y: 0, z: A.z, a: 0, hover: false }; this.brief = `${this.list.length} balloons escaped. Fly into them before time is up. Gold ones count three times`;
  }
  /** They sway and slowly rise. */
  place(i: number, t: number): V { const b = this.list[i], k = this.size; return { x: b.x + Math.sin(t * 0.5 + b.ph) * 0.8 * k, y: b.y + (this.spec.spots ? 0 : t * 0.035) + Math.sin(t * 0.9 + b.ph * 2) * 0.35 * k, z: b.z + Math.cos(t * 0.43 + b.ph) * 0.8 * k }; }
  protected run(from: Vector3, f: Flying) {
    this.list.forEach((b, i) => { if (this.popped[i]) return; const p = this.place(i, this.time), q = f.pos, dx = q.x - from.x, dy = q.y - from.y, dz = q.z - from.z, l = dx * dx + dy * dy + dz * dz, t = l ? clamp(((p.x - from.x) * dx + (p.y - from.y) * dy + (p.z - from.z) * dz) / l) : 0; if (away(p, { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t }) > 1.05 * this.size) return; this.popped[i] = true; this.score += b.gold ? 3 : 1; this.out.push({ sound: 'pop', k: b.gold ? 1 : 0, split: b.gold ? '+3' : '+1', good: true }); });
    if (this.popped.every(Boolean)) this.finish('Every single one!');
  }
  private finish(title: string) { const s = this.score; this.end(this.spec.goals.filter((g) => s >= g).length, title, this.done(), s, 'high', (v) => `${v} points`); }
  protected late() { this.finish('Time is up'); }
  protected done() { return `${this.popped.filter(Boolean).length} of ${this.list.length} popped`; }
  protected write() { let a = 0, b = 0; this.popped.forEach((p, i) => { if (p) { if (i < 22) a += 2 ** i; else b += 2 ** (i - 22); } }); this.state.set([a, b, this.time]); }
  get target() { let best: V | null = null, d = 1e9; const c = this.near; this.list.forEach((_, i) => { if (this.popped[i]) return; const p = this.place(i, this.time), k = away(p, c); if (k < d) { d = k; best = p; } }); return best; }
  /** Where the drone is, to point at the closest one. */ near: V = { x: 0, y: 0, z: 0 };
  step(from: Vector3, f: Flying, dt: number) { this.near = f.pos; return super.step(from, f, dt); }
  get line() { return `${this.score} points   ${Math.ceil(this.left)} s left`; }
}

export function makeJob(s: JobSpec, world: World, map: MapId, seed = Math.floor(Math.random() * 1e9)): Job {
  switch (s.type) { case 'chase': return new Chase(s, world, map); case 'catch': return new Catch(s, world, map); case 'parcel': return new Parcels(s, world); case 'search': return new Search(s, world, seed); case 'inspect': return new Inspect(s, world); case 'fire': return new Fires(s, world, seed); case 'balloons': return new Balloons(s, world, seed); }
}
