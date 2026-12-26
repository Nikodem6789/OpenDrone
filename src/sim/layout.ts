// The training area as plain data. Units are metres, y is up, north is -z.
// Home (the takeoff point) is the origin.
import { CIRCLE, inZone, type Zone } from './zones';

export const WORLD = 1700;
export const WATER_Y = -1;
export const LAKE = { x: -330, z: 90, rx: 110, rz: 80 };
export const PILOT = { x: 0, z: 7 };

export const ZONES: Zone[] = [
  { id: 'airfield', name: 'Airfield', ...CIRCLE(40, 420, 170) },
  { id: 'town', name: 'Town', shape: 'rect', x: 290, z: -25, hw: 88, hd: 118 },
  { id: 'event', name: 'Open-air concert', ...CIRCLE(150, -215, 35) },
  { id: 'restricted', name: 'Power station', ...CIRCLE(-290, -250, 60) },
  { id: 'emergency', name: 'Emergency scene', ...CIRCLE(-170, 230, 50) },
  { id: 'park', name: 'Lake national park', ...CIRCLE(-330, 90, 130) },
];
export const zone = (id: Zone['id']) => ZONES.find((z) => z.id === id)!;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x: number, z: number) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z), u = smooth(0, 1, x - xi), v = smooth(0, 1, z - zi);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export const fbm = (x: number, z: number) =>
  noise(x, z) * 0.55 + noise(x * 2.1 + 7, z * 2.1 + 3) * 0.28 + noise(x * 4.3 + 1, z * 4.3 + 9) * 0.17;

/** Lake distance: below 1 is inside the shoreline. */
export const lakeD = (x: number, z: number) =>
  Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);

/** Ground height, not counting water or buildings. */
export function terrain(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const roll = fbm(x / 90, z / 90) * 5 * smooth(70, 260, r);
  const n = fbm(x / 170 + 5, z / 170 + 5);
  const north = smooth(-310, -620, z) * (30 + 95 * n);
  const rim = smooth(560, 850, r) * (25 + 90 * n);
  const flat = (id: Zone['id'], pad: number) => {
    const q = zone(id);
    return q.shape === 'rect'
      ? 1 - smooth(0, pad, Math.max(Math.abs(x - q.x) - q.hw, Math.abs(z - q.z) - q.hd))
      : 1 - smooth(q.r * 0.75, q.r + pad, Math.hypot(x - q.x, z - q.z));
  };
  const flatten = Math.max(flat('airfield', 60), flat('town', 60), flat('event', 40), flat('restricted', 40), flat('emergency', 30));
  let h = Math.max(north, rim) + roll * (1 - flatten);
  const d = lakeD(x, z);
  h *= smooth(0.95, 1.5, d);
  return h - 7 * (1 - smooth(0.7, 1.04, d));
}
export const isWater = (x: number, z: number) => lakeD(x, z) < 1.1 && terrain(x, z) < WATER_Y;

// Deterministic random numbers, so the area is the same on every visit.
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Building { x: number; z: number; w: number; d: number; h: number; roof: number; color: number }
export interface Tree { x: number; z: number; y: number; h: number; r: number; pine: boolean; tint: number }
export interface Gate { x: number; y: number; z: number; r: number }

export const GATES: Gate[] = [
  { x: 0, y: 3, z: -40, r: 2.2 }, { x: 7, y: 5, z: -68, r: 2 }, { x: -6, y: 8, z: -96, r: 1.8 },
  { x: 6, y: 12, z: -124, r: 1.6 }, { x: 0, y: 6, z: -152, r: 1.4 },
];
export const POLES = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 38 + (i % 2 ? 4 : -4), z: -20 - i * 12, h: 7 }));
export const CRANE = { x: 95, z: -95, h: 46, jib: 38, back: 12 };
export const MAST = { x: -95, z: -60, h: 58, guy: 26 };
export const PYLONS = [{ x: -205, z: -115 }, { x: -70, z: -215 }, { x: 65, z: -300 }].map((p) => ({ ...p, h: 26 }));
export const TURBINES = [{ x: -45, z: -355 }, { x: 70, z: -372 }].map((p) => ({ ...p, h: 48, blade: 19 }));

/** Unfinished concrete building: open floors to fly through. */
export const FRAME = { x: -60, z: 40, w: 20, d: 13, floors: 3, floor: 5 };
export interface Block { x: number; y: number; z: number; w: number; h: number; d: number; color: number }
export function frameBlocks(): Block[] {
  const f = FRAME, out: Block[] = [], c = 0xb3b0a8;
  for (let i = 0; i < f.floors; i++) {
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) out.push({ x: f.x + x * (f.w / 2 - 0.4), z: f.z + z * (f.d / 2 - 0.4), y: i * f.floor, w: 0.6, d: 0.6, h: f.floor - 0.35, color: c });
    // Leave a hole in the upper floors, big enough to dive through.
    const y = (i + 1) * f.floor - 0.35, hole = 6;
    if (i === f.floors - 1) out.push({ x: f.x, z: f.z, y, w: f.w, d: f.d, h: 0.35, color: c });
    else for (const s of [-1, 1]) out.push({ x: f.x + (s * (f.w + hole)) / 4, z: f.z, y, w: (f.w - hole) / 2, d: f.d, h: 0.35, color: c });
  }
  return out;
}
/** Shipping containers: two stacks with one on top, making a tunnel. */
export const TUNNEL = { x: 52, z: 38 };
export const CONTAINERS: Block[] = [
  { x: TUNNEL.x - 4.4, z: TUNNEL.z, y: 0, w: 2.44, h: 2.6, d: 12.2, color: 0x2f6db3 }, { x: TUNNEL.x + 4.4, z: TUNNEL.z, y: 0, w: 2.44, h: 2.6, d: 12.2, color: 0xb8452f },
  { x: TUNNEL.x - 4.4, z: TUNNEL.z, y: 2.6, w: 2.44, h: 2.6, d: 12.2, color: 0xd08a2a }, { x: TUNNEL.x + 4.4, z: TUNNEL.z, y: 2.6, w: 2.44, h: 2.6, d: 12.2, color: 0x3f8f62 },
  { x: TUNNEL.x, z: TUNNEL.z - 3, y: 5.2, w: 12.2, h: 2.6, d: 2.44, color: 0x7b8791 }, { x: TUNNEL.x, z: TUNNEL.z + 3, y: 5.2, w: 12.2, h: 2.6, d: 2.44, color: 0xc7c2b4 },
];

export const ROADS: [number, number, number, number, number][] = [ // x1 z1 x2 z2 width
  [-240, 95, 245, 95, 4], [245, 95, 245, -140, 7], [310, 95, 310, -140, 7],
  [205, -65, 375, -65, 7], [205, 15, 375, 15, 7], [150, 95, 60, 262, 6], [-170, 95, -170, 260, 6],
];

export function makeBuildings(): Building[] {
  const r = rng(11), out: Building[] = [];
  const walls = [0xd9cbb3, 0xc7a98a, 0xb7705a, 0xe4ded2, 0xa9b0b4, 0xcdbb94];
  for (const x of [222, 268, 288, 333, 355])
    for (const z of [-128, -105, -84, -44, -22, -4, 36, 57, 78]) {
      const tall = r() > 0.8;
      out.push({ x, z, w: 11 + r() * 5, d: 10 + r() * 4, h: tall ? 16 + r() * 16 : 5 + r() * 4, roof: tall ? 0 : 3 + r() * 1.5, color: walls[Math.floor(r() * walls.length)] });
    }
  const air = zone('airfield'), pw = zone('restricted');
  out.push({ x: air.x + 75, z: air.z - 45, w: 30, d: 22, h: 10, roof: 0, color: 0x9fa9ae });
  out.push({ x: air.x + 30, z: air.z - 45, w: 9, d: 9, h: 19, roof: 0, color: 0xe6e6e0 });
  out.push({ x: pw.x, z: pw.z, w: 36, d: 24, h: 15, roof: 0, color: 0xb8b8b2 });
  out.push({ x: 12, z: 48, w: 9, d: 7, h: 4, roof: 2.4, color: 0x9b6b48 });
  return out;
}

const segDist = (x: number, z: number, [a, b, c, d]: number[]) => {
  const t = clamp01(((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2));
  return Math.hypot(x - a - t * (c - a), z - b - t * (d - b));
};
export const roadD = (x: number, z: number) => Math.min(...ROADS.map((q) => segDist(x, z, q) - q[4] / 2));

export function makeTrees(): Tree[] {
  const r = rng(42), out: Tree[] = [];
  const add = (x: number, z: number) => {
    if (Math.hypot(x, z) < 34 || lakeD(x, z) < 1.12 || roadD(x, z) < 4) return;
    if (Math.abs(x) < 52 && z < 0 && z > -185) return; // keep the course clear
    if (ZONES.some((q) => q.id !== 'park' && inZone(q, x, z, 8))) return;
    if (Math.hypot(x - FRAME.x, z - FRAME.z) < 24 || Math.hypot(x - TUNNEL.x, z - TUNNEL.z) < 20) return;
    for (const p of [CRANE, MAST, ...PYLONS, ...TURBINES]) if (Math.hypot(x - p.x, z - p.z) < 34) return;
    const h = 7 + r() * 8;
    out.push({ x, z, y: terrain(x, z), h, r: h * (0.2 + r() * 0.08), pine: z < -240 || r() > 0.6, tint: r() });
  };
  for (let i = 0; i < 260; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 62; add(-118 + Math.cos(a) * q * 1.2, 150 + Math.sin(a) * q * 0.7); }
  for (let i = 0; i < 260; i++) add(-200 + r() * 400, -420 + r() * 150);
  for (let i = 0; i < 620; i++) { const x = (r() - 0.5) * 1300, z = (r() - 0.5) * 1300; if (noise(x / 80, z / 80) > 0.45) add(x, z); }
  return out;
}

export interface Person { x: number; z: number; ax: number; az: number; bx: number; bz: number; speed: number; phase: number; crowd: boolean; tint: number; heading: number }
export function makePeople(): Person[] {
  const r = rng(5), out: Person[] = [];
  const walk = (ax: number, az: number, bx: number, bz: number) =>
    out.push({ x: ax, z: az, ax, az, bx, bz, speed: 0.9 + r() * 0.7, phase: r(), crowd: false, tint: r(), heading: 0 });
  for (let i = 0; i < 12; i++) { const a = -230 + r() * 430; walk(a, 95 + (r() - 0.5) * 3, a + 30 + r() * 40, 95 + (r() - 0.5) * 3); }
  for (let i = 0; i < 20; i++) { const x = (i % 2 ? 245 : 310) + (r() > 0.5 ? 4.6 : -4.6), z = -130 + r() * 170; walk(x, z, x, z + 30 + r() * 30); }
  for (let i = 0; i < 10; i++) { const z = (i % 2 ? -65 : 15) + 4.6, x = 208 + r() * 110; walk(x, z, x + 40, z); }
  const e = zone('event');
  for (let i = 0; i < 110; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()) * 20, x = e.x + Math.cos(a) * q, z = e.z + 6 + Math.sin(a) * q * 0.7;
    out.push({ x, z, ax: x, az: z, bx: x, bz: z, speed: 0, phase: r(), crowd: true, tint: r(), heading: 0 });
  }
  const m = zone('emergency');
  for (let i = 0; i < 5; i++) { const x = m.x - 8 + i * 4, z = m.z + 9; walk(x, z, x + 3, z + 3); }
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
