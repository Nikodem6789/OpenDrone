// Flying lessons. A teacher shows each trick with the real flight physics, and then you fly it. No graphics.
import { Quaternion, Vector3 } from 'three';
import type { Sticks } from './atom';
import { craftOf } from './craft';
import { Fpv, RATES, type FpvCraft } from './fpv';
import { NOTHING, STATE, clock, type Cue, type Flying, type Mark, type Mission, type Outcome, type Spawn, type Stars, type World } from './mission';
import { floorAt, type V } from './track';
import { TrickTracker, type Trick } from './tricks';

/** One movement of the teacher: hold the sticks for some seconds, or until the drone has turned that far, in degrees. */
interface Move { sticks: Partial<Sticks>; s?: number; turn?: [axis: 'pitch' | 'roll' | 'yaw', degrees: number]; say?: string }
export interface TrickSpec { type: 'trick'; names: string[]; moves: Move[]; /** Metres above the ground where it starts. */ high: number; /** Speed at the start, straight ahead. */ fast?: number }
export interface StepSpec { type: 'steps' }
export interface OrbitSpec { type: 'orbit'; rounds: number; goals: [number, number, number] }
export interface HoldSpec { type: 'hold'; seconds: number; goals: [number, number, number] }
export type LessonSpec = TrickSpec | StepSpec | OrbitSpec | HoldSpec;
export interface Hands { sticks: Sticks; say: string }

const none: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, calm = new Vector3(), DT = 1 / 120, KEEP = 2, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A trick flown once with real physics: place, turn and sticks sixty times a second. */
export interface Demo { n: number; pos: Float32Array; q: Float32Array; hands: { sticks: Sticks; say: string }[]; tricks: Trick[]; end: { tilt: number; drop: number } }
export function demo(spec: TrickSpec): Demo {
  const f = new Fpv(craftOf('fpv') as FpvCraft), t = new TrickTracker(), now = { ...none }, pos: number[] = [], q: number[] = [], hands: Demo['hands'] = [], tricks: Trick[] = []; f.stick = RATES; f.acro = true; f.flying = true; f.hover(); f.vel.set(0, 0, -(spec.fast ?? 0)); let i = 0;
  const go = (s: Partial<Sticks>, say: string, slow = false) => {
    for (const k of ['throttle', 'yaw', 'pitch', 'roll'] as const) now[k] += clamp((s[k] ?? 0) - now[k], -DT * (slow ? 6 : 16), DT * (slow ? 6 : 16)); f.step(now, DT, calm, 0); tricks.push(...t.update(f.rates, f.upright, f.pos.y, false, DT)); if (i++ % KEEP === 0) { pos.push(f.pos.x, f.pos.y, f.pos.z); q.push(f.q.x, f.q.y, f.q.z, f.q.w); hands.push({ sticks: { ...now }, say }); }
  };
  for (const m of spec.moves) {
    if (m.turn) { const k = { pitch: 'x', roll: 'z', yaw: 'y' }[m.turn[0]] as 'x' | 'y' | 'z', far = m.turn[1] / 57.3; let a = 0; for (let n = 0; n < 600; n++) { const r = Math.abs(f.rates[k]); if (a + r * 0.055 >= far) break; go(m.sticks, m.say ?? ''); a += Math.abs(f.rates[k]) * DT; } }
    for (let n = 0; n < (m.s ?? 0) / DT; n++) go(m.sticks, m.say ?? '');
  }
  // It levels out and stops, the way a good pilot ends a trick.
  f.acro = false; const e = { tilt: f.tilt, drop: -f.pos.y }; for (let n = 0; n < 1.5 / DT; n++) go({}, 'Level out', true); return { n: hands.length, pos: Float32Array.from(pos), q: Float32Array.from(q), hands, tricks, end: e };
}

export abstract class School implements Mission {
  readonly state = new Float32Array(STATE); wait = 0; time = 0; outcome: Outcome | null = null; abstract readonly start: Spawn; abstract readonly brief: string; protected out: Cue[] = []; readonly button?: string;
  /** What the teacher's sticks do right now, while something is shown. */ hands: Hands | null = null;
  /** The teacher is flying and your drone waits. */ get held() { return false; }
  trick?(t: Pick<Trick, 'name' | 'combo'>): void;
  step(from: Vector3, f: Flying, dt: number): Cue[] { if (this.outcome) return NOTHING; this.out = []; this.time += dt; this.run(from, f, dt); this.write(); return this.out; }
  protected abstract run(from: Vector3, f: Flying, dt: number): void;
  protected write() {}
  protected end(stars: number, title: string, text: string, value: number, better: 'low' | 'high' = 'low', show: (v: number) => string = (v) => clock(v)) { this.outcome = { stars: clamp(stars, 0, 3) as Stars, title, text, value: stars ? value : 0, better, show }; this.out.push({ sound: 'medal', k: stars }); }
  back(): Spawn { return this.start; }
  get target(): V | null { return null; }
  abstract get line(): string;
}

const TRIES = 3, LIMIT = 150;
/** Watch a trick, then fly it three times. */
export class TrickLesson extends School {
  readonly start: Spawn; readonly brief: string; readonly button = 'Show it again'; readonly show: Demo; phase: 'show' | 'try' = 'show'; t = 0; good = 0; done = 0; private since = -1; private flat = 0; private base: V; private left = LIMIT;
  constructor(protected spec: TrickSpec, world: World) { super(); this.show = demo(spec); const x = 0, z = -34, y = floorAt(x, z) + spec.high; void world; this.start = { x, y, z, a: 0, hover: true }; this.base = { x: 3.2, y: y + 4, z: z - 14 }; this.brief = 'Watch the teacher first'; }
  get held() { return this.phase === 'show'; }
  /** Where the teacher is at a moment of the demonstration. */
  place(t: number, p: Vector3, q: Quaternion) { const d = this.show, u = clamp(t * 60, 0, d.n - 1), i = Math.floor(u), j = Math.min(d.n - 1, i + 1), k = u - i, P = d.pos, Q = d.q; p.set(this.base.x + P[i * 3] + (P[j * 3] - P[i * 3]) * k, this.base.y + P[i * 3 + 1] + (P[j * 3 + 1] - P[i * 3 + 1]) * k, this.base.z + P[i * 3 + 2] + (P[j * 3 + 2] - P[i * 3 + 2]) * k); q.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]).slerp(new Quaternion(Q[j * 4], Q[j * 4 + 1], Q[j * 4 + 2], Q[j * 4 + 3]), k); }
  protected run(_: Vector3, f: Flying, dt: number) {
    if (this.phase === 'show') { this.t += dt; const i = Math.floor(this.t * 60); this.hands = this.show.hands[Math.min(this.show.n - 1, i)]; if (this.t > this.show.n / 60 + 0.4) { this.phase = 'try'; this.hands = null; this.out.push({ big: 'Your turn', sound: 'go' }); } return; }
    this.left -= dt; if (this.since >= 0) { // the trick was seen: is it level again soon after?
      this.since += dt; const up = new Vector3(0, 1, 0).applyQuaternion(f.q).y; this.flat = up > 0.88 ? this.flat + dt : 0; if (this.flat > 0.35) { this.since = -1; this.good++; this.out.push({ sound: 'done', big: this.good < TRIES ? 'Clean!' : undefined, say: `${this.good} of ${TRIES}` }); if (this.good >= TRIES) this.end(3, 'You have got it!', 'Three clean ones', LIMIT - this.left); } else if (this.since > 1.9) { this.since = -1; this.out.push({ sound: 'miss', say: 'That was it, but level out sooner' }); }
    }
    if (this.left <= 0 && !this.outcome) this.end(this.good, this.good ? 'Time is up' : 'Not yet', this.good ? `${this.good} clean one${this.good > 1 ? 's' : ''}` : this.done ? 'Try to be level again right after the trick' : 'Watch the sticks of the teacher once more', LIMIT);
  }
  /** The game has recognised a trick. */
  trick(t: Pick<Trick, 'name' | 'combo'>) { if (this.phase !== 'try' || this.outcome || !(this.spec.names.includes(t.name) || (this.spec.names[0] === 'combo' && t.combo === 3))) return; this.done++; this.since = 0; this.flat = 0; }
  act(): Cue[] { if (this.outcome) return NOTHING; this.phase = 'show'; this.t = 0; this.since = -1; return [{ sound: 'mode', home: true }]; }
  protected write() { this.state.set([this.phase === 'show' ? 1 : 0, this.t]); }
  get line() { return this.phase === 'show' ? 'Watch the teacher' : `${this.good}/${TRIES} clean   ${Math.ceil(this.left)} s`; }
  get note() { return this.phase === 'show' ? this.hands?.say || undefined : undefined; }
}

interface Task { say: string; hands: Partial<Sticks>; ok(f: Flying, s: V, from: { a: number; p: V }): number; to?(from: { a: number; p: V }): V }
const ahead = (a: number, d: number, side = 0) => ({ x: Math.sin(a) * d + Math.cos(a) * side, z: -Math.cos(a) * d + Math.sin(a) * side }), turned = (f: Flying, a: number) => Math.abs(Math.atan2(Math.sin(f.yaw - a), Math.cos(f.yaw - a))) * 57.3;
const TASKS: Task[] = [
  { say: 'Climb: push the left stick up', hands: { throttle: 0.8 }, ok: (f, _, q) => (f.pos.y - q.p.y) / 6 },
  { say: 'Go down again: pull the left stick down', hands: { throttle: -0.7 }, ok: (f, _, q) => (q.p.y - f.pos.y) / 3.5 },
  { say: 'Turn: push the left stick to the right', hands: { yaw: 0.7 }, ok: (f, _, q) => turned(f, q.a) / 85 },
  { say: 'Fly ahead: push the right stick up', hands: { pitch: 0.7 }, ok: (f, _, q) => ((f.pos.x - q.p.x) * Math.sin(q.a) - (f.pos.z - q.p.z) * Math.cos(q.a)) / 14 },
  { say: 'Stop: pull the right stick back for a moment, then let go', hands: { pitch: -0.5 }, ok: (f) => (f.vel.length() < 1.2 ? 1 : 0) },
  { say: 'Fly sideways: push the right stick to the left', hands: { roll: -0.6 }, ok: (f, _, q) => -((f.pos.x - q.p.x) * Math.cos(q.a) + (f.pos.z - q.p.z) * Math.sin(q.a)) / 9 },
  { say: 'Now both: fly to the light', hands: { pitch: 0.6, yaw: 0.4 }, to: (q) => { const d = ahead(q.a + 0.9, 26); return { x: q.p.x + d.x, y: q.p.y, z: q.p.z + d.z }; }, ok: (f, s) => (Math.hypot(f.pos.x - s.x, f.pos.z - s.z) < 3.2 ? 1 : 0) },
  { say: 'And back to where you began', hands: { pitch: 0.6, yaw: -0.4 }, to: () => ({ x: 0, y: 0, z: -34 }), ok: (f, s) => (Math.hypot(f.pos.x - s.x, f.pos.z - s.z) < 3.2 ? 1 : 0) },
];
/** The very first flight: one stick movement after the other. */
export class FirstSteps extends School {
  readonly start: Spawn = { x: 0, y: floorAt(0, -34) + 4, z: -34, a: 0, hover: true }; readonly brief = 'One movement after the other. Take your time'; i = 0; private from: { a: number; p: V } | null = null; private to: V = { x: 0, y: 0, z: 0 }; private part = 0; private rest = 1.2;
  protected run(_: Vector3, f: Flying, dt: number) {
    const T = TASKS[this.i]; if ((this.rest -= dt) > 0) return; if (!this.from) { this.from = { a: f.yaw, p: { x: f.pos.x, y: f.pos.y, z: f.pos.z } }; const p = T.to?.(this.from); this.to = p ? { ...p, y: floorAt(p.x, p.z) + 4 } : { x: 0, y: -99, z: 0 }; this.part = 0; this.out.push({ sound: 'note' }); }
    this.hands = { sticks: { ...none, ...T.hands }, say: T.say }; this.part = clamp(T.ok(f, this.to, this.from), 0, 1); if (this.part < 1) return; this.i++; this.from = null; this.rest = 0.9; this.hands = null; this.out.push({ sound: 'done', say: this.i < TASKS.length ? 'Well done' : undefined }); if (this.i === TASKS.length) { this.i--; this.end(3, 'You can fly!', 'Every movement works', this.time); }
  }
  protected write() { this.state.set([this.i, this.to.x, this.to.y, this.to.z]); }
  get target() { return this.to.y > -90 && this.from ? this.to : null; }
  get line() { return `Step ${this.i + 1} of ${TASKS.length}`; }
  get note() { return this.hands?.say; }
}

/** Circle around a pole and keep looking at it. */
export class Orbit extends School {
  readonly pole = { x: 0, z: -52 }; readonly start: Spawn = { x: 0, y: floorAt(0, -52) + 4, z: -42, a: 0, hover: true }; readonly brief = 'Fly around the pole and keep looking at it: roll to one side, turn to the other'; private a = 0; private was: number | null = null; private ok = false;
  constructor(protected spec: OrbitSpec) { super(); }
  protected run(_: Vector3, f: Flying, dt: number) {
    const x = f.pos.x - this.pole.x, z = f.pos.z - this.pole.z, d = Math.hypot(x, z), a = Math.atan2(z, x), off = Math.abs(Math.atan2(Math.sin(Math.atan2(-x, z) - f.yaw), Math.cos(Math.atan2(-x, z) - f.yaw))) * 57.3; this.ok = d > 4 && d < 13 && off < 35 && f.agl > 1.2 && f.agl < 14;
    if (this.was !== null && this.ok) this.a += Math.atan2(Math.sin(a - this.was), Math.cos(a - this.was)); this.was = a; if (Math.abs(this.a) >= this.spec.rounds * 6.283) this.end(this.spec.goals.filter((g) => this.time <= g).length || 1, 'A clean circle!', `${this.spec.rounds} rounds around the pole`, this.time); if (this.time > 180) this.end(0, 'Time is up', 'Fly slower, and turn a little all the time', 0); void dt;
  }
  protected write() { this.state.set([this.ok ? 1 : 0, this.a]); }
  get solids() { const y = floorAt(this.pole.x, this.pole.z); return [{ a: { ...this.pole, y }, b: { ...this.pole, y: y + 8 }, r: 0.12, label: 'the pole' }]; }
  get marks(): Mark[] { return [{ at: { x: this.pole.x, y: floorAt(this.pole.x, this.pole.z) + 4, z: this.pole.z }, r: 3, tone: this.ok ? 'good' : 'go', fill: Math.min(1, Math.abs(this.a) / (this.spec.rounds * 6.283)) }]; }
  get line() { return `${(Math.abs(this.a) / 6.283).toFixed(1)}/${this.spec.rounds} rounds   ${clock(this.time, 1)}`; }
  get note() { return this.ok ? undefined : 'Stay 4 to 13 m away and look at the pole'; }
}

/** Stay inside a box, in Acro, where nothing holds the drone for you. */
export class Hold extends School {
  readonly size = 3.4; readonly start: Spawn = { x: 0, y: floorAt(0, -40) + 7, z: -40, a: 0, hover: true }; readonly brief = 'Nothing levels the drone for you now. Small movements, and stay in the box'; private inside = 0; private on = true;
  constructor(protected spec: HoldSpec) { super(); }
  protected run(_: Vector3, f: Flying, dt: number) { const s = this.start, h = this.size; this.on = Math.abs(f.pos.x - s.x) < h && Math.abs(f.pos.y - s.y) < h && Math.abs(f.pos.z - s.z) < h; if (this.on) this.inside += dt; if (this.inside >= this.spec.seconds) this.end(this.spec.goals.filter((g) => this.time <= g).length || 1, 'Steady hands!', `${this.spec.seconds} seconds in the box`, this.time); else if (this.time > 150) this.end(0, 'Time is up', 'Move the sticks less, and only for a moment', 0); }
  protected write() { this.state.set([this.on ? 1 : 0]); }
  get target() { return this.on ? null : { x: this.start.x, y: this.start.y, z: this.start.z }; }
  get line() { return `${this.inside.toFixed(1)}/${this.spec.seconds} s in the box`; }
}

export function makeLesson(s: LessonSpec, world: World): School { return s.type === 'trick' ? new TrickLesson(s, world) : s.type === 'steps' ? new FirstSteps() : s.type === 'orbit' ? new Orbit(s) : new Hold(s); }
