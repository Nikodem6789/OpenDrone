// Small helpers for building shapes and pictures in code.
import * as T from 'three';
import * as L from '../sim/layout';

export type V3 = [number, number, number];
export const M = (color: number, rough = 0.9, extra: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });
export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);

/** Pictures that did not turn out because the browser's graphics process stopped in the middle of painting. */
const undone = new Map<T.Texture, () => ImageData | HTMLCanvasElement>();
/** Paints them again. Call this when the graphics are back. */
export function repaint() { for (const [t, paint] of undone) { const px = paint(); if (px instanceof ImageData) { t.image = px; t.needsUpdate = true; undone.delete(t); } } }
/** A picture painted once. The pixels are kept as plain data, because a browser empties its canvases as well when the graphics chip stops. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const paint = () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; draw(g);
    try { const px = g.getImageData(0, 0, w, h); c.width = c.height = 0; return px; } catch { return c; } // Safari refuses while its graphics process is busy or gone
  };
  const px = paint(), t: T.Texture = new T.Texture(px); t.needsUpdate = true; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  if (!(px instanceof ImageData)) { undone.set(t, paint); t.addEventListener('dispose', () => undone.delete(t)); }
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export function rod(a: V3, b: V3, r: number, seg = 5) {
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(r, r, d.length(), seg, 1);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** Four-legged lattice tower. */
export function lattice(x: number, y: number, z: number, h: number, w0: number, w1: number, r: number, step: number) {
  const parts: T.BufferGeometry[] = [], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (i: number, t: number): V3 => { const w = w0 + (w1 - w0) * t; return [x + c[i % 4][0] * w, y + h * t, z + c[i % 4][1] * w]; };
  const n = Math.round(h / step);
  for (let i = 0; i < 4; i++) {
    parts.push(rod(at(i, 0), at(i, 1), r, 4));
    for (let k = 0; k < n; k++) parts.push(rod(at(i + (k % 2), k / n), at(i + ((k + 1) % 2), (k + 1) / n), r * 0.6, 3));
  }
  return parts;
}
/** A flat band that follows the ground, for roads and markings. */
export function strip(x1: number, z1: number, x2: number, z2: number, w: number, lift: number) {
  const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(len / 5));
  const g = new T.PlaneGeometry(w, len, Math.max(1, Math.round(w / 4)), n).rotateX(-Math.PI / 2).rotateY(Math.atan2(x2 - x1, z2 - z1)).translate((x1 + x2) / 2, 0, (z1 + z2) / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, L.terrain(p.getX(i), p.getZ(i)) + lift);
  g.computeVertexNormals(); return g;
}
/** Keeps flat things from flickering against the ground they lie on. */
export const lay = <Q extends T.Material>(m: Q, k: number): Q => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k * 2; return m; };

/** Noise that repeats without a seam. Red is soft blotches, green is fine grain, blue and alpha say which way the surface leans. */
let tile: T.DataTexture | null = null;
export function noiseTile(): T.DataTexture {
  if (tile) return tile;
  const n = 256, r = L.rng(12), grid = (c: number) => { const g = Float32Array.from({ length: c * c }, () => r()); return (x: number, y: number) => { const X = (x / n) * c, Y = (y / n) * c, i = Math.floor(X), j = Math.floor(Y), u = L.smooth(0, 1, X - i), v = L.smooth(0, 1, Y - j), q = (a: number, b: number) => g[(((b % c) + c) % c) * c + (((a % c) + c) % c)]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; }; };
  const soft = [4, 8, 16, 32].map(grid), fine = [32, 64, 128].map(grid), up = [12, 24, 48].map(grid), px = new Uint8Array(n * n * 4), high = (x: number, y: number) => up[0](x, y) * 0.55 + up[1](x, y) * 0.3 + up[2](x, y) * 0.15;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, a = soft[0](x, y) * 0.45 + soft[1](x, y) * 0.28 + soft[2](x, y) * 0.17 + soft[3](x, y) * 0.1, b = fine[0](x, y) * 0.35 + fine[1](x, y) * 0.35 + fine[2](x, y) * 0.3;
    px[o] = 255 * L.smooth(0.22, 0.78, a); px[o + 1] = 255 * L.smooth(0.18, 0.82, b); px[o + 2] = 128 + Math.max(-127, Math.min(127, (high(x + 1, y) - high(x - 1, y)) * 900)); px[o + 3] = 128 + Math.max(-127, Math.min(127, (high(x, y + 1) - high(x, y - 1)) * 900));
  }
  tile = new T.DataTexture(px, n, n, T.RGBAFormat); tile.wrapS = tile.wrapT = T.RepeatWrapping; tile.magFilter = T.LinearFilter; tile.minFilter = T.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = 4; tile.needsUpdate = true; return tile;
}
