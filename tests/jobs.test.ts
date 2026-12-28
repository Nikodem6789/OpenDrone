// Every job: nothing in the way, and a pilot who flies straight there at a fair speed gets the stars.
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { ColliderWorld } from '../src/sim/colliders';
import { CUPS, JOBS, type JobEvent } from '../src/sim/events';
import { Balloons, Catch, Chase, Fires, Inspect, Parcels, ROPE, Search, makeJob, type Job } from '../src/sim/jobs';
import * as L from '../src/sim/layout';
import type { Flying, World } from '../src/sim/mission';
import { floorAt, type V } from '../src/sim/track';

const vec = (v: V) => new Vector3(v.x, v.y, v.z);
function set(e: JobEvent, seed = 5) {
  L.loadMap(e.map); const c = new ColliderWorld(L.makeBuildings(), L.makeTrees()), world: World = { hit: (p, r) => c.hit([p.x, p.y, p.z], r, 0), floor: (x, y, z) => c.support(x, y, z), blocked: (a, b) => c.blocked([a.x, a.y, a.z], [b.x, b.y, b.z]), wind: new Vector3(), room: (p) => { const n = c.nearest([p.x, p.y, p.z]); return Math.min(20, n ? n.d : 20, Math.max(0, p.y - L.terrain(p.x, p.z))); } }; return { job: makeJob(e.spec, world, e.map, seed), world };
}
/** Moves in straight lines and looks where it is told. */
class Pilot {
  f: Flying; constructor(readonly job: Job, readonly speed: number) { const s = job.start; this.f = { pos: new Vector3(s.x, s.hover ? s.y : floorAt(s.x, s.z), s.z), vel: new Vector3(), q: new Quaternion(), yaw: s.a, flying: true, agl: 9, sticks: { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, look: new Vector3(0, 0, -1) }; }
  step(to: V, look: V | null, speed = this.speed, dt = 1 / 60) { const f = this.f, was = f.pos.clone(), way = vec(to).sub(f.pos), l = way.length(); f.pos.addScaledVector(way.normalize(), Math.min(l, speed * dt)); f.vel.copy(f.pos).sub(was).divideScalar(dt); f.agl = f.pos.y - floorAt(f.pos.x, f.pos.z); if (look) f.look.copy(vec(look)).sub(f.pos).normalize(); this.job.step(was, f, dt); return l; }
  /** Until it is there. */
  go(to: V, look: V | null = null, speed = this.speed, near = 0.05) { for (let i = 0; i < 60 * 200 && !this.job.outcome; i++) if (this.step(to, look, speed) <= near) return; }
  wait(s: number, look: V | null = null) { for (let i = 0; i < s * 60 && !this.job.outcome; i++) this.step(this.f.pos.clone(), look); }
}
/** Flies the whole job and returns the stars. */
export function work(e: JobEvent, speed: number, slack = 0) {
  const { job } = set(e), p = new Pilot(job, speed), high = (v: V, y: number) => ({ ...v, y: Math.max(v.y, floorAt(v.x, v.z)) + y }); p.wait(3.5);
  const over = (v: V, y: number) => { p.go({ ...p.f.pos, y: Math.max(p.f.pos.y, high(v, y).y) }); p.go(high(v, y)); };
  if (job instanceof Chase) while (!job.outcome) { const s = job.on(job.tau), b = job.on(Math.max(0, job.tau - 0.6)); p.step({ x: s.x + (b.x - s.x) * (1 + slack), y: s.y + 4 + slack, z: s.z + (b.z - s.z) * (1 + slack) }, { ...s, y: s.y + 1 }, 40); }
  if (job instanceof Catch) while (!job.outcome) { const t = job.target; if (!t) { p.wait(0.2); continue; } const gap = vec(t).sub(p.f.pos); p.step(gap.length() > 7 ? t : p.f.pos.clone(), t, speed); }
  if (job instanceof Parcels) for (const [i, d] of job.items.entries()) { const to = (e.spec as unknown as { drops: V[] }).drops[i]; over(d, 14); p.go({ x: d.x, y: d.y + ROPE + 0.05, z: d.z }, null, 3); p.wait(0.4 + slack); expect(job.on, `${e.id}: parcel ${i} on the hook`).toBe(i); p.go({ ...p.f.pos, y: d.y + 16 }, null, 3); over({ x: to.x, y: -99, z: to.z }, 16); p.wait(2.5 + slack); const low = Math.max(job.target!.y, -1); p.go({ x: to.x, y: low + ROPE - 0.1, z: to.z }, null, 1.6); p.wait(1.4 + slack); expect(job.items[i].done, `${e.id}: parcel ${i} delivered`).toBe(true); }
  if (job instanceof Search) for (const q of job.people) { over(q, 24); p.wait(4 + slack, q); expect(job.act(p.f)[0].sound, e.id).not.toBe('miss'); }
  if (job instanceof Inspect) for (const s of job.spots) { const at = { x: s.p.x + Math.sin(s.a) * 8, y: s.p.y + 1, z: s.p.z - Math.cos(s.a) * 8 }; p.go({ ...p.f.pos, y: Math.max(p.f.pos.y, at.y) }); p.go({ ...at, y: Math.max(p.f.pos.y, at.y) }); p.go(at); p.wait(1.5 + slack, s.p); const got = job.act(p.f); expect(got[0].sound, `${e.id}: ${s.name}: ${got[0].say}`).not.toBe('miss'); }
  if (job instanceof Fires) for (let i = 0; i < 60 && !job.outcome; i++) { const n = job.fires.filter((q) => q.power > 0).sort((a, b) => vec(a.p).distanceTo(p.f.pos) - vec(b.p).distanceTo(p.f.pos))[0]; if (job.tank < 0.32) { p.go({ x: -250, y: 14, z: 90 }); p.go({ x: -250, y: 2, z: 90 }); p.wait(1.8 + slack); p.go({ x: -250, y: 14, z: 90 }); } else if (n) { over(n.p, 24); p.wait(0.4 + slack); job.act(p.f); p.wait(2.4); } }
  if (job instanceof Balloons) while (!job.outcome && job.target) p.step(job.target, null);
  return job.outcome!;
}

describe.each(JOBS.map((j) => [j.name, j] as const))('%s', (_, e) => {
  it('has nothing solid in the way', () => {
    const { job, world } = set(e);
    if (job instanceof Chase) for (let t = 0; t < job.way.time; t += 0.1) { const p = job.on(t); expect(world.hit({ ...p, y: p.y + 1.3 }, 1.2), `at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeNull(); expect(L.isWater(p.x, p.z), `water at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(job.subject === 'boat'); }
    if (job instanceof Catch) for (const w of job.ways) for (let t = 0; t < w.time / 3; t += 0.05) { const p = w.at(t); expect(t < 2.1 ? 9 : world.room(p), `at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(1.3); }
    if (job instanceof Parcels) { const d = (e.spec as unknown as { depot: V; drops: (V & { r: number })[] }); for (const q of [{ ...d.depot, r: 3 }, ...d.drops]) for (const y of [ROPE + 1, 12, 20]) { const low = world.floor(q.x, 400, q.z); expect(world.room({ x: q.x, y: low + y, z: q.z }), `above ${q.x}, ${q.z}`).toBeGreaterThan(1.2); } }
    if (job instanceof Search) { expect(new Set([...job.people, ...job.animals].map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)).size).toBe(job.people.length + job.animals.length); }
    if (job instanceof Fires) expect(job.fires.length).toBeGreaterThan(5); if (job instanceof Balloons) { expect(job.list.length).toBe((e.spec as { count: number }).count); for (const b of [...((e.spec as { spots?: number[][] }).spots ?? [])]) expect(world.room({ x: b[0], y: b[1], z: b[2] }), `balloon at ${b}`).toBeGreaterThan(0.45); }
    const s = job.start; expect(world.room({ x: s.x, y: s.hover ? s.y : floorAt(s.x, s.z) + 2, z: s.z }), 'start').toBeGreaterThan(1.5); const b = job.back(); expect(b.hover).toBe(true); expect(b.y - floorAt(b.x, b.z)).toBeGreaterThan(1.5);
  });
  it('gives three stars to a good pilot and at least one to a careful one', () => {
    const chase = e.spec.type === 'chase', good = work(e, e.spec.type === 'catch' ? 22 : e.spec.type === 'balloons' ? (e.map === 'house' ? 4 : 11) : 15), slow = work(e, e.spec.type === 'catch' ? 15 : e.spec.type === 'balloons' ? (e.map === 'house' ? 1.2 : 4.5) : 8, chase ? 1.6 : 3);
    expect(good.stars, `good: ${good.title}, ${good.show(good.value)}, goals ${e.spec.goals}`).toBe(3); expect(slow.stars, `careful: ${slow.title}, ${slow.show(slow.value)}, goals ${e.spec.goals}`).toBeGreaterThan(0);
  });
});
describe('Career', () => {
  it('can always go on: there are enough stars for whatever comes next', () => {
    const things = [...CUPS.map((c) => ({ need: c.need, gives: c.events.length * 3 })), ...JOBS.map((j) => ({ need: j.need, gives: 3 }))].sort((a, b) => a.need - b.need); let have = 0; for (const t of things) { expect(have * 0.6, `need ${t.need}`).toBeGreaterThanOrEqual(t.need ? t.need * 0.6 : 0); if (t.need) expect(have / t.need, `need ${t.need}, ${have} to win before`).toBeGreaterThan(1.4); have += t.gives; } expect(new Set(JOBS.map((j) => j.id)).size).toBe(JOBS.length);
  });
});
