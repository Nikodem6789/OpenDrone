// The old works: a factory that nobody needs any more, and the best place to fly for miles. It stands on level ground at height 0.
import { ball, box, face, pipe, post, put, rod, span, wall, type Face, type Hole, type Part, type V3 } from './parts';
import { fbm, noise, rng, smooth } from './noise';
import { CIRCLE } from './zones';
import type { Gap, MapDef, Woods } from './maps';

const E = Math.PI / 2, circle = (x: number, z: number, r: number, i: number, n: number, y = 0): V3 => [x + Math.cos((i / n) * 6.28319) * r, y, z + Math.sin((i / n) * 6.28319) * r];
const brick = face('brick', 0xc08468, 'a brick wall'), old = face('concrete', 0xb4b0a4, 'a concrete wall'), beam = face('rust', 0xa8714f, 'a steel beam'), tin = face('sheet', 0x9fb0b3, 'a metal roof'), rail = face('rust', 0xb98a52, 'a railing'), glass = face('glass', 0x9fc0b8, 'an old window');
const art = (n: number): Face => face('art', n, 'a painting', { air: true });

// ---- The hall: two naves under a roof like the teeth of a saw, with holes in it.
export const HALL = { x0: -20, x1: 20, z0: -88, z1: -28, high: 11, bay: 10, rise: 3.6 };
/** Which roof panels are still there, from south to north and from west to east. */
const ROOF = [[1, 1, 1, 1], [1, 0, 1, 1], [0, 0, 1, 1], [1, 1, 0, 1], [1, 1, 0, 0], [1, 1, 1, 1]], SKY = [[1, 1, 1, 1], [0, 0, 1, 1], [0, 1, 1, 1], [1, 1, 0, 0], [1, 1, 1, 1]];
/** Which side windows still have glass, for the west side and for the east side. */
const PANES = [[0, 1, 0, 1, 1, 0], [1, 0, 1, 0, 0, 1]];
function hall(): Part[] {
  const H = HALL, out: Part[] = [], tip = Math.atan2(H.rise, H.bay), long = Math.hypot(H.rise, H.bay), up = (k: number): V3 => [0, Math.cos(tip) * k, Math.sin(tip) * k];
  const gates: Hole[] = [[-14, -6, 0, 6.2], [6, 14, 0, 6.2]], high: Hole[] = [[-14, -6, 7.5, 10.2], [6, 14, 7.5, 10.2]];
  out.push(...wall(brick, -20, -28, 20, -28, 0, 6.9, 0.4, gates), ...wall(brick, -20, -28, 20, -28, 6.9, H.high, 0.4, high), ...wall(brick, -20, -88, 20, -88, 0, 6.9, 0.4, [gates[0], [5.6, 10.4, 0, 4], [12.4, 15.4, 0, 3.6]]), ...wall(brick, -20, -88, 20, -88, 6.9, H.high + H.rise, 0.4, high));
  for (const z of [-28, -88]) out.push(box(old, 0, 6.75, z, 40.5, 0.3, 0.52)); for (const z of [-28, -88]) for (const x of [-10, 10]) { for (const s of [-1.35, 1.35]) if (z === -28 || s < 0) out.push(rod(beam, [x + s, 7.5, z], [x + s, 10.2, z], 0.05)); if (z === -28 || x < 0) out.push(box(beam, x, 6.2, z, 8.8, 0.35, 0.6)); }
  for (let i = 0; i < 6; i++) {
    const z = -28 - H.bay * i, mid = z - H.bay / 2, y = H.high + H.rise / 2;
    for (const [k, x] of [-20, 20].entries()) {
      out.push(...wall(brick, x, z - H.bay, x, z, 0, H.high, 0.4, [[z - 9, z - 1, 2.6, 8.8]])); const n = up(-1.36); out.push(box(tin, x, y + n[1] - 1.25, mid + n[2], 0.2, 2.5, long, { tip }));
      if (PANES[k][i]) out.push(span(glass, x - 0.03, x + 0.03, 2.6, 8.8, z - 9, z - 1)); for (const q of [3.67, 6.33]) out.push(rod(beam, [x, 2.6, z - q], [x, 8.8, z - q], 0.05)); if (PANES[k][i] || i % 3 === 0) out.push(rod(beam, [x, 5.7, z - 9], [x, 5.7, z - 1], 0.05));
    }
    for (const x of [-19.55, 0, 19.55]) out.push(box(beam, x, 0, z - H.bay + (i === 5 ? 0.5 : 0), 0.45, H.high, 0.45)); if (i < 5) out.push(box(beam, 0, H.high - 0.55, z - H.bay, 39.4, 0.55, 0.3));
    for (const x of [-19.9, -10, 0, 10, 19.9]) { const n = up(-0.24); out.push(box(beam, x, y + n[1] - 0.16, mid + n[2], 0.2, 0.32, long, { tip })); }
    for (let k = 0; k < 4; k++) {
      const x = -15 + k * 10; if (ROOF[i][k]) out.push(box(tin, x, y - 0.06, mid, 10.02, 0.12, long + 0.25, { tip })); else for (const s of [-0.18, 0.2]) { const q = [mid - Math.cos(tip) * long * s, y + Math.sin(tip) * long * s]; out.push(rod(beam, [x - 5, q[1], q[0]], [x + 5, q[1], q[0]], 0.06)); }
      if (i === 5) continue; const e = z - H.bay; out.push(rod(beam, [x - 5, H.high + H.rise - 0.1, e], [x + 5, H.high + H.rise - 0.1, e], 0.1)); if (SKY[i][k]) out.push(span(glass, x - 4.95, x + 4.95, H.high, H.high + H.rise - 0.15, e - 0.03, e + 0.03)); for (const s of [-1.67, 1.67]) if (SKY[i][k]) out.push(rod(beam, [x + s, H.high, e], [x + s, H.high + H.rise, e], 0.04));
    }
  }
  return out;
}
function inside(): Part[] {
  const crane = face('paint', 0xd6a32a, 'the old crane'), machine = face('paint', 0x5f8f86, 'an old machine'), tank = face('rust', 0xb98058, 'a tank'), grey = face('steel', 0x8b9396, 'a pipe'), deck = face('steel', 0x7a7f80, 'a walkway'), out: Part[] = [];
  // The crane runs along the west nave, and its chain still hangs down.
  for (const x of [-19.1, -0.7]) out.push(box(crane, x, 8.1, -58, 0.35, 0.5, 59)); for (const z of [-62.7, -61.3]) out.push(box(crane, -9.9, 8.6, z, 18.6, 0.75, 0.3)); out.push(box(crane, -8, 9.35, -62, 1.8, 0.6, 2), rod(face('steel', 0x55504a, 'a chain'), [-8, 8.6, -62], [-8, 3.9, -62], 0.045), ball(crane, -8, 3.65, -62, 0.32));
  // Generators along the west wall.
  for (const [i, z] of [-41, -52, -73].entries()) out.push(box(old, -16.2, 0, z, 3.6, 0.8, 7), rod(machine, [-16.2, 2.25, z - 2.6], [-16.2, 2.25, z + 1.4], 1.45), rod(machine, [-16.2, 2.25, z + 1.4], [-16.2, 2.25, z + 3.1], 0.95), box(machine, -16.2, 0.8, z - 0.6, 2.2, 1, 4.2), post(grey, -16.2, 3.6, z - 1.5, 4.5 + i * 0.4, 0.2), rod(grey, [-16.2, 8.1 + i * 0.4, z - 1.5], [-19.7, 8.1 + i * 0.4, z - 1.5], 0.2));
  // Tanks along the east wall, with a walkway in front of them.
  for (const z of [-41, -47.5, -54]) out.push(post(tank, 15.8, 0.5, z, 5.4, 1.9), ball(tank, 15.8, 5.9, z, 1.9, 0.4), ...[0, 1, 2, 3].map((i) => { const p = circle(15.8, z, 1.6, i + 0.5, 4); return post(beam, p[0], 0, p[2], 0.6, 0.12); }), post(grey, 15.8, 6.4, z, 1.4, 0.16)); out.push(rod(grey, [15.8, 7.8, -41], [15.8, 7.8, -58], 0.16));
  out.push(span(deck, 11.7, 13, 4, 4.1, -57, -38)); for (const x of [11.75, 12.95]) { out.push(rod(rail, [x, 5.1, -57], [x, 5.1, -38], 0.035), rod(rail, [x, 4.6, -57], [x, 4.6, -38], 0.025)); for (let z = -57; z <= -38; z += 4.75) out.push(post(rail, x, 0, z, 5.1, 0.045)); }
  // The upper floor in the north east, with the control room on it.
  out.push(span(old, 4, 19.7, 4.4, 4.7, -87.7, -76)); for (const x of [4.4, 11.6]) for (const z of [-76.4, -82]) out.push(box(old, x, 0, z, 0.45, 4.4, 0.45)); out.push(rod(rail, [4.1, 5.7, -76.1], [19.6, 5.7, -76.1], 0.04), rod(rail, [4.1, 5.7, -87.6], [4.1, 5.7, -76.1], 0.04)); for (let x = 4.1; x < 19.7; x += 2.58) out.push(post(rail, x, 4.7, -76.1, 1, 0.04)); for (let z = -87.4; z < -77; z += 2.6) out.push(post(rail, 4.1, 4.7, z, 1, 0.04));
  const room = face('plaster', 0xc9c3a6, 'the control room'); out.push(...wall(room, 12.4, -80.6, 19.7, -80.6, 4.7, 7.4, 0.15, [[13.2, 18.8, 5.6, 7]]), ...wall(room, 12.4, -87.7, 12.4, -80.6, 4.7, 7.4, 0.15, [[-86, -84.9, 4.7, 6.8], [-84, -81.4, 5.6, 7]]), span(room, 12.3, 19.7, 7.4, 7.55, -87.7, -80.5), box(face('steel', 0x6f7f7a, 'the control desk'), 16, 4.7, -82.1, 5, 0.85, 0.8));
  // What fell from the roof, and what was left behind.
  for (const [x, z, w, d, a, tip, roll, y] of [[-8.4, -50.5, 3.4, 5.2, 0.5, 0.16, 0.1, 0.35], [-5.6, -47.2, 2.6, 4, -0.6, -0.12, 0.2, 0.3], [-12.2, -55.6, 2.2, 3.4, 1.1, 0.25, -0.1, 0.4], [5.2, -63, 3, 4.4, 0.25, 0.14, -0.12, 0.35], [12.5, -72.6, 3.2, 3.8, -0.9, 0.12, 0.2, 0.4]]) out.push(box({ ...tin, label: 'a roof panel' }, x, y, z, w, 0.09, d, { a, tip, roll })); out.push(rod(beam, [-10.5, 0.15, -45.5], [-5.5, 3.2, -52.5], 0.13));
  const drum = (x: number, z: number, c: number) => post(face('paint', c, 'a barrel'), x, 0, z, 0.88, 0.3); out.push(drum(-2.2, -32, 0x9c3f2c), drum(-1.5, -32.4, 0x35618a), drum(-1.9, -31.3, 0xc7922a), drum(17.4, -32, 0x35618a), drum(17.9, -32.8, 0x9c3f2c), drum(2.4, -70, 0xc7922a), drum(3, -70.6, 0x9c3f2c), drum(-2.6, -84, 0x4e7a4a));
  const crate = face('wood', 0xb08a58, 'a crate'); out.push(box(crate, 2.6, 0, -34, 1.3, 1.1, 1.3), box(crate, 2.7, 1.1, -34.1, 1, 0.9, 1), box(crate, 4.1, 0, -34.4, 1.2, 0.9, 1.1), box(crate, -3.4, 0, -82, 1.3, 1.1, 1.3)); for (const [x, z] of [[-10, -38], [10, -38], [10, -58], [-10, -78], [10, -78]]) out.push(rod(beam, [x, 10.4, z], [x, 9.2, z], 0.02), rod(face('paint', 0x3f6b5a, 'a lamp'), [x, 9.25, z], [x, 8.85, z], 0.1, 0.42));
  return out;
}

// ---- Silos on legs, with a covered walkway across their tops.
const SILOS = [-36, -47.6, -59.2, -70.8];
function silos(): Part[] {
  const f = face('concrete', 0xbdb7a6, 'a silo'), leg = face('concrete', 0x9b968a, 'a silo leg'), way = face('sheet', 0x8fa3a0, 'the walkway'), out: Part[] = [];
  for (const z of SILOS) { out.push(post(f, -46, 6.4, z, 12.6, 4.2), post(f, -46, 3.6, z, 2.8, 0.7, 4.1)); for (let i = 0; i < 6; i++) { const p = circle(-46, z, 3.8, i + 0.5, 6); out.push(post(leg, p[0], 0, p[2], 6.6, 0.3)); } }
  const windows: Hole[] = SILOS.map((z) => [z - 1.9, z + 1.9, 20.2, 21.9]); out.push(span(way, -47.9, -44.1, 19, 19.25, -75.4, -31.4), span(way, -48, -44, 22.6, 22.75, -75.6, -31.2), ...[-47.85, -44.15].flatMap((x) => wall(way, x, -75.4, x, -31.4, 19.25, 22.6, 0.1, windows)));
  out.push(box(way, -51.6, 0, -76.6, 3.4, 28, 3.4), box(way, -51.6, 28, -76.6, 4, 0.3, 4)); return out;
}

// ---- A slanted conveyor bridge you can fly up through, and the tower it leads to.
const BELT = { x: 32, z0: -10, z1: -58, y0: 0.9, y1: 16.9, wide: 3.7, high: 3.5 };
/** Height of its floor at a point along the way. */
const beltY = (z: number) => BELT.y0 + ((z - BELT.z0) / (BELT.z1 - BELT.z0)) * (BELT.y1 - BELT.y0);
function conveyor(): Part[] {
  const B = BELT, shell = face('sheet', 0xa88a5a, 'the conveyor bridge'), tip = Math.atan2(B.y1 - B.y0, B.z0 - B.z1), long = Math.hypot(B.y1 - B.y0, B.z0 - B.z1), out: Part[] = [], c = Math.cos(tip), s = Math.sin(tip);
  /** A box in the bridge: how far along, how high above its floor, how far to the side. */
  const add = (f: Face, along: number, up: number, side: number, w: number, h: number, l: number) => out.push(box(f, B.x + side, B.y0 + along * s + up * c - h / 2, B.z0 - along * c + up * s, w, h, l, { tip }));
  add(shell, long / 2, -0.1, 0, B.wide + 0.3, 0.2, long); add(shell, long / 2, B.high + 0.06, 0, B.wide + 0.3, 0.12, long);
  const n = 10, step = long / n; for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const side = (k * (B.wide + 0.12)) / 2, at = step * (i + 0.5); if ((i * 3 + (k > 0 ? 1 : 0)) % 7 !== 2) add(shell, at, 0.6, side, 0.1, 1.2, step - 0.04); add(shell, at, B.high - 0.25, side, 0.1, 0.5, step); if ((i + (k > 0 ? 2 : 0)) % 5 === 1) add(shell, at, 2.1, side, 0.1, 1.9, step - 0.3); }
  for (let i = 0; i <= n; i++) { const a = step * i; for (const k of [-1, 1]) { const x = B.x + (k * (B.wide + 0.2)) / 2, p = (u: number): V3 => [x, B.y0 + a * s + u * c, B.z0 - a * c + u * s]; out.push(rod(beam, p(0), p(B.high), 0.09)); } }
  for (const t of [0.34, 0.6, 0.86]) { const z = B.z0 + (B.z1 - B.z0) * t, y = beltY(z) - 0.2; for (const k of [-1, 1]) out.push(rod(beam, [B.x + k * 1.7, y, z], [B.x + k * 3, 0, z], 0.17)); out.push(rod(beam, [B.x - 2.4, y * 0.46, z], [B.x + 2.4, y * 0.46, z], 0.1), rod(beam, [B.x - 2.5, y * 0.42, z], [B.x + 1.75, y * 0.95, z], 0.07)); }
  const X = [28, 36], Z = [-66.4, -58.4], F = face('concrete', 0xaaa598, 'the conveyor tower'); for (const x of X) for (const z of Z) out.push(box(F, x, 0, z, 0.55, 27, 0.55)); out.push(span(F, 27.7, 36.3, 16.3, 16.7, -66.7, -58.7), span(F, 27.7, 36.3, 23, 23.3, -66.7, -58.1), span(F, 27.7, 36.3, 26.8, 27.1, -66.7, -58.1));
  for (const [a, b] of [[0, 8], [8, 16.2]]) { for (const x of X) out.push(rod(beam, [x, a, Z[0]], [x, b, Z[1]], 0.08), rod(beam, [x, a, Z[1]], [x, b, Z[0]], 0.08)); out.push(rod(beam, [X[0], a, Z[0]], [X[1], b, Z[0]], 0.08)); for (const z of Z) out.push(rod(beam, [X[0], b, z], [X[1], b, z], 0.1)); }
  const skin = { ...tin, label: 'the conveyor tower' }; out.push(...wall(skin, 28, -58.4, 36, -58.4, 16.7, 23, 0.1, [[29.8, 34.2, 16.7, 21.6]]), ...wall(skin, 28, -66.4, 36, -66.4, 23.3, 26.8, 0.1, [[30, 34, 24.2, 26]]), ...wall(skin, 28, -66.4, 28, -58.4, 16.7, 23, 0.1, [[-65, -60, 17.8, 22]])); return out;
}

// ---- The cooling tower: in at the top, out between its legs.
export const TOWER = { x: 70, z: -80, legs: 20, foot: 18.4, high: 6.5 };
const SHELL: [y: number, r: number][] = [[6.5, 17.2], [14, 14.5], [22, 12.3], [30, 11], [36.5, 10.7], [42.5, 11], [48, 11.7]];
function tower(): Part[] {
  const f = face('concrete', 0xc3bfb2, 'the cooling tower'), t = TOWER, out: Part[] = [], at = (r: number, i: number, y: number): V3 => circle(t.x, t.z, r, i, t.legs, y);
  for (let i = 0; i < SHELL.length - 1; i++) { const [a, b] = [SHELL[i], SHELL[i + 1]]; out.push(pipe(f, [t.x, a[0], t.z], [t.x, b[0], t.z], a[1], 0.45, b[1])); }
  for (let i = 0; i < t.legs; i++) for (const s of [-0.5, 0.5]) out.push(rod({ ...f, label: 'a leg of the cooling tower' }, at(t.foot, i, 0), at(17, i + s, 6.6), 0.27)); out.push(pipe({ ...f, label: 'the basin' }, [t.x, 0, t.z], [t.x, 0.45, t.z], 15.6, 0.4)); return out;
}

// ---- Everything else that stands around.
function yard(): Part[] {
  const out: Part[] = [], tank = face('rust', 0xc08a60, 'the water tower'), W = { x: 57, z: -25 };
  out.push(post(tank, W.x, 18, W.z, 6.6, 4.2), post(tank, W.x, 15.8, W.z, 2.2, 0.6, 4.1), post(tank, W.x, 24.6, W.z, 2.2, 4.5, 0.2), post(tank, W.x, 0, W.z, 16, 0.32)); for (let i = 0; i < 6; i++) { out.push(rod(beam, circle(W.x, W.z, 5.6, i, 6), circle(W.x, W.z, 3.8, i, 6, 18.4), 0.17)); for (const [y, r] of [[6, 5.02], [12, 4.42]]) out.push(rod(beam, circle(W.x, W.z, r, i, 6, y), circle(W.x, W.z, r, i + 1, 6, y), 0.07)); }
  // The chimney, with its painted top.
  const C = { x: 32, z: -108 }, k = (y: number) => 2.6 - (y / 64) * 1; out.push(post(face('brick', 0xb8785e, 'the chimney'), C.x, 0, C.z, 52, k(0), k(52))); for (let i = 0; i < 4; i++) out.push(post(face('paint', i % 2 ? 0xe9e4d8 : 0xb8392e, 'the chimney'), C.x, 52 + i * 3, C.z, 3, k(52 + i * 3), k(55 + i * 3)));
  // The frame of an old gas holder.
  const G = { x: -64, z: -112, r: 15, n: 14 }, iron = face('rust', 0x7c5a4a, 'the gas holder'); for (let i = 0; i < G.n; i++) { out.push(rod(iron, circle(G.x, G.z, G.r, i, G.n), circle(G.x, G.z, G.r, i, G.n, 22), 0.28)); for (const y of [8, 15, 21.8]) out.push(rod(iron, circle(G.x, G.z, G.r, i, G.n, y), circle(G.x, G.z, G.r, i + 1, G.n, y), 0.17)); if (i % 3 === 0) out.push(rod(iron, circle(G.x, G.z, G.r, i, G.n, 8), circle(G.x, G.z, G.r, i + 1, G.n, 15), 0.06), rod(iron, circle(G.x, G.z, G.r, i + 1, G.n, 8), circle(G.x, G.z, G.r, i, G.n, 15), 0.06)); }
  out.push(post(face('rust', 0x8f6047, 'the gas holder'), G.x, 0, G.z, 2.6, 13.4), ball(face('rust', 0x8f6047, 'the gas holder'), G.x, 2.6, G.z, 13.4, 0.14));
  // Concrete pipes to fly through.
  for (const x of [8.4, 12.8, 17.2]) out.push(pipe(face('concrete', 0xc0bcb0, 'a concrete pipe'), [x, 1.95, -13], [x + 3.4, 1.95, -13], 1.95, 0.2)); out.push(rod(face('concrete', 0xb5b0a4, 'a concrete pipe'), [22.6, 0.6, -17.4], [26, 0.6, -17], 0.6), rod(face('concrete', 0xb5b0a4, 'a concrete pipe'), [22.4, 0.6, -18.8], [25.8, 0.6, -18.4], 0.6));
  // Pipes on stilts from the hall to the silos.
  const heat = face('steel', 0xa9b0ae, 'a heating pipe'); for (const z of [-30.4, -31.6]) out.push(rod(heat, [-20, 6.4, z], [-46, 6.4, z], 0.38)); for (const x of [-25, -32, -39]) out.push(box(old, x, 0, -31, 0.35, 5.6, 0.35), box(old, x, 5.6, -31, 0.4, 0.4, 2.6));
  // A siding with three wagons. The doors of the first one are open.
  const R = 31, iron2 = face('rust', 0x6d4a3a, 'the rails'), wagon = face('sheet', 0x9a4434, 'a wagon'), under = face('steel', 0x3b3a38, 'a wagon'); for (const s of [-0.72, 0.72]) out.push(span(iron2, -70, 64, 0, 0.14, R + s - 0.04, R + s + 0.04));
  const wheels = (x: number) => [-3.6, -2, 2, 3.6].flatMap((d) => [-0.75, 0.75].map((s) => rod(under, [x + d, 0.55, R + s - 0.06], [x + d, 0.55, R + s + 0.06], 0.45)));
  out.push(...wheels(-15), span(under, -20, -10, 0.95, 1.2, R - 1.35, R + 1.35), ...[-1.4, 1.4].flatMap((s) => wall(wagon, -20, R + s, -10, R + s, 1.2, 3.9, 0.08, [[-16.7, -13.3, 1.2, 3.75]])), span(wagon, -20.05, -19.95, 1.2, 3.9, R - 1.4, R + 1.4), span(wagon, -10.05, -9.95, 1.2, 3.9, R - 1.4, R + 1.4), span(wagon, -20.1, -9.9, 3.9, 4, R - 1.5, R + 1.5));
  out.push(...wheels(-2), span(under, -7, 3, 0.95, 1.2, R - 1.35, R + 1.35), ...[-0.62, 0.62].map((s) => rod(face('concrete', 0xb9b4a6, 'a concrete pipe'), [-6, 1.8, R + s], [2.2, 1.8, R + s], 0.6)), ...wheels(12), span(under, 7, 17, 0.95, 1.2, R - 1.1, R + 1.1), rod(face('rust', 0x5f6e74, 'a tank wagon'), [7.4, 2.6, R], [16.6, 2.6, R], 1.35), post(face('rust', 0x5f6e74, 'a tank wagon'), 12, 3.8, R, 0.45, 0.4));
  // A wall to paint on.
  out.push(...wall(old, -34, -20, -24, -20, 0, 3, 0.3), ...wall(old, 14, 20, 24, 20, 0, 2.6, 0.3));
  return out;
}
const paintings = (): Part[] => [span(art(0), -5.6, 5.6, 1, 6.4, -27.79, -27.77), span(art(1), 14.4, 19.4, 0.4, 3.4, -27.79, -27.77), span(art(2), -19.6, -14.5, 0.5, 4, -27.79, -27.77), span(art(3), -33.4, -24.6, 0.4, 2.8, -19.84, -19.82), span(art(4), 14.6, 23.4, 0.3, 2.4, 19.82, 19.84), ...put(0, 0, 0, 0, [span(art(1), -19.79, -19.77, 0.3, 2.5, -37, -29.6), span(art(2), 19.77, 19.79, 0.3, 2.5, -66, -59)])];
const ground = (): Part[] => { const pave = face('pave', 0xa8a498, 'the ground', { air: true }), dirt = face('pave', 0x978a76, 'the ground', { air: true }); return [span(pave, -20, 20, -0.3, 0.03, -88, -28), span(pave, -30, 46, -0.3, 0.02, -27.9, -6.5), span(dirt, 21, 48, -0.3, 0.015, -72, -28), span(dirt, -54, -38, -0.3, 0.02, -80, -28), rod(pave, [TOWER.x, -0.3, TOWER.z], [TOWER.x, 0.02, TOWER.z], 19.5), span(face('pave', 0x8a7d6c, 'the ground', { air: true }), -72, 66, -0.3, 0.05, 29.2, 32.8)]; };

/** What has grown back: ivy on the walls, bushes and young birches in the cracks. */
function wild(): Part[] {
  const out: Part[] = [], r = rng(44), ivy = (c = 0x6f9a4a) => face('leaf', c, 'ivy'), bush = (x: number, z: number, s: number) => { const c = [0x7a9a4c, 0x8aa04e, 0x668a46][Math.floor(r() * 3)]; for (let i = 0; i < 3; i++) out.push(ball(face('leaf', c, 'a bush'), x + (r() - 0.5) * s, s * (0.35 + r() * 0.25), z + (r() - 0.5) * s, s * (0.42 + r() * 0.2), 0.85)); };
  for (const [x0, x1, y0, y1, z0, z1] of [[-20.42, -20.2, 0, 8.6, -39.2, -37], [-20.42, -20.2, 4.5, 10.6, -44, -39.2], [-20.42, -20.2, 0, 5, -58.6, -56.8], [20.2, 20.42, 0, 10.4, -49.5, -47.2], [20.2, 20.42, 0, 6.5, -47.2, -45.4], [20.2, 20.42, 5, 10.8, -78.8, -76.2], [15.4, 20.1, 6.6, 10.7, -27.8, -27.62], [18.6, 20.2, 0, 6.6, -27.8, -27.62], [-5.9, -3.4, 7.2, 10.9, -27.8, -27.62], [-20, -16.2, 0, 7.6, -88.42, -88.2], [2.2, 5.4, 0, 9.5, -88.42, -88.2]]) out.push(span(ivy(r() > 0.5 ? 0x6f9a4a : 0x86a24e), x0, x1, y0, y1, z0, z1));
  for (const [x, z, s] of [[-22.4, -41, 1.5], [-22, -50.5, 1.1], [-21.8, -66, 1.7], [22.4, -36, 1.3], [22.2, -57, 1.6], [22.6, -84, 1.9], [-3, -90.6, 1.4], [-24.6, -86, 2], [-37, -23, 1.5], [-22, -19.4, 1], [8, -16.4, 0.8], [25.4, -7.4, 1], [46.6, -19, 1.6], [38.4, -57, 1.3], [26, -66, 1.5], [36.6, -104, 1.7], [-18.4, 26.4, 1.4], [5.4, 33.6, 1.1], [-5, 27.6, 1], [27.6, 22.6, 1.2], [12.4, 19.2, 1], [-40.4, -76, 1.6], [-51, -33, 1.4], [-56, -98, 1.8], [-74, -101, 1.6], [84, -62, 1.7], [58, -96, 1.6], [77, -70, 1.2], [63, -86, 1], [-4, -72, 0.9], [3.2, -55, 0.8], [-13, -62.5, 0.7]]) bush(x, z, s);
  return out;
}
export const worksParts = (): Part[] => [...hall(), ...inside(), ...silos(), ...conveyor(), ...tower(), ...yard(), ...wild(), ...paintings(), ...ground()];
const gap = (name: string, x: number, z: number, a: number, y0: number, rx: number, ry: number, more: Partial<Gap> = {}): Gap => ({ x, z, a, y0, rx, ry, arch: false, name, ...more });

export const works = (woods: Woods): Partial<MapDef> & Pick<MapDef, 'id' | 'air' | 'name' | 'blurb' | 'look' | 'height' | 'zones' | 'course' | 'trees'> => ({
  id: 'works', air: 21, name: 'The Old Works', blurb: 'An empty factory: halls, silos and a cooling tower to dive into',
  look: { horizon: 0xf0cd9a, zenith: 0x3570ae, clouds: { count: 52, base: 360, size: 150, tall: 0.8, shade: 0.5 }, haze: 1500, stars: 0, sun: 0xffd6a0, sunPower: 4.7, sunDir: [0.62, 0.46, 0.52], ambient: [0xdbe4f4, 0x8c7a58, 1.05], floor: 0x5f5c40, water: 0x3b5a55, grass: true },
  zones: [{ id: 'restricted', name: 'Substation', ...CIRCLE(170, 70, 42) }, { id: 'park', name: 'Bird reserve', ...CIRCLE(-215, 60, 90) }, { id: 'town', name: 'Workers\' village', shape: 'rect', x: 30, z: 190, hw: 110, hd: 45 }], lake: { x: -215, z: 60, rx: 62, rz: 44 },
  height(x, z) {
    const r = Math.hypot(x, z + 40), l = Math.hypot((x + 215) / 62, (z - 60) / 44), town = 1 - smooth(0, 50, Math.max(Math.abs(x - 30) - 110, Math.abs(z - 190) - 45)), sub = 1 - smooth(30, 80, Math.hypot(x - 170, z - 70)), bumps = (smooth(110, 230, r) * fbm(x / 80, z / 80) * 9 + smooth(230, 420, r) * 14 * fbm(x / 150 + 3, z / 150)) * (1 - Math.max(town, sub));
    return (bumps + smooth(520, 860, r) * (30 + 90 * fbm(x / 170 + 5, z / 170 + 5))) * smooth(0.95, 1.6, l) - 7 * (1 - smooth(0.7, 1.04, l));
  },
  course: [[-6, 3, -14], [-10, 3.4, -26], [-7, 4, -44], [-6, 4.5, -64], [-10, 4, -84], [-12, 6, -100], [6, 9, -106], [16, 12, -96], [24, 20, -84], [33, 20, -72], [50, 24, -52], [48, 12, -30], [33, 6, -4], [6, 5, 14], [-16, 5, 8]],
  frames: [{ x: -46, z: 4 }], tunnels: [{ x: 32, z: 16 }],
  roads: [[-80, 40, 130, 40, 6], [50, 40, 50, -6, 6], [30, 40, 30, 240, 6], [-80, 190, 140, 190, 6]], cars: [[44, 36, 0x8a4a3a], [-26, 36.5, 0x5a6a70], [58, 43.5, 0xc9c6bb], [16, 186.5, 0x3a6fb2], [70, 193.5, 0xe2e2df]],
  parts: worksParts(), bare: (x, z) => (x > -20.5 && x < 20.5 && z > -88.5 && z < -27) || (x > -29 && x < 45 && z > -28 && z < -7.5 && noise(x / 2.2, z / 2.2) < 0.66) || Math.hypot(x - TOWER.x, z - TOWER.z) < 17.5 || Math.hypot(x + 64, z + 112) < 13.6 || (Math.abs(z - 31) < 1.7 && x > -71 && x < 65) || (x > -53 && x < -39 && z > -79 && z < -29 && noise(x / 2, z / 2) < 0.6),
  gaps: [
    gap('Hall gate', -10, -28, 0, 3.1, 3.8, 3, { title: 'South west gate' }), gap('Hall gate', 10, -28, 0, 3.1, 3.8, 3, { title: 'South east gate' }), gap('Hall gate', -10, -88, 0, 3.1, 3.8, 3, { title: 'North gate' }), gap('Window gap', -10, -88, 0, 8.85, 3.8, 1.25, { title: 'High window, north west' }), gap('Window gap', 10, -88, 0, 8.85, 3.8, 1.25, { title: 'High window, north east' }), gap('Window gap', -10, -28, 0, 8.85, 3.8, 1.25, { title: 'High window, south west' }), gap('Window gap', 10, -28, 0, 8.85, 3.8, 1.25, { title: 'High window, south east' }),
    gap('Conveyor gap', BELT.x, -34, 0, beltY(-34) + 1.8, 1.7, 1.55, { title: 'Conveyor bridge' }), gap('Walkway gap', -46, -53.4, 0, 20.9, 1.6, 1.5, { title: 'Walkway on the silos' }), gap('Pipe gap', 14.7, -13, E, 1.95, 1.55, 1.55, { title: 'Concrete pipes' }), gap('Wagon gap', -15, 31, 0, 2.5, 1.55, 1.15, { title: 'Open wagon' }), ...[-41.8, -53.4, -65].map((z) => gap('Silo gap', -46, z, E, 12.6, 1.4, 5.8, { title: 'Between two silos' })), gap('Tower dive', TOWER.x, TOWER.z, 0, 36.5, 10, 10, { down: true, title: 'Down the cooling tower' }),
  ],
  spots: [[0, 3, -16], [14.7, 1.95, -13], [-10, 3, -28], [10, 4, -34], [-7, 5, -44], [-5, 3, -58], [6, 7, -52], [-10, 12.6, -52], [8, 3, -66], [-9, 4, -80], [16, 6.2, -84], [10, 1.8, -90], [-10, 8.9, -90], [-46, 20.9, -45], [-46, 20.9, -62], [-46, 1.6, -47.6], [-40, 9, -53.4], [32, 6, -21], [32, 12.6, -40], [32, 19.4, -62.4], [70, 30, -80], [70, 52, -80], [70, 3, -80], [57, 9, -31], [57, 29, -25], [-64, 9, -112], [-46, 2.4, 4], [-46, 7.4, 4], [32, 2.6, 16], [-15, 2.5, 31], [32, 32, -95], [-20, 7, -100]],
  lessons: [{ x: 70, z: -80, r: 45, title: 'Cooling tower ahead', text: 'Inside a tower the control signal gets weak and the air is rough. In real life, ask the owner before you fly in old buildings.' }, { x: 0, z: -58, r: 40, title: 'Flying indoors', text: 'There is no GPS under a roof, so a camera drone drifts. Look for wires and chains that hang from the ceiling.' }],
  buildings() { const r = rng(17), out: ReturnType<MapDef['buildings']> = [], walls = [0xb7705a, 0xc7a98a, 0xa9654f, 0xd9cbb3]; for (const x of [-60, -36, -12, 8, 50, 74, 98, 122]) for (const z of [174, 207]) out.push({ x, z, w: 11 + r() * 4, d: 9 + r() * 3, h: 5.4 + r() * 1.6, roof: 3.4 + r(), color: walls[Math.floor(r() * 4)] }); return out; },
  trees(add, r) {
    const put = (x: number, z: number, size = 0.8) => { if (Math.abs(x) < 24 && z > -92 && z < -22) return; if (Math.hypot(x - TOWER.x, z - TOWER.z) < 23 || Math.hypot(x + 64, z + 112) < 20 || Math.hypot(x - 57, z + 25) < 9 || (x > -57 && x < -37 && z > -84 && z < -25) || (x > 24 && x < 41 && z > -72 && z < -5) || Math.hypot(x - 32, z + 108) < 6 || Math.abs(z - 31) < 4) return; add(x, z, r() > 0.75 ? 'pine' : 'leaf', size); };
    for (let i = 0; i < 90; i++) put(-90 + r() * 200, -150 + r() * 195, 0.5 + r() * 0.35); for (let i = 0; i < 420; i++) { const a = r() * 6.283, q = 115 + Math.sqrt(r()) * 190; put(Math.cos(a) * q, Math.sin(a) * q - 40, 0.9 + r() * 0.3); } woods(add, r, 2600, 420, 1080, 0.35);
  },
  people(walk, r) { for (let i = 0; i < 8; i++) { const x = -60 + r() * 150; walk(x, 194.6, x + 34, 194.6); } },
});
