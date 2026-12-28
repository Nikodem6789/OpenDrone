// Furniture, built around its own middle on the floor and facing south. put() moves and turns it.
import { ball, box, face, post, rod, span, type Face, type Part, type V3 } from './parts';
import { rng } from './noise';

const oak = 0xc89a63, dark = 0x6b4a33, white = 0xf4f2ec;
export const wood = (color: number, label: string) => face('wood', color, label);
/** Four straight legs under a top. */
const legs = (f: Face, w: number, d: number, h: number, r: number, y = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => post(f, i * (w / 2 - r * 1.6), y, j * (d / 2 - r * 1.6), h, r));

export function table(w: number, d: number, h: number, color = oak, label = 'a table'): Part[] { const f = wood(color, label); return [box(f, 0, h - 0.04, 0, w, 0.04, d), box(f, 0, h - 0.1, 0, w - 0.16, 0.06, d - 0.16), ...legs(f, w, d, h - 0.04, 0.028)]; }
export function chair(color = 0xe9e4d8): Part[] { const f = face('paint', color, 'a chair'), l = wood(oak, 'a chair'); return [box(f, 0, 0.44, 0, 0.44, 0.04, 0.42), box(f, 0, 0.66, -0.2, 0.42, 0.2, 0.025), ...legs(l, 0.42, 0.42, 0.44, 0.015), ...[-1, 1].map((s) => post(l, s * 0.19, 0.46, -0.2, 0.4, 0.012))]; }
export function stool(color = 0x3b4a52): Part[] { const f = face('steel', color, 'a bar stool'); return [post(wood(oak, 'a bar stool'), 0, 0.66, 0, 0.04, 0.17), ...[0, 1, 2, 3].map((i) => { const a = i * 1.5708 + 0.785; return rod(f, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2] as V3, [Math.cos(a) * 0.1, 0.66, Math.sin(a) * 0.1] as V3, 0.011); })]; }
export function sofa(w: number, color: number, label = 'the sofa'): Part[] {
  const f = face('cloth', color, label), n = Math.max(1, Math.round((w - 0.4) / 0.85)), c = (w - 0.42) / n; return [box(f, 0, 0.13, 0.02, w, 0.27, 0.9), box(f, 0, 0.4, -0.35, w - 0.36, 0.44, 0.2, { tip: 0.1 }), ...[-1, 1].map((s) => box(f, s * (w / 2 - 0.1), 0.4, 0.02, 0.2, 0.22, 0.88)), ...Array.from({ length: n }, (_, i) => box(f, -((n - 1) * c) / 2 + i * c, 0.4, 0.09, c - 0.02, 0.13, 0.7)), ...legs(wood(dark, label), w - 0.1, 0.8, 0.13, 0.02)];
}
export function cushion(x: number, y: number, z: number, color: number, a = 0): Part { return box(face('cloth', color, 'a cushion'), x, y, z, 0.42, 0.4, 0.13, { a, tip: 0.35 }); }
export function bed(w: number, l: number, blanket: number, frame = oak): Part[] {
  const f = wood(frame, 'the bed'), c = (color: number) => face('cloth', color, 'the bed'), n = w > 1.3 ? 2 : 1; return [box(f, 0, 0.14, 0, w, 0.16, l), box(f, 0, 0, -l / 2 + 0.03, w, 1.02, 0.06), box(c(white), 0, 0.3, 0.03, w - 0.05, 0.2, l - 0.12), box(c(blanket), 0, 0.31, l * 0.14, w + 0.02, 0.225, l * 0.7), ...Array.from({ length: n }, (_, i) => box(c(white), (i - (n - 1) / 2) * (w / n), 0.5, -l / 2 + 0.32, (w / n) * 0.8, 0.12, 0.4, { tip: 0.12 })), ...legs(f, w, l, 0.14, 0.035)];
}
/** Open shelves. fill says for every compartment, row by row from the bottom, what is in it: b books, t things, anything else is empty and open to the other side. */
export function shelf(w: number, h: number, d: number, rows: string[], color = oak, seed = 3, back = false): Part[] {
  const f = wood(color, 'the shelf'), r = rng(seed), n = rows[0].length, cw = w / n, ch = h / rows.length, out: Part[] = [], tones = [0xb8432f, 0x2f5d8a, 0xe0b040, 0x3d7a5a, 0xf0e6d2, 0x6a4a7a, 0x22303c, 0xd98a5a];
  for (let i = 0; i <= n; i++) out.push(box(f, -w / 2 + i * cw, 0, 0, 0.025, h, d)); for (let i = 0; i <= rows.length; i++) out.push(box(f, 0, Math.max(0, i * ch - 0.0125), 0, w, 0.025, d)); if (back) out.push(box(f, 0, 0, -d / 2 + 0.006, w, h, 0.012));
  rows.forEach((row, j) => [...row].forEach((k, i) => {
    const x0 = -w / 2 + i * cw + 0.02, x1 = x0 + cw - 0.04, y = j * ch + 0.0125;
    if (k === 'b') for (let x = x0; x < x1 - 0.03;) { const t = 0.022 + r() * 0.035, q = Math.min(ch - 0.06, 0.18 + r() * 0.13); if (x + t > x1) break; out.push(box(face('plaster', tones[Math.floor(r() * tones.length)], 'some books'), x + t / 2, y, -d * 0.08, t - 0.003, q, Math.min(d - 0.06, 0.2))); x += t; if (r() > 0.93) x += 0.05; }
    if (k === 't') { const x = (x0 + x1) / 2, c = tones[Math.floor(r() * tones.length)]; if (r() > 0.5) out.push(ball(face('gloss', c, 'a vase'), x, y + 0.09, 0, 0.09), post(face('gloss', c, 'a vase'), x, y + 0.14, 0, 0.09, 0.035, 0.05)); else out.push(box(face('plaster', c, 'a box'), x, y, 0, Math.min(0.26, cw - 0.1), 0.16, d * 0.6)); }
  })); return out;
}
/** Rubber plant, monstera or whatever it is: a pot with leaves. */
export function plant(h: number, seed = 1, pot = 0xd8d2c4): Part[] { const r = rng(seed), leaf = face('leaf', 0x4c8a4a, 'a plant'), k = h / 1.3, out: Part[] = [post(face('gloss', pot, 'a plant pot'), 0, 0, 0, 0.3 * k, 0.13 * k, 0.18 * k), post(wood(dark, 'a plant'), 0, 0.28 * k, 0, h * 0.5, 0.014 * k)]; for (let i = 0; i < 9; i++) { const a = r() * 6.283, q = (0.08 + r() * 0.2) * k, y = h * (0.42 + (i / 9) * 0.5); out.push(ball(leaf, Math.cos(a) * q, y, Math.sin(a) * q, (0.1 + r() * 0.09) * k, 0.75)); } return out; }
export function lamp(h = 1.55, color = 0xffd9a0): Part[] { const f = face('steel', 0x3a3d40, 'a lamp'); return [post(f, 0, 0, 0, 0.025, 0.15), post(f, 0, 0, 0, h, 0.012), rod(face('glow', color, 'a lamp'), [0, h - 0.02, 0], [0, h + 0.24, 0], 0.2, 0.13)]; }
/** Hangs from the ceiling: y is where it is fixed. */
export function pendant(drop: number, color = 0xffd9a0, r = 0.19, shade = 0x2f3437): Part[] { const f = face('paint', shade, 'a lamp'); return [rod(f, [0, 0, 0], [0, -drop, 0], 0.006), rod(f, [0, -drop, 0], [0, -drop - r * 0.75, 0], r * 0.25, r), ball(face('glow', color, 'a lamp'), 0, -drop - r * 0.7, 0, r * 0.42)]; }
/** A picture on a wall that faces south. n: which one, 0 to 7. */
export function picture(w: number, h: number, n: number, frame = 0x2c2a28): Part[] { return [box(face('paint', frame, 'a picture'), 0, 0, 0.012, w, h, 0.024), box(face('art', n, 'a picture', { air: true }), 0, 0.05, 0.027, w - 0.1, h - 0.1, 0.004)]; }
export function curtain(w: number, h: number, color: number): Part[] { const f = face('cloth', color, 'a curtain'), n = Math.max(2, Math.round(w / 0.085)); return Array.from({ length: n }, (_, i) => post(f, -w / 2 + (i + 0.5) * (w / n), 0, i % 2 ? 0.018 : -0.018, h, (w / n) * 0.62)); }
/** Kitchen units: w wide, with a worktop and doors. */
export function units(w: number, color: number, top = oak, label = 'the kitchen'): Part[] {
  const f = face('paint', color, label), n = Math.max(1, Math.round(w / 0.6)), c = w / n, grip = face('steel', 0x9aa0a4, label); return [box(face('paint', 0x4a4d4c, label), 0, 0, -0.03, w - 0.02, 0.1, 0.52), box(f, 0, 0.1, 0, w, 0.76, 0.58), box(wood(top, label), 0, 0.86, 0.01, w + 0.03, 0.04, 0.64), ...Array.from({ length: n }, (_, i) => [box(f, -w / 2 + (i + 0.5) * c, 0.13, 0.3, c - 0.012, 0.7, 0.02), box(grip, -w / 2 + (i + 0.5) * c, 0.77, 0.318, c * 0.45, 0.014, 0.018)]).flat()];
}
export function wallUnits(w: number, color: number): Part[] { const f = face('paint', color, 'a cupboard'), n = Math.max(1, Math.round(w / 0.6)), c = w / n; return [box(f, 0, 0, 0, w, 0.68, 0.34), ...Array.from({ length: n }, (_, i) => box(f, -w / 2 + (i + 0.5) * c, 0.01, 0.18, c - 0.012, 0.66, 0.018))]; }
export const rug = (color: number, w: number, d: number, border = 0xf0e6d2): Part[] => [box(face('cloth', border, 'a rug', { air: true }), 0, 0, 0, w, 0.012, d), box(face('cloth', color, 'a rug', { air: true }), 0, 0, 0, w - 0.16, 0.016, d - 0.16)];
/** A ladder that leans north: from the floor at its foot up to y. */
export function ladder(h: number, lean: number, w = 0.42, color = oak): Part[] { const f = wood(color, 'a ladder'), n = Math.floor(h / 0.28), out: Part[] = [-1, 1].map((s) => rod(f, [(s * w) / 2, 0, 0], [(s * w) / 2, h, -lean], 0.02)); for (let i = 1; i <= n; i++) { const t = (i * 0.28) / h; if (t > 0.98) break; out.push(rod(f, [-w / 2, h * t, -lean * t], [w / 2, h * t, -lean * t], 0.014)); } return out; }
export function bottle(color: number, h = 0.26): Part[] { const f = face('gloss', color, 'a bottle'); return [post(f, 0, 0, 0, h * 0.62, h * 0.14), post(f, 0, h * 0.6, 0, h * 0.4, h * 0.13, h * 0.05)]; }
/** A frame around an opening in a wall, along x. */
export function trim(x0: number, x1: number, y0: number, y1: number, deep: number, color = white, sill = false): Part[] { const f = color === white ? face('paint', white, 'a frame') : wood(color, 'a frame'), t = 0.05; return [span(f, x0 - t, x0, y0, y1 + t, -deep / 2, deep / 2), span(f, x1, x1 + t, y0, y1 + t, -deep / 2, deep / 2), span(f, x0, x1, y1, y1 + t, -deep / 2, deep / 2), ...(sill ? [span(f, x0 - t, x1 + t, y0 - 0.04, y0, -deep / 2 - 0.02, deep / 2 + 0.05)] : [])]; }
