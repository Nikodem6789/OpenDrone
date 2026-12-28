// Every race track: nothing solid on the fast line, gates that can be passed, and an autopilot that gets to the finish.
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ColliderWorld } from '../src/sim/colliders';
import { craftOf } from '../src/sim/craft';
import type { FpvCraft } from '../src/sim/fpv';
import * as L from '../src/sim/layout';
import { MAPS } from '../src/sim/maps';
import type { Flying } from '../src/sim/mission';
import { Race, handOf, par } from '../src/sim/race';
import { Line, course, floorAt, middle, passes, pipes, scaleOf, track, type TrackGate } from '../src/sim/track';
import { TRACKS } from '../src/sim/tracks';
import { autopilot, follow } from './pilot';

const five = craftOf('fpv') as FpvCraft, whoop = craftOf('whoop') as FpvCraft, none = { pilots: [], marks: [], band: 0, seed: 1 };

describe.each(MAPS.filter((m) => TRACKS.some((t) => t.map === m.id)).map((m) => m.id))('Tracks on %s', (id) => {
  const list = TRACKS.filter((t) => t.map === id);
  it('keep the fast line away from everything solid', () => {
    L.loadMap(id); const w = new ColliderWorld(L.makeBuildings(), L.makeTrees());
    for (const t of list) {
      const tiny = !!L.MAP.tight; for (const p of new Line(t, handOf(tiny ? whoop : five)).points()) { const n = w.nearest([p.x, p.y, p.z]); expect(n ? n.d : 9, `${t.id} near ${n?.label} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThan(tiny ? 0.16 : 1.39); if (p.t > 0.8) expect(p.y - floorAt(p.x, p.z), `${t.id} low at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(tiny ? 0.4 : 0.9); }
      for (const g of t.gates) for (const q of pipes(g)) for (const e of [q.a, q.b]) { const n = w.nearest([e.x, Math.max(e.y, floorAt(e.x, e.z) + 0.3), e.z]); expect(n ? n.d : 9, `gate ${t.gates.indexOf(g) + 1} of ${t.id} stands in ${n?.label}`).toBeGreaterThan(g.bare ? 0.02 : 0.1); }
    }
  });
  it('can be flown to the finish, and take between 20 seconds and 3 minutes', () => {
    L.loadMap(id); const w = L.MAP.parts.length ? new ColliderWorld(L.makeBuildings(), L.makeTrees()) : null;
    for (const t of list) { const craft = L.MAP.tight ? whoop : five, best = w ? follow(t, craft, 0.35, w) : Math.min(...[8, 12, 16].map((v) => autopilot(new Race(t, craft, none), craft, v) ?? Infinity)); expect(best, `${t.id}: ${best}`).toBeTypeOf('number'); expect(best as number, t.id).toBeLessThan(180); expect(par(t, craft), t.id).toBeGreaterThan(15); expect(par(t, craft), t.id).toBeLessThan(best as number); }
  }, 30000);
});
describe('Gates', () => {
  let y = 0; beforeAll(() => { L.loadMap('valley'); y = L.terrain(0, -40); }); const g = (more: Partial<TrackGate>): TrackGate => ({ kind: 'square', x: 0, y: 5, z: -40, r: 2, a: 0, turn: 1, ...more });
  it('count only when you fly through the opening', () => {
    const go = (q: TrackGate, x: number, up: number) => passes(q, { x, y: y + up, z: -38 }, { x, y: y + up, z: -42 });
    expect(go(g({}), 0, 5)).toBe(true); expect(go(g({}), 1.9, 6.9)).toBe(true); expect(go(g({ kind: 'ring' }), 1.9, 6.9)).toBe(false); expect(go(g({}), 2.2, 5)).toBe(false); expect(go(g({}), 0, 8)).toBe(false);
  });
  it('that lie flat have to be dived through', () => { const q = g({ kind: 'dive' }); expect(passes(q, { x: 0, y: y + 7, z: -40 }, { x: 0, y: y + 3, z: -40.5 })).toBe(true); expect(passes(q, { x: 0, y: y + 5, z: -38 }, { x: 0, y: y + 5, z: -42 })).toBe(false); });
  it('with a flag have to be passed on the right side', () => { const go = (turn: 1 | -1, x: number) => passes(g({ kind: 'flag', turn }), { x, y: y + 3, z: -38 }, { x, y: y + 3, z: -42 }); expect(go(1, -3)).toBe(true); expect(go(1, 3)).toBe(false); expect(go(-1, 3)).toBe(true); expect(go(-1, -3)).toBe(false); });
  it('face halfway between where you come from and where you go', () => { const t = track('t', 'T', 'valley', 1, [0, 0], [[0, -50, 4], [50, -50, 4]]); expect(t.gates[0].a).toBeCloseTo(Math.PI / 4, 3); expect(t.gates[1].a).toBeCloseTo(Math.PI / 2, 3); });
});
describe('A race', () => {
  const t = TRACKS[0], field = (marks: number[], band = 0, seed = 7) => ({ pilots: marks.map((_, i) => i), marks, band, seed });
  const run = (r: Race, at: (time: number) => Vector3, limit = 200) => { let was = at(0); for (let i = 0; i < limit * 120 && !r.outcome; i++) { const p = r.wait > 0 ? at(0) : at(r.time + 1 / 120); r.step(was, { pos: p } as Flying, 1 / 120); was = p; } return r; };
  let mine: Line; beforeAll(() => { L.loadMap(t.map); mine = new Line(t, handOf(five)); }); const good = (k: number) => (s: number) => { const p = mine.at(s * k); return new Vector3(p.x, p.y, p.z); };
  it('counts down, then starts everyone', () => { const r = new Race(t, five, field([0.8, 0.7])), said: string[] = []; for (let i = 0; i < 700; i++) for (const c of r.step(new Vector3(), { pos: new Vector3(r.start.x, 0, r.start.z) } as Flying, 1 / 120)) if (c.big) said.push(c.big); expect(said.slice(0, 4)).toEqual(['3', '2', '1', 'Go!']); expect(r.time).toBeGreaterThan(1); expect(r.state[0]).toBeGreaterThan(0.3); });
  it('is won by whoever is faster', () => {
    const slow = run(new Race(t, five, field([0.6, 0.55, 0.5])), good(0.8)); expect(slow.outcome!.title).toBe('You won!'); expect(slow.outcome!.stars).toBe(3); expect(slow.outcome!.table!.length).toBe(4);
    const fast = run(new Race(t, five, { ...field([0.95, 0.92, 0.9]), pilots: [2, 2, 2] }), good(0.6)); expect(fast.outcome!.stars).toBe(0); expect(fast.outcome!.table!.at(-1)!.you).toBe(true);
  });
  it('lets rivals finish in the time they should', () => { for (const m of [0.5, 0.7, 0.95]) { const r = run(new Race(t, five, { ...field([m]), pilots: [2] }), () => new Vector3(0, 1, 0), par(t, five) / m + 9); expect(r.done[0]! * m).toBeGreaterThan(par(t, five) * 0.97); expect(r.done[0]! * m).toBeLessThan(par(t, five) * 1.08); } });
  it('keeps the field together when asked to', () => { const end = (band: number) => { const r = run(new Race(t, five, { ...field([0.9], band), pilots: [2] }), good(0.45)); return r.time - r.done[0]!; }; expect(end(0.25)).toBeLessThan(end(0) * 0.8); });
  it('puts you back at the last gate, facing the next', () => { const r = new Race(t, five, none); r.wait = 0; r.next = 3; const b = r.back(), g = middle(r.course[2]); expect(Math.hypot(b.x - g.x, b.z - g.z)).toBeLessThan(3); expect(b.hover).toBe(true); const n = middle(r.course[3]); expect(Math.cos(b.a - Math.atan2(n.x - g.x, -(n.z - g.z)))).toBeGreaterThan(0.99); });
  it('has as many gates as laps ask for', () => { for (const q of TRACKS) expect(course(q).length).toBe(q.gates.length * q.laps); expect(new Set(TRACKS.map((q) => q.id)).size).toBe(TRACKS.length); });
});
describe.each(TRACKS.map((t) => [t.id, t] as const))('After a crash on %s', (_, t) => {
  it('you go on in open air, with nothing in the way', () => {
    L.loadMap(t.map); const w = new ColliderWorld(L.makeBuildings(), L.makeTrees()), r = new Race(t, five, none); const k = Math.min(1, scaleOf(t) * 2); w.setExtra(t.gates.flatMap((g) => pipes(g).map(({ a, b }) => ({ t: 'rod' as const, a: [a.x, a.y, a.z] as [number, number, number], b: [b.x, b.y, b.z] as [number, number, number], r: 0.09 * k, label: 'a gate' }))));
    for (let i = 0; i < t.gates.length; i++) { r.next = i; const s = r.back(), n = w.nearest([s.x, s.y, s.z]); expect(n ? n.d : 9, `gate ${i}: ${n?.label}`).toBeGreaterThan(k < 0.5 ? 0.12 : 0.6); expect(s.y - floorAt(s.x, s.z), `gate ${i}: height`).toBeGreaterThan(k < 0.5 ? 0.4 : 0.9); }
  });
});
