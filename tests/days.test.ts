// The tracks of the days: each of the 366 has to be safe to fly, and the calendar has to count right.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../src/career';
import { pack, unpack } from '../src/share';
import { ColliderWorld } from '../src/sim/colliders';
import { craftOf, type Quad } from '../src/sim/craft';
import { DAY, dayTrack, numberOf } from '../src/sim/days';
import { DAYS } from '../src/sim/daytracks';
import type { FpvCraft } from '../src/sim/fpv';
import * as L from '../src/sim/layout';
import { Race, handOf } from '../src/sim/race';
import { Line, floorAt, passes, pipes, scaleOf, type TrackGate } from '../src/sim/track';
import { trackOf } from '../src/sim/tracks';
import { dayEvent, dayOn, dayXp, flewOn, sights, streak, today } from '../src/today';
import { follow } from './pilot';

const LONG = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], all = LONG.flatMap((n, m) => Array.from({ length: n }, (_, d) => ({ m: m + 1, d: d + 1, ...dayTrack(m + 1, d + 1) })));
const posts = (g: TrackGate, r: number) => pipes(g).map(({ a, b }) => ({ t: 'rod' as const, a: [a.x, a.y, a.z] as [number, number, number], b: [b.x, b.y, b.z] as [number, number, number], r, label: 'a gate' }));

describe('Tracks of the days', () => {
  it('are there for every day of a leap year, each one different, and never twice in a row on the same map', () => {
    expect(DAYS.length).toBe(366); expect(new Set(DAYS).size).toBe(366); expect(numberOf(1, 1)).toBe(0); expect(numberOf(3, 1)).toBe(60); expect(numberOf(12, 31)).toBe(365);
    all.forEach((q, i) => { if (i) expect(q.track.map, `${q.d}.${q.m}.`).not.toBe(all[i - 1].track.map); expect(q.track.gates.length).toBeGreaterThan(5); expect(q.craft === 'whoop').toBe(q.track.map === 'house'); });
    for (const m of DAY.maps) expect(all.filter((q) => q.track.map === m).length, m).toBeGreaterThan(50);
  });
  it.each(DAY.maps)('touch nothing on %s, and their gates come in the right order', (map) => {
    L.loadMap(map); const tight = !!L.MAP.tight, w = new ColliderWorld(L.makeBuildings(), L.makeTrees()), five = craftOf(tight ? 'whoop' : 'fpv') as FpvCraft;
    for (const { track: t, m, d } of all.filter((q) => q.track.map === map)) {
      const at = `${d}.${m}.`, P = [...new Line(t, handOf(five)).points()], seen = t.gates.map(() => 0), last = t.gates.map(() => -9); w.setExtra([]);
      P.forEach((p, i) => { const n = w.nearest([p.x, p.y, p.z]); if ((n ? n.d : 9) < (tight ? 0.16 : 1.4)) throw Error(`${at}: ${n!.label} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`); if (p.t > 0.8 && p.y - floorAt(p.x, p.z) < (tight ? 0.4 : 0.9)) throw Error(`${at}: low at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); if (i) t.gates.forEach((g, k) => { if (g.kind !== 'flag' && passes(g, P[i - 1], p)) { if (p.t - last[k] > 0.7) seen[k]++; last[k] = p.t; } }); });
      t.gates.forEach((g, k) => { if (g.kind !== 'flag') expect(seen[k], `${at}, gate ${k + 1}`).toBe(t.laps); for (const { a, b } of pipes(g)) for (const e of [a, b]) { const n = w.nearest([e.x, Math.max(e.y, floorAt(e.x, e.z) + 0.3), e.z]); expect(n ? n.d : 9, `${at}: gate ${k + 1} stands in ${n?.label}`).toBeGreaterThan(g.bare ? 0.02 : 0.05); } });
      w.setExtra(t.gates.flatMap((g) => posts(g, tight ? 0.05 : 0.09))); const r = new Race(t, five, { pilots: [], marks: [], band: 0, seed: 1 }); for (let i = 0; i < t.gates.length; i++) { r.next = i; const b = r.back(), n = w.nearest([b.x, b.y, b.z]); expect(n ? n.d : 9, `${at}: back at gate ${i}`).toBeGreaterThan(scaleOf(t) < 0.5 ? 0.12 : 0.6); }
      const time = new Line(t, handOf(craftOf(dayTrack(m, d).craft) as unknown as Quad)).time; expect(time, at).toBeGreaterThan(17); expect(time, at).toBeLessThan(100);
    }
  }, 60000);
  it.each(DAY.maps)('can be flown to the finish on %s', (map) => {
    L.loadMap(map); const tight = !!L.MAP.tight, w = new ColliderWorld(L.makeBuildings(), L.makeTrees()); for (const { track: t, craft, m, d } of all.filter((q) => q.track.map === map).filter((_, i) => i % 11 === 3)) { w.setExtra(t.gates.flatMap((g) => posts(g, tight ? 0.05 : 0.09))); expect(follow(t, craftOf(craft) as FpvCraft, tight ? 0.35 : 0.5, w), `${d}.${m}.`).toBeTypeOf('number'); }
  }, 60000);
  it('are known by their date, also in a link', () => { expect(trackOf('day.1228')!.name).toBe('28 December'); expect(trackOf('day.0229')!.name).toBe('29 February'); expect(trackOf('day.0230')).toBeUndefined(); expect(trackOf('day.1301')).toBeUndefined(); expect(unpack(pack({ craft: 'fpv', id: 'day.0704', track: null, run: null }))!.id).toBe('day.0704'); });
  it('name the sights on the way', () => { const named = all.filter((q) => sights(q.track).length); expect(named.length).toBeGreaterThan(300); expect(sights(trackOf('boxes')!)).toEqual(expect.arrayContaining(['Concrete building', 'Container tunnel'])); expect(sights(trackOf('stairs')!)).toEqual(expect.arrayContaining(['Children\'s window', 'Up the stairs'])); expect(sights(trackOf('dive')!)).toContain('Down the cooling tower'); expect(sights(trackOf('oval')!)).toEqual([]); });
});
describe('Days in a row', () => {
  afterEach(() => { vi.useRealTimers(); }); const on = (day: string) => vi.useFakeTimers({ now: new Date(`${day}T10:00:00`), toFake: ['Date'] }), win = (day: string, place = 1, time = 50) => settle(dayEvent(day), { stars: Math.max(0, 4 - place) as 0 | 1 | 2 | 3, title: '', text: '', value: time, better: 'low', show: String, table: Array.from({ length: 5 }, (_, i) => ({ name: 'x', color: 0, time: '', you: i === place - 1 })) });
  it('grow with every day, wait for today, and start again after a gap', () => {
    on('2027-02-27'); expect(today()).toBe('2027-02-27'); expect(streak()).toBe(0); expect(win('2027-02-27', 2).days).toBe(1); expect(streak()).toBe(1);
    on('2027-02-28'); expect(streak()).toBe(1); const w = win('2027-02-28'); expect(w.days).toBe(2); expect(w.xp).toBe(120 + dayXp(2)); expect(win('2027-02-28').days).toBe(0); expect(streak()).toBe(2);
    on('2027-03-01'); expect(streak()).toBe(2); on('2027-03-02'); expect(streak()).toBe(0); expect(win('2027-03-02').days).toBe(1);
  });
  it('do not count days that were flown later', () => { on('2027-05-10'); const w = win('2027-05-09', 3); expect(w.days).toBe(0); expect(w.xp).toBe(40); expect(flewOn('2027-05-09')!.fresh).toBeUndefined(); expect(streak()).toBe(0); });
  it('keep the best place and time', () => { on('2027-06-01'); win('2027-06-01', 3, 60); expect(win('2027-06-01', 2, 70)).toMatchObject({ had: 1, best: 60, isBest: false }); expect(flewOn('2027-06-01')).toEqual({ place: 2, time: 60, fresh: true }); });
  it('step over the ends of months and years', () => { expect(dayOn('2027-01-01', -1)).toBe('2026-12-31'); expect(dayOn('2028-02-28', 1)).toBe('2028-02-29'); expect(dayOn('2027-10-31', 1)).toBe('2027-11-01'); });
  it('have the same track and the same four rivals for everyone', () => { const e = dayEvent('2026-12-28'); expect(e.track.id).toBe('day.1228'); expect(new Set(e.rivals).size).toBe(4); expect(dayEvent('2031-12-28').rivals).toEqual(e.rivals); });
});
