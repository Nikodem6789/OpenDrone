import { axes, isTurned } from './parts';
import { MAP, FRAMES, TUNNELS, WATER_Y, archPoints, containers, frameBlocks, GATES, POLES, CRANES, MASTS, PYLONS, TURBINES, terrain, zone, type Building, type Tree } from './layout';

type V3 = [number, number, number];
export type Collider = { label: string; property?: boolean } & (
  | { t: 'box'; x: number; z: number; hw: number; hd: number; y0: number; y1: number }
  | { t: 'sphere'; x: number; y: number; z: number; r: number }
  /** r2: radius at b, if it is not the same. */
  | { t: 'rod'; a: V3; b: V3; r: number; r2?: number }
  /** Hollow, open at both ends. */
  | { t: 'pipe'; a: V3; b: V3; r: number; r2?: number; wall: number }
  /** A box that is turned. x, y and z are its middle, m its three directions. */
  | { t: 'slab'; x: number; y: number; z: number; hw: number; hh: number; hd: number; m: number[] });

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export function rodDistance(p: V3, a: V3, b: V3) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = l ? clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]);
}
export function distance(c: Collider, p: V3): number {
  if (c.t === 'sphere') return Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) - c.r;
  if (c.t === 'rod' && c.r2 === undefined) return rodDistance(p, c.a, c.b) - c.r;
  if (c.t === 'rod' || c.t === 'pipe') {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], dz = c.b[2] - c.a[2], l = Math.hypot(dx, dy, dz) || 1, x = p[0] - c.a[0], y = p[1] - c.a[1], z = p[2] - c.a[2], s = (x * dx + y * dy + z * dz) / l, t = clamp(s / l, 0, 1), r = c.r + ((c.r2 ?? c.r) - c.r) * t;
    const side = Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)), past = Math.max(0, -s, s - l); return Math.hypot(Math.max(0, c.t === 'pipe' ? Math.abs(side - r + c.wall / 2) - c.wall / 2 : side - r), past);
  }
  if (c.t === 'slab') { const x = p[0] - c.x, y = p[1] - c.y, z = p[2] - c.z, m = c.m; return Math.hypot(Math.max(0, Math.abs(x * m[0] + y * m[1] + z * m[2]) - c.hw), Math.max(0, Math.abs(x * m[3] + y * m[4] + z * m[5]) - c.hh), Math.max(0, Math.abs(x * m[6] + y * m[7] + z * m[8]) - c.hd)); }
  return Math.hypot(Math.max(Math.abs(p[0] - c.x) - c.hw, 0), Math.max(c.y0 - p[1], 0, p[1] - c.y1), Math.max(Math.abs(p[2] - c.z) - c.hd, 0));
}

/** Wire path between two points with a sag, as short straight pieces. */
export function sag(a: V3, b: V3, drop: number, n = 10): V3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t] as V3;
  });
}
/** Six wires strung over the pylons. Shared by the collider and the picture. */
export function powerLines(): V3[][] {
  const out: V3[][] = [];
  for (let i = 0; i < PYLONS.length - 1; i++) {
    const p = PYLONS[i], q = PYLONS[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z);
    const nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
    for (const h of [18, 23]) for (const s of [-5, 0, 5])
      out.push(sag([p.x + nx * s, terrain(p.x, p.z) + h, p.z + nz * s], [q.x + nx * s, terrain(q.x, q.z) + h, q.z + nz * s], 5));
  }
  return out;
}
export function guyWires(): [V3, V3][] {
  return MASTS.flatMap((m) => [0, 1, 2].flatMap((i) => {
    const a = (i / 3) * Math.PI * 2 + 0.4, x = m.x + Math.cos(a) * m.guy, z = m.z + Math.sin(a) * m.guy;
    return [0.55, 0.95].map((k) => [[m.x, terrain(m.x, m.z) + m.h * k, m.z], [x, terrain(x, z), z]] as [V3, V3]);
  }));
}
export function bladeTips(i: number, time: number): { hub: V3; tips: V3[] } {
  const t = TURBINES[i], hub: V3 = [t.x, terrain(t.x, t.z) + t.h, t.z + 2.2];
  return { hub, tips: [0, 1, 2].map((k) => { const a = time * 1.1 + i + (k * Math.PI * 2) / 3; return [hub[0] + Math.sin(a) * t.blade, hub[1] + Math.cos(a) * t.blade, hub[2]] as V3; }) };
}

/** Walls, rock and thick towers stop radio waves. Leaves and wires do not. */
const solid = (c: Collider) => c.t === 'box' || c.t === 'slab' || c.t === 'pipe' || (c.t === 'rod' && c.r > 0.9);
const CELL = 24;
export class ColliderWorld {
  readonly all: Collider[] = [];
  private grid = new Map<string, Collider[]>();

  constructor(buildings: Building[], trees: Tree[]) {
    for (const b of buildings) {
      const y = terrain(b.x, b.z);
      if (b.own === 'tower') { this.add({ t: 'rod', a: [b.x, y, b.z], b: [b.x, y + 20, b.z], r: 2.6, label: 'the control tower', property: true }); this.add({ t: 'box', x: b.x, z: b.z, hw: 4.6, hd: 4.6, y0: y + 20.5, y1: y + 26, label: 'the control tower', property: true }); this.add({ t: 'rod', a: [b.x, y + 26, b.z], b: [b.x, y + 32, b.z], r: 0.1, label: 'an aerial' }); this.add({ t: 'box', x: b.x + 2, z: b.z - 3, hw: 4.5, hd: 4, y0: y - 1, y1: y + 3.6, label: 'a building', property: true }); continue; }
      if (b.own === 'hangar') { for (const [k, w, low] of [[0.5, 1, 0], [0.76, 0.88, 0.5], [0.92, 0.66, 0.76], [1, 0.36, 0.92]]) this.add({ t: 'box', x: b.x, z: b.z, hw: (b.w / 2) * w, hd: b.d / 2, y0: y + b.h * low - (low ? 0 : 1), y1: y + b.h * k, label: 'a hangar', property: true }); continue; }
      this.add({ t: 'box', x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, y0: y - 2, y1: y + b.h, label: 'a building', property: true });
      if (b.roof) for (const k of [0, 1, 2]) // stepped boxes under the sloping roof
        this.add({ t: 'box', x: b.x, z: b.z, hw: b.w / 2, hd: (b.d / 2) * (1 - k / 3), y0: y + b.h, y1: y + b.h + (b.roof * (k + 0.5)) / 3, label: 'a roof', property: true });
    }
    for (const t of trees) {
      if (t.kind === 'cactus') { this.add({ t: 'rod', a: [t.x, t.y, t.z], b: [t.x, t.y + t.h, t.z], r: t.r, label: 'a cactus' }); continue; }
      this.add({ t: 'rod', a: [t.x, t.y, t.z], b: [t.x, t.y + t.h * (t.kind === 'palm' ? 0.95 : 0.45), t.z], r: 0.3, label: 'a tree' });
      if (t.pine) for (const [k, s] of [[0.35, 0.9], [0.6, 0.6], [0.82, 0.3]]) this.add({ t: 'sphere', x: t.x, y: t.y + t.h * k, z: t.z, r: t.r * s, label: 'a tree' });
      else if (t.kind === 'palm') this.add({ t: 'sphere', x: t.x, y: t.y + t.h * 0.95, z: t.z, r: 1.3, label: 'a palm tree' });
      else this.add({ t: 'sphere', x: t.x, y: t.y + t.h * 0.68, z: t.z, r: t.r * 1.15, label: 'a tree' });
    }
    for (const g of GATES) {
      const gy = terrain(g.x, g.z) + g.y, n = 16;
      const pt = (i: number): V3 => [g.x + Math.cos((i / n) * 6.2832) * g.r, gy + Math.sin((i / n) * 6.2832) * g.r, g.z];
      for (let i = 0; i < n; i++) this.add({ t: 'rod', a: pt(i), b: pt(i + 1), r: 0.1, label: 'a training ring' });
      this.add({ t: 'rod', a: [g.x, gy - g.r, g.z], b: [g.x, gy - g.y, g.z], r: 0.08, label: 'a training ring' });
    }
    for (const [x, z] of MAP.cars) { const y = terrain(x, z); this.add({ t: 'box', x, z, hw: 2.15, hd: 0.9, y0: y - 0.5, y1: y + 1.36, label: 'a parked car', property: true }); }
    for (const p of POLES) this.add({ t: 'rod', a: [p.x, 0, p.z], b: [p.x, p.h, p.z], r: 0.08, label: 'a slalom pole' });
    for (const c of CRANES) {
      const cy = terrain(c.x, c.z), top = cy + c.h, rod = (a: V3, b: V3, r: number, label: string) => this.add({ t: 'rod', a, b, r, label });
      rod([c.x, cy, c.z], [c.x, top + 6, c.z], 1, 'a crane'); rod([c.x - c.jib, top, c.z], [c.x + c.back, top, c.z], 0.8, 'a crane'); rod([c.x - 27, top, c.z], [c.x - 27, cy + 14, c.z], 0.07, 'a crane cable');
    }
    for (const m of MASTS) { const y = terrain(m.x, m.z); this.add({ t: 'rod', a: [m.x, y, m.z], b: [m.x, y + m.h, m.z], r: 0.45, label: 'a radio mast' }); }
    for (const [a, b] of guyWires()) this.add({ t: 'rod', a, b, r: 0.05, label: 'a mast support wire' });
    for (const p of PYLONS) { const y = terrain(p.x, p.z); this.add({ t: 'rod', a: [p.x, y, p.z], b: [p.x, y + p.h, p.z], r: 1.1, label: 'a power pylon' }); }
    for (const w of powerLines()) for (let i = 0; i < w.length - 1; i++) this.add({ t: 'rod', a: w[i], b: w[i + 1], r: 0.05, label: 'a power line' });
    for (const t of TURBINES) { const y = terrain(t.x, t.z); this.add({ t: 'rod', a: [t.x, y, t.z], b: [t.x, y + t.h, t.z], r: 1.3, label: 'a wind turbine' }); }
    const site = (list: ReturnType<typeof frameBlocks>, base: number, label: string) => { for (const b of list) this.add({ t: 'box', x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, y0: base + b.y - (b.y ? 0 : 1), y1: base + b.y + b.h, label }); };
    for (const f of FRAMES) site(frameBlocks(f), terrain(f.x, f.z), 'the concrete building');
    for (const t of TUNNELS) site(containers(t), terrain(t.x, t.z), 'a shipping container');
    for (const b of MAP.blocks) site([b], Math.max(WATER_Y, terrain(b.x, b.z)), b.label ?? 'a wall');
    for (const q of MAP.arches) { const pts = archPoints(q); for (let i = 1; i < pts.length; i++) this.add({ t: 'rod', a: pts[i - 1], b: pts[i], r: q.r, label: 'a stone arch' }); }
    for (const q of MAP.spires) { const y = terrain(q.x, q.z); this.add({ t: 'rod', a: [q.x, y - 2, q.z], b: [q.x, y + q.h - q.r, q.z], r: q.r * (q.kind === 'ice' ? 0.8 : 1.05), label: { rock: 'a rock pillar', ice: 'an ice pillar', lighthouse: 'the lighthouse' }[q.kind] }); }
    for (const p of MAP.parts) {
      if (p.air || p.t === 'plate') continue; const label = p.label;
      if (p.t === 'ball') { this.add({ t: 'sphere', x: p.x, y: p.y, z: p.z, r: p.r * Math.min(1, p.flat ?? 1), label }); continue; }
      if (p.t === 'rod') { this.add({ t: 'rod', a: p.a, b: p.b, r: p.r, r2: p.r2 ?? p.r, label }); continue; } // with a second radius its ends are flat
      if (p.t === 'pipe') { this.add({ t: 'pipe', a: p.a, b: p.b, r: p.r, r2: p.r2, wall: p.wall, label }); continue; }
      if (!isTurned(p)) { this.add({ t: 'box', x: p.x, z: p.z, hw: p.w / 2, hd: p.d / 2, y0: p.y, y1: p.y + p.h, label }); continue; }
      const m = axes(p); this.add({ t: 'slab', x: p.x, y: p.y + p.h / 2, z: p.z, hw: p.w / 2, hh: p.h / 2, hd: p.d / 2, m, label });
    }
    const pw = zone('restricted');
    if (pw && MAP.id === 'valley') for (const s of [-1, 1]) this.add({ t: 'rod', a: [pw.x + s * 27, 0, pw.z + 6], b: [pw.x + s * 27, 30, pw.z + 6], r: 6.5, label: 'a cooling tower', property: true });
    const m = zone('emergency'); if (m) for (const [dx, dz, hw, hd, h] of [[-6, 0, 3, 1.05, 2.5], [5, -2, 3.5, 1.05, 2.8], [1, 7, 2.15, 0.9, 1.36], [9, 7, 2.15, 0.9, 1.36]]) { const x = m.x + dx, z = m.z + dz, y = terrain(x, z); this.add({ t: 'box', x, z, hw, hd, y0: y - 0.5, y1: y + h, label: 'an emergency vehicle', property: true }); }
    const e = zone('event');
    if (e) { const y = terrain(e.x, e.z - 20); this.add({ t: 'box', x: e.x, z: e.z - 20, hw: 9, hd: 4, y0: y - 1, y1: y + 8, label: 'the concert stage' }); }
  }

  private extra: Collider[] = [];
  /** Gates and other things that only stand there during an event. */
  setExtra(list: Collider[]) { if (this.extra.length) { const old = new Set(this.extra); for (const [k, l] of this.grid) { const n = l.filter((c) => !old.has(c)); if (n.length !== l.length) this.grid.set(k, n); } this.all.length -= this.extra.length; } this.extra = list; for (const c of list) this.add(c); }
  private add(c: Collider) {
    this.all.push(c);
    const [x0, x1, z0, z1] = c.t === 'box' ? [c.x - c.hw, c.x + c.hw, c.z - c.hd, c.z + c.hd]
      : c.t === 'sphere' ? [c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r]
      : c.t === 'slab' ? ((x: number, z: number) => [c.x - x, c.x + x, c.z - z, c.z + z])(Math.abs(c.m[0]) * c.hw + Math.abs(c.m[3]) * c.hh + Math.abs(c.m[6]) * c.hd, Math.abs(c.m[2]) * c.hw + Math.abs(c.m[5]) * c.hh + Math.abs(c.m[8]) * c.hd)
      : ((r: number) => [Math.min(c.a[0], c.b[0]) - r, Math.max(c.a[0], c.b[0]) + r, Math.min(c.a[2], c.b[2]) - r, Math.max(c.a[2], c.b[2]) + r])(Math.max(c.r, c.r2 ?? 0));
    for (let i = Math.floor((x0 - 1) / CELL); i <= Math.floor((x1 + 1) / CELL); i++)
      for (let j = Math.floor((z0 - 1) / CELL); j <= Math.floor((z1 + 1) / CELL); j++) {
        const k = `${i},${j}`, l = this.grid.get(k);
        if (l) l.push(c); else this.grid.set(k, [c]);
      }
  }
  private near(x: number, z: number) { return this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []; }

  /** What the drone is touching, or null. Flat tops do not count, because you can land on them. */
  hit(p: V3, r: number, time: number): string | null {
    for (const c of this.near(p[0], p[2])) {
      if (c.t === 'box' && p[1] >= c.y1 - 0.02) continue;
      if (distance(c, p) < r) return c.label;
    }
    for (let i = 0; i < TURBINES.length; i++) {
      if (Math.hypot(p[0] - TURBINES[i].x, p[2] - TURBINES[i].z) > 24) continue;
      const { hub, tips } = bladeTips(i, time);
      if (tips.some((t) => rodDistance(p, hub, t) < r + 0.35)) return 'a turbine blade';
    }
    return null;
  }
  /** Distance to the closest solid thing, up to about 20 m, with the direction that leads away from it. */
  nearest(p: V3): { d: number; away: V3; label: string } | null {
    let best: Collider | null = null, d = Infinity;
    for (const c of this.near(p[0], p[2])) { if (c.t === 'box' && p[1] >= c.y1 - 0.02) continue; const q = distance(c, p); if (q < d) { d = q; best = c; } }
    if (!best) return null;
    const e = 0.01, g = [0, 1, 2].map((i) => { const a = [...p] as V3, b = [...p] as V3; a[i] += e; b[i] -= e; return distance(best!, a) - distance(best!, b); }), l = Math.hypot(...g);
    return { d, label: best.label, away: l > 1e-9 ? [g[0] / l, g[1] / l, g[2] / l] : [0, 0, 0] };
  }
  /** Highest surface under the point that could hold the drone. */
  support(x: number, y: number, z: number): number {
    let h = terrain(x, z);
    for (const c of this.near(x, z))
      if (c.t === 'box' && Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd && y >= c.y1 - 0.4) h = Math.max(h, c.y1);
    return h;
  }
  propertyDistance(p: V3) {
    let d = Infinity;
    for (const c of this.all) if (c.property) d = Math.min(d, distance(c, p));
    return d;
  }
  /** The closest thing within r metres that a camera can make out. Thin wires are left out, just as real sensors miss them. */
  sees(p: V3, r: number): { d: number; away: V3; label: string } | null {
    let best: Collider | null = null, d = r;
    for (let i = Math.floor((p[0] - r) / CELL); i <= Math.floor((p[0] + r) / CELL); i++) for (let j = Math.floor((p[2] - r) / CELL); j <= Math.floor((p[2] + r) / CELL); j++)
      for (const c of this.grid.get(`${i},${j}`) ?? []) { if ((c.t === 'rod' && c.r < 0.2) || (c.t === 'box' && p[1] >= c.y1 - 0.02)) continue; const q = distance(c, p); if (q < d) { d = q; best = c; } }
    if (!best) return null; const e = 0.02, g = [0, 1, 2].map((i) => { const a = [...p] as V3, b = [...p] as V3; a[i] += e; b[i] -= e; return distance(best!, a) - distance(best!, b); }), l = Math.hypot(...g); return { d, label: best.label, away: l > 1e-9 ? [g[0] / l, g[1] / l, g[2] / l] : [0, 0, 0] };
  }
  /** Metres of solid ground and walls between two points. */
  covered(a: V3, b: V3): number {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.ceil(l / 3)); let m = 0;
    for (let i = 1; i < n; i++) { const t = i / n, p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; if (p[1] < terrain(p[0], p[2]) || this.near(p[0], p[2]).some((c) => solid(c) && distance(c, p) <= 0.4)) m += l / n; } return m;
  }
  /** True when something solid stands in a direction, looking up to far metres. */
  shaded(p: V3, way: V3, far: number): boolean {
    for (let s = 0.5; s < far; ) { const d = Math.min(4, 0.4 + s * 0.12), q: V3 = [p[0] + way[0] * s, p[1] + way[1] * s, p[2] + way[2] * s]; if (q[1] < terrain(q[0], q[2])) return true; for (const c of this.near(q[0], q[2])) if (solid(c) && distance(c, q) <= d * 0.45) return true; s += d; } return false;
  }
  /** True when a hill or building stands between the two points. */
  blocked(a: V3, b: V3): boolean {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.ceil(l / 4);
    for (let i = 1; i < n; i++) {
      const t = i / n, p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      if (p[1] < terrain(p[0], p[2])) return true;
      for (const c of this.near(p[0], p[2])) if (c.property && distance(c, p) <= 0) return true;
    }
    return false;
  }
}
