// The teacher really flies every trick, ends it level, and a pupil who copies the sticks passes the lesson.
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { LESSONS } from '../src/sim/events';
import { craftOf } from '../src/sim/craft';
import { Fpv, type FpvCraft } from '../src/sim/fpv';
import { loadMap } from '../src/sim/layout';
import type { Flying, World } from '../src/sim/mission';
import { FirstSteps, Hold, Orbit, TrickLesson, demo, makeLesson } from '../src/sim/school';
import { TrickTracker } from '../src/sim/tricks';

const none = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, calm = new Vector3(), world = {} as World;
const flying = (f: Fpv, sticks = none): Flying => ({ pos: f.pos, vel: f.vel, q: f.q, yaw: f.heading, flying: true, agl: f.pos.y, sticks, look: new Vector3(0, 0, -1).applyQuaternion(f.q) });
describe.each(LESSONS.filter((e) => e.spec.type === 'trick').map((e) => [e.name, e] as const))('%s', (_, e) => {
  const spec = e.spec as Extract<typeof e.spec, { type: 'trick' }>;
  it('is shown the way it should be', () => { const d = demo(spec); if (spec.names[0] === 'combo') expect(Math.max(...d.tricks.map((t) => t.combo))).toBeGreaterThanOrEqual(3); else expect(d.tricks.map((t) => t.name)).toContain(spec.names[0]); expect(d.end.tilt * 57.3, 'level at the end').toBeLessThan(12); let low = 0; for (let i = 0; i < d.n; i++) low = Math.min(low, d.pos[i * 3 + 1]); expect(spec.high + low, 'stays above the ground').toBeGreaterThan(6); expect(d.n / 60).toBeLessThan(10); });
  it('can be passed by doing the same', () => {
    loadMap('valley'); const l = makeLesson(e.spec, world) as TrickLesson, f = new Fpv(craftOf('fpv') as FpvCraft), t = new TrickTracker(), said: string[] = []; f.acro = true; const again = () => { f.reset(l.start.x, l.start.y, l.start.z); f.flying = true; f.hover(); }; again();
    for (let n = 0; n < 120 * 40 && !l.outcome; n++) { for (const c of l.step(calm, flying(f), 1 / 120)) if (c.say || c.big) said.push(c.say ?? c.big!); if (l.phase === 'show') continue;
      // The pupil repeats the sticks of the teacher, then rests for a moment in Assisted, which is what a steady hand does.
      again(); f.acro = true; for (const q of l.show.hands) for (let k = 0; k < 2; k++) { if (l.outcome) break; f.acro = q.say !== 'Level out'; f.step(q.sticks, 1 / 120, calm, 0); for (const w of t.update(f.rates, f.upright, f.pos.y, false, 1 / 120)) l.trick(w); l.step(calm, flying(f), 1 / 120); } for (let k = 0; k < 520; k++) { f.acro = false; f.step(none, 1 / 120, calm, 0); t.update(f.rates, f.upright, f.pos.y, false, 1 / 120); l.step(calm, flying(f), 1 / 120); } }
    expect(l.outcome?.stars, said.slice(0, 6).join(' / ')).toBe(3);
  });
});
describe('Lessons without tricks', () => {
  it('First steps can be done with the shown movements', () => {
    loadMap('valley'); const l = new FirstSteps(), f = new Fpv(craftOf('fpv') as FpvCraft); f.reset(l.start.x, l.start.y, l.start.z); f.flying = true; f.hover(); let far = 0;
    for (let n = 0; n < 120 * 150 && !l.outcome; n++) { const h = l.hands, to = l.target; let s = h ? { ...h.sticks } : none; if (to) { const a = Math.atan2(to.x - f.pos.x, -(to.z - f.pos.z)) - f.heading, d = Math.atan2(Math.sin(a), Math.cos(a)); s = { ...none, yaw: Math.max(-1, Math.min(1, d * 1.5)), pitch: 0 }; const ahead = new Vector3(0, 0, -1).applyQuaternion(f.q).setY(0).normalize(), v = f.vel.dot(ahead), side = f.vel.dot(new Vector3(-ahead.z, 0, ahead.x)), want = Math.abs(d) < 0.5 ? Math.min(5, Math.hypot(to.x - f.pos.x, to.z - f.pos.z) * 0.6) : 0; s.pitch = Math.max(-0.5, Math.min(0.5, (want - v) * 0.25)); s.roll = Math.max(-0.4, Math.min(0.4, -side * 0.25)); } if (l.i === 4 && h) { const v = f.vel.dot(new Vector3(0, 0, -1).applyQuaternion(f.q)); s = { ...none, pitch: Math.max(-0.5, Math.min(0.5, -v * 0.3)) }; } f.step(s, 1 / 120, calm, 0); l.step(calm, flying(f), 1 / 120); far = Math.max(far, l.i); }
    expect(l.outcome?.stars, `stuck at step ${far + 1}`).toBe(3);
  });
  it('the pole can be circled, and only while you look at it', () => {
    loadMap('valley'); const go = (look: boolean) => { const l = new Orbit({ type: 'orbit', rounds: 2, goals: [32, 50, 80] }), p = new Vector3(); for (let s = 0; s < 185 && !l.outcome; s += 1 / 60) { const a = Math.PI / 2 + s * 0.45; p.set(l.pole.x + Math.cos(a) * 8, l.start.y, l.pole.z + Math.sin(a) * 8); l.step(p, { pos: p, vel: calm, q: new Quaternion(), yaw: look ? Math.atan2(l.pole.x - p.x, -(l.pole.z - p.z)) : 0, flying: true, agl: 4, sticks: none, look: calm }, 1 / 60); } return l.outcome!; }; expect(go(true).stars).toBe(3); expect(go(false).stars).toBeLessThan(3);
  });
  it('the box counts only the time inside', () => { loadMap('valley'); const go = (d: number) => { const l = new Hold({ type: 'hold', seconds: 15, goals: [24, 40, 80] }), p = new Vector3(l.start.x + d, l.start.y, l.start.z); for (let s = 0; s < 160 && !l.outcome; s += 1 / 60) l.step(p, { pos: p } as Flying, 1 / 60); return l.outcome!; }; expect(go(1).stars).toBe(3); expect(go(9).stars).toBe(0); });
  it('all have their own name', () => expect(new Set(LESSONS.map((e) => e.id)).size).toBe(LESSONS.length));
});
