// Buildings and furniture as lists of boxes, pipes, rods and balls. The picture and the collisions use the same list, so what you see is what you hit.
import { Euler, Matrix4 } from 'three';

export type V3 = [number, number, number];
/** What a surface is made of. art is a painting on a wall, and its colour is the number of the picture. */
export type Skin = 'paint' | 'plaster' | 'wood' | 'boards' | 'tiles' | 'brick' | 'cloth' | 'steel' | 'gloss' | 'glass' | 'glow' | 'leaf' | 'rust' | 'sheet' | 'concrete' | 'pave' | 'shingle' | 'art';
export interface Face {
  skin: Skin; color: number; /** What a crash report calls it. */ label: string;
  /** Only drawn: you fly right through it. */ air?: boolean; /** Only there to bump into, because something else is drawn in its place. */ hidden?: boolean;
}
export type Shape =
  /** x and z are the middle, y is the underside. a turns it like a heading, tip lifts its north end, roll lifts its east side. */
  | { t: 'box'; x: number; y: number; z: number; w: number; h: number; d: number; a?: number; tip?: number; roll?: number }
  | { t: 'rod'; a: V3; b: V3; r: number; /** Radius at b, when it gets thinner or wider. */ r2?: number }
  /** Hollow and open at both ends. wall is how thick it is. */
  | { t: 'pipe'; a: V3; b: V3; r: number; r2?: number; wall: number }
  | { t: 'ball'; x: number; y: number; z: number; r: number; /** Height compared with the width. */ flat?: number }
  /** A wall or a floor in one piece, with openings: the picture of it. What you bump into are boxes. It runs along x or z, or lies flat. at is where it stands, u along it, v up (or z when it lies flat). */
  | { t: 'plate'; way: 'x' | 'z' | 'flat'; at: number; thick: number; u: [number, number]; v: [number, number]; holes: Hole[] };
export type Part = Face & Shape;

/** Makes a surface: what it is made of, its colour, and its name. */
export const face = (skin: Skin, color: number, label: string, more: Partial<Face> = {}): Face => ({ skin, color, label, ...more });
/** A box, given by its middle on the floor and its size. */
export const box = (f: Face, x: number, y: number, z: number, w: number, h: number, d: number, turn: { a?: number; tip?: number; roll?: number } = {}): Part => ({ ...f, t: 'box', x, y, z, w, h, d, ...turn });
/** A box, given by its edges. */
export const span = (f: Face, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Part => box(f, (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0);
export const rod = (f: Face, a: V3, b: V3, r: number, r2?: number): Part => ({ ...f, t: 'rod', a, b, r, ...(r2 === undefined ? {} : { r2 }) });
/** A rod that stands upright. */
export const post = (f: Face, x: number, y: number, z: number, h: number, r: number, r2?: number) => rod(f, [x, y, z], [x, y + h, z], r, r2);
export const pipe = (f: Face, a: V3, b: V3, r: number, wall: number, r2?: number): Part => ({ ...f, t: 'pipe', a, b, r, wall, ...(r2 === undefined ? {} : { r2 }) });
export const ball = (f: Face, x: number, y: number, z: number, r: number, flat?: number): Part => ({ ...f, t: 'ball', x, y, z, r, ...(flat ? { flat } : {}) });

/** Openings in a wall or a floor: from, to, low, high. */
export type Hole = [from: number, to: number, low: number, high: number];
/** An upright wall along x or z, with openings. They are measured along the wall in map coordinates. */
export function wall(look: Face, x1: number, z1: number, x2: number, z2: number, y0: number, y1: number, thick: number, holes: Hole[] = []): Part[] {
  const long = Math.abs(x2 - x1) > Math.abs(z2 - z1), [a, b] = long ? [Math.min(x1, x2), Math.max(x1, x2)] : [Math.min(z1, z2), Math.max(z1, z2)], c = long ? z1 : x1, f = { ...look, hidden: true }, out: Part[] = [{ ...look, air: true, t: 'plate', way: long ? 'x' : 'z', at: c, thick, u: [a, b], v: [y0, y1], holes }];
  const add = (p: number, q: number, lo: number, hi: number) => { if (q - p > 0.004 && hi - lo > 0.004) out.push(long ? span(f, p, q, lo, hi, c - thick / 2, c + thick / 2) : span(f, c - thick / 2, c + thick / 2, lo, hi, p, q)); };
  let at = a; for (const [p, q, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { add(at, p, y0, y1); add(p, q, y0, lo); add(p, q, hi, y1); at = q; } add(at, b, y0, y1); return out;
}
/** A wall with a different face on each side: first the one to the north or west, then the one to the south or east. */
export const wall2 = (f: [Face, Face], x1: number, z1: number, x2: number, z2: number, y0: number, y1: number, thick: number, holes: Hole[] = []): Part[] => {
  const long = Math.abs(x2 - x1) > Math.abs(z2 - z1), o = thick / 4; return [-1, 1].flatMap((s, i) => (long ? wall(f[i], x1, z1 + s * o, x2, z2 + s * o, y0, y1, thick / 2, holes) : wall(f[i], x1 + s * o, z1, x2 + s * o, z2, y0, y1, thick / 2, holes)));
};
/** A floor or a flat roof with openings, given as x0, x1, z0, z1. They must not lie side by side in z. */
export function slab(look: Face, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, holes: [number, number, number, number][] = []): Part[] {
  const f = { ...look, hidden: true }, out: Part[] = [{ ...look, air: true, t: 'plate', way: 'flat', at: (y0 + y1) / 2, thick: y1 - y0, u: [x0, x1], v: [z0, z1], holes }], add = (a: number, b: number, c: number, d: number) => { if (b - a > 0.004 && d - c > 0.004) out.push(span(f, a, b, y0, y1, c, d)); };
  let at = z0; for (const [a, b, c, d] of [...holes].sort((m, n) => m[2] - n[2])) { add(x0, x1, at, c); add(x0, a, c, d); add(b, x1, c, d); at = d; } add(x0, x1, at, z1); return out;
}
/** Moves things, and turns them to the right in quarter turns. */
export function put(x: number, y: number, z: number, turns: number, list: Part[]): Part[] {
  const n = ((turns % 4) + 4) % 4, go = (p: V3): V3 => { let [a, , b] = p; for (let i = 0; i < n; i++) [a, b] = [-b, a]; return [a + x, p[1] + y, b + z]; };
  return list.map((p) => {
    if (p.t === 'rod' || p.t === 'pipe') return { ...p, a: go(p.a), b: go(p.b) };
    if (p.t === 'plate') { // its two ends are turned like points, and the openings with them
      if (p.way === 'flat') { const c = [go([p.u[0], 0, p.v[0]]), go([p.u[1], 0, p.v[1]])], o = p.holes.map((h): Hole => { const q = [go([h[0], 0, h[2]]), go([h[1], 0, h[3]])]; return [Math.min(q[0][0], q[1][0]), Math.max(q[0][0], q[1][0]), Math.min(q[0][2], q[1][2]), Math.max(q[0][2], q[1][2])]; }); return { ...p, at: p.at + y, u: [Math.min(c[0][0], c[1][0]), Math.max(c[0][0], c[1][0])], v: [Math.min(c[0][2], c[1][2]), Math.max(c[0][2], c[1][2])], holes: o }; }
      const end = (u: number) => go(p.way === 'x' ? [u, 0, p.at] : [p.at, 0, u]), way = (p.way === 'x') === (n % 2 === 0) ? 'x' : 'z', k = way === 'x' ? 0 : 2, pair = (a: number, b: number): [number, number] => { const q = [end(a)[k], end(b)[k]]; return [Math.min(...q), Math.max(...q)]; };
      return { ...p, way, at: end(0)[2 - k], u: pair(...p.u), v: [p.v[0] + y, p.v[1] + y], holes: p.holes.map((h): Hole => [...pair(h[0], h[1]), h[2] + y, h[3] + y]) };
    } const [X, Y, Z] = go([p.x, p.y, p.z]); if (p.t === 'ball') return { ...p, x: X, y: Y, z: Z };
    const q = { ...p, x: X, y: Y, z: Z }; if (p.a || p.tip || p.roll) q.a = (p.a ?? 0) + (n * Math.PI) / 2; else if (n % 2) [q.w, q.d] = [p.d, p.w]; return q;
  });
}
/** The three directions of a turned box, as columns: its x, y and z. */
export function axes(p: { a?: number; tip?: number; roll?: number }): number[] { return new Matrix4().makeRotationFromEuler(new Euler(p.tip ?? 0, -(p.a ?? 0), p.roll ?? 0, 'YXZ')).elements.filter((_, i) => i < 12 && i % 4 < 3); }
export const isTurned = (p: { a?: number; tip?: number; roll?: number }) => !!(p.a || p.tip || p.roll);
