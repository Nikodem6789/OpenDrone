// Links: everything that goes in comes out again, damaged ones are refused, and they stay short enough to send.
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Builder } from '../src/sim/build';
import { craftOf } from '../src/sim/craft';
import type { FpvCraft } from '../src/sim/fpv';
import * as L from '../src/sim/layout';
import type { Flying } from '../src/sim/mission';
import { Race, handOf } from '../src/sim/race';
import { Line, floorAt, middle } from '../src/sim/track';
import { TRACKS } from '../src/sim/tracks';
import { Trace, pack, paceOf, unpack, type Flown } from '../src/share';
import { flownOf } from '../src/tracks';

const five = craftOf('fpv') as FpvCraft;
/** Flies a track along the fast line, at a share of the best speed. */
function flown(i: number, k: number): Flown { const t = TRACKS[i]; L.loadMap(t.map); const l = new Line(t, handOf(five)), r = new Race(t, five, { pilots: [], marks: [], band: 0, seed: 1 }); r.wait = 0; let was = new Vector3(); for (let s = 0; s < 400 && !r.outcome; s += 1 / 120) { const p = l.at(s * k), at = new Vector3(p.x, p.y, p.z); r.step(was, { pos: at } as Flying, 1 / 120); was = at; } return { ...flownOf(r.time, r.splits, r.trace), name: 'Kim' }; }

describe('A link', () => {
  it('brings a flight back almost exactly, on every track', () => {
    for (let i = 0; i < TRACKS.length; i++) {
      const run = flown(i, 0.5), back = unpack(pack({ craft: 'fpv', id: TRACKS[i].id, track: null, run }))!; expect(back.id).toBe(TRACKS[i].id); expect(back.run!.name).toBe('Kim'); expect(back.run!.time).toBeCloseTo(run.time, 1); expect(back.run!.splits.length).toBe(run.splits.length); back.run!.splits.forEach((s, k) => expect(Math.abs(s - run.splits[k])).toBeLessThan(0.02));
      let worst = 0; for (let k = 0; k < run.path.length; k++) worst = Math.max(worst, Math.abs(run.path[k] - back.run!.path[k])); expect(worst, TRACKS[i].id).toBeLessThan(0.11); expect(pack({ craft: 'fpv', id: TRACKS[i].id, track: null, run }).length, `${TRACKS[i].id}: ${run.time.toFixed(0)} s`).toBeLessThan(2000);
    }
  });
  it('brings a whole track back', () => {
    for (const t of TRACKS) { const s = unpack(pack({ craft: 'racer', id: null, track: t, run: null }))!; expect(s.craft).toBe('racer'); expect(s.track!.name).toBe(t.name); expect(s.track!.map).toBe(t.map); expect(s.track!.laps).toBe(t.laps); expect(s.track!.loop).toBe(t.loop); s.track!.gates.forEach((g, i) => { const o = t.gates[i]; expect(g.kind).toBe(o.kind); expect(g.turn).toBe(o.turn); for (const k of ['x', 'z', 'y', 'r'] as const) expect(Math.abs(g[k] - o[k])).toBeLessThan(0.13); expect(Math.cos(g.a - o.a)).toBeGreaterThan(0.999); }); }
  });
  it('can be read from a whole address, and keeps names harmless', () => { const code = pack({ craft: 'fpv', id: 'oval', track: null, run: { name: '<b>Ü🚁</b>', time: 12.3, splits: [1, 2], every: 0.25, path: [0, 1, 2, 3, 4, 5] } }); expect(unpack(`https://example.com/x/#go=${code}`)!.run!.name).toBe('bÜ🚁/b'); expect(code).toMatch(/^[\w-]+$/); });
  it('that is damaged or foreign is refused', () => {
    const code = pack({ craft: 'fpv', id: 'oval', track: null, run: flown(0, 0.5) }); expect(unpack('')).toBeNull(); expect(unpack('hello there, this is not a link')).toBeNull(); expect(unpack(code.slice(0, -9))).toBeNull(); expect(unpack(code.slice(5))).toBeNull();
    let through = 0; for (let i = 0; i < 300; i++) { const k = (i * 37) % code.length, c = code[k] === 'A' ? 'B' : 'A'; if (unpack(code.slice(0, k) + c + code.slice(k + 1))) through++; } expect(through).toBeLessThan(6);
    let r = 5; for (let i = 0; i < 400; i++) { let s = ''; for (let k = 0; k < 60; k++) { r = (r * 48271) % 2147483647; s += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[r % 64]; } expect(() => unpack(s)).not.toThrow(); }
  });
  it('needs fewer points for a long flight', () => { expect(paceOf(60)).toBe(0.25); expect(paceOf(300) * 420).toBeGreaterThanOrEqual(300); });
});
describe('A ghost', () => {
  it('flies the same way in the same time, and can be beaten', () => {
    const run = unpack(pack({ craft: 'fpv', id: 'oval', track: null, run: flown(0, 0.5) }))!.run!, t = TRACKS[0]; L.loadMap(t.map); const l = new Line(t, handOf(five)), way = new Trace(run); for (let s = 1; s < run.time - 1; s += 0.37) { const a = way.at(s), b = l.at(s * 0.5); expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.6); }
    for (const [k, title] of [[0.55, 'You won!'], [0.45, 'You came 2nd']] as const) { const r = new Race(t, five, { pilots: [], marks: [], band: 0, seed: 1, ghosts: [{ name: 'Kim', color: 1, way }] }); r.wait = 0; let was = new Vector3(); for (let s = 0; s < 300 && !r.outcome; s += 1 / 120) { const p = l.at(s * k), at = new Vector3(p.x, p.y, p.z); r.step(was, { pos: at } as Flying, 1 / 120); was = at; } expect(r.outcome!.title).toBe(title); expect(r.outcome!.table!.find((q) => q.name === 'Kim')!.time).toMatch(/^4\d|^5\d/); }
  });
});
describe('The track builder', () => {
  beforeAll(() => L.loadMap('valley'));
  const at = (b: Builder, x: number, y: number, z: number, a = 0) => b.step(new Vector3(), { pos: new Vector3(x, floorAt(x, z) + y, z), yaw: a, flying: true, agl: y } as Flying, 0.1);
  it('puts gates where you fly, not on top of each other, and takes them away again', () => {
    const b = new Builder('valley', () => 9); at(b, 0, 4, 0); expect(b.place()).toBeNull(); expect(b.gates[0].z).toBeCloseTo(-5, 0); at(b, 0, 4, 0); expect(b.place()).toBe('There is a gate already'); at(b, 0, 4, -40); expect(b.place()).toBeNull(); at(b, 40, 1, -40, 1.57); expect(b.place()).toBeNull(); expect(b.gates[2].y).toBeGreaterThan(3); expect(b.gates.length).toBe(3); at(b, 0, 4, -40); expect(b.near).toBe(1); b.remove(); expect(b.gates.length).toBe(2); expect(b.gates[1].x).toBeGreaterThan(30);
  });
  it('refuses a place without room', () => { const b = new Builder('valley', () => 0.5); at(b, 0, 4, 0); expect(b.place()).toBe('Not enough room here'); });
  it('makes a track with a start in front of the first gate', () => { const b = new Builder('valley', () => 9); for (const [x, z] of [[0, -20], [40, -40], [40, 20]]) { at(b, x, 4, z); b.place(); } const t = b.track('own.x', 'Mine'); expect(t.gates.length).toBe(3); expect(t.loop).toBe(true); const m = middle(t.gates[0]); expect(t.start.z - m.z).toBeCloseTo(18, 0); expect(unpack(pack({ craft: 'fpv', id: null, track: t, run: null }))!.track!.gates.length).toBe(3); });
});
