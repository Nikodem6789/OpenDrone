// A simple autopilot flies every race with every drone, to prove each one can be finished and the medals are fair.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Atom, type GpsCraft } from '../src/sim/atom';
import { Fpv, type FpvCraft } from '../src/sim/fpv';
import { COURSE, MAP, facing, loadMap, terrain } from '../src/sim/layout';
import { MAPS } from '../src/sim/maps';
import { CRAFTS, topSpeed, type Craft } from '../src/sim/craft';
import { Run, targets } from '../src/sim/run';

function race(c: Craft, cruise: number): number | null {
  const fpv = c.kind === 'fpv', d = fpv ? new Fpv(c as FpvCraft) : new Atom(c as GpsCraft), calm = new Vector3(), r = new Run('race', COURSE), top = topSpeed(c);
  if (d instanceof Fpv) { d.reset(0, 0, 0); d.launch(); } else { d.free = true; d.phase = 'fly'; d.pos.y = 2; d.mode = 'S'; }
  const w = MAP.ring ? 0.35 : 1, clamp = (v: number) => Math.max(-1, Math.min(1, v)), ring = (i: number) => new Vector3(COURSE[i].x, COURSE[i].y + terrain(COURSE[i].x, COURSE[i].z), COURSE[i].z);
  for (let t = 0; t < 460; t += 1 / 120) {
    const g = COURSE[r.next], to = ring(r.next), was = d.pos.clone(), n = new Vector3(Math.sin(g.a), 0, -Math.cos(g.a)), ahead = facing(g, d.pos.x, d.pos.z).ahead, gap = to.clone().sub(d.pos), far = gap.length();
    n.multiplyScalar(Math.sign(gap.dot(n)) || 1);
    // Line up with the ring first, then go through it. Slow down when the next one is off to the side.
    const line = to.clone().addScaledVector(n, Math.abs(ahead) < 5 * w ? 4 * w : -Math.min(far * 0.3, 8 * w)).sub(d.pos), after = r.next + 1 < COURSE.length ? ring(r.next + 1).sub(to).normalize().dot(gap.clone().normalize()) : 1;
    const speed = Math.min(top * cruise, Math.max(4.5 * w, top * cruise * (0.35 + 0.65 * Math.max(0, after))) + far * 0.5), v = line.normalize().multiplyScalar(speed).sub(d.vel), k = fpv ? 0.3 : 0.5;
    const climb = line.y * 1.6 + v.y * 0.6, s = { throttle: clamp(climb / 5), yaw: 0, pitch: clamp(-v.z * k + (-line.z / top) * 0.4), roll: clamp(v.x * k + (line.x / top) * 0.4) };
    if (d instanceof Fpv) d.step(s, 1 / 120, calm, 0); else d.step(s, 1 / 120, { ground: terrain(d.pos.x, d.pos.z), wind: calm, gust: calm, maxHeight: 500, maxDistance: 900, rthHeight: 30, drain: 0, sensitivity: 1 });
    if (r.step(was, d.pos, true, 1 / 120) === 'done') return r.time;
  }
  return null;
}

describe.each(MAPS.map((m) => m.id))('Race on %s', (id) => {
  it('can be finished by every drone, with a medal', () => {
    loadMap(id);
    for (const c of CRAFTS) {
      const best = Math.min(...(MAP.ring ? [0.1, 0.16, 0.24, 0.34, 0.5] : [0.3, 0.45, 0.6, 0.8, 1]).map((k) => race(c, k) ?? Infinity)), t = targets('race', COURSE, c.pace * (MAP.pace ?? 1));
      expect(best, c.id).toBeLessThan(t[0]);
    }
  });
});
