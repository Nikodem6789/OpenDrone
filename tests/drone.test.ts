import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import * as L from '../src/sim/layout';
import { ColliderWorld } from '../src/sim/colliders';
import { CRAFTS, craftOf, levelSpeed, topSpeed } from '../src/sim/craft';
import { effects, intact, scuff, jobs, needsRepair, share, touch, wreck, WORN } from '../src/sim/damage';
import { BATTERIES, DIALS, MOTORS, PROPS, guardLimit, isTuned, specs, stock, tidy, dragFor, tuned, type Build } from '../src/sim/tune';
import { Senses, homeNeed, type State } from '../src/sim/sense';
import { blow } from '../src/sim/weather';
import { Atom, type GpsCraft } from '../src/sim/atom';
import { AIRPORT, STAND, fleet, planeDistance, traffic, wake } from '../src/sim/traffic';

const build = (more: Partial<Build>): Build => ({ ...stock(), ...more });

describe('damage', () => {
  it('puts a hit on the corners that face it', () => {
    for (const [x, z, a, b] of [[0, -1, 0, 1], [1, 0, 1, 2], [0, 1, 2, 3], [-1, 0, 3, 0]]) { const w = share(x, z); expect(w.reduce((s, v) => s + v, 0)).toBeCloseTo(1); expect(w[a]).toBeCloseTo(0.5); expect(w[b]).toBeCloseTo(0.5); }
    expect(share(0.7, -0.7)[1]).toBeGreaterThan(0.95); expect(share(0, 0)).toEqual([0.25, 0.25, 0.25, 0.25]);
  });
  it('lets guards take a knock that bare blades do not survive', () => {
    const bare = intact(), safe = intact(); expect(touch(bare, 0, -1, 3, 0)).toBe('crash'); expect(touch(safe, 0, -1, 3, 5)).toBe('bounce'); expect(needsRepair(safe, true)).toBe(false); expect(safe.props).toEqual([1, 1, 1, 1]);
  });
  it('breaks a guard above its limit, and the drone well above that', () => {
    const d = intact(); expect(touch(d, 0.7, -0.7, 6, 5)).toBe('guard'); expect(d.guards[1]).toBe(0); expect(d.props[1]).toBeLessThan(1); expect(touch(intact(), 0.7, -0.7, 9, 5)).toBe('crash');
    // The broken corner has no protection left, the others do.
    expect(touch(d, 0.7, -0.7, 3, 5)).toBe('crash'); expect(touch(d, -0.7, 0.7, 3, 5)).toBe('bounce');
  });
  it('wears guards down slowly', () => { const d = intact(); let n = 0; while (touch(d, 0, -1, 4, 5) === 'bounce' && n < 200) n++; expect(n).toBeGreaterThan(8); expect(n).toBeLessThan(60); });
  it('chips bare blades on a soft touch', () => { const d = intact(); expect(touch(d, 0, -1, 0.8, 0)).toBe('nick'); expect(Math.min(...d.props)).toBeLessThan(1); expect(effects(d).shake).toBeGreaterThan(0.05); });
  it('always leaves something to repair after a crash, and never more than it should', () => {
    for (let i = 0; i < 300; i++) { const a = Math.random() * 6.3, g = Math.random() < 0.5, d = wreck(intact(), Math.sin(a), Math.cos(a), Math.random() * 28, g, Math.random() < 0.2, Math.random), l = jobs(d, g); expect(l.length).toBeGreaterThan(0); expect(l.length).toBeLessThan(12); expect(needsRepair(d, g)).toBe(true); for (const v of [...d.props, ...d.motors, ...d.arms, ...d.guards, d.camera, d.battery]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
  });
  it('survives light crashes for a while, and hard ones not for long', () => {
    const many = (hard: number, guarded = false) => { const d = intact(); let n = 0; while (n < 200 && scuff(d, 0, -1, hard, guarded, () => 0.5)) n++; return n; };
    expect(many(0.1)).toBeGreaterThan(many(0.5)); expect(many(0.5)).toBeGreaterThan(many(1)); expect(many(1)).toBeGreaterThanOrEqual(2); expect(many(0.5, true)).toBeGreaterThan(many(0.5));
  });
  it('a new drone flies clean', () => { const e = effects(intact()); expect(e).toMatchObject({ push: 1, shake: 0, turn: 0, drain: 1, lens: 0 }); expect(Math.hypot(...e.lean)).toBe(0); expect(jobs(intact(), true)).toEqual([]); });
  it('leans towards the weak corner', () => { const d = intact(); d.props[1] = WORN; const e = effects(d); expect(e.lean[0]).toBeGreaterThan(0); expect(e.lean[1]).toBeLessThan(0); });
});

describe('workshop', () => {
  it('leaves a stock drone exactly as it is', () => { for (const c of CRAFTS) { const a = specs(c), b = specs(tuned(c, stock())); for (const k of Object.keys(a) as (keyof typeof a)[]) expect(b[k] / a[k], `${c.id} ${k}`).toBeCloseTo(1, 1); } });
  it('changes what the parts promise', () => {
    for (const c of CRAFTS) {
      const s = specs(c), strong = specs(tuned(c, build({ motors: 'strong' }))), large = specs(tuned(c, build({ battery: 'large' }))), small = specs(tuned(c, build({ battery: 'small' }))), quiet = tuned(c, build({ props: 'quiet' })), fast = specs(tuned(c, build({ props: 'fast' })));
      expect(strong.punch, c.id).toBeGreaterThan(s.punch); expect(strong.time).toBeLessThan(s.time); expect(large.time).toBeGreaterThan(s.time); expect(large.punch).toBeLessThan(s.punch); expect(small.weight).toBeLessThan(s.weight); expect(small.time).toBeLessThan(s.time); expect(quiet.loud!).toBeLessThan(c.loud ?? 1); expect(fast.speed).toBeGreaterThan(s.speed);
    }
  });
  it('follows every dial', () => { for (const c of CRAFTS) for (const k of DIALS) for (const v of [0.5, 2]) { const b = stock(); b.dials[k] = v; const a = specs(c), n = specs(tuned(c, b)), r = n[k === 'punch' ? 'punch' : k] / a[k === 'punch' ? 'punch' : k]; if (v > 1) expect(r, `${c.id} ${k}`).toBeGreaterThan(1.5); else expect(r, `${c.id} ${k}`).toBeLessThan(0.75); } });
  it('gives usable numbers for every mix of parts', () => {
    for (const c of CRAFTS) for (const m of Object.keys(MOTORS)) for (const p of Object.keys(PROPS)) for (const a of Object.keys(BATTERIES)) for (const g of [true, false]) for (const v of [0.5, 1, 2]) {
      const t = tuned(c, tidy({ motors: m as never, props: p as never, battery: a as never, guards: g, dials: { speed: v, climb: v, punch: v, turn: v, time: v } })); for (const n of Object.values(specs(t))) { expect(Number.isFinite(n)).toBe(true); expect(n).toBeGreaterThan(0); } expect(topSpeed(t)).toBeLessThan(180); expect(t.guards).toBe(c.guards || g);
    }
  });
  it('adds weight for guards that clip on, but not for built-in ones', () => { const atom = craftOf('atom'), neo = craftOf('neo'), b = build({ guards: true }); expect(tuned(atom, b).grams).toBeGreaterThan(250); expect(guardLimit(tuned(atom, b))).toBe(5); expect(tuned(neo, b).grams).toBe(neo.grams); expect(guardLimit(neo)).toBeGreaterThan(5); expect(guardLimit(atom)).toBe(0); });
  it('counts parts and dials as tuning, but not guards', () => { expect(isTuned(build({ guards: true }))).toBe(false); expect(isTuned(build({ motors: 'light' }))).toBe(true); const b = stock(); b.dials.time = 1.05; expect(isTuned(b)).toBe(true); });
  it('repairs broken saves', () => { expect(tidy(undefined)).toEqual(stock()); expect(tidy({ motors: 'rocket' as never, dials: { speed: 99, climb: NaN } as never })).toEqual({ ...stock(), dials: { ...stock().dials, speed: 2 } }); });
  it('works out FPV top speed from push, propellers and drag', () => { const at = (power: number, drag: number, flow: number) => levelSpeed({ power, drag, flow }); expect(at(4, 1, 60)).toBeGreaterThan(20); expect(at(6, 1, 60)).toBeGreaterThan(at(4, 1, 60)); expect(at(4, 1.5, 60)).toBeLessThan(at(4, 1, 60)); expect(at(4, 1, 80)).toBeGreaterThan(at(4, 1, 60)); expect(at(4, dragFor({ power: 4, flow: 60 }, 30), 60)).toBeCloseTo(30, 1); });
});

describe('sensors', () => {
  const at = (p: [number, number, number], more: Partial<State> = {}): State => ({ time: 0, pos: p, vel: [0, 0, 0], agl: p[1] - L.terrain(p[0], p[2]), airborne: true, water: false, battery: 90, mode: 'N', phase: 'fly', wind: 0, planes: [], drain: 1, limits: { height: 120, distance: 500 }, height: 10, away: Math.hypot(p[0], p[2]), hurt: effects(intact()), damage: intact(), guards: false, need: 5, inCloud: false, free: false, rough: 0, ...more });
  const run = (s: Senses, st: State, n = 120) => { for (let i = 0; i < n; i++) s.update(0.1, st); return s; };
  let valley: ColliderWorld;
  beforeAll(() => { L.loadMap('valley'); valley = new ColliderWorld(L.makeBuildings(), L.makeTrees()); });
  it('has a clear sky and a strong link over open ground', () => { const s = run(new Senses(valley, craftOf('atom'), true), at([0, L.terrain(0, 0) + 30, 0])); expect(s.gnss).toBe('good'); expect(s.sats).toBeGreaterThan(24); expect(s.bars).toBe(4); expect(s.hold).toBeCloseTo(1, 1); expect(s.alerts).toEqual([]); });
  it('stays quiet in games', () => { const s = run(new Senses(valley, craftOf('atom'), false), at([400, L.terrain(400, 0) + 1, 0])); expect(s.sats).toBe(32); expect(s.signal).toBe(1); expect(s.alerts).toEqual([]); });
  it('loses satellites between tall buildings', () => {
    L.loadMap('city'); const world = new ColliderWorld(L.makeBuildings(), L.makeTrees()), craft = craftOf('mini4'); let low = 0, n = 0; for (let i = 0; i < 160; i++) { const x = ((i * 37) % 260) - 130, z = ((i * 53) % 260) - 130, y = L.terrain(x, z) + 1.5; if (world.hit([x, y, z], 0.6, 0)) continue; n++; const s = run(new Senses(world, craft, true), at([x, y, z]), 8); if (s.gnss !== 'good') low++; } expect(n).toBeGreaterThan(60); expect(low).toBeGreaterThan(3); expect(low / n).toBeLessThan(0.6); L.loadMap('valley');
  });
  it('warns about weak signal, then lets the drone fly home', () => {
    const c = craftOf('neo'), s = new Senses(valley, c, true), far = c.range * 1.2, y = L.terrain(far, 0) + 60; run(s, at([far, y, 0]), 60); expect(s.lost).toBe(true); expect(s.alerts[0]).toMatchObject({ id: 'lost', level: 3 }); expect(s.bars).toBe(0); run(s, at([10, L.terrain(10, 0) + 20, 0]), 60); expect(s.lost).toBe(false); expect(s.bars).toBeGreaterThan(2);
  });
  it('sees a wall at its side, but not in Sport and not without cameras', () => {
    const b = L.makeBuildings().find((q) => q.h > 6)!, y = L.terrain(b.x, b.z) + 3, p: [number, number, number] = [b.x + b.w / 2 + 3, y, b.z], eyes = craftOf('mini4'), st = at(p, { agl: 3 }); const s = run(new Senses(valley, eyes, true), st, 5); expect(s.near).not.toBeNull(); expect(s.near!.d).toBeLessThan(4.2); expect(s.near!.away[0]).toBeGreaterThan(0.6);
    expect(run(new Senses(valley, eyes, true), { ...st, mode: 'S' }, 5).near).toBeNull(); expect(run(new Senses(valley, craftOf('atom'), true), st, 5).near).toBeNull();
  });
  it('puts the worst warning first and explains each one', () => {
    const s = run(new Senses(valley, craftOf('atom'), true), at([0, L.terrain(0, 0) + 30, 0], { battery: 5, wind: 30, inCloud: true, damage: { ...intact(), props: [0.6, 1, 1, 1] } }), 5); expect(s.alerts.length).toBeGreaterThan(3); for (let i = 1; i < s.alerts.length; i++) expect(s.alerts[i].level).toBeLessThanOrEqual(s.alerts[i - 1].level); for (const a of s.alerts) { expect(a.tip.length).toBeGreaterThan(20); expect(a.text.length).toBeLessThan(60); }
  });
  it('asks for more battery to fly home against the wind', () => { const c = { speed: 10, minutes: 30 }; expect(homeNeed(c, 300, 0, 60, 6, 1)).toBeGreaterThan(homeNeed(c, 300, 0, 60, 0, 1) * 1.3); expect(homeNeed(c, 0, 0, 0, 0, 1)).toBeLessThan(2); });
});

describe('flight with sensors and damage', () => {
  const fly = (env: Record<string, unknown>, sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, seconds = 6) => { const a = new Atom(craftOf('mini4') as GpsCraft); a.free = true; a.pos.set(0, 40, 0); a.home.set(0, 0, 0); a.phase = 'fly'; const from = a.pos.clone(); for (let i = 0; i < seconds * 120; i++) a.step(sticks, 1 / 120, { ground: 0, wind: new T.Vector3(5, 0, 0), gust: new T.Vector3(), maxHeight: 200, maxDistance: 900, rthHeight: 60, drain: 1, sensitivity: 1, ...env } as never); return { a, moved: a.pos.distanceTo(from) }; };
  it('holds its place with satellites and drifts without', () => { expect(fly({ hold: 1 }).moved).toBeLessThan(1); expect(fly({ hold: 0 }).moved).toBeGreaterThan(8); });
  it('brakes for a wall ahead', () => { const run = (near: unknown) => fly({ near }, { throttle: 0, yaw: 0, pitch: 1, roll: 0 }, 3).a.vel.length(); expect(run({ d: 1.4, away: [0, 0, 1], label: 'wall' })).toBeLessThan(1.2); expect(run(null)).toBeGreaterThan(5); });
  it('climbs worse and drains faster with broken parts', () => { const d = intact(); d.props[0] = 0.4; d.motors[2] = 0.5; const up = { throttle: 1, yaw: 0, pitch: 0, roll: 0 }, good = fly({}, up, 4).a, bad = fly({ hurt: effects(d) }, up, 4).a; expect(bad.pos.y).toBeLessThan(good.pos.y); expect(bad.battery).toBeLessThan(good.battery); });
});

describe('wind', () => {
  it('is calm when it is switched off, and stays within reason', () => {
    L.loadMap('valley'); const w = new T.Vector3(), g = new T.Vector3(), p = new T.Vector3(20, L.terrain(20, 5) + 20, 5); for (let t = 0; t < 60; t += 0.1) { blow(w, g, t, p, 20, 0, 0); expect(w.length() + g.length()).toBeLessThan(0.02); }
    let most = 0, sum = 0, n = 0; for (let t = 0; t < 120; t += 0.1) { blow(w, g, t, p, 20, 6, 0); const v = w.clone().add(g).length(); most = Math.max(most, v); sum += v; n++; expect(Number.isFinite(v)).toBe(true); } expect(sum / n).toBeGreaterThan(3); expect(sum / n).toBeLessThan(9); expect(most).toBeLessThan(16);
  });
  it('changes smoothly', () => { const w = new T.Vector3(), g = new T.Vector3(), p = new T.Vector3(0, 30, 0), last = new T.Vector3(); blow(w, g, 0, p, 25, 9.5, 0); last.copy(w).add(g); for (let t = 1 / 120; t < 20; t += 1 / 120) { blow(w, g, t, p, 25, 9.5, 0); const v = w.clone().add(g); expect(v.distanceTo(last)).toBeLessThan(0.6); last.copy(v); } });
});

describe('air traffic', () => {
  /** Height of the runway, as the game passes it on. */
  const base = () => L.terrain(AIRPORT.x0 + 200, AIRPORT.z);
  it.each(['valley', 'city', 'canyon', 'island', 'peak'] as const)('moves without jumps and clears the ground in the %s', (map) => {
    L.loadMap(map); const was = new Map<string, { x: number; y: number; z: number; fade: number }>(), dt = 0.25; let seen = 0;
    for (let t = 0; t < 760; t += dt) for (const p of traffic(map, t, base())) { seen++; const b = was.get(p.id), id = `${map} ${p.id} t=${t}`; for (const v of [p.x, p.y, p.z, p.heading, p.pitch, p.roll]) expect(Number.isFinite(v), id).toBe(true); if (b && b.fade > 0.02 && p.fade > 0.02) expect(Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z), id).toBeLessThan(Math.max(4, p.speed * dt * 1.7 + 2)); if (Math.hypot(p.x, p.z) < 900 && p.speed > 40) expect(p.y - L.terrain(p.x, p.z), id).toBeGreaterThan(-0.5); was.set(p.id, { x: p.x, y: p.y, z: p.z, fade: p.fade }); }
    expect(seen).toBeGreaterThan(0);
  });
  it('never has two aircraft on the runway at once', () => { L.loadMap('valley'); for (let t = 0; t < 1400; t += 0.5) { const on = traffic('valley', t, base()).filter((p) => p.speed > 6 && p.y - L.terrain(p.x, p.z) < 1.5 && Math.abs(p.x - (AIRPORT.x0 + AIRPORT.x1) / 2) < 400 && planeDistance(p, p.x, p.y, p.z) < 90).filter((p) => Math.abs(p.z - AIRPORT.z) < 12); expect(on.length, `t=${t}: ${on.map((p) => p.id).join(' ')}`).toBeLessThan(2); } });
  it('is solid close up and leaves rough air behind', () => { L.loadMap('valley'); const p = traffic('valley', 100, base()).find((q) => q.speed > 20) ?? traffic('valley', 20, base()).find((q) => q.speed > 20)!; expect(planeDistance(p, p.x, p.y + 0.5, p.z)).toBeLessThan(1.5); expect(planeDistance(p, p.x, p.y + 60, p.z)).toBeGreaterThan(20); const b = [p.x - Math.sin(p.heading) * 60, p.y - 1, p.z + Math.cos(p.heading) * 60] as const; expect(wake([p], ...b)).toBeGreaterThan(wake([p], p.x + Math.sin(p.heading) * 60, p.y, p.z - Math.cos(p.heading) * 60)); expect(fleet('valley').length).toBeGreaterThan(2); expect(STAND).toBeTruthy(); });
});
