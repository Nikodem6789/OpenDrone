// The clouds as real objects: every cloud is a heap of round puffs at a height you can fly to.
// The picture, the shadows on the ground and the flight all use this same list.
import { rng, noise } from './noise';
import type { Look } from './maps';

export interface Puff { x: number; y: number; z: number; r: number; /** 1 in full sun, 0 deep in the shade of its own cloud. */ lit: number; /** 1 at the top, 0 at the flat bottom. */ high: number; /** Points away from the rest of the cloud: 0 long in the middle of it, up to 1 at its edge. */ out: V3; kind: number }
export interface Cloud { x: number; z: number; /** Reach sideways. */ r: number; base: number; top: number; puffs: Puff[] }

/** The pattern repeats after this many metres, far enough away to be hidden by haze. */
export const CLOUD_TILE = 5200;
type V3 = [number, number, number];

function heap(r: () => number, x: number, z: number, base: number, size: number, tall: number, sun: V3): Cloud {
  const puffs: Puff[] = [], put = (dx: number, y: number, dz: number, q: number) => puffs.push({ x: dx, y: base + y, z: dz, r: q, lit: 1, high: 0, out: [0, 0, 0], kind: Math.floor(r() * 16) });
  const stretch = 0.75 + r() * 0.6, turn = r() * 6.283, spread = (a: number, d: number): [number, number] => { const u = Math.cos(a) * d * stretch, v = (Math.sin(a) * d) / stretch; return [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)]; };
  const body = 5 + Math.floor(r() * 4), towers = 2 + Math.floor(r() * 3);
  for (let i = 0; i < body; i++) { const q = size * (0.3 + r() * 0.14), [u, v] = spread(r() * 6.283, Math.sqrt(r()) * size * 0.55); put(u, q * 0.55, v, q); }
  for (let t = 0; t < towers; t++) {
    const [u, v] = spread(r() * 6.283, Math.sqrt(r()) * size * 0.42); let q = size * (0.3 + r() * 0.12), y = q * 0.7; const steps = 2 + Math.floor(r() * 3 * tall + tall);
    for (let i = 0; i < steps; i++) { put(u + (r() - 0.5) * q * 0.9, y, v + (r() - 0.5) * q * 0.9, q); y += q * (0.55 + r() * 0.35) * tall; q *= 0.72 + r() * 0.14; }
  }
  const rim = 7 + Math.floor(r() * 6); for (let i = 0; i < rim; i++) { const q = size * (0.13 + r() * 0.13), [u, v] = spread((i / rim) * 6.283 + r(), size * (0.62 + r() * 0.34)); put(u, q * (0.4 + r() * 0.5), v, q); }
  const top = Math.max(...puffs.map((p) => p.y + p.r * 0.8)), reach = Math.max(...puffs.map((p) => Math.hypot(p.x, p.z) + p.r));
  for (const p of puffs) { // how much of the cloud is between this puff and the sun, and which way is out
    let deep = 0, all = 0; const o = p.out; for (const q of puffs) { if (q === p) continue; const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz), w = d > 0.01 ? Math.max(0, 1 - d / (p.r + q.r)) * (q.r / p.r) : 0; all += w; if (w) { o[0] -= (dx / d) * w; o[1] -= (dy / d) * w; o[2] -= (dz / d) * w; }
      const t = dx * sun[0] + dy * sun[1] + dz * sun[2]; if (t < 0) continue; const off = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)); if (off < q.r) deep += Math.sqrt(q.r * q.r - off * off) * Math.min(1, t / q.r); }
    if (all) for (let i = 0; i < 3; i++) o[i] /= all; else o[1] = 1; p.lit = Math.exp((-deep / size) * 1.15); p.high = Math.max(0, Math.min(1, (p.y - base) / Math.max(1, top - base)));
  }
  return { x, z, r: reach, base, top, puffs };
}

/** Fills the sky of a map. The same map always gets the same clouds. */
export function makeClouds(look: Look, seed = 7): Cloud[] {
  const r = rng(seed), out: Cloud[] = [], l = Math.hypot(...look.sunDir), sun = look.sunDir.map((v) => v / l) as V3, c = look.clouds, H = CLOUD_TILE / 2;
  const layer = (count: number, base: number, size: number, tall: number, hole: number) => {
    for (let i = 0, tries = 0; i < count && tries < count * 30; tries++) {
      const x = (r() - 0.5) * CLOUD_TILE, z = (r() - 0.5) * CLOUD_TILE, s = size * (0.5 + r() * r() * 1.3), group = noise((x + H) / 620, (z + H) / 620);
      if (group < 0.42 || Math.hypot(x, z) < hole || out.some((q) => q.base === base && Math.hypot(q.x - x, q.z - z) < (q.r + s) * 0.62)) continue;
      out.push(heap(r, x, z, base + (r() - 0.5) * size * 0.16, s, tall * (0.7 + r() * 0.6), sun)); out[out.length - 1].base = base; i++;
    }
  };
  layer(c.count, c.base, c.size, c.tall, 0); if (c.low) layer(c.low.count, c.low.base, c.low.size, 0.45, c.low.hole);
  return out;
}

/** Shortest way around the repeating pattern. */
export const around = (d: number) => d - Math.round(d / CLOUD_TILE) * CLOUD_TILE;

/** How thick the cloud is at a point: 0 is clear air, 1 is a white-out. drift is how far the wind has moved the clouds. */
export function cloudAt(list: Cloud[], drift: { x: number; z: number }, x: number, y: number, z: number): number {
  let thick = 0;
  for (const c of list) {
    if (y < c.base - 12 || y > c.top + 10) continue; const dx = around(x - c.x - drift.x), dz = around(z - c.z - drift.z); if (Math.hypot(dx, dz) > c.r + 10) continue;
    for (const p of c.puffs) { const d = Math.hypot(dx - p.x, y - p.y, dz - p.z) / p.r; if (d < 0.95) thick += (0.95 - d) * 1.6; }
    if (y < c.base + 8) thick *= Math.max(0, (y - c.base + 12) / 20);
  }
  return Math.min(1, thick);
}
