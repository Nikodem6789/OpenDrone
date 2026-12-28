// The game modes: what starts a run, what ends it, and what it is worth. No graphics.
import { facing, terrain } from './layout';
import type { Gap, Gate } from './maps';

export type Mode = 'free' | 'race' | 'tricks' | 'stars';
export const MODE_INFO: Record<Mode, { name: string; text: string }> = {
  free: { name: 'Free', text: 'Fly wherever you like' }, race: { name: 'Race', text: 'Every ring, in order, as fast as you can' },
  tricks: { name: 'Tricks', text: '90 seconds to score as much as you can' }, stars: { name: 'Stars', text: 'Grab stars. Each one adds time' },
};
export const TRICK_TIME = 90, STAR_TIME = 45, STAR_BONUS = 4;
/** Later stars add less time, so a run always ends. */
export const starBonus = (n: number) => Math.max(1, STAR_BONUS - n * 0.08);
export type Medal = 0 | 1 | 2 | 3; // none, bronze, silver, gold
export const MEDALS = ['No medal', 'Bronze', 'Silver', 'Gold'];
export interface Star { x: number; y: number; z: number }

type V3 = { x: number; y: number; z: number };
/** True when moving from a to b passes through a ring. */
export function through(g: Gate, a: V3, b: V3) {
  const p = facing(g, a.x, a.z).ahead, q = facing(g, b.x, b.z).ahead; if (p * q > 0 || p === q) return false;
  const t = p / (p - q), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
  return Math.hypot(facing(g, x, z).side, y - terrain(g.x, g.z) - g.y) < g.r;
}
/** The same check for the openings under arches and between bridges. */
export function throughGap(g: Gap, a: V3, b: V3) {
  if (g.down) { const y = terrain(g.x, g.z) + g.y0; if (a.y < y || b.y >= y) return false; const t = (a.y - y) / (a.y - b.y); return Math.hypot(a.x + (b.x - a.x) * t - g.x, a.z + (b.z - a.z) * t - g.z) < g.rx; }
  const p = facing(g, a.x, a.z).ahead, q = facing(g, b.x, b.z).ahead; if (p * q > 0 || p === q) return false;
  const t = p / (p - q), side = facing(g, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t).side / g.rx, up = a.y + (b.y - a.y) * t - terrain(g.x, g.z) - g.y0, y = up / g.ry;
  return g.arch ? up > 0 && Math.hypot(side, y) < 1 : Math.abs(side) < 1 && Math.abs(y) < 1;
}
export const courseLength = (c: Gate[]) => c.slice(1).reduce((s, g, i) => s + Math.hypot(g.x - c[i].x, g.y + terrain(g.x, g.z) - c[i].y - terrain(c[i].x, c[i].z), g.z - c[i].z), 0);
/** Values needed for bronze, silver and gold. Races count seconds, so lower is better there. */
export const targets = (mode: Mode, course: Gate[], pace: number): [number, number, number] =>
  mode === 'race' ? [2, 1.45, 1].map((k) => (courseLength(course) / pace) * k) as [number, number, number] : mode === 'tricks' ? [1500, 5000, 12000] : [8, 18, 32];
export function medal(mode: Mode, value: number, t: [number, number, number]): Medal {
  return t.filter((v) => (mode === 'race' ? value <= v : value >= v)).length as Medal;
}

export class Run {
  time = 0; started = false; done = false;
  next = 0; splits: number[] = []; stars: Star[] = []; count = 0; left: number;
  /** grab: how close you have to get to a star. */
  constructor(readonly mode: Mode, readonly course: Gate[], private place: () => Star = () => ({ x: 0, y: 0, z: 0 }), private grab = 1.9) {
    this.left = mode === 'tricks' ? TRICK_TIME : STAR_TIME;
    if (mode === 'stars') for (let i = 0; i < 14; i++) this.stars.push(place());
  }
  /** Moves the clock on. Returns what just happened. */
  step(a: V3, b: V3, flying: boolean, dt: number): 'ring' | 'star' | 'done' | null {
    if (this.done || this.mode === 'free') return null;
    if (this.mode === 'race') {
      if (this.started) this.time += dt;
      if (!through(this.course[this.next], a, b)) return null;
      this.started = true; this.splits.push(this.time); this.next++;
      if (this.next < this.course.length) return 'ring';
      this.done = true; return 'done';
    }
    if (flying) this.started = true;
    if (!this.started) return null;
    this.time += dt; this.left -= dt;
    if (this.left <= 0) { this.left = 0; this.done = true; return 'done'; }
    if (this.mode === 'stars') for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i]; if (Math.hypot(b.x - s.x, b.y - s.y, b.z - s.z) > this.grab) continue;
      this.stars[i] = this.place(); this.count++; this.left = Math.min(STAR_TIME + 15, this.left + starBonus(this.count - 1)); return 'star';
    }
    return null;
  }
}

// Levels. Each one needs a little more than the last.
export const levelAt = (xp: number) => Math.floor(Math.sqrt(xp / 120)) + 1;
export const xpFor = (level: number) => (level - 1) ** 2 * 120;
