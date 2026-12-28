// The map you are flying in. loadMap() swaps every value here, and all other code reads them from here.
import { fbm, noise, rng, segDist, smooth } from './noise';
import { mapDef, type Arch, type Block, type Building, type Gate, type MapDef, type Person, type Tree } from './maps';
import { inZone, type Zone } from './zones';
import { AIRPORT } from './traffic';

export { fbm, noise, rng, smooth };
export type { Arch, Block, Building, Gate, Person, Tree };
export const WORLD = 1700;
export const WATER_Y = -1;
export const PILOT = { x: 0, z: 7 };

export let MAP: MapDef;
export let ZONES: Zone[], GATES: Gate[], COURSE: Gate[], POLES: MapDef['poles'], CRANES: MapDef['cranes'], MASTS: MapDef['masts'], PYLONS: MapDef['pylons'], TURBINES: MapDef['turbines'];
export let ROADS: MapDef['roads'], FRAMES: MapDef['frames'], TUNNELS: MapDef['tunnels'];
export const zone = (id: Zone['id']): Zone | undefined => ZONES.find((z) => z.id === id);

// The ground is stored on a grid that is fine near home and coarse far away. The picture uses the same grid,
// so the ground you see is exactly the ground you hit.
export const CELLS = 300;
const HALF = (WORLD * 1.35) / 2, BINS = 4096;
export const AXIS = Float64Array.from({ length: CELLS + 1 }, (_, i) => { const u = (i / CELLS) * 2 - 1; return HALF * (0.4 * u + 0.6 * u ** 3); });
const LOOKUP = new Uint16Array(BINS + 1); { let i = 0; for (let b = 0; b <= BINS; b++) { const v = -HALF + (b / BINS) * 2 * HALF; while (i < CELLS - 1 && AXIS[i + 1] <= v) i++; LOOKUP[b] = i; } }
const GRID = new Float32Array((CELLS + 1) ** 2);
/** How far each row of the grid is slid sideways. */
export const BEND = new Float64Array(CELLS + 1);
const cell = (v: number) => { let i = LOOKUP[Math.max(0, Math.min(BINS, Math.floor(((v + HALF) / (2 * HALF)) * BINS)))]; while (i < CELLS - 1 && AXIS[i + 1] < v) i++; return i; };
/** Ground height, not counting water or buildings. */
export function terrain(x: number, z: number): number {
  const j = cell(z), n = CELLS + 1, v = Math.max(0, Math.min(1, (z - AXIS[j]) / (AXIS[j + 1] - AXIS[j]))); x -= BEND[j] + (BEND[j + 1] - BEND[j]) * v;
  const i = cell(x), u = Math.max(0, Math.min(1, (x - AXIS[i]) / (AXIS[i + 1] - AXIS[i])));
  const a = GRID[j * n + i], d = GRID[j * n + i + 1], b = GRID[(j + 1) * n + i], c = GRID[(j + 1) * n + i + 1];
  return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
}
/** The room a point is in, if it is indoors. */
export const roomAt = (x: number, y: number, z: number) => MAP.rooms.find(({ box: b }) => x > b[0] && x < b[1] && y > b[2] && y < b[3] && z > b[4] && z < b[5]);
/** Lake distance: below 1 is inside the shoreline. */
export const lakeD = (x: number, z: number) => { const l = MAP.lake; return l ? Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) : 9; };
export const isWater = (x: number, z: number) => (MAP.sea || lakeD(x, z) < 1.1) && terrain(x, z) < WATER_Y;
export const roadD = (x: number, z: number) => { let d = Infinity; for (const q of ROADS) d = Math.min(d, segDist(x, z, q) - q[4] / 2); return d; };
const courseD = (x: number, z: number) => { let d = Math.hypot(x, z); for (let i = 1; i < COURSE.length; i++) d = Math.min(d, segDist(x, z, [COURSE[i - 1].x, COURSE[i - 1].z, COURSE[i].x, COURSE[i].z])); return d; };

/** Side-to-side and forward distance from the middle of a ring or gap that faces heading a. */
export const facing = (g: { x: number; z: number; a: number }, x: number, z: number) => ({ side: (x - g.x) * Math.cos(g.a) + (z - g.z) * Math.sin(g.a), ahead: (x - g.x) * Math.sin(g.a) - (z - g.z) * Math.cos(g.a) });

/** Unfinished concrete building: open floors to fly through. */
export const FRAME = { w: 20, d: 13, floors: 3, floor: 5 };
export function frameBlocks(at: { x: number; z: number }): Block[] {
  const f = FRAME, out: Block[] = [], c = 0xb3b0a8;
  for (let i = 0; i < f.floors; i++) {
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) out.push({ x: at.x + x * (f.w / 2 - 0.4), z: at.z + z * (f.d / 2 - 0.4), y: i * f.floor, w: 0.6, d: 0.6, h: f.floor - 0.35, color: c });
    // Leave a hole in the upper floors, big enough to dive through.
    const y = (i + 1) * f.floor - 0.35, hole = 6;
    if (i === f.floors - 1) out.push({ x: at.x, z: at.z, y, w: f.w, d: f.d, h: 0.35, color: c });
    else for (const s of [-1, 1]) out.push({ x: at.x + (s * (f.w + hole)) / 4, z: at.z, y, w: (f.w - hole) / 2, d: f.d, h: 0.35, color: c });
  }
  return out;
}
/** Shipping containers: two stacks with two on top, making a tunnel. */
export const containers = (t: { x: number; z: number }): Block[] => [
  ...([[-1, 0, 0x2f6db3], [1, 0, 0xb8452f], [-1, 2.6, 0xd08a2a], [1, 2.6, 0x3f8f62]] as const).map(([s, y, color]) => ({ x: t.x + s * 4.4, z: t.z, y, w: 2.44, h: 2.6, d: 12.2, color })),
  ...([[-3, 0x7b8791], [3, 0xc7c2b4]] as const).map(([z, color]) => ({ x: t.x, z: t.z + z, y: 5.2, w: 12.2, h: 2.6, d: 2.44, color })),
];
/** Points along the curve of a stone arch. */
export function archPoints(q: Arch, n = 12): [number, number, number][] {
  const base = terrain(q.x, q.z);
  return Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI, s = Math.cos(t) * q.span; return [q.x + s * Math.cos(q.a), base - 4 * (1 - Math.sin(t)) + Math.sin(t) * q.h, q.z + s * Math.sin(q.a)]; });
}

export const makeBuildings = (): Building[] => MAP.buildings();
export function makeTrees(): Tree[] {
  const r = rng(42), out: Tree[] = [], solid = [...MAP.buildings()];
  MAP.trees((x, z, kind, size = 1) => {
    const y = terrain(x, z);
    if (Math.hypot(x, z) < 34 || lakeD(x, z) < 1.12 || (MAP.sea && y < 0.6) || roadD(x, z) < 4 || courseD(x, z) < 9) return;
    if (GATES.length && Math.abs(x) < 52 && z < 0 && z > -185) return; // keep the training rings clear
    if (ZONES.some((q) => q.id !== 'park' && inZone(q, x, z, 8))) return;
    if (MAP.low && Math.abs(z - AIRPORT.z) < 55 && x > -900 && x < 760) return; // planes come in low here
    if (solid.some((b) => Math.abs(x - b.x) < b.w / 2 + 5 && Math.abs(z - b.z) < b.d / 2 + 5)) return;
    if (FRAMES.some((f) => Math.hypot(x - f.x, z - f.z) < 24) || TUNNELS.some((f) => Math.hypot(x - f.x, z - f.z) < 20)) return;
    if ([...MAP.arches, ...MAP.spires].some((p) => Math.hypot(x - p.x, z - p.z) < 24)) return;
    for (const p of [...CRANES, ...MASTS, ...PYLONS, ...TURBINES]) if (Math.hypot(x - p.x, z - p.z) < 34) return;
    if (Math.abs(terrain(x + 2, z) - y) + Math.abs(terrain(x, z + 2) - y) > 2.4) return; // too steep
    const h = (kind === 'cactus' ? 1.6 + r() * 2.6 : 7 + r() * 8) * size;
    out.push({ x, z, y, h, r: kind === 'cactus' ? 0.3 : kind === 'palm' ? 2.4 : h * (0.2 + r() * 0.08), pine: kind === 'pine', kind, tint: r() });
  }, r);
  return out;
}
export function makePeople(): Person[] {
  const r = rng(5), out: Person[] = [];
  const walk = (ax: number, az: number, bx: number, bz: number) => out.push({ x: ax, z: az, ax, az, bx, bz, speed: 0.9 + r() * 0.7, phase: r(), crowd: false, tint: r(), heading: 0 });
  MAP.people(walk, r);
  const e = zone('event'), m = zone('emergency');
  if (e) for (let i = 0; i < 110; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()) * 20, x = e.x + Math.cos(a) * q, z = e.z + 6 + Math.sin(a) * q * 0.7;
    out.push({ x, z, ax: x, az: z, bx: x, bz: z, speed: 0, phase: r(), crowd: true, tint: r(), heading: 0 });
  }
  if (m) for (let i = 0; i < 5; i++) { const x = m.x - 8 + i * 4, z = m.z + 9; walk(x, z, x + 3, z + 3); }
  return out;
}
export function walkPeople(people: Person[], t: number) {
  for (const p of people) {
    if (!p.speed) continue;
    const len = Math.hypot(p.bx - p.ax, p.bz - p.az);
    const s = ((t * p.speed) / len + p.phase * 2) % 2, k = s < 1 ? s : 2 - s;
    p.x = p.ax + (p.bx - p.ax) * k; p.z = p.az + (p.bz - p.az) * k;
    p.heading = Math.atan2(p.bx - p.ax, -(p.bz - p.az)) + (s < 1 ? 0 : Math.PI);
  }
}

export function loadMap(id: string) {
  const m = (MAP = mapDef(id));
  ({ zones: ZONES, gates: GATES, poles: POLES, cranes: CRANES, masts: MASTS, pylons: PYLONS, turbines: TURBINES, roads: ROADS, frames: FRAMES, tunnels: TUNNELS } = m);
  for (let j = 0; j <= CELLS; j++) { BEND[j] = m.bend?.(AXIS[j]) ?? 0; for (let i = 0; i <= CELLS; i++) GRID[j * (CELLS + 1) + i] = m.height(AXIS[i] + BEND[j], AXIS[j]); }
  // Each race ring faces along the line from the ring before it to the ring after it.
  COURSE = m.course.map(([x, y, z], i) => { const p = m.course[Math.max(0, i - 1)], q = m.course[Math.min(m.course.length - 1, i + 1)]; return { x, y, z, r: m.ring ?? 3.2, a: Math.atan2(q[0] - p[0], -(q[2] - p[2])) }; });
}
loadMap('valley');
