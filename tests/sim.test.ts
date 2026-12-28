import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Atom, MODES, type AtomEnv, type Sticks } from '../src/sim/atom';
import { Fpv, actual, cellVolts } from '../src/sim/fpv';
import { TrickTracker } from '../src/sim/tricks';
import { evaluate, region, REGIONS, type FlightContext } from '../src/sim/rules';
import { Referee, GRACE, MAX_STRIKES } from '../src/sim/referee';
import { ColliderWorld } from '../src/sim/colliders';
import * as L from '../src/sim/layout';
import { COURSE, FRAMES, TUNNELS, GATES, ZONES, isWater, loadMap, makeBuildings, makePeople, makeTrees, terrain, PILOT } from '../src/sim/layout';
import { MAPS, type Gate } from '../src/sim/maps';
import { CRAFTS, craftOf, topSpeed } from '../src/sim/craft';
import { STAR_BONUS, STAR_TIME, Run, levelAt, medal, targets, through, throughGap, xpFor } from '../src/sim/run';
import { PowerLog } from '../src/sim/power';
import type { FpvCraft } from '../src/sim/fpv';
import type { GpsCraft } from '../src/sim/atom';

const zone = (id: Parameters<typeof L.zone>[0]) => L.zone(id)!;
const FRAME = FRAMES[0], TUNNEL = TUNNELS[0];

beforeAll(() => loadMap('valley'));
const none: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
const env = (o: Partial<AtomEnv> = {}): AtomEnv => ({ ground: 0, wind: new Vector3(), gust: new Vector3(), maxHeight: 120, maxDistance: 500, rthHeight: 30, drain: 1, sensitivity: 1, ...o });
const run = (a: Atom, s: Partial<Sticks>, sec: number, e = env()) => { for (let t = 0; t < sec; t += 1 / 120) a.step({ ...none, ...s }, 1 / 120, e); };
const flying = (y = 20) => { const a = new Atom(); a.phase = 'fly'; a.pos.y = y; return a; };

describe('Atom 2 flight', () => {
  it('takes off to a 1.2 m hover', () => {
    const a = new Atom(); a.takeoff(); run(a, {}, 6);
    expect(a.phase).toBe('fly'); expect(a.pos.y).toBeGreaterThan(1.05); expect(a.pos.y).toBeLessThan(1.35);
  });
  it.each(['V', 'N', 'S'] as const)('reaches the manual speeds in %s mode', (m) => {
    const a = flying(30); a.mode = m; run(a, { pitch: 1 }, 12);
    expect(-a.vel.z).toBeCloseTo(MODES[m].speed, 1);
    run(a, { throttle: 1 }, 4); expect(a.vel.y).toBeCloseTo(MODES[m].up, 1);
    run(a, { throttle: -1 }, 3); expect(a.vel.y).toBeCloseTo(-MODES[m].down, 1);
  });
  it('needs roughly 30 m to stop from Sport speed', () => {
    const a = flying(30); a.mode = 'S'; run(a, { pitch: 1 }, 12);
    const z = a.pos.z; run(a, {}, 12);
    expect(z - a.pos.z).toBeGreaterThan(25); expect(z - a.pos.z).toBeLessThan(35);
  });
  it('refuses Sport low down and leaves it below 4 m', () => {
    const a = flying(5); expect(a.setMode('S')).toMatch(/8 m/); expect(a.mode).toBe('N');
    a.pos.y = 12; expect(a.setMode('S')).toBeNull(); a.pos.y = 3; run(a, {}, 0.1); expect(a.mode).toBe('N');
  });
  it('stays inside the height and distance fences', () => {
    const a = flying(25); a.mode = 'V'; run(a, { pitch: 1, throttle: 1 }, 40, env({ maxHeight: 30, maxDistance: 30 }));
    expect(a.pos.y).toBeLessThan(30.5); expect(a.homeDistance).toBeLessThan(31);
  });
  it('returns home: climbs, flies back and lands on the spot', () => {
    const a = flying(10); a.pos.x = 120; a.pos.z = -80; a.returnHome();
    let peak = 0;
    for (let t = 0; t < 120 && a.phase !== 'ground'; t += 1 / 120) { a.step(none, 1 / 120, env()); peak = Math.max(peak, a.pos.y); if (a.pos.y <= 0) a.touchdown(0); }
    expect(a.phase).toBe('ground'); expect(peak).toBeGreaterThan(29); expect(a.homeDistance).toBeLessThan(1.5);
  });
  it('lasts about 32 minutes at 5 m/s', () => {
    const a = flying(30); a.vel.x = 5; const b = a.battery;
    run(a, { pitch: 0.68 }, 60, env({ maxDistance: 1e6 }));
    expect(100 / (b - a.battery)).toBeGreaterThan(29); expect(100 / (b - a.battery)).toBeLessThan(34);
  });
  it('gets pushed away by wind stronger than it can fight', () => {
    const a = flying(30); run(a, {}, 10, env({ wind: new Vector3(22, 0, 0) })); expect(a.pos.x).toBeGreaterThan(10);
    const b = flying(30); run(b, {}, 10, env({ wind: new Vector3(10, 0, 0) })); expect(Math.abs(b.pos.x)).toBeLessThan(0.5);
  });
});

describe('FPV drone', () => {
  it('holds height in Assisted mode but keeps drifting', () => {
    const f = new Fpv(); f.pos.y = 20; f.flying = true;
    const go = (s: Partial<Sticks>, sec: number) => { for (let t = 0; t < sec; t += 1 / 120) f.step({ ...none, ...s }, 1 / 120, new Vector3(), 1); };
    go({ pitch: 1 }, 5); expect(-f.vel.z).toBeGreaterThan(12); expect(Math.abs(f.pos.y - 20)).toBeLessThan(3);
    go({}, 1); expect(-f.vel.z).toBeGreaterThan(6);
  });
  const fly = (f: Fpv, steps: [Partial<Sticks>, number][], act?: (f: Fpv) => void) => {
    const t = new TrickTracker(), seen: string[] = []; act?.(f);
    for (const [s, sec] of steps) for (let i = 0; i < sec * 240; i++) {
      f.step({ ...none, ...s }, 1 / 240, new Vector3(), 1);
      seen.push(...t.update(f.rates, f.upright, f.pos.y, false, 1 / 240).map((q) => q.name));
    }
    return { seen, t };
  };
  const up = (acro = false) => { const f = new Fpv(); f.acro = acro; f.pos.y = 60; f.flying = true; f.thrust = 9.81; return f; };
  it.each([['front', 'Front flip'], ['back', 'Back flip'], ['left', 'Left roll'], ['right', 'Right roll']] as const)('does a one-button %s flip and recovers level', (k, name) => {
    const f = up(), { seen } = fly(f, [[{}, 1.6]], (q) => q.flip(k));
    expect(seen).toEqual([name]); expect(f.tilt).toBeLessThan(0.1); expect(Math.abs(f.pos.y - 60)).toBeLessThan(2.5);
  });
  it('chains a double flip', () => {
    const f = up(); f.flip('back'); let again = false; const seen: string[] = [], t = new TrickTracker();
    for (let i = 0; i < 600; i++) { f.step(none, 1 / 240, new Vector3(), 1); if (!again) again = i > 60 && f.flip('back'); seen.push(...t.update(f.rates, f.upright, f.pos.y, true, 1 / 240).map((q) => q.name)); }
    expect(seen).toEqual(['Back flip', 'Back flip']); expect(t.score).toBe(50 + 100);
  });
  it('rolls all the way round in Acro on stick input, and does not level itself', () => {
    expect(fly(up(true), [[{ roll: 1 }, 0.8]]).seen).toContain('Right roll');
    const f = up(true); fly(f, [[{ roll: 1 }, 0.12], [{}, 1]]); expect(f.tilt).toBeGreaterThan(0.5);
  });
  it('knows a power loop from a tight back flip', () => {
    expect(fly(up(true), [[{ pitch: -1 }, 0.75]]).seen).toEqual(['Back flip']);
    const f = up(true); f.vel.z = -18; expect(fly(f, [[{ pitch: -0.62, throttle: 0.9 }, 3]]).seen[0]).toBe('Power loop');
  });
  it('does not call ordinary turns tricks', () => {
    expect(fly(up(), [[{ pitch: 0.7, yaw: 0.6 }, 6], [{ roll: 1 }, 1], [{ roll: -1 }, 1], [{ pitch: -1 }, 1]]).seen).toEqual([]);
  });
  it('turns with the same rates as Betaflight', () => {
    const r = { center: 70, max: 670, expo: 0 }; expect(actual(1, r)).toBeCloseTo(670); expect(actual(0.5, r)).toBeCloseTo(185); expect(actual(-0.5, r)).toBeCloseTo(-185); expect(actual(0.5, { ...r, expo: 1 })).toBeLessThan(50); expect(actual(1, { ...r, expo: 1 })).toBeCloseTo(670);
  });
  it('needs a moment to get turning, and stops soon after the stick is let go', () => {
    const f = up(true); let t = 0; while (-f.rates.z < 0.9 * 600 / 57.3 && t < 1) { f.step({ ...none, roll: 1 }, 1 / 120, new Vector3(), 0); t += 1 / 120; } expect(t).toBeGreaterThan(0.04); expect(t).toBeLessThan(0.12);
    for (let i = 0; i < 24; i++) f.step(none, 1 / 120, new Vector3(), 0); expect(Math.abs(f.rates.z)).toBeLessThan(0.1);
  });
  it('shakes when it sinks into its own air, but not when it flies forwards', () => {
    const rough = (vx: number) => { const f = up(true); f.vel.set(vx, -9, 0); let w = 0; for (let i = 0; i < 40; i++) { f.step({ ...none, throttle: 0.35 }, 1 / 120, new Vector3(), 0); w = Math.max(w, f.wash); } return w; }; expect(rough(0)).toBeGreaterThan(0.5); expect(rough(16)).toBeLessThan(0.15);
  });
  it('loses volts under load and gets them back', () => {
    const f = up(true), rest = f.cell; fly(f, [[{ throttle: 1 }, 0.6]]); expect(f.cell).toBeLessThan(rest - 0.15); fly(f, [[{}, 1]]); expect(f.cell).toBeGreaterThan(rest - 0.1);
    for (let b = 100; b > 0; b -= 5) expect(cellVolts(b)).toBeGreaterThan(cellVolts(b - 5)); expect(cellVolts(100)).toBeCloseTo(4.2, 1);
  });
  it('drops when the throttle is cut in Acro', () => { const f = up(true); fly(f, [[{ throttle: -1 }, 1]]); expect(f.pos.y).toBeLessThan(57); });
});

const ctx = (o: Partial<FlightContext> = {}): FlightContext => ({ x: 0, z: 0, agl: 20, pilotDistance: 20, sightBlocked: false, personHorizontal: 200, personAny: 200, propertyDistance: 200, zones: ZONES, ...o });
const ids = (r: Parameters<typeof region>[0], o: Partial<FlightContext>) => evaluate(region(r), ctx(o)).map((v) => v.id);

describe('country rules', () => {
  it('allows an ordinary flight near home everywhere', () => { for (const r of REGIONS) expect(evaluate(r, ctx())).toEqual([]); });
  it('uses each country height limit', () => {
    expect(ids('uk', { agl: 125 })).toContain('height'); expect(ids('jp', { agl: 125 })).toEqual([]); expect(ids('jp', { agl: 155 })).toContain('height');
  });
  it('lets sub-250 g drones near people in the UK and EU but not in Australia or Japan', () => {
    const near = { personHorizontal: 12, personAny: 23 };
    expect(ids('uk', near)).toEqual([]); expect(ids('eu', near)).toEqual([]);
    expect(ids('au', near)).toEqual(['people']); expect(ids('jp', near)).toEqual(['people']);
  });
  it('bans crowds everywhere', () => { const e = zone('event'); for (const r of REGIONS) expect(ids(r.id, { x: e.x, z: e.z })).toContain('event'); });
  it('bans the town only in Japan, and national parks only in the US and Canada', () => {
    const t = zone('town'), p = zone('park');
    expect(REGIONS.filter((r) => ids(r.id, { x: t.x, z: t.z }).includes('town')).map((r) => r.id)).toEqual(['jp']);
    expect(REGIONS.filter((r) => ids(r.id, { x: p.x, z: p.z }).includes('park')).map((r) => r.id)).toEqual(['us', 'ca']);
  });
  it('gives Australia a 45 m cap near the airfield, but never over the runway', () => {
    const a = zone('airfield'), edge = { x: a.x, z: a.z - (a.shape === 'rect' ? a.hd - 10 : 0) };
    expect(ids('au', { ...edge, agl: 30 })).toEqual([]); expect(ids('au', { ...edge, agl: 60 })).toContain('airfield');
    expect(ids('au', { x: a.x, z: a.z, agl: 5 })).toContain('airfield'); expect(ids('uk', { ...edge, agl: 5 })).toContain('airfield');
  });
});

describe('strikes', () => {
  const v = [{ id: 'height', title: '', text: '', basis: 'law' as const }];
  const go = (r: Referee, on: boolean, sec: number) => { for (let t = 0; t < sec; t += 0.1) r.update(on ? v : [], 0.1); };
  it('warns first, then strikes when you stay too long, then you are out', () => {
    const r = new Referee(); go(r, true, GRACE - 1); expect(r.strikes).toHaveLength(0);
    go(r, true, 2); expect(r.strikes).toHaveLength(1); go(r, true, 40); expect(r.strikes).toHaveLength(MAX_STRIKES); expect(r.out).toBe(true);
  });
  it('charges one strike at a time when one mistake breaks several rules', () => {
    const r = new Referee(), many = ['town', 'property', 'people'].map((id) => ({ ...v[0], id }));
    for (let t = 0; t < GRACE + 5; t += 0.1) r.update(many, 0.1);
    expect(r.strikes).toHaveLength(1);
  });
  it('strikes for breaking the same rule too many times', () => {
    const r = new Referee(); for (let i = 0; i < 3; i++) { go(r, true, 0.5); go(r, false, 5); }
    expect(r.strikes.map((s) => s.reason)).toEqual(['too many times']);
  });
});

describe('training area', () => {
  const world = new ColliderWorld(makeBuildings(), makeTrees());
  it('has a clear takeoff point outside every zone', () => {
    expect(world.hit([0, 1, 0], 0.5, 0)).toBeNull(); for (const q of ZONES) expect(Math.hypot(q.x, q.z)).toBeGreaterThan(200);
    expect(makePeople().every((p) => Math.hypot(p.x, p.z) > 35)).toBe(true); expect(terrain(0, 0)).toBeCloseTo(0, 1);
  });
  it('lets you fly through each ring but not into its rim', () => {
    for (const g of GATES) { const y = terrain(g.x, g.z) + g.y; expect(world.hit([g.x, y, g.z], 0.2, 0)).toBeNull(); expect(world.hit([g.x + g.r, y, g.z], 0.2, 0)).toMatch(/ring/); }
  });
  it('has open floors and a container tunnel to fly through', () => {
    for (let d = -9; d <= 9; d += 0.5) {
      expect(world.hit([FRAME.x + 4.5, terrain(FRAME.x, FRAME.z) + 7.5, FRAME.z + d], 0.2, 0)).toBeNull();
      expect(world.hit([TUNNEL.x, terrain(TUNNEL.x, TUNNEL.z) + 2.6, TUNNEL.z + d], 0.2, 0)).toBeNull();
    }
    expect(world.hit([FRAME.x, terrain(FRAME.x, FRAME.z) + 5, FRAME.z], 0.2, 0)).toBeNull(); // the hole in the floor
  });
  it('has a lake, solid buildings and landable roofs', () => {
    expect(isWater(-330, 90)).toBe(true); expect(isWater(0, 0)).toBe(false);
    const b = makeBuildings().find((q) => !q.roof)!, y = terrain(b.x, b.z);
    expect(world.hit([b.x, y + 2, b.z], 0.2, 0)).toMatch(/building/); expect(world.support(b.x, y + b.h + 1, b.z)).toBeCloseTo(y + b.h);
  });
  it('keeps every zone reachable by line of sight rules', () => { for (const q of ZONES) expect(Math.hypot(q.x - PILOT.x, q.z - PILOT.z)).toBeLessThan(450); });
  it('blocks sight behind a tall building', () => {
    const b = makeBuildings().find((q) => q.x > 200 && q.h > 15)!;
    const k = 1 + 25 / Math.hypot(b.x, b.z); expect(world.blocked([0, 1.7, 7], [b.x * k, 4, b.z * k])).toBe(true);
  });
});

describe('hangar', () => {
  it.each(CRAFTS.filter((c) => c.kind === 'gps').map((c) => [c.name, c] as const))('%s reaches its top speed and can return home', (_, c) => {
    const a = new Atom(c as GpsCraft); a.phase = 'fly'; a.pos.y = 30; a.mode = 'S'; run(a, { pitch: 1 }, 14, env({ maxDistance: 1e6 })); expect(-a.vel.z).toBeCloseTo(topSpeed(c), 0);
    a.pos.set(40, 30, 0); a.returnHome(); for (let t = 0; t < 200 && (a.phase as string) !== 'ground'; t += 1 / 120) { a.step(none, 1 / 120, env()); if (a.pos.y <= 0) a.touchdown(0); }
    expect(a.phase).toBe('ground'); expect(a.homeDistance).toBeLessThan(1.5);
  });
  it.each(CRAFTS.filter((c) => c.kind === 'fpv').map((c) => [c.name, c] as const))('%s hovers, flips and rolls', (_, c) => {
    const f = new Fpv(c as FpvCraft), t = new TrickTracker(), seen: string[] = []; f.pos.y = 60; f.flying = true; f.thrust = 9.81; f.flip('back');
    for (let i = 0; i < 480; i++) { f.step(none, 1 / 240, new Vector3(), 1); seen.push(...t.update(f.rates, f.upright, f.pos.y, true, 1 / 240).map((q) => q.name)); }
    expect(seen).toEqual(['Back flip']); expect(f.tilt).toBeLessThan(0.1); expect(Math.abs(f.pos.y - 60)).toBeLessThan(3);
    const g = new Fpv(c as FpvCraft); g.acro = true; g.pos.y = 90; g.flying = true; let rolled = false; const u = new TrickTracker();
    for (let i = 0; i < 480; i++) { g.step({ ...none, roll: 1, throttle: 0.2 }, 1 / 240, new Vector3(), 1); rolled ||= u.update(g.rates, g.upright, g.pos.y, false, 1 / 240).some((q) => q.name === 'Right roll'); }
    expect(rolled).toBe(true);
  });
  it('tops out near the published 27 m/s in the Avata 2', () => { expect(Math.abs(topSpeed(craftOf('avata2')) - 27)).toBeLessThanOrEqual(1); });
});

describe.each(MAPS.map((m) => [m.name, m.id] as const))('map: %s', (_, id) => {
  loadMap(id); const trees = makeTrees(), world = new ColliderWorld(makeBuildings(), trees); const people = makePeople();
  const use = (f: () => void) => () => { loadMap(id); f(); };
  const at = (g: { x: number; y: number; z: number }): [number, number, number] => [g.x, terrain(g.x, g.z) + g.y, g.z];
  it('has a clear, dry and level takeoff spot', use(() => {
    const y = terrain(0, 0); expect(isWater(0, 0)).toBe(false); for (let h = 0.4; h < 15; h += 0.4) expect(world.hit([0, y + h, 0], 0.5, 0)).toBeNull();
    for (const [x, z] of [[2, 0], [-2, 0], [0, 2], [0, -2], [0, 7]]) expect(Math.abs(terrain(x, z) - y)).toBeLessThan(0.4);
    for (const q of ZONES) expect(L.MAP.zones.length === 0 || Math.hypot(q.x, q.z) > 60).toBe(true); expect(people.every((p) => Math.hypot(p.x, p.z) > 20)).toBe(true);
  }));
  it('has a race with a clear line through every ring', use(() => {
    const path = [{ x: 0, y: 3, z: 0 }, ...COURSE].map(at), bad: string[] = [];
    path.slice(1).forEach((b, i) => { const a = path[i]; for (let t = 0; t <= 1; t += 0.02) { const p = a.map((v, k) => v + (b[k] - v) * t) as [number, number, number], small = (L.MAP.ring ?? 3.2) / 3.2, hit = world.hit(p, 0.6 * small, 0) ?? (p[1] < Math.max(L.isWater(p[0], p[2]) ? L.WATER_Y : -99, terrain(p[0], p[2])) + small ? 'the ground' : null); if (hit) bad.push(`ring ${i + 1} at ${t.toFixed(2)}: ${hit}`); } });
    expect(bad).toEqual([]);
  }));
  it('has openings you can fly through', use(() => {
    for (const g of L.MAP.gaps) {
      if (g.down) { const y = terrain(g.x, g.z) + g.y0, p = (d: number) => ({ x: g.x, y: y + d, z: g.z }); expect(throughGap(g, p(0.2), p(-0.2)), g.name).toBe(true); expect(throughGap(g, p(-0.2), p(0.2)), g.name).toBe(false); expect(world.hit([g.x, y, g.z], g.rx * 0.5, 0), g.name).toBeNull(); continue; }
      const room = Math.min(0.4, g.rx * 0.6, g.ry * 0.6), deep = room < 0.4 ? room : g.rx < 2 ? 1.5 : 6;
      const y = terrain(g.x, g.z) + g.y0 + (g.arch ? g.ry * 0.55 : 0), p = (d: number) => ({ x: g.x + Math.sin(g.a) * d, y, z: g.z - Math.cos(g.a) * d });
      expect(throughGap(g, p(-1), p(1))).toBe(true); for (let d = -deep; d <= deep; d += deep / 12) { const q = p(d); expect(world.hit([q.x, q.y, q.z], room, 0), `${g.name} at ${g.x}, ${g.z}`).toBeNull(); }
      expect(throughGap(g, { ...p(-1), y: y + 40 }, { ...p(1), y: y + 40 })).toBe(false);
    }
  }));
  it('has stars only where there is room for a drone', use(() => { for (const [x, y, z] of L.MAP.spots ?? []) { const n = world.nearest([x, y, z]); expect(n ? n.d : 9, `star at ${x}, ${y}, ${z}, next to ${n?.label}`).toBeGreaterThan(L.MAP.tight ? 0.17 : 1); expect(y).toBeGreaterThan(terrain(x, z) + 0.3); } }));
  it('keeps trees and people out of buildings', use(() => {
    expect(trees.length).toBeGreaterThan(80); const b = makeBuildings();
    const inside = (x: number, z: number) => b.some((q) => Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2);
    expect(trees.some((t) => inside(t.x, t.z))).toBe(false); expect(people.filter((p) => inside(p.ax, p.az) || inside(p.bx, p.bz) || isWater(p.ax, p.az))).toEqual([]);
  }));
});

describe('game modes', () => {
  const ring = (z: number): Gate => ({ x: 0, y: 5, z, r: 3, a: 0 }), y = () => terrain(0, 0) + 5, P = (z: number, x = 0) => ({ x, y: y(), z });
  it('counts a ring only when you go through the middle, from either side', () => {
    loadMap('peak'); const g = ring(0); expect(through(g, P(1), P(-1))).toBe(true); expect(through(g, P(-1), P(1))).toBe(true); expect(through(g, P(1, 4), P(-1, 4))).toBe(false); expect(through(g, P(3), P(1))).toBe(false); loadMap('valley');
  });
  it('times a race from the first ring and wants the rings in order', () => {
    const r = new Run('race', [ring(0), ring(-10), ring(-20)]);
    expect(r.step(P(5), P(4), true, 1)).toBeNull(); expect(r.time).toBe(0); expect(r.step(P(-9), P(-11), true, 1)).toBeNull();
    expect(r.step(P(1), P(-1), true, 0.1)).toBe('ring'); expect(r.step(P(-19), P(-21), true, 1)).toBeNull(); expect(r.step(P(-9), P(-11), true, 1)).toBe('ring'); expect(r.step(P(-19), P(-21), true, 1)).toBe('done'); expect(r.time).toBeCloseTo(3);
  });
  it('gives time for stars and ends when it runs out', () => {
    let n = 0; const r = new Run('stars', [], () => ({ x: ++n * 100, y: 5, z: 0 })), s = { ...r.stars[0] };
    expect(r.step(s, { ...s, x: 0 }, false, 5)).toBeNull(); expect(r.left).toBe(STAR_TIME); r.step(P(0), P(0), true, 10); expect(r.step(s, s, true, 0)).toBe('star'); expect(r.left).toBe(STAR_TIME - 10 + STAR_BONUS); expect(r.stars[0].x).not.toBe(s.x);
    expect(r.step(P(0), P(0), true, 99)).toBe('done');
  });
  it('gives medals and levels in a sensible order', () => {
    loadMap('valley'); const [b, s, g] = targets('race', COURSE, 10); expect(b).toBeGreaterThan(s); expect(s).toBeGreaterThan(g);
    expect([b + 1, b, s, g].map((v) => medal('race', v, [b, s, g]))).toEqual([0, 1, 2, 3]); expect(medal('stars', 18, targets('stars', [], 0))).toBe(2);
    for (let l = 1; l < 30; l++) { expect(levelAt(xpFor(l))).toBe(l); expect(xpFor(l + 1)).toBeGreaterThan(xpFor(l)); }
  });
});

describe('Battery report', () => {
  it('finds the last moment you could still fly home', () => {
    const log = new PowerLog(); for (let t = 0; t <= 100; t += 0.5) log.add(t, 100 - t, t * 10, 20);
    const r = log.report(10, 1.3 * (100 / 60), 1); // a full battery is 100 s of cruising
    expect(r.time).toBe(100); expect(r.last!.t).toBeGreaterThan(40); expect(r.last!.t).toBeLessThan(47);
    expect(r.last!.battery).toBeGreaterThanOrEqual(r.last!.need);
  });
  it('stays short on long flights and keeps the final empty sample', () => {
    const log = new PowerLog(); for (let t = 0; t < 3000; t += 0.5) log.add(t, 100 - t / 30.1, 5, 2); log.add(3000, 0, 5, 2);
    const r = log.report(10, 30, 1); expect(r.samples.length).toBeLessThan(402); expect(r.samples[r.samples.length - 1].battery).toBe(0); expect(r.last!.t).toBeGreaterThan(2700);
  });
});
