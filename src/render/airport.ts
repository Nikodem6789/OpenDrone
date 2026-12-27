// The airport in the valley: runway with markings and lamps, taxiway, apron, terminal, tower, hangars and a windsock that shows the real wind.
import * as T from 'three';
import * as L from '../sim/layout';
import { AIRPORT as A } from '../sim/traffic';
import { Lamps, type Lamp } from './lamps';
import { paint } from './planes';
import { M, box, canvasTexture, lay, rod, strip, type V3 } from './tools';

type G = T.BufferGeometry; type Add = (g: G | G[], m: T.Material, cast?: boolean) => T.Mesh;
/** Texture position from the place on the ground, so joints and grain line up everywhere. */
const flat = (g: G, metres: number) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / metres, p.getZ(i) / metres); return g; };
const surface = (base: number, joint: number, seed: number) => canvasTexture(256, 256, (g) => {
  const r = L.rng(seed); g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { const v = base + (r() - 0.5) * 46; g.fillStyle = `rgba(${v},${v},${v * 0.98},.6)`; g.fillRect(r() * 256, r() * 256, 1.6, 1.6); } for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.beginPath(); g.ellipse(r() * 256, r() * 256, 10 + r() * 40, 8 + r() * 26, 0, 0, 7); g.fill(); }
  if (joint) { g.strokeStyle = 'rgba(40,42,44,.55)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256); g.strokeRect(128, -2, 260, 260); g.strokeRect(-2, 128, 260, 260); }
}, [1, 1]);

export interface Airport { update(wind: T.Vector3): void }
export function buildAirport(scene: T.Scene, add: Add, night: boolean): Airport {
  const z = A.z, y0 = L.terrain(0, z), tar = lay(new T.MeshStandardMaterial({ map: surface(98, 0, 5), roughness: 0.95 }), 2), slab = lay(new T.MeshStandardMaterial({ map: surface(168, 1, 6), roughness: 0.9 }), 2), white = lay(M(0xeeeeea, 0.7), 5), yellow = lay(M(0xe8b21c, 0.7), 5);
  const a = A.apron;
  add([flat(strip(A.x0 - 14, z, A.x1 + 14, z, A.wide, 0.1), 9), ...A.ways.map((q, i) => flat(strip(q[0] - (i ? 0 : 7), q[1], q[2] + (i ? 0 : 7), q[3], 13, 0.085 + i * 0.003), 9))], tar, false); add(flat(strip(a.x - a.w / 2, a.z, a.x + a.w / 2, a.z, a.d, 0.075), 12), slab, false);

  // Runway markings
  const w: G[] = [], s = (x1: number, z1: number, x2: number, z2: number, wide: number) => w.push(strip(x1, z1, x2, z2, wide, 0.14));
  for (let x = A.x0 + 62; x < A.x1 - 74; x += 42) s(x, z, x + 24, z, 0.5); for (const k of [-1, 1]) s(A.x0, z + k * (A.wide / 2 - 0.9), A.x1, z + k * (A.wide / 2 - 0.9), 0.5);
  for (const [end, k] of [[A.x0, 1], [A.x1, -1]]) for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) s(end + k * 6, z + side * (2 + i * 2.7), end + k * 28, z + side * (2 + i * 2.7), 1.5);
    for (let i = 0; i < 3; i++) s(end + k * 70, z + side * (4.5 + i * 2.1), end + k * 86, z + side * (4.5 + i * 2.1), 1.1); s(end + k * 112, z + side * 5.6, end + k * 136, z + side * 5.6, 3.4); for (let i = 0; i < 2; i++) s(end + k * 160, z + side * (4.5 + i * 2.1), end + k * 176, z + side * (4.5 + i * 2.1), 1.1);
  }
  add(w, white, false);
  for (const [text, x, turn] of [['09', A.x0 + 40, -1], ['27', A.x1 - 40, 1]] as const) {
    const t = canvasTexture(256, 256, (g) => { g.fillStyle = '#eeeeea'; g.font = '800 236px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 138, 250); });
    add(new T.PlaneGeometry(12, 14).rotateX(-Math.PI / 2).rotateY((turn * Math.PI) / 2).translate(x, y0 + 0.14, z), lay(new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 }), 6), false);
  }
  const lines: G[] = [], ln = (x1: number, z1: number, x2: number, z2: number, wide = 0.3) => lines.push(strip(x1, z1, x2, z2, wide, 0.13));
  for (const q of A.ways) ln(...q); ln(118, 392, 82, 368); ln(82, 368, 40, 366); ln(40, 366, 0, 367); ln(0, 367, -38, 392); ln(39, 363, 39, 369, 0.35); for (const x of [121, 135.5, 149.5]) { ln(x, 377, x, 350); ln(x - 2.5, 350, x + 2.5, 350); }
  for (const x of [-312, 158]) for (const k of [0, 0.6, 1.3]) ln(x - 6, z - 22 + k, x + (x < 0 ? 6 : 16), z - 22 + k, 0.2); add(lines, yellow, false);
  const r = L.rng(77), skid: G[] = []; for (let i = 0; i < 34; i++) { const west = i % 3 > 0, x = west ? A.x0 + 40 + r() * 90 : A.x1 - 150 + r() * 60, o = (r() > 0.5 ? 1 : -1) * (1.5 + r() * 2.6); skid.push(strip(x, z + o, x + 28 + r() * 60, z + o + (r() - 0.5) * 0.5, 0.35 + r() * 0.3, 0.12)); }
  add(skid, lay(new T.MeshStandardMaterial({ color: 0x08090a, transparent: true, opacity: 0.4, roughness: 1, depthWrite: false }), 4), false);

  // Buildings: a long glass hall under a curved roof, a round tower and two arched hangars
  const t = A.terminal, glass = new T.MeshStandardMaterial({ color: 0x5f8ba3, roughness: 0.1, metalness: 0.25, envMapIntensity: 1.6 }), wall = M(0xe4e2dc, 0.8), steel = M(0x5a636b, 0.5, { metalness: 0.5 }), roof = M(0xd7dbde, 0.4, { metalness: 0.35 });
  add([box(t.w, 2.2, t.d, t.x, y0 + 1.1, t.z), box(t.w, 7.4, t.d - 5, t.x, y0 + 3.7, t.z - 2.5), box(t.w * 0.32, 4.4, 8, t.x - t.w * 0.2, y0 + 2.2, t.z - t.d / 2 - 2)], wall); add(box(t.w - 1, 5.4, 4.2, t.x, y0 + 4.9, t.z + t.d / 2 - 2.3), glass);
  const arc = new T.Shape(); arc.moveTo(-t.d / 2 - 2, 7); arc.quadraticCurveTo(0, 12.4, t.d / 2 + 4.5, 8.2); arc.lineTo(t.d / 2 + 4.5, 7.8); arc.quadraticCurveTo(0, 11.8, -t.d / 2 - 2, 6.6); arc.closePath();
  add(new T.ExtrudeGeometry(arc, { depth: t.w + 3, bevelEnabled: false, curveSegments: 12 }).rotateY(-Math.PI / 2).translate(t.x + t.w / 2 + 1.5, y0, t.z), roof);
  const ribs: G[] = []; for (let i = 0; i <= 14; i++) { const x = t.x - t.w / 2 + (i / 14) * t.w; ribs.push(box(0.16, 5.6, 0.2, x, y0 + 4.9, t.z + t.d / 2 - 0.1)); if (i % 2 === 0) ribs.push(rod([x, y0, t.z + t.d / 2 + 3.4], [x, y0 + 8, t.z + t.d / 2 + 3.4], 0.16, 8)); } ribs.push(box(t.w, 0.16, 0.2, t.x, y0 + 4.6, t.z + t.d / 2 - 0.1)); add(ribs, steel);
  const sign = canvasTexture(1024, 128, (g) => { g.fillStyle = '#16224f'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#ffc928'; g.fillRect(0, 0, 128, 128); g.save(); g.translate(64, 64); g.rotate(0.6); g.fillStyle = '#16224f'; g.beginPath(); g.moveTo(0, -46); g.lineTo(8, -12); g.lineTo(48, 12); g.lineTo(48, 22); g.lineTo(7, 12); g.lineTo(5, 32); g.lineTo(16, 42); g.lineTo(0, 38); g.lineTo(-16, 42); g.lineTo(-5, 32); g.lineTo(-7, 12); g.lineTo(-48, 22); g.lineTo(-48, 12); g.lineTo(-8, -12); g.fill(); g.restore(); g.fillStyle = '#fff'; g.font = '800 74px Archivo, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('Training Valley Airport', 160, 70, 840); });
  const board = new T.MeshStandardMaterial({ map: sign, roughness: 0.6, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: night ? 0.7 : 0.12 }); add([new T.PlaneGeometry(26, 3.25).translate(t.x, y0 + 10.6, t.z + t.d / 2 + 4.7)], board, false); add([new T.PlaneGeometry(26, 3.25).rotateY(Math.PI).translate(t.x, y0 + 9.4, t.z - t.d / 2 - 2.1)], board, false); add(box(26.4, 3.6, 0.3, t.x, y0 + 10.6, t.z + t.d / 2 + 4.5), steel);

  const c = A.tower, up = (r1: number, r2: number, from: number, to: number, n = 20) => new T.CylinderGeometry(r2, r1, to - from, n).translate(c.x, y0 + (from + to) / 2, c.z);
  add([up(2.7, 2.1, 0, 19.5), up(2.1, 4.4, 19.5, 21.6, 8), box(9, 3.6, 8, c.x + 2, y0 + 1.8, c.z - 3)], wall); add(up(4.1, 4.9, 21.6, 24.8, 8), glass); add([up(5.3, 5.3, 24.8, 25.3, 8), up(3, 2.6, 25.3, 26.2, 8), ...Array.from({ length: 8 }, (_, i) => { const q = (i / 8) * Math.PI * 2 + Math.PI / 8; return rod([c.x + Math.sin(q) * 4.05, y0 + 21.6, c.z + Math.cos(q) * 4.05], [c.x + Math.sin(q) * 4.85, y0 + 24.8, c.z + Math.cos(q) * 4.85], 0.09, 6); }), rod([c.x, y0 + 26, c.z], [c.x, y0 + 32, c.z], 0.07, 6), rod([c.x + 1.6, y0 + 26, c.z], [c.x + 1.6, y0 + 29.5, c.z], 0.04, 5)], steel);
  A.hangars.forEach((h, i) => {
    const q = new T.Shape(), hw = h.w / 2, low = h.h * 0.42; q.moveTo(-hw, 0); q.lineTo(-hw, low); q.bezierCurveTo(-hw, h.h * 0.86, -hw * 0.5, h.h, 0, h.h); q.bezierCurveTo(hw * 0.5, h.h, hw, h.h * 0.86, hw, low); q.lineTo(hw, 0); q.closePath();
    add(new T.ExtrudeGeometry(q, { depth: h.d, bevelEnabled: false, curveSegments: 14 }).translate(h.x, y0, h.z - h.d / 2), M(i ? 0x9fb0b8 : 0xb9bfc2, 0.5, { metalness: 0.35 }));
    const doors: G[] = [], n = 6, dw = h.w * 0.86; for (let k = 0; k < n; k++) doors.push(paint(box(dw / n - 0.12, h.h * 0.62, 0.18, h.x - dw / 2 + (k + 0.5) * (dw / n), y0 + h.h * 0.31, h.z + h.d / 2 + 0.05 + (k % 2) * 0.2), i ? 0x3e5a6a : 0x35506e), paint(box(dw / n - 0.9, 0.9, 0.2, h.x - dw / 2 + (k + 0.5) * (dw / n), y0 + h.h * 0.47, h.z + h.d / 2 + 0.07 + (k % 2) * 0.2), 0x9cc4d8)); add(doors, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
  });
  const f = A.fire; add([box(f.w, f.h, f.d, f.x, y0 + f.h / 2, f.z), box(5, 12, 5, f.x - f.w / 2 + 3, y0 + 6, f.z - 3)], M(0xcfc6b6, 0.85)); add([-1, 0, 1].map((k) => box(6.6, 5, 0.2, f.x + 1.5 + k * 7.6, y0 + 2.5, f.z + f.d / 2 + 0.04)), M(0xb5281f, 0.5)); add(box(f.w + 0.8, 0.5, f.d + 0.8, f.x, y0 + f.h + 0.2, f.z), steel);

  // Lamps
  const l: Lamp[] = [], g0 = y0 + 0.45, WARM = 0xffe9c4, put = (at: V3, color: number, size: number, way?: V3) => l.push({ at, color, size, way });
  for (let x = A.x0; x <= A.x1; x += 35) for (const k of [-1, 1]) put([x, g0, z + k * (A.wide / 2 + 1.4)], WARM, 0.55);
  for (const [x, k] of [[A.x0 - 2, -1], [A.x1 + 2, 1]]) for (let i = -4; i <= 4; i++) { put([x, g0, z + i * 3], 0x20ff60, 0.8, [k, 0.12, 0]); put([x, g0, z + i * 3], 0xff2010, 0.7, [-k, 0.08, 0]); }
  for (let i = 1; i <= 9; i++) for (const o of i === 5 ? [-7.5, -5, -2.5, 0, 2.5, 5, 7.5] : [-1.2, 0, 1.2]) put([A.x0 - i * 27, L.terrain(A.x0 - i * 27, z) + 1.4, z + o], WARM, 1.3, [-1, 0.1, 0]);
  for (let x = -300; x <= 180; x += 24) for (const k of [-1, 1]) if (k > 0 || x < a.x - a.w / 2 - 6 || x > a.x + a.w / 2 + 6) put([x, g0 - 0.15, A.taxi + k * 7.4], 0x2a5cff, 0.4);
  const units: G[] = []; [0.074, 0.085, 0.098, 0.11].forEach((slope, i) => { const X = A.x0 + 92, Z = z - 32 + i * 3.6; units.push(box(0.9, 0.5, 1.2, X, y0 + 0.5, Z)); l.push({ at: [X - 0.5, y0 + 0.6, Z], color: 0xffffff, size: 1.5, way: [-1, 0.09, 0], slope }); });
  const posts: G[] = []; for (let i = 1; i <= 9; i++) { const X = A.x0 - i * 27; posts.push(rod([X, L.terrain(X, z) - 0.2, z], [X, L.terrain(X, z) + 1.35, z], 0.05, 4), box(0.12, 0.08, i === 5 ? 15.4 : 2.8, X, L.terrain(X, z) + 1.3, z)); } add([...units, ...posts], M(0xe08a2a, 0.7));
  put([c.x, y0 + 32.2, c.z], 0xff2010, 1.4); const lamps = new Lamps(l); lamps.power[0] = night ? 1 : 0.55; scene.add(lamps.mesh);

  const socks = [sock(add, A.x0 + 104, z + 30, 6.4, 1)]; return { update: (wind) => socks.forEach((o) => o(wind)) };
}

/** A windsock: it points the way the wind blows, and hangs down when there is none. Returns what moves it. */
export function sock(add: Add, x: number, z: number, high: number, k: number): (wind: T.Vector3) => void {
  const y = L.terrain(x, z) + high, parts = 5, long = 3.3 * k, g: G[] = []; add([rod([x, y - high - 0.2, z], [x, y + 0.2 * k, z], 0.055 * k, 8)], M(0xdadde0, 0.4, { metalness: 0.5 }));
  for (let i = 0; i < parts; i++) { const r = (t: number) => (0.42 - 0.2 * t) * k, a = i / parts, b = (i + 1) / parts; g.push(paint(new T.CylinderGeometry(r(b), r(a), long / parts, 14, 1, true).translate(0, (a + b) * 0.5 * long, 0), i % 2 ? 0xf4f2ec : 0xf0641e)); }
  const o = add(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: T.DoubleSide })); o.position.set(x, y, z); o.userData.moves = true; let lift = 0; const down = new T.Vector3(0, 1, 0), way = new T.Vector3();
  return (wind) => { const v = Math.hypot(wind.x, wind.z); lift += (Math.min(1, v / 7.5) - lift) * 0.05; const e = -1.45 * (1 - lift) + Math.sin(performance.now() * 0.006 + x) * 0.05 * lift; if (v > 0.05) way.set(wind.x / v, 0, wind.z / v); else if (way.lengthSq() < 0.5) way.set(1, 0, 0); o.quaternion.setFromUnitVectors(down, new T.Vector3(way.x * Math.cos(e), Math.sin(e), way.z * Math.cos(e))); };
}
