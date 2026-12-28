// Draws the tracks of the day. It does nothing in a normal test run. To draw new ones: MAKE=0-365,59 OUT=days.txt npx vitest run tools/draw-days.test.ts
// How: it knows good places on a map (tunnels, bridges, windows) and invents short pieces between them, such as a slalom or a climb with a dive. It joins pieces that can be flown one after the other without touching anything, until the track is closed. The best of many wins.
import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import { ColliderWorld } from '../src/sim/colliders';
import { craftOf } from '../src/sim/craft';
import { DAY, readDay, stepsOf } from '../src/sim/days';
import type { FpvCraft } from '../src/sim/fpv';
import * as L from '../src/sim/layout';
import { canyonX, mapDef, type MapId } from '../src/sim/maps';
import { rng } from '../src/sim/noise';
import { Race, handOf } from '../src/sim/race';
import { Line, floorAt, middle, passes, pipes, through, type TrackGate, type V } from '../src/sim/track';
import { TRACKS } from '../src/sim/tracks';
import { follow } from '../tests/pilot';

type Kind = TrackGate['kind'] | 'via';
interface Point { kind: Kind; x: number; y: number; z: number; r: number; a: number; turn: 1 | -1; bare: boolean }
/** One or more points that belong together. mark: a place worth seeing. */
interface Piece { p: Point[]; mark: string }
interface Node { p: V; f: V }
const PI = Math.PI, none = { pilots: [], marks: [], band: 0, seed: 1 }, five = craftOf('fpv') as FpvCraft, whoop = craftOf('whoop') as FpvCraft;

const days = (process.env.MAKE ?? '').split(',').filter(Boolean).flatMap((q) => { const [a, b = a] = q.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }), OUT = process.env.OUT ?? 'days.txt', GOOD = +(process.env.GOOD ?? 30);
/** Every week has every map once, and no map comes twice in a row. */
const PLAN: MapId[] = []; for (let week = 0; week < 53; week++) { const r = rng(4000 + week), l = [...DAY.maps]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } if (l[0] === PLAN.at(-1)) l.push(l.shift()!); PLAN.push(...l); }

/** Everything is stored in steps, so it is drawn in steps too. */
function snap(m: MapId, q: Point): Point { const k = stepsOf(m), on = (v: number, s: number) => Math.round(v / s) * s, t = PI / 32; return { ...q, x: on(q.x, k.at), z: on(q.z, k.at), y: on(Math.min(q.y, 255 * k.up), k.up), a: ((Math.round(q.a / t) % 64) + 64) % 64 * t, r: k.r0 + Math.max(0, Math.min(15, Math.round((q.r - k.r0) / k.r))) * k.r }; }
function write(m: MapId, craft: string, laps: number, loop: boolean, start: { x: number; z: number; a: number }, pts: Point[]): string {
  const k = stepsOf(m), turn = (a: number) => ((Math.round(a / (PI / 32)) % 64) + 64) % 64, put = (l: [value: number, of: number][], size: number) => { let v = 0; for (const [q, n] of [...l].reverse()) { if (q < 0 || q >= n || !Number.isInteger(q)) throw Error(`${q} of ${n}`); v = v * n + q; } let s = ''; for (let i = 0; i < size; i++) { s = DAY.abc[v % 64] + s; v = Math.floor(v / 64); } return s; };
  return put([[Math.round(start.x / k.at) + 2048, 4096], [Math.round(start.z / k.at) + 2048, 4096], [turn(start.a), 64], [DAY.maps.indexOf(m), 7], [DAY.crafts.indexOf(craft as never), 4], [laps - 1, 4], [loop ? 1 : 0, 2]], DAY.head) + pts.map((q) => put([[Math.round(q.x / k.at) + 2048, 4096], [Math.round(q.z / k.at) + 2048, 4096], [Math.round(q.y / k.up), 256], [turn(q.a), 64], [DAY.kinds.indexOf(q.kind), 5], [q.turn > 0 ? 1 : 0, 2], [q.bare ? 1 : 0, 2], [Math.round((q.r - k.r0) / k.r), 16]], DAY.gate)).join('');
}

const gateOf = (q: Point): TrackGate => ({ kind: q.kind as TrackGate['kind'], x: q.x, y: q.y, z: q.z, r: q.r, a: q.a, turn: q.turn, ...(q.bare ? { bare: true } : {}) });
function nodes(l: Point[]): Node[] { const n: Node[] = l.map((q) => (q.kind === 'via' ? { p: { x: q.x, y: floorAt(q.x, q.z) + q.y, z: q.z }, f: { x: 0, y: 0, z: 0 } } : { p: middle(gateOf(q)), f: through(gateOf(q)) })); n.forEach((q, i) => { if (q.f.x || q.f.y || q.f.z || !i || i === n.length - 1) return; const a = n[i - 1].p, b = n[i + 1].p, d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1; q.f = { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d }; }); return n; }
/** The way between nodes, just as the pilots fly it. */
function curve(n: Node[], step: number): V[] { const out: V[] = []; for (let i = 0; i < n.length - 1; i++) { const a = n[i], b = n[i + 1], d = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z), m = Math.max(4, Math.ceil(d / step)); for (let j = 0; j < m; j++) { const u = j / m, h1 = u * u * (3 - 2 * u), h0 = 1 - h1, g0 = u * (1 - u) ** 2 * d, g1 = -u * u * (1 - u) * d, f = (k: 'x' | 'y' | 'z') => a.p[k] * h0 + b.p[k] * h1 + a.f[k] * g0 + b.f[k] * g1; out.push({ x: f('x'), y: f('y'), z: f('z') }); } } out.push(n[n.length - 1].p); return out; }

class Place {
  readonly w: ColliderWorld; readonly tight: boolean; readonly need: number; readonly low: number; readonly step: number; readonly craft: FpvCraft;
  constructor(readonly map: MapId) { L.loadMap(map); this.w = new ColliderWorld(L.makeBuildings(), L.makeTrees()); this.tight = !!L.MAP.tight; this.need = this.tight ? 0.19 : 1.5; this.low = this.tight ? 0.44 : 1.1; this.step = this.tight ? 0.1 : 0.8; this.craft = this.tight ? whoop : five; }
  room(p: V) { const n = this.w.nearest([p.x, p.y, p.z]); return n ? n.d : 9; }
  /** Open air at a point, also next to steep ground. */
  free(p: V) { if (p.y - floorAt(p.x, p.z) < this.low || this.room(p) < this.need) return false; if (this.tight) return true; for (const [x, z] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (p.y - floorAt(p.x + x, p.z + z) < 0.5) return false; return true; }
  /** Nothing in the way, and no bend that is too tight. */
  clear(n: Node[], bend = this.tight ? 0.45 : 3.6) { const c = curve(n, this.step); for (let i = 0; i < c.length; i++) { if (!this.free(c[i])) return false; if (i > 1) { const a = c[i - 2], b = c[i - 1], d = c[i], u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [d.x - b.x, d.y - b.y, d.z - b.z], lu = Math.hypot(...u), lv = Math.hypot(...v); if (lu > 1e-3 && lv > 1e-3) { const k = Math.hypot(v[0] / lv - u[0] / lu, v[1] / lv - u[1] / lu, v[2] / lv - u[2] / lu) / ((lu + lv) / 2); if (k > 1 / bend) return false; } } } return true; }
  stands(q: Point) { if (q.kind === 'via') return true; for (const e of pipes(gateOf(q)).flatMap((s) => [s.a, s.b, { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2, z: (s.a.z + s.b.z) / 2 }])) { const y = Math.max(e.y, floorAt(e.x, e.z) + 0.3); if (this.room({ x: e.x, y, z: e.z }) < (q.bare ? 0.03 : this.tight ? 0.06 : 0.2)) return false; } const m = middle(gateOf(q)), lowest = q.kind === 'dive' || q.kind === 'flag' ? 1 : q.y - q.r; return lowest > (this.tight ? 0.05 : 0.2) || (q.bare && m.y > 0) ? this.free(m) : false; }
  valid(p: Piece) { const far = 2040 * stepsOf(this.map).at; return p.p.every((q) => Math.abs(q.x) < far && Math.abs(q.z) < far && this.stands(q)) && (p.p.length < 2 || this.clear(nodes(p.p), this.tight ? 0.3 : 2.6)); }
}

/** Places that are worth a visit, taken from the tracks of the cups and from the gap hunt. */
function sights(pl: Place): Piece[] {
  const m = mapDef(pl.map), t = pl.tight, near = t ? 0.75 : 5, spots = [...m.gates.map((g, i) => ({ name: `Ring ${i + 1}`, ...g })), ...m.frames.map((f) => ({ name: 'Concrete building', ...f, y: 7 })), ...m.tunnels.map((f) => ({ name: 'Container tunnel', ...f, y: 3 })), ...m.gaps.map((g) => ({ name: g.title ?? g.name, x: g.x, z: g.z, y: g.y0 + (g.arch ? g.ry * 0.45 : 0) }))], out: Piece[] = [];
  const nameAt = (l: Point[]) => spots.find((s) => l.some((q, i) => { const p = l[i - 1]; if (Math.hypot(q.x - s.x, q.z - s.z) < near && Math.abs(q.y - s.y) < (t ? 0.6 : 9)) return true; if (!p) return false; const u = Math.max(0, Math.min(1, ((s.x - p.x) * (q.x - p.x) + (s.z - p.z) * (q.z - p.z)) / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 || 1))); return Math.hypot(p.x + (q.x - p.x) * u - s.x, p.z + (q.z - p.z) * u - s.z) < near && Math.abs(p.y + (q.y - p.y) * u - s.y) < (t ? 0.6 : 9); }))?.name ?? '';
  for (const k of TRACKS.filter((q) => q.map === pl.map)) {
    // Gates with a point between them that only the pilots know stay together, and so do two gates in front of and behind a sight.
    const l: Point[] = []; k.gates.forEach((g, i) => { for (const v of k.via) if (v.before === i) l.push({ kind: 'via', x: v.x, y: v.y, z: v.z, r: 2.8, a: 0, turn: 1, bare: false }); l.push({ ...g, bare: !!g.bare }); });
    let run: Point[] = []; const end = () => { if (run.length > 1 && run[0].kind !== 'via') out.push({ p: run, mark: nameAt(run) || (t ? 'x' : '') }); run = []; };
    l.forEach((q, i) => { if (q.kind === 'via') { run.push(q); return; } run.push(q); if (l[i + 1]?.kind !== 'via') { end(); if (l[i + 1]) { const pair = [q, l[i + 1]], mark = nameAt(pair); if (mark && !nameAt([q]) && !nameAt([l[i + 1]])) out.push({ p: pair, mark }); } const mark = nameAt([q]); if (mark || q.bare || t) out.push({ p: [q], mark: mark || (q.bare ? 'x' : '') }); } else if (run.length > 1) { const keep = q; end(); run = [keep]; } });
  }
  for (const s of m.gates) out.push({ p: [{ kind: 'square', x: s.x, z: s.z, y: Math.max(s.y, s.r + 0.9), r: s.r + 0.55, a: s.a, turn: 1, bare: false }], mark: 'Ring' });
  for (const g of m.gaps) if (Math.min(g.rx, g.ry) > (t ? 0.33 : 1.5) && (t || g.down || Math.min(g.rx, g.ry) > 1.9)) out.push({ p: [{ kind: g.down ? 'dive' : 'square', x: g.x, z: g.z, y: g.arch ? Math.max(4.5, g.ry * 0.4) : g.y0, r: Math.min(t ? 0.5 : 3, Math.min(g.rx, g.ry) * (t ? 0.84 : 0.92)), a: g.a, turn: 1, bare: !g.arch }], mark: g.title ?? g.name });
  const back = (p: Piece): Piece => ({ mark: p.mark, p: [...p.p].reverse().map((q) => ({ ...q, a: q.a + PI })) }), all = [...out, ...out.filter((p) => p.p.every((q) => q.kind !== 'dive')).map(back)].map((p) => ({ ...p, p: p.p.map((q) => snap(pl.map, q)) }));
  return all.filter((p, i) => all.findIndex((q) => JSON.stringify(q.p) === JSON.stringify(p.p)) === i && pl.valid(p));
}
/** Pieces in open air. at says where, and which way the track goes there. */
function invent(pl: Place, r: () => number, count: number, at: () => { x: number; z: number; a: number; y?: number }): Piece[] {
  const out: Piece[] = [], t = pl.tight, pick = (a: number, b: number) => a + r() * (b - a);
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const o = at(), u = r(), sq = (more: Partial<Point>): Point => ({ kind: 'square', x: o.x, z: o.z, y: o.y ?? pick(3.4, 6.5), r: t ? pick(0.38, 0.56) : pick(2.6, 3.3), a: o.a, turn: 1, bare: t, ...more }), on = (d: number, side = 0) => ({ x: o.x + Math.sin(o.a) * d + Math.cos(o.a) * side, z: o.z - Math.cos(o.a) * d + Math.sin(o.a) * side });
    let p: Point[];
    if (t) p = [sq(u < 0.35 ? { kind: 'ring', r: pick(0.42, 0.58) } : {})];
    else if (u < 0.36) p = [sq({})]; else if (u < 0.55) p = [sq({ kind: 'ring', r: pick(2.6, 3.2), y: pick(3.8, 8) })]; else if (u < 0.63) p = [sq({ kind: 'flag', y: 4, r: 2.8, turn: r() < 0.5 ? 1 : -1 })];
    else if (u < 0.71) { const s = r() < 0.5 ? 1 : -1, d = pick(15, 19); p = [0, 1, 2].map((i) => sq({ kind: 'flag', y: 4, r: 2.8, turn: ((i % 2 ? -1 : 1) * s) as 1 | -1, ...on(d * i) })); }
    else if (u < 0.81) p = [sq({ y: pick(8, 14), r: pick(2.8, 3.4) })];
    else if (u < 0.92) { const h = pick(6.5, 9); p = [sq({ y: h + pick(4, 6), r: 3.1 }), sq({ kind: 'dive', y: h, r: 3.1, ...on(pick(21, 25)) }), sq({ y: pick(3.3, 4), r: 3.1, ...on(pick(47, 54)) })]; }
    else { const d = pick(11, 15); p = [sq({ y: pick(3.4, 5) }), sq({ y: pick(5.5, 9), ...on(d, pick(-2, 2)) })]; }
    const q = { mark: '', p: p.map((v) => snap(pl.map, v)) }; if (pl.valid(q)) out.push(q);
  }
  return out;
}

const flat = (a: V, b: V) => Math.hypot(b.x - a.x, b.z - a.z), dot = (a: V, b: V, f: V) => { const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1; return ((b.x - a.x) * f.x + (b.y - a.y) * f.y + (b.z - a.z) * f.z) / d; };
interface Drawn { code: string; score: number; about: string }

/** The checks every track has to pass, and how good it is. Text says what is wrong. */
function judge(pl: Place, code: string, marks: string[]): Drawn | string {
  const { track: t, craft: own } = readDay(code, 'day', 'Day'), all = new Line(t, handOf(pl.craft)), P = [...all.points()], tight = pl.tight, posts = t.gates.map((g) => pipes(g)), seen = t.gates.map(() => 0), when = t.gates.map(() => -9); let far = 0, hi = -1e9, lo = 1e9;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], h = p.y - floorAt(p.x, p.z); if (pl.room(p) < (tight ? 0.17 : 1.42)) return 'room'; if (p.t > 0.8 && h < (tight ? 0.41 : 0.95)) return 'low'; if (i) { far += Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y, p.z - P[i - 1].z); t.gates.forEach((g, k) => { if (g.kind !== 'flag' && passes(g, P[i - 1], p)) { if (p.t - when[k] > 0.7) seen[k]++; when[k] = p.t; } }); } if (p.t > 1) { hi = Math.max(hi, h); lo = Math.min(lo, h); }
    if (i % 2 === 0) for (const s of posts) for (const { a, b } of s) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1))); if (Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u, p.z - a.z - dz * u) < (tight ? 0.16 : 1.2)) return 'post'; }
  }
  if (seen.some((n, i) => t.gates[i].kind !== 'flag' && n !== t.laps)) return 'order';
  // The start: flat ground with room, and a straight way to the first gate.
  const s = t.start, y = floorAt(s.x, s.z), sy = L.terrain(s.x, s.z); if (sy < y - 0.01) return 'water'; if (pl.room({ x: s.x, y: y + (tight ? 0.3 : 0.6), z: s.z }) < (tight ? 0.24 : 3.2)) return 'start'; for (const [x, z] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (!tight && Math.abs(L.terrain(s.x + x, s.z + z) - sy) > 0.7) return 'slope';
  if (all.time < (tight ? 20 : 24) || all.time > (tight ? 62 : 72)) return 'time';
  // How often a lap crosses itself, seen from above.
  const lapP = P.filter((p, i) => p.t > all.gates[0] && p.t < all.gates[Math.min(all.gates.length, t.gates.length) - 1] && i % (tight ? 6 : 4) === 0); let cross = 0; const cut = (a: V, b: V, c: V, d: V) => { const q = (p: V, u: V, w: V) => (u.x - p.x) * (w.z - p.z) - (u.z - p.z) * (w.x - p.x); return q(a, b, c) * q(a, b, d) < 0 && q(c, d, a) * q(c, d, b) < 0; }; for (let i = 1; i < lapP.length; i++) for (let j = i + 2; j < lapP.length; j++) if (cut(lapP[i - 1], lapP[i], lapP[j - 1], lapP[j])) cross++;
  const world = pl.w; world.setExtra(t.gates.flatMap((g) => pipes(g).map(({ a, b }) => ({ t: 'rod' as const, a: [a.x, a.y, a.z] as [number, number, number], b: [b.x, b.y, b.z] as [number, number, number], r: tight ? 0.05 : 0.09, label: 'a gate' }))));
  const r = new Race(t, pl.craft, none); let ok = true; for (let i = 0; ok && i < t.gates.length; i++) { r.next = i; const b = r.back(), n = world.nearest([b.x, b.y, b.z]); if ((n ? n.d : 9) < (tight ? 0.13 : 0.65) || b.y - floorAt(b.x, b.z) < (tight ? 0.41 : 0.95)) ok = false; } const time = ok ? follow(t, craftOf(own) as FpvCraft, tight ? 0.35 : 0.5, world) : 0; world.setExtra([]); if (!ok) return 'back'; if (typeof time !== 'number') return `flight: ${time}`;
  const kinds = new Set(t.gates.map((g) => g.kind)).size, names = new Set(marks.filter((m) => m && m !== 'x')).size, lap = far / t.laps, n = t.gates.length, count = (k: string) => t.gates.filter((g) => g.kind === k).length, speed = far / all.time, pace = speed / handOf(pl.craft).top; let close = 0; t.gates.forEach((a, i) => t.gates.forEach((b, j) => { if (j > i && flat(a, b) < (tight ? 1.4 : 11)) close++; }));
  const score = kinds * 0.8 + Math.min(4, names) * 1.3 + Math.min(12, hi - lo) * (tight ? 0.7 : 0.16) + (count('dive') ? 1.2 : 0) - Math.max(0, count('dive') - 1) * 1.5 - Math.max(0, count('flag') - 3) * 0.8 - close * 0.7 + Math.min(0.6, pace) * 5 - Math.abs(all.time - (tight ? 42 : 46)) * 0.05 - Math.abs(n - 11) * 0.12 + (t.loop ? 0 : 1) + [0, 1.3, 1.9, 1.6, 0.6][Math.min(4, cross)];
  return { code, score, about: `${pl.map} ${t.loop ? `${t.laps} laps` : 'sprint'} ${n} gates ${lap.toFixed(0)} m a lap, par ${all.time.toFixed(1)} s, autopilot ${(time as number).toFixed(1)} s, pace ${pace.toFixed(2)}, height ${lo.toFixed(1)}-${hi.toFixed(1)}, ${cross ? `crosses ${cross}, ` : ''}${[...new Set(marks.filter((m) => m && m !== 'x'))].join(' + ') || 'open air'}` };
}

const lanes: Partial<Record<MapId, { path: () => [number, number, number][]; share: number; back: boolean }>> = {
  canyon: { share: 0.65, back: true, path: () => Array.from({ length: 26 }, (_, i) => [canyonX(90 - i * 20), 90 - i * 20, 6]) },
  peak: { share: 0.5, back: false, path: () => TRACKS.find((t) => t.id === 'downhill')!.gates.map((g) => [g.x, g.z, g.y]) },
  island: { share: 0.3, back: true, path: () => TRACKS.find((t) => t.id === 'sea')!.gates.map((g) => [g.x, g.z, g.y]) },
  city: { share: 0.25, back: true, path: () => TRACKS.find((t) => t.id === 'bridges')!.gates.map((g) => [g.x, g.z, g.y]) },
};
const CRAFT: Record<MapId, string[]> = { valley: ['fpv', 'avata2', 'racer'], city: ['avata2', 'fpv'], canyon: ['fpv', 'racer'], island: ['racer', 'fpv', 'avata2'], peak: ['racer', 'avata2'], works: ['fpv', 'racer', 'avata2'], house: ['whoop'] };
const places = new Map<MapId, { pl: Place; sights: Piece[] }>();

function draw(day: number): Drawn {
  const map = PLAN[day], was = places.get(map); L.loadMap(map); const here = was ?? { pl: new Place(map), sights: [] as Piece[] }; if (!was) { here.sights = sights(here.pl); places.set(map, here); } const pl = here.pl, tight = pl.tight, lane = lanes[map]; let best: Drawn | null = null; const why: Record<string, number> = {}, until = Date.now() + (+(process.env.SECONDS ?? 6)) * (map === 'house' ? 4 : 1) * 1000, craftR = rng(day * 77 + 5), craft = CRAFT[map][Math.floor(craftR() * CRAFT[map].length)], sprint = !!lane && craftR() < lane.share; let good = 0; const some = here.sights.filter(() => craftR() < (tight ? 0.4 : 0.75));
  for (let round = 0; round < 400 && (good < GOOD || !best) && (Date.now() < until || !best); round++) {
    const r = rng(day * 1000 + round * 7 + 13), pick = <X,>(l: X[]) => l[Math.floor(r() * l.length)]; let pieces: Piece[], first: Piece[];
    if (sprint) {
      const way = lane!.path(); if (lane!.back && r() < 0.5) way.reverse(); const len = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1])), total = len.reduce((a, b) => a + b, 0), need = Math.min(total, 520 + r() * 330), s0 = r() * (total - need), at = (s: number) => { let i = 0; while (i < len.length - 1 && s > len[i]) s -= len[i++]; const u = Math.min(1, s / len[i]); return { x: way[i][0] + (way[i + 1][0] - way[i][0]) * u, z: way[i][1] + (way[i + 1][1] - way[i][1]) * u, y: way[i][2] + (way[i + 1][2] - way[i][2]) * u, a: Math.atan2(way[i + 1][0] - way[i][0], -(way[i + 1][1] - way[i][1])) }; }, side = map === 'canyon' ? 9 : 13;
      const on = (p: Piece) => { let near = 1e9, s = 0; for (let q = 0; q <= total; q += 6) { const v = at(q), d = Math.hypot(v.x - p.p[0].x, v.z - p.p[0].z); if (d < near) { near = d; s = q; } } const a = at(s).a; return near < 22 && Math.cos(p.p[0].a - a) > 0.4 && s > s0 - 5 && s < s0 + need ? s : -1; };
      pieces = [...some.filter((p) => on(p) >= 0), ...invent(pl, r, 110, () => { const s = s0 + r() * need, v = at(s), k = (r() - 0.5) * 2 * side, a = v.a + (r() - 0.5) * 0.7; return { x: v.x + Math.cos(v.a) * k, z: v.z + Math.sin(v.a) * k, a, y: Math.max(3.4, v.y + (r() - 0.45) * 5) }; })];
      const place = new Map(pieces.map((p) => [p, on(p)])); first = pieces.filter((p) => place.get(p)! >= 0 && place.get(p)! < s0 + 60 && p.p[0].kind !== 'dive');
      for (let go = 0; go < 60 && first.length; go++) {
        const l = [pick(first)]; let s = place.get(l[0])!; while (l.length < 24) { const next = pieces.filter((p) => { const q = place.get(p)!; return q > s + 14 && q < s + 62 && !l.includes(p); }), marked = next.filter((p) => p.mark), order = [...(r() < 0.8 ? marked.sort(() => r() - 0.5) : []), ...next.sort(() => r() - 0.5)].slice(0, 26), ok = order.find((p) => joins(pl, l[l.length - 1], p)); if (!ok) break; l.push(ok); s = place.get(ok)!; const m = ok.p.length; if (m > 1) s += flat(ok.p[0], ok.p[m - 1]); if (s > s0 + need - 30) break; }
        const pts = l.flatMap((p) => p.p); if (pts.filter((q) => q.kind !== 'via').length < 9 || s < s0 + need * 0.75) { why.short = (why.short ?? 0) + 1; continue; } const out = finish(pl, pts, l.map((p) => p.mark), craft, 1, false, r, why); if (out) { good++; if (!best || out.score > best.score) best = out; if (good >= GOOD) break; }
      }
      continue;
    }
    // A round track: pieces around a place that is worth seeing.
    const heart = pick(some.length ? some : invent(pl, r, 6, () => ({ x: (r() - 0.5) * 160, z: -40 + (r() - 0.5) * 160, a: r() * 6.28 }))), c0 = heart.p[0], big = 62 + r() * 34, cx = tight ? 0 : c0.x + Math.cos(c0.a) * big * 0.55 * (r() < 0.5 ? 1 : -1), cz = tight ? -8 : c0.z + Math.sin(c0.a) * big * 0.55 * (r() < 0.5 ? 1 : -1), hand = r() < 0.5 ? 1 : -1, eight = !tight && r() < 0.6, tilt = r() * 6.28;
    pieces = [...some.filter((p) => tight || Math.hypot(p.p[0].x - cx, p.p[0].z - cz) < big * 1.35), ...invent(pl, r, tight ? 60 : 90, () => { if (tight) { const y = r() < 0.6 ? 0.9 + r() * 0.9 : 3.6 + r() * 0.9; return { x: (r() - 0.5) * 24, z: -22 + r() * 32, a: r() * 6.28, y }; } const a = r() * 6.28; if (eight) { const o = r() < 0.5 ? 1 : -1, d = big * (0.34 + 0.42 * Math.sqrt(r())), q = big * 0.6 * o; return { x: cx + Math.sin(tilt) * q + Math.sin(a) * d, z: cz - Math.cos(tilt) * q - Math.cos(a) * d, a: a + hand * o * PI / 2 + (r() - 0.5) * 1.3 }; } const d = big * (0.45 + 0.6 * Math.sqrt(r())); return { x: cx + Math.sin(a) * d, z: cz - Math.cos(a) * d, a: a + hand * PI / 2 + (r() - 0.5) * 1.5 }; })];
    if (!pieces.includes(heart)) pieces.unshift(heart);
    for (let go = 0; go < (tight ? 90 : 70); go++) {
      const l = [r() < 0.6 ? heart : pick(pieces)], want = tight ? 7 + r() * 6 : 7 + r() * 5; let n = l[0].p.filter((q) => q.kind !== 'via').length, len = 0, closed = false;
      while (n < 17) {
        const last = l[l.length - 1], q = last.p[last.p.length - 1]; if (n >= want && joins(pl, last, l[0])) { closed = true; break; }
        // The longer it gets, the more it wants to go home.
        const home = l[0].p[0], late = n / want, next = pieces.filter((p) => !l.includes(p) && !l.some((o) => o.p.some((v) => p.p.some((e) => Math.hypot(v.x - e.x, (v.y - e.y) * 1.2, v.z - e.z) < (tight ? 1.1 : 8)))) && reach(pl, q, p.p[0])).map((p) => { const e = p.p[p.p.length - 1], d = flat(e, home) / (tight ? 9 : 90); return { p, v: r() * 1.4 + (p.mark ? 0.5 : 0) - Math.max(0, late - 0.55) * d * 2.4 }; }).sort((a, b) => b.v - a.v).slice(0, 14), ok = next.find((o) => joins(pl, last, o.p)); if (!ok) break; len += flat(q, ok.p.p[0]); l.push(ok.p); n += ok.p.p.filter((v) => v.kind !== 'via').length;
      }
      if (!closed) { why.open = (why.open ?? 0) + 1; continue; } len += flat(l[l.length - 1].p[0], l[0].p[0]); const pts = l.flatMap((p) => p.p), laps = tight ? Math.max(1, Math.min(4, Math.round(125 / len))) || 1 : len < 210 ? 3 : 2, out = finish(pl, pts, l.map((p) => p.mark), craft, laps, true, r, why); if (out) { good++; if (!best || out.score > best.score) best = out; if (good >= GOOD) break; }
    }
  }
  if (!best) throw Error(`day ${day} on ${map}: nothing found. ${JSON.stringify(why)}`); return { ...best, about: `${best.about}, best of ${good}, ${craft}` };
}
const joinsMemo = new WeakMap<Piece, Map<Piece, boolean>>();
/** Close enough, and ahead. */
const reach = (pl: Place, a: Point, b: Point) => { const d = flat(a, b); if (pl.tight ? d < 1.6 || d > 9.5 : d < 17 || d > 66) return false; if (Math.abs(floorAt(b.x, b.z) + b.y - floorAt(a.x, a.z) - a.y) > d * 0.55) return false; return true; };
function joins(pl: Place, a: Piece, b: Piece): boolean {
  let m = joinsMemo.get(a); if (!m) joinsMemo.set(a, (m = new Map())); const old = m.get(b); if (old !== undefined) return old; const p = a.p[a.p.length - 1], q = b.p[0], [x, y] = nodes([p, q]), ok = reach(pl, p, q) && (p.kind === 'dive' || dot(x.p, y.p, x.f) > 0.25) && (q.kind === 'dive' || dot(x.p, y.p, y.f) > 0.3) && !(p.kind === 'dive' && q.kind === 'dive') && pl.clear([x, y]); m.set(b, ok); return ok;
}
/** Looks for a good first gate and a start in front of it, then lets the judge decide. */
function finish(pl: Place, pts: Point[], marks: string[], craft: string, laps: number, loop: boolean, r: () => number, why: Record<string, number>): Drawn | null {
  const starts = loop ? pts.map((_, i) => i).filter((i) => pts[i].kind !== 'via' && pts[i].kind !== 'dive' && pts[(i + pts.length - 1) % pts.length].kind !== 'via').sort(() => r() - 0.5) : [0];
  for (const i of starts.slice(0, pl.tight ? 12 : 6)) {
    const l = [...pts.slice(i), ...pts.slice(0, i)], g = l[0], f = through(gateOf(g)), m = middle(gateOf(g)); if (g.y > (pl.tight ? 1.9 : 7.5)) continue;
    for (const d of pl.tight ? [4.5, 3.4, 2.6] : [24, 19, 15]) { const k = stepsOf(pl.map).at, s = { x: Math.round((m.x - f.x * d) / k) * k, z: Math.round((m.z - f.z * d) / k) * k, a: g.a }; if (Math.max(Math.abs(s.x), Math.abs(s.z)) > 2040 * k || pl.room({ x: s.x, y: floorAt(s.x, s.z) + (pl.tight ? 0.3 : 0.6), z: s.z }) < (pl.tight ? 0.24 : 3.2)) continue; const out = judge(pl, write(pl.map, craft, laps, loop, s, l), marks); if (typeof out !== 'string') return out; const w = out.split(':')[0]; why[w] = (why[w] ?? 0) + 1; if (['post', 'order', 'time'].includes(w)) return null; }
  }
  return null;
}
it.skipIf(!process.env.MAKE)('draws tracks', () => { for (const d of days) { const t = Date.now(); try { const o = draw(d); appendFileSync(OUT, `${d} ${o.code} ${o.score.toFixed(2)} ${o.about}, ${((Date.now() - t) / 1000).toFixed(1)} s\n`); } catch (e) { appendFileSync(OUT, `${d} FAILED ${(e as Error).message}\n`); } } }, 1e8);
