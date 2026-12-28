// Two autopilots that fly a race with the real physics. For tests.
import { Vector3 } from 'three';
import type { ColliderWorld } from '../src/sim/colliders';
import { airDrag } from '../src/sim/craft';
import { Fpv, type FpvCraft } from '../src/sim/fpv';
import type { Flying } from '../src/sim/mission';
import { Race, handOf } from '../src/sim/race';
import { Line, floorAt, middle, through, type Track } from '../src/sim/track';

const calm = new Vector3(), none = { pilots: [], marks: [], band: 0, seed: 1 };
/** Flies a race with the sticks, in Assisted: towards the next gate and straight through it. */
export function autopilot(race: Race, craft: FpvCraft, cruise: number, limit = 400): number | null {
  const d = new Fpv(craft), clamp = (v: number) => Math.max(-1, Math.min(1, v)); d.reset(race.start.x, floorAt(race.start.x, race.start.z), race.start.z); d.launch(); race.wait = 0;
  for (let t = 0; t < limit; t += 1 / 120) {
    const g = race.course[race.next], m = middle(g), to = new Vector3(m.x, m.y, m.z), f = through(g), n = new Vector3(f.x, f.y, f.z), was = d.pos.clone(), gap = to.clone().sub(d.pos), far = gap.length(), ahead = -gap.dot(n);
    // Line up first, then go through. Over a gate that lies flat it waits until it is right above.
    const flat = Math.hypot(gap.x, gap.z), line = g.kind === 'dive' ? (flat > 1.2 ? new Vector3(gap.x, gap.y + 4, gap.z) : new Vector3(gap.x, gap.y - 4, gap.z)) : to.clone().addScaledVector(n, ahead > -5 && ahead < 1 ? 4 : -Math.min(far * 0.3, 8)).sub(d.pos);
    const next = race.course[race.next + 1], turn = next ? new Vector3().subVectors(new Vector3().copy(middle(next) as Vector3), to).normalize().dot(gap.clone().normalize()) : 1, v = line.normalize().multiplyScalar(Math.min(cruise, Math.max(3.5, cruise * (0.35 + 0.65 * Math.max(0, turn))) + far * 0.4)).sub(d.vel);
    d.step({ throttle: clamp((line.y * 1.6 + v.y * 0.6) / 5), yaw: 0, pitch: clamp(-v.z * 0.3 + (-line.z / 26) * 0.4), roll: clamp(v.x * 0.3 + (line.x / 26) * 0.4) }, 1 / 120, calm, 0);
    race.step(was, { pos: d.pos, vel: d.vel } as Flying, 1 / 120); if (race.outcome) return race.time;
  }
  return null;
}
/** Flies along the fast line at a share of its speed, with the real physics. Returns the time, or what it bumped into. */
export function follow(t: Track, craft: FpvCraft, rate: number, w: ColliderWorld | null): number | string {
  const race = new Race(t, craft, none), l = new Line(t, handOf(craft)), d = new Fpv(craft), c = (v: number) => Math.max(-1, Math.min(1, v)), tiny = craft.size < 0.5; race.wait = 0; d.reset(race.start.x, floorAt(race.start.x, race.start.z), race.start.z); d.launch(); let tau = 0, run = 0;
  for (let s = 0; s < 240; s += 1 / 120) {
    const h = 0.05, lead = 0.12, at = (q: number) => l.at(Math.max(0, tau + q)), p = at(0), a = at(lead * run - h), m = at(lead * run), b = at(lead * run + h), was = d.pos.clone(), off = Math.hypot(p.x - d.pos.x, p.y - d.pos.y, p.z - d.pos.z); run += (rate * Math.max(0, Math.min(1, 1.6 - off / (tiny ? 0.12 : 1))) - run) * 0.08; tau += run / 120;
    const go = (k: 'x' | 'y' | 'z') => ((b[k] - a[k]) / (2 * h)) * run, ff = (k: 'x' | 'z') => ((a[k] - 2 * m[k] + b[k]) / (h * h)) * run * run, sp = d.vel.length(), drag = sp > 0.1 ? airDrag(craft.drag, sp) / sp : 0;
    const ax = (p.x - d.pos.x) * 16 + (go('x') - d.vel.x) * 7 + ff('x') + d.vel.x * drag, az = (p.z - d.pos.z) * 16 + (go('z') - d.vel.z) * 7 + ff('z') + d.vel.z * drag; d.step({ throttle: c((go('y') + (p.y - d.pos.y) * 5) / craft.climb), yaw: 0, pitch: c(-Math.atan(az / 9.81) / craft.lean), roll: c(Math.atan(ax / 9.81) / craft.lean) }, 1 / 120, calm, 0);
    const hit = s > 0.5 && w?.hit([d.pos.x, d.pos.y, d.pos.z], 0.12 * craft.size, 0); if (hit) return `${hit} at ${d.pos.toArray().map((v) => v.toFixed(1)).join(', ')} after gate ${race.next}`; race.step(was, { pos: d.pos, vel: d.vel } as Flying, 1 / 120); if (race.outcome) return race.time;
  }
  return `never got through gate ${race.next + 1}`;
}
