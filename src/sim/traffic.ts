// Other aircraft. Where each one is depends only on the time, so an instant replay shows the same planes in the same places.
import type { MapId } from './maps';
import { segDist } from './noise';

export type PlaneKind = 'airliner' | 'turboprop' | 'light';
type V3 = [number, number, number];
export interface Plane {
  id: string; kind: PlaneKind; x: number; y: number; z: number;
  /** Compass heading, nose up and right wing down, in radians. */
  heading: number; pitch: number; roll: number;
  speed: number; /** 1 with the wheels out. */ gear: number; /** Engine power from 0 to 1. */ power: number;
  /** Leaves white trails, high up. */ trail: boolean; /** 0 just after it appears and just before it goes, so nothing pops. */ fade: number;
}
/** Length, wing span, body radius, and how far the wing sits forward of and above the middle, in metres. */
export const SIZE: Record<PlaneKind, { long: number; span: number; r: number; wing: number; up: number; chord: number; /** How far back the tips are for each metre outwards. */ sweep: number }> = {
  airliner: { long: 37, span: 34, r: 2, wing: 1.9, up: -0.7, chord: 5, sweep: 0.33 }, turboprop: { long: 22.7, span: 24.6, r: 1.35, wing: 0.7, up: 1.45, chord: 2.6, sweep: 0 }, light: { long: 7.9, span: 11, r: 0.6, wing: 0.65, up: 0.86, chord: 1.6, sweep: 0 },
};

/** The airport in the valley: one runway from west to east, a taxiway beside it and an apron in front of the terminal. */
export const AIRPORT = {
  z: 430, x0: -330, x1: 370, wide: 26, taxi: 392, apron: { x: 60, z: 360, w: 196, d: 34 }, /** Taxiway pieces: x1 z1 x2 z2. */ ways: [[-312, 392, 188, 392], [-312, 392, -312, 430], [188, 392, 150, 430]] as [number, number, number, number][],
  terminal: { x: 60, z: 329, w: 84, d: 20, h: 9 }, tower: { x: -8, z: 331, w: 9, d: 9, h: 27 }, hangars: [{ x: 130, z: 327, w: 36, d: 26, h: 12 }, { x: 176, z: 333, w: 32, d: 26, h: 11 }], fire: { x: -52, z: 333, w: 28, d: 16, h: 7 },
};
/** Asphalt and concrete, where no grass grows. */
export function paved(x: number, z: number, pad = 0): boolean {
  const a = AIRPORT, b = a.apron; if (z < 310 || z > 460) return false;
  return (Math.abs(z - a.z) < a.wide / 2 + pad && x > a.x0 - 14 - pad && x < a.x1 + 14 + pad) || (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) || a.ways.some((q) => segDist(x, z, q) < 7 + pad) || [a.terminal, a.tower, a.fire, ...a.hangars].some((h) => Math.abs(x - h.x) < h.w / 2 + 2 && Math.abs(z - h.z) < h.d / 2 + 2);
}
/** How high a plane's middle is above the ground when it stands on its wheels. */
export const STAND: Record<PlaneKind, number> = { airliner: 3.3, turboprop: 2.35, light: 1.25 };
/** Planes that stay on the ground: x, z, heading. */
const PARKED: [number, number, number][] = [[121, 353, 2.95], [135.5, 353, 3.2], [149.5, 354, 3.1]];

/** Moves the trainer in time, so that it uses the runway while the big plane does not. */
const CLUB = 27;
const DT = 0.1, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A path that repeats, worked out once: place, heading, pitch and roll ten times a second. */
class Track {
  readonly length: number; private d: Float32Array;
  /** stops: places with the speed there in m/s and how long to wait. Corners are rounded off. */
  constructor(stops: { at: V3; v: number; wait?: number }[], private round: number, loop = false) {
    const time = [0], out = [stops[0].wait ?? 0]; for (let i = 1; i < stops.length; i++) { const a = stops[i - 1], b = stops[i], l = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]); time[i] = out[i - 1] + (2 * l) / Math.max(0.5, a.v + b.v); out[i] = time[i] + (b.wait ?? 0); }
    this.length = out[out.length - 1];
    const raw = (t: number): V3 => {
      t = loop ? ((t % this.length) + this.length) % this.length : clamp(t, 0, this.length); let i = 1; while (i < stops.length - 1 && t > out[i]) i++; const a = stops[i - 1], b = stops[i], T = time[i] - out[i - 1], u = clamp(t - out[i - 1], 0, T), l = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]);
      const s = T > 0 ? (a.v * u + ((b.v - a.v) / T) * u * u * 0.5) * (l / Math.max(1e-6, ((a.v + b.v) / 2) * T)) : 0, k = l ? clamp(s / l, 0, 1) : 1; return [a.at[0] + (b.at[0] - a.at[0]) * k, a.at[1] + (b.at[1] - a.at[1]) * k, a.at[2] + (b.at[2] - a.at[2]) * k];
    };
    const n = Math.ceil(this.length / DT) + 1, d = (this.d = new Float32Array(n * 7)), m = 13;
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const p = raw(i * DT + (k / (m - 1) - 0.5) * this.round); for (let e = 0; e < 3; e++) d[i * 7 + e] += p[e] / m; }
    let head = 0, found = false;
    for (let i = 0; i < n; i++) { let a = Math.max(0, i - 2) * 7, b = Math.min(n - 1, i + 2) * 7; if (loop) { a = (i < 2 ? 0 : i > n - 4 ? n - 6 : i - 2) * 7; b = a + 4 * 7; } const x = d[b] - d[a], y = d[b + 1] - d[a + 1], z = d[b + 2] - d[a + 2], flat = Math.hypot(x, z), v = Math.hypot(flat, y) / ((b - a) / 7 / 10); if (flat > 0.08) { const h = Math.atan2(x, -z); if (!found) for (let j = 0; j < i; j++) d[j * 7 + 3] = h; found = true; head = h; } d[i * 7 + 3] = head; d[i * 7 + 4] = flat > 0.4 ? Math.atan2(y, flat) : 0; d[i * 7 + 6] = v; }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 6), b = Math.min(n - 1, i + 6), turn = wrap(d[b * 7 + 3] - d[a * 7 + 3]) / ((b - a) * DT); d[i * 7 + 5] = d[i * 7 + 6] > 25 ? clamp(Math.atan((turn * d[i * 7 + 6]) / 9.81), -0.6, 0.6) : 0; }
  }
  at(t: number) {
    const i = clamp(t / DT, 0, this.d.length / 7 - 1.001), a = Math.floor(i), k = i - a, d = this.d, q = (e: number) => d[a * 7 + e] + (d[a * 7 + 7 + e] - d[a * 7 + e]) * k, h = d[a * 7 + 3];
    return { x: q(0), y: q(1), z: q(2), heading: h + wrap(d[a * 7 + 10] - h) * k, pitch: q(4), roll: q(5), speed: q(6), accel: (d[Math.min(d.length - 1, a * 7 + 6 + 35)] - d[Math.max(6, a * 7 + 6 - 35)]) / 1 };
  }
}

type Now = ReturnType<Track['at']>;
interface Flight { id: string; kind: PlaneKind; track: Track; /** Seconds between two of them; 0 means it never leaves. */ every: number; /** Shifts it in time. */ from: number; look(p: Now, high: number): { gear: number; power: number; pitch?: number }; trail?: boolean }
const A = AIRPORT, GLIDE = Math.tan(5.2 / 57.3);
/** Lands from the west, taxis to the terminal, waits, taxis back and takes off to the east. y counts from the runway. */
function visit(): Track {
  const y = STAND.turboprop, far = 3300, z = A.z, td = A.x0 + 60;
  return new Track([
    { at: [A.x0 - far, y + (far + 60) * GLIDE, z], v: 66 }, { at: [A.x0 - 250, y + 310 * GLIDE, z], v: 56 }, { at: [td - 95, y + 6, z], v: 53 }, { at: [td, y, z], v: 50 }, { at: [td + 330, y, z], v: 11 }, { at: [150, y, z], v: 8 }, { at: [186, y, A.taxi + 6], v: 6 }, { at: [168, y, A.taxi], v: 5 }, { at: [118, y, A.taxi], v: 7 },
    { at: [82, y, 368], v: 5 }, { at: [40, y, 366], v: 0, wait: 26 }, { at: [0, y, 367], v: 5 }, { at: [-38, y, A.taxi], v: 8 }, { at: [A.x0 + 60, y, A.taxi], v: 10 }, { at: [A.x0 + 18, y, A.taxi + 6], v: 5 }, { at: [A.x0 + 18, y, z - 8], v: 5 }, { at: [A.x0 + 32, y, z], v: 4 }, { at: [A.x0 + 52, y, z], v: 0, wait: 5 },
    { at: [A.x0 + 560, y, z], v: 55 }, { at: [A.x1 + 40, y + 9, z], v: 60 }, { at: [A.x1 + 700, y + 105, z], v: 68 }, { at: [A.x1 + 2600, y + 420, z - 500], v: 80 }, { at: [A.x1 + 4200, y + 640, z - 1500], v: 85 },
  ], 4);
}
/** A trainer that flies round and round: it lands, rolls and takes off again without stopping. */
function circuit(): Track {
  const y = STAND.light, z = A.z, far = z + 400; return new Track([
    { at: [400, 150, far], v: 46 }, { at: [-700, 150, far], v: 46 }, { at: [-1000, 122, far - 70], v: 42 }, { at: [-1080, 98, z + 170], v: 40 }, { at: [-980, 72, z + 30], v: 38 }, { at: [-820, 54, z], v: 36 }, { at: [A.x0, y + 8, z], v: 33 }, { at: [-230, y, z], v: 30 }, { at: [-60, y, z], v: 24 },
    { at: [110, y, z], v: 34 }, { at: [420, 32, z], v: 38 }, { at: [780, 78, z], v: 41 }, { at: [980, 105, z + 70], v: 42 }, { at: [1040, 126, z + 230], v: 43 }, { at: [920, 144, far - 30], v: 44 }, { at: [700, 150, far], v: 46 }, { at: [400, 150, far], v: 46 }], 5, true);
}
/** A closed loop made of points on an ellipse. */
const ring = (x: number, z: number, rx: number, rz: number, y: number, v: number, dir = 1, wave = 0) => new Track(Array.from({ length: 65 }, (_, i) => { const a = dir * (i / 64) * Math.PI * 2; return { at: [x + Math.cos(a) * rx, y + Math.sin(a * 2) * wave, z + Math.sin(a) * rz] as V3, v }; }), 1, true);
const line = (a: V3, b: V3, v: number) => new Track([{ at: a, v }, { at: b, v }], 0.2);
const cruise = () => ({ gear: 0, power: 0.55 }), climbing = (p: Now) => p.pitch > 0.03;

const plan: Record<MapId, () => Flight[]> = {
  valley: () => { const v = visit(), c = circuit(); return [
    // Three circuits of the trainer fit in one visit of the big plane, timed so that they never share the runway.
    { id: 'regional', kind: 'turboprop', track: v, every: c.length * 3, from: -8, look: (p, h) => ({ gear: h < (climbing(p) ? 16 : 130) ? 1 : 0, power: p.speed < 0.5 ? 0.2 : climbing(p) || (h < 1 && p.x > A.x0 + 52 && p.x < A.x0 + 560 && p.z > A.z - 1 && p.speed > 1 && p.accel > 0) ? 1 : 0.35, pitch: h > 2 && p.pitch < 0 ? (h < 14 ? 0.07 : 0.01) : undefined }) },
    { id: 'trainer', kind: 'light', track: c, every: 0, from: CLUB, look: (p, h) => ({ gear: 1, power: climbing(p) || (h < 1 && p.accel > 0) ? 1 : p.pitch < -0.02 ? 0.3 : 0.6, pitch: h > 1 && h < 8 && p.pitch < 0 ? 0.06 : undefined }) },
    { id: 'high', kind: 'airliner', track: line([-6600, 1700, -2500], [6600, 1700, 1100], 205), every: 74, from: 20, look: cruise, trail: true }]; },
  city: () => [
    { id: 'approach', kind: 'airliner', track: new Track([{ at: [4300, 760, -2150], v: 92 }, { at: [1500, 470, -640], v: 82 }, { at: [-300, 330, -330], v: 78 }, { at: [-4300, 330, -330], v: 76 }], 9), every: 104, from: 18, look: () => ({ gear: 1, power: 0.45 }) },
    { id: 'high', kind: 'airliner', track: line([-6000, 1900, 2900], [6600, 1900, -3200], 210), every: 97, from: 60, look: cruise, trail: true }],
  canyon: () => [{ id: 'tour', kind: 'light', track: ring(60, -160, 560, 420, 165, 46, -1, 18), every: 0, from: 0, look: cruise }, { id: 'high', kind: 'airliner', track: line([-6600, 1800, 1900], [6600, 1800, -1500], 215), every: 83, from: 8, look: cruise, trail: true }],
  island: () => [{ id: 'tour', kind: 'light', track: ring(0, 0, 430, 360, 118, 45, 1, 16), every: 0, from: 0, look: cruise }, { id: 'high', kind: 'airliner', track: line([5200, 1600, 4100], [-5200, 1600, -4100], 210), every: 79, from: 15, look: cruise, trail: true }],
  works: () => [{ id: 'high', kind: 'airliner', track: line([-6600, 1800, 1400], [6600, 1800, -900], 208), every: 86, from: 12, look: cruise, trail: true }, { id: 'tour', kind: 'light', track: ring(40, -60, 620, 480, 240, 46, -1, 18), every: 0, from: 0, look: cruise }],
  house: () => [{ id: 'high', kind: 'airliner', track: line([-6600, 1700, -1700], [6600, 1700, 700], 206), every: 82, from: 16, look: cruise, trail: true }],
  peak: () => [{ id: 'tour', kind: 'light', track: ring(40, -120, 640, 520, 262, 48, 1, 20), every: 0, from: 0, look: cruise }, { id: 'high', kind: 'airliner', track: line([-6600, 1750, -1200], [6600, 1750, 1700], 212), every: 71, from: 30, look: cruise, trail: true }],
};
const made = new Map<MapId, Flight[]>();
const flights = (map: MapId) => { let l = made.get(map); if (!l) made.set(map, (l = plan[map]())); return l; };
/** Every aircraft a map can show, so that its model can be built up front. */
export const fleet = (map: MapId): { id: string; kind: PlaneKind; trail: boolean }[] => flights(map).map((f) => ({ id: f.id, kind: f.kind, trail: !!f.trail }));

/** Every aircraft over a map at a moment. ground is the height of the runway. */
export function traffic(map: MapId, time: number, ground = 0): Plane[] {
  const out: Plane[] = map === 'valley' ? PARKED.map(([x, z, heading], i) => ({ id: `parked${i}`, kind: 'light', x, y: ground + STAND.light, z, heading, pitch: 0, roll: 0, speed: 0, gear: 1, power: 0, trail: false, fade: 1 })) : [];
  for (const f of flights(map)) {
    const every = f.every || f.track.length, t = (((time + f.from) % every) + every) % every; if (t > f.track.length) continue; const p = f.track.at(t), high = p.y - STAND[f.kind], s = f.look(p, high);
    out.push({ id: f.id, kind: f.kind, x: p.x, y: p.y + (map === 'valley' ? ground : 0), z: p.z, heading: p.heading, pitch: s.pitch ?? p.pitch + (p.speed > 30 ? 0.03 : 0), roll: p.roll, speed: p.speed, gear: s.gear, power: s.power, trail: !!f.trail, fade: f.every ? clamp(Math.min(t, f.track.length - t) / 7, 0, 1) : 1 });
  }
  return out;
}
/** Turns a point into a plane's own frame: forward, up and right of its middle. */
export function ofPlane(p: Plane, x: number, y: number, z: number): V3 {
  const dx = x - p.x, dy = y - p.y, dz = z - p.z, s = Math.sin(p.heading), c = Math.cos(p.heading), ahead = dx * s - dz * c, side = dx * c + dz * s, cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), f = ahead * cp + dy * sp, u = -ahead * sp + dy * cp, cr = Math.cos(p.roll), sr = Math.sin(p.roll);
  return [f, u * cr + side * sr, side * cr - u * sr];
}
/** Distance from a point to the body or the wings. */
export function planeDistance(p: Plane, x: number, y: number, z: number): number {
  const q = SIZE[p.kind]; if (Math.abs(x - p.x) > 90 || Math.abs(z - p.z) > 90) return 90; const [f, u, s] = ofPlane(p, x, y, z), over = (v: number, h: number) => Math.max(0, Math.abs(v) - h);
  const body = Math.hypot(over(f, q.long / 2 - q.r), Math.hypot(u, s) > q.r ? Math.hypot(u, s) - q.r : 0), wing = Math.hypot(over(f - q.wing + Math.abs(s) * q.sweep, q.chord / 2), over(u - q.up, 0.25), over(s, q.span / 2)), tail = Math.hypot(over(f + q.long / 2 - q.r, q.r), over(u - q.r * 1.6, q.r * 1.7), over(s, 0.3));
  return Math.min(body, wing, tail);
}
/** Rough air behind and under a plane: 0 is calm, 1 throws a small drone about. */
export function wake(planes: Plane[], x: number, y: number, z: number): number {
  let k = 0; for (const p of planes) { if (p.speed < 20) continue; const q = SIZE[p.kind], [f, u, s] = ofPlane(p, x, y, z); if (f > 0 || f < -q.long * 9) continue; k = Math.max(k, Math.max(0, 1 + f / (q.long * 9)) * Math.max(0, 1 - Math.abs(s) / (q.span * 0.7)) * Math.max(0, 1 - Math.abs(u + q.r) / (q.r * 6))); } return k;
}
