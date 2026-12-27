// Aircraft models, built in code: a jet, a regional propeller plane and a small trainer, with lamps, wheels and white trails.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STAND, fleet, traffic, type Plane, type PlaneKind } from '../sim/traffic';
import type { MapId } from '../sim/maps';
import { Lamps, contrail, type Lamp } from './lamps';
import { box, canvasTexture, rod, type V3 } from './tools';

type G = T.BufferGeometry;
/** One colour for a whole shape, so that many shapes can share a material. */
export function paint(g: G, color: number): G {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new T.Color(color), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  q.deleteAttribute('uv'); q.setAttribute('color', new T.BufferAttribute(a, 3)); return q;
}
/** A round body along z, made of rings: z, radius, height of its middle, and how tall it is compared with its width. */
function tube(rings: [number, number, number, number?][], seg = 22): G {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], z0 = rings[0][0], len = rings[rings.length - 1][0] - z0, k = seg + 1;
  rings.forEach(([z, r, y, tall = 1], j) => { for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.sin(a) * r, y - Math.cos(a) * r * tall, z); uv.push((z - z0) / len, i / seg); if (j && i) { const p = j * k + i; idx.push(p - k - 1, p - k, p, p - k - 1, p, p - 1); } } });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const FOIL = [[1, 0.03], [0.72, 0.5], [0.42, 0.95], [0.2, 0.92], [0.06, 0.55], [0, 0], [0.06, -0.4], [0.22, -0.55], [0.55, -0.4], [1, -0.03]];
/** A wing to the right. Each station: distance from the middle, height, front edge, depth and thickness. */
function wing(at: [number, number, number, number, number][], left = false): G {
  const pos: number[] = [], idx: number[] = [], k = FOIL.length, s = left ? -1 : 1;
  at.forEach(([x, y, z, deep, thick], j) => FOIL.forEach(([u, v], i) => { pos.push(s * x, y + v * thick * 0.5, z + u * deep); if (j && i) { const p = j * k + i, q = [p - k - 1, p - 1, p, p - k - 1, p, p - k]; idx.push(...(left ? q.reverse() : q)); } }));
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const both = (at: Parameters<typeof wing>[0]) => [wing(at), wing(at, true)];
/** The same shape standing up, for the tail. */
const fin = (at: Parameters<typeof wing>[0]) => wing(at).rotateZ(Math.PI / 2);
const wheel = (r: number, w: number, x: number, y: number, z: number) => paint(new T.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, y, z), 0x17181a);

interface Shape { body: G; rest: G; gear: G; props: { at: V3; r: number; blades: number }[]; lamps: Lamp[]; accent: number }
const WHITE = 0xf1f3f4, GREY = 0xc3c9ce, STEEL = 0x8d949a, DARK = 0x1b1f24;
function shape(kind: PlaneKind): Shape {
  const all = (l: G[]) => mergeGeometries(l.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }))!, y0 = -STAND[kind], RED = 0xff2a1a, GREEN = 0x18ff5a, LAND = 0xfff0d0;
  const lamps = (tip: V3, tail: V3, top: V3, nose: V3[], k: number): Lamp[] => [
    { at: [-tip[0], tip[1], tip[2]], color: RED, size: 0.7 * k }, { at: tip, color: GREEN, size: 0.7 * k }, { at: tail, color: 0xffffff, size: 0.6 * k }, { at: top, color: 0xff2010, size: 1.5 * k, group: 1 }, { at: [top[0], -top[1] * 0.8, top[2]], color: 0xff2010, size: 1.5 * k, group: 1 },
    { at: [-tip[0], tip[1], tip[2] + 0.2], color: 0xffffff, size: 2.6 * k, group: 2 }, { at: [tip[0], tip[1], tip[2] + 0.2], color: 0xffffff, size: 2.6 * k, group: 2 }, ...nose.map((at): Lamp => ({ at, color: LAND, size: 2.4 * k, way: [0, -0.06, -1], group: 3 }))];
  if (kind === 'airliner') {
    const accent = 0x16224f, engine = (s: number) => [paint(tube([[-5.5, 0.9, 0], [-5.36, 1.04, 0], [-4.4, 1.1, 0], [-2.9, 0.98, 0], [-1.7, 0.7, 0]], 18).translate(s * 5.7, -1.85, 0), accent), paint(new T.CircleGeometry(0.93, 18).rotateY(Math.PI).translate(s * 5.7, -1.85, -5.2), DARK), paint(tube([[-1.8, 0.5, 0], [-0.7, 0.12, 0]], 12).translate(s * 5.7, -1.85, 0), STEEL), paint(box(0.3, 1.1, 3.4, s * 5.6, -0.95, -2.4), WHITE)];
    return {
      accent, body: tube([[-18.5, 0.04, -0.6], [-18.3, 0.36, -0.56], [-17.8, 0.76, -0.47], [-17, 1.18, -0.32], [-15.9, 1.55, -0.16], [-14.6, 1.82, -0.05], [-13, 1.97, 0], [-11.6, 2, 0], [6, 2, 0], [9, 1.9, 0.09], [12, 1.52, 0.42], [15, 0.96, 0.92], [17.4, 0.44, 1.35], [18.5, 0.14, 1.52]], 26),
      rest: all([...both([[0, -1.15, -5.6, 7.4, 1], [5.6, -0.78, -2.8, 4.9, 0.62], [15.8, 0.02, 2.5, 1.8, 0.24], [16.9, 0.12, 3.2, 1.1, 0.12]]).map((g) => paint(g, GREY)), ...both([[0, 1, 13.4, 3.7, 0.42], [5.7, 1.35, 16.1, 1.6, 0.16], [6.1, 1.37, 16.5, 1, 0.08]]).map((g) => paint(g, WHITE)),
        paint(fin([[1.3, 0, 10.6, 6.6, 0.55], [2.6, 0, 12.2, 5, 0.5], [7.4, 0, 15.6, 2.4, 0.26], [7.7, 0, 15.9, 1.9, 0.1]]), accent), ...[-1, 1].map((s) => paint(fin([[0.1, -s * 16.9, 3.25, 1.1, 0.12], [1.9, -s * 17.5, 4.3, 0.5, 0.06]]), accent)), ...engine(1), ...engine(-1)]),
      gear: all([...[-1, 1].flatMap((s) => [paint(rod([s * 3.6, -1, 0.9], [s * 3.6, y0 + 0.55, 0.9], 0.14, 8), STEEL), wheel(0.56, 0.42, s * 3.3, y0 + 0.56, 0.9), wheel(0.56, 0.42, s * 3.95, y0 + 0.56, 0.9)]), paint(rod([0, -1.6, -13.4], [0, y0 + 0.4, -13.4], 0.1, 8), STEEL), wheel(0.4, 0.26, -0.24, y0 + 0.4, -13.4), wheel(0.4, 0.26, 0.24, y0 + 0.4, -13.4)]),
      props: [], lamps: lamps([16.9, 0.1, 3.4], [0, 1.5, 18.5], [0, 2.05, -1], [[-2.3, -0.9, -5.3], [2.3, -0.9, -5.3], [0, -2.4, -13.4]], 1.25),
    };
  }
  if (kind === 'turboprop') {
    const accent = 0xe2562b, pod = (s: number) => [paint(tube([[-4.62, 0.2, 0], [-4.4, 0.4, 0], [-3.4, 0.52, -0.05], [-1, 0.56, -0.08], [1.2, 0.4, 0.05], [2.1, 0.1, 0.14]], 16).translate(s * 4.05, 1.12, 0), accent), paint(new T.ConeGeometry(0.22, 0.6, 12).rotateX(-Math.PI / 2).translate(s * 4.05, 1.12, -4.9), STEEL), paint(box(0.42, 0.24, 0.1, s * 4.05, 0.72, -4.42), DARK)];
    return {
      accent, body: tube([[-11.4, 0.04, -0.42], [-11.2, 0.3, -0.4], [-10.7, 0.62, -0.32], [-9.9, 0.95, -0.18], [-8.9, 1.2, -0.06], [-7.7, 1.34, 0], [-6.6, 1.35, 0], [3, 1.35, 0], [5.4, 1.24, 0.1], [7.8, 0.94, 0.36], [9.9, 0.5, 0.7], [11.3, 0.14, 0.92]]),
      rest: all([...both([[0, 1.42, -2, 2.6, 0.46], [4.5, 1.42, -2, 2.6, 0.44], [11.9, 1.62, -1.42, 1.5, 0.2], [12.3, 1.63, -1.3, 1.1, 0.08]]).map((g) => paint(g, GREY)), paint(box(1.5, 0.5, 3.2, 0, 1.3, -0.7), WHITE), paint(fin([[0.9, 0, 6.2, 4.8, 0.4], [1.9, 0, 7.7, 3.5, 0.36], [5, 0, 9.5, 2.1, 0.26]]), accent),
        ...both([[0, 5.02, 9.1, 2, 0.24], [3.5, 5.06, 9.5, 1.2, 0.12], [3.7, 5.06, 9.6, 0.9, 0.05]]).map((g) => paint(g, WHITE)), ...pod(1), ...pod(-1), ...[-1, 1].map((s) => paint(tube([[-1.4, 0.1, 0], [-0.6, 0.5, 0], [1.4, 0.55, 0], [2.6, 0.1, 0]], 12).scale(0.8, 0.8, 1).translate(s * 1.3, -0.85, 0), WHITE))]),
      gear: all([...[-1, 1].flatMap((s) => [paint(rod([s * 1.5, -0.9, 0.6], [s * 1.95, y0 + 0.42, 0.75], 0.09, 8), STEEL), wheel(0.42, 0.28, s * 1.78, y0 + 0.42, 0.75), wheel(0.42, 0.28, s * 2.16, y0 + 0.42, 0.75)]), paint(rod([0, -1.1, -8.6], [0, y0 + 0.28, -8.6], 0.07, 8), STEEL), wheel(0.28, 0.2, -0.17, y0 + 0.28, -8.6), wheel(0.28, 0.2, 0.17, y0 + 0.28, -8.6)]),
      props: [-1, 1].map((s) => ({ at: [s * 4.05, 1.12, -4.74] as V3, r: 1.95, blades: 6 })), lamps: lamps([12.3, 1.63, -0.9], [0, 0.95, 11.3], [0, 1.75, -0.6], [[-1.35, -0.5, -1.6], [1.35, -0.5, -1.6]], 1),
    };
  }
  const accent = 0x1f6fb5; return {
    accent, body: tube([[-3.55, 0.16, -0.04], [-3.46, 0.36, -0.04], [-3.1, 0.47, -0.02], [-2.4, 0.53, 0], [-1.75, 0.57, 0.06], [-1.1, 0.6, 0.14, 1.12], [-0.4, 0.61, 0.15, 1.13], [0.7, 0.57, 0.13, 1.08], [1.6, 0.44, 0.08], [2.9, 0.27, 0.1], [4.3, 0.12, 0.13]], 18),
    rest: all([...both([[0, 0.82, -1.45, 1.6, 0.24], [2.7, 0.86, -1.45, 1.6, 0.22], [5.3, 0.95, -1.36, 1.15, 0.14], [5.5, 0.96, -1.2, 0.8, 0.05]]).map((g) => paint(g, WHITE)), ...both([[0, 0.12, 3.45, 1.05, 0.12], [1.65, 0.12, 3.65, 0.72, 0.07], [1.74, 0.12, 3.75, 0.5, 0.03]]).map((g) => paint(g, WHITE)), paint(fin([[0.1, 0, 2.6, 1.9, 0.14], [0.55, 0, 3.2, 1.25, 0.12], [1.5, 0, 3.85, 0.65, 0.07]]), accent),
      ...[-1, 1].map((s) => paint(rod([s * 0.5, -0.42, -0.75], [s * 2.6, 0.78, -0.8], 0.035, 6), WHITE)), paint(new T.ConeGeometry(0.15, 0.36, 12).rotateX(-Math.PI / 2).translate(0, -0.04, -3.72), accent)]),
    gear: all([...[-1, 1].flatMap((s) => [paint(rod([s * 0.4, -0.45, 0.2], [s * 1.12, y0 + 0.22, 0.28], 0.04, 6), WHITE), wheel(0.21, 0.14, s * 1.18, y0 + 0.21, 0.28)]), paint(rod([0, -0.4, -2.75], [0, y0 + 0.18, -2.85], 0.035, 6), STEEL), wheel(0.18, 0.12, 0, y0 + 0.18, -2.85)]),
    props: [{ at: [0, -0.04, -3.66], r: 0.95, blades: 2 }], lamps: lamps([5.5, 0.96, -0.9], [0, 0.14, 4.32], [0, 1.6, 4.2], [[0.9, 0.8, -1.5]], 0.75),
  };
}

/** The painted skin: windows, doors, the name on both sides and a coloured tail. u runs from nose to tail, v from the belly over the right side to the top. */
function livery(kind: PlaneKind, accent: number): T.Texture {
  const W = 1024, H = 512, css = `#${accent.toString(16).padStart(6, '0')}`;
  const t = canvasTexture(W, H, (g) => {
    const X = (u: number) => u * W, Y = (v: number) => (1 - v) * H, rect = (u: number, v: number, w: number, h: number, r = 0) => { g.beginPath(); g.roundRect(X(u - w / 2), Y(v + h / 2), w * W, h * H, r); }, sides = [0.25, 0.75], up = (v: number, k: number) => (v < 0.5 ? v + k : v - k);
    g.fillStyle = '#f3f5f6'; g.fillRect(0, 0, W, H); g.fillStyle = '#c2c8cd'; g.fillRect(0, 0, W, H * 0.09); g.fillRect(0, H * 0.91, W, H * 0.09); const L = { airliner: 37, turboprop: 22.7, light: 7.85 }[kind], round = Math.PI * 2 * { airliner: 2, turboprop: 1.35, light: 0.58 }[kind];
    g.fillStyle = css; if (kind === 'light') { for (const v of sides) { rect(0.5, up(v, -0.03), 1.02, 0.045); g.fill(); g.globalAlpha = 0.5; rect(0.5, up(v, -0.075), 1.02, 0.012); g.fill(); g.globalAlpha = 1; } } else { g.beginPath(); g.moveTo(X(0.79), 0); g.lineTo(X(0.75), H / 2); g.lineTo(X(0.79), H); g.lineTo(W, H); g.lineTo(W, 0); g.fill(); g.globalAlpha = 0.45; g.beginPath(); g.moveTo(X(0.765), 0); g.lineTo(X(0.725), H / 2); g.lineTo(X(0.765), H); g.lineTo(X(0.775), H); g.lineTo(X(0.735), H / 2); g.lineTo(X(0.775), 0); g.fill(); g.globalAlpha = 1; }
    g.strokeStyle = 'rgba(60,70,80,.16)'; g.lineWidth = 1; for (let u = 0.1; u < 0.95; u += 0.085) { g.beginPath(); g.moveTo(X(u), 0); g.lineTo(X(u), H); g.stroke(); }
    const glass = '#141b22';
    if (kind === 'light') {
      g.fillStyle = glass; g.beginPath(); g.moveTo(X(0.245), Y(0.68)); g.lineTo(X(0.31), Y(0.7)); g.lineTo(X(0.325), Y(0.5)); g.lineTo(X(0.31), Y(0.3)); g.lineTo(X(0.245), Y(0.32)); g.lineTo(X(0.225), Y(0.5)); g.fill(); // windscreen
      for (const v of sides) { rect(0.385, up(v, 0.075), 0.1, 0.1, 6); g.fill(); rect(0.5, up(v, 0.075), 0.1, 0.09, 6); g.fill(); } rect(0.59, 0.5, 0.05, 0.3, 6); g.fill();
    } else {
      const jet = kind === 'airliner', u0 = jet ? 0.055 : 0.072, w = jet ? 0.03 : 0.04; g.fillStyle = glass; g.beginPath(); g.moveTo(X(u0 - w * 0.55), Y(0.5)); g.quadraticCurveTo(X(u0 - w * 0.4), Y(0.6), X(u0 + w * 0.35), Y(0.69)); g.lineTo(X(u0 + w * 0.95), Y(0.66)); g.quadraticCurveTo(X(u0 + w * 0.55), Y(0.5), X(u0 + w * 0.95), Y(0.34)); g.lineTo(X(u0 + w * 0.35), Y(0.31)); g.quadraticCurveTo(X(u0 - w * 0.4), Y(0.4), X(u0 - w * 0.55), Y(0.5)); g.fill();
      g.strokeStyle = '#e8ebed'; g.lineWidth = 3; for (const v of [0.5, 0.425, 0.575, 0.365, 0.635]) { g.beginPath(); g.moveTo(X(u0 - w), Y(v)); g.lineTo(X(u0 + w * 1.1), Y(v)); g.stroke(); }
      const step = (jet ? 0.55 : 0.78) / L, h = (jet ? 0.36 : 0.4) / round; for (const v of sides) { for (let u = jet ? 0.16 : 0.2; u < (jet ? 0.83 : 0.76); u += step) { g.fillStyle = '#b9c0c6'; rect(u, up(v, 0.035), 0.36 / L, h * 1.35, 4); g.fill(); g.fillStyle = glass; rect(u, up(v, 0.035), 0.24 / L, h, 3); g.fill(); }
        g.strokeStyle = 'rgba(50,60,70,.55)'; g.lineWidth = 1.5; for (const u of jet ? [0.125, 0.855] : [0.155, 0.8]) { rect(u, up(v, 0.02), 0.85 / L, 1.9 / round, 4); g.stroke(); } }
    }
    const name = kind === 'light' ? 'N172OD' : 'OpenAir'; g.fillStyle = css; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${kind === 'light' ? 34 : 54}px Archivo, sans-serif`;
    for (const v of sides) { g.save(); g.translate(X(kind === 'light' ? 0.75 : 0.3), Y(up(v, kind === 'light' ? 0.055 : 0.105))); g.scale(v < 0.5 ? -(W / L) / (H / round) : (W / L) / (H / round), v < 0.5 ? 1 : -1); g.fillText(name, 0, 0); g.restore(); }
  }); t.anisotropy = 8; return t;
}

const shapes = new Map<PlaneKind, Shape>(); const shapeOf = (k: PlaneKind) => { let s = shapes.get(k); if (!s) shapes.set(k, (s = shape(k))); return s; };
interface Model { root: T.Group; gear: T.Mesh; props: T.Group[]; lamps: Lamps; out: number; trail: T.Mesh | null; seen: boolean }
/** All aircraft of a map. The ones that stand still are drawn as one shape. */
export class PlaneView {
  readonly root = new T.Group();
  /** Where they are right now. */
  list: Plane[] = [];
  private models = new Map<string, Model>();
  constructor(private map: MapId, private ground: number, private night: boolean) {
    const skins = new Map<PlaneKind, T.Material>(), skin = (k: PlaneKind) => { let m = skins.get(k); if (!m) skins.set(k, (m = new T.MeshStandardMaterial({ map: livery(k, shapeOf(k).accent), roughness: 0.32, metalness: 0.12, envMapIntensity: 1.2 }))); return m; }, plain = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: T.DoubleSide });
    const mesh = (g: G, m: T.Material, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = cast; o.userData.moves = true; return o; };
    const blur = canvasTexture(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 6, 64, 64, 63); q.addColorStop(0, 'rgba(20,22,26,.9)'); q.addColorStop(0.35, 'rgba(30,32,36,.5)'); q.addColorStop(0.88, 'rgba(40,42,46,.42)'); q.addColorStop(0.93, 'rgba(240,190,40,.5)'); q.addColorStop(1, 'rgba(240,190,40,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }), disc = new T.MeshBasicMaterial({ map: blur, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide });
    for (const f of fleet(map)) {
      const s = shapeOf(f.kind), root = new T.Group(), gear = mesh(s.gear, plain), lamps = new Lamps(s.lamps), props = s.props.map((p) => {
        const g = new T.Group(); g.position.set(...p.at); const blade = Array.from({ length: p.blades }, (_, i) => paint(box(p.r * 0.13, p.r, 0.04, 0, p.r / 2, 0).rotateY(0.5).rotateZ((i / p.blades) * Math.PI * 2), DARK)); g.add(mesh(mergeGeometries(blade)!, plain), new T.Mesh(new T.CircleGeometry(p.r, 36), disc)); root.add(g); return g;
      }), trail = f.trail ? contrail(3000, 24) : null;
      root.add(mesh(s.body, skin(f.kind)), mesh(s.rest, plain), gear, lamps.mesh); if (trail) { trail.position.set(0, 0, 16); root.add(trail); } root.rotation.order = 'YXZ'; root.visible = false; this.root.add(root); this.models.set(f.id, { root, gear, props, lamps, out: 1, trail, seen: false });
    }
    const still = traffic(map, 0, ground).filter((p) => p.id.startsWith('parked')); if (!still.length) return;
    const skinned: G[] = [], rest: G[] = []; for (const p of still) { const s = shapeOf(p.kind), m = new T.Matrix4().makeRotationY(-p.heading).setPosition(p.x, p.y, p.z), put = (g: G) => (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m); skinned.push(put(s.body)); rest.push(put(s.rest), put(s.gear), ...s.props.flatMap((q) => Array.from({ length: q.blades }, (_, i) => put(paint(box(q.r * 0.13, q.r, 0.04, 0, q.r / 2, 0).rotateY(0.5).rotateZ((i / q.blades) * Math.PI * 2 + 1.3).translate(...q.at), DARK))))); }
    for (const o of [mesh(mergeGeometries(skinned)!, skin(still[0].kind)), mesh(mergeGeometries(rest)!, plain)]) { o.userData.moves = false; this.root.add(o); }
  }
  update(time: number, dt: number) {
    this.list = traffic(this.map, time, this.ground); for (const m of this.models.values()) m.seen = false;
    for (const p of this.list) {
      const m = this.models.get(p.id); if (!m) continue; m.seen = true; m.root.position.set(p.x, p.y, p.z); m.root.rotation.set(p.pitch, -p.heading, -p.roll);
      if (!m.root.visible) m.out = p.gear; m.out += Math.max(-dt / 3, Math.min(dt / 3, p.gear - m.out)); m.gear.visible = m.out > 0.03; m.gear.scale.y = 0.25 + 0.75 * m.out; m.gear.position.y = (1 - m.out) * 0.5;
      m.props.forEach((g, i) => { g.rotation.z = time * (18 + p.power * 34) * (i ? 1 : -1); g.children[1].visible = p.power > 0.1; });
      const beat = (time * 0.85 + p.id.length * 0.37) % 1, w = m.lamps.power, dim = this.night ? 1 : 0.35; w[0] = dim * 0.8; w[1] = beat < 0.12 ? 1.3 * (0.4 + dim) : 0; w[2] = p.speed > 12 && ((beat > 0.5 && beat < 0.54) || (beat > 0.6 && beat < 0.64)) ? 2.2 * (0.45 + dim * 0.6) : 0; w[3] = p.gear && p.speed > 1 ? 1.5 : 0;
      if (m.trail) ((m.trail.material as T.ShaderMaterial).uniforms.shown.value as number) = p.fade;
    }
    for (const m of this.models.values()) m.root.visible = m.seen;
  }
  dispose() { shapes.clear(); }
}
