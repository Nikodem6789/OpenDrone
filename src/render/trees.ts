// Trees, palms and cacti. They are grouped in squares: squares behind you are skipped, and far squares use simpler shapes.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as L from '../sim/layout';
import { oneNormal } from './grass';
import { dress } from './look';
import { M, canvasTexture } from './tools';

type Spot = [T.Vector3, T.Vector3];
export interface Card { p: T.Vector3; q: T.Quaternion; w: number; h: number; n: T.Vector3 }
const Y = new T.Vector3(0, 1, 0);

/** Flat leaf cards lit as if they were one round shape. */
export function cards(list: Card[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], v = new T.Vector3();
  for (const k of list) {
    const b = pos.length / 3;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { v.set(x * k.w, (y - 0.5) * k.h, 0).applyQuaternion(k.q).add(k.p); pos.push(v.x, v.y, v.z); nor.push(k.n.x, k.n.y, k.n.z); uv.push(x + 0.5, y); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export class Trees {
  readonly root = new T.Group();
  private squares: { x: number; z: number; r: number; near: T.Object3D; far: T.Object3D }[] = [];

  constructor(trees: L.Tree[], smooth: boolean, private reach: number, SQUARE: number) {
    const r = L.rng(77), c = new T.Color(), snowy = L.MAP.id === 'peak';
    const leafTex = canvasTexture(256, 256, (g) => {
      for (let i = 0; i < 360; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 110, v = 0.5 + r() * 0.5 - d / 700; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.3); g.fillStyle = `rgb(${225 * v},${255 * v},${190 * v})`; g.beginPath(); g.ellipse(0, 0, 5 + r() * 6, 2.6 + r() * 3, 0, 0, 7); g.fill(); g.restore(); }
    });
    const boughTex = canvasTexture(256, 256, (g) => {
      g.lineCap = 'round'; g.strokeStyle = '#8a7a60'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 12); g.stroke();
      for (let y = 250; y > 8; y -= 3) for (const s of [-1, 1]) {
        const l = 20 + (y / 256) * 92 * (0.75 + r() * 0.35), v = 0.6 + r() * 0.4, snow = snowy && r() > 0.45; g.strokeStyle = snow ? `rgb(${215 + r() * 40},${225 + r() * 30},${240 + r() * 15})` : `rgb(${205 * v},${245 * v},${205 * v})`; g.lineWidth = 2 + r() * 2.2; g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * l, y - l * 0.42 + r() * 9); g.stroke();
      }
    });
    const card = (map: T.Texture, sway: number) => dress(oneNormal(new T.MeshStandardMaterial({ map, alphaTest: smooth ? 0.3 : 0.42, alphaToCoverage: smooth, roughness: 0.95, envMapIntensity: 0.5, side: T.DoubleSide })), { sway });
    const crown = (n: number, size: number) => cards(Array.from({ length: n }, () => {
      const d = new T.Vector3(r() - 0.5, r() * 0.95 - 0.35, r() - 0.5).normalize(), p = d.clone().multiplyScalar(0.55 + r() * 0.38); p.y *= 0.92;
      return { p, q: new T.Quaternion().setFromEuler(new T.Euler((r() - 0.5) * 2.4, r() * 6.3, (r() - 0.5) * 2)), w: size, h: size, n: d.clone().setY(d.y * 0.8 + 0.35).normalize() };
    }));
    const tiers = (rows: number, full: number, wide: number) => cards(Array.from({ length: rows }, (_, k) => k).flatMap((k) => { const n = Math.max(3, full - Math.floor((k * 8) / rows / 3)); return Array.from({ length: n }, (_, i) => {
      const t = (k / rows) * 8, a = (i / n) * 6.283 + k * 0.7, len = 1.12 * (1 - t / 8.6), out = new T.Vector3(Math.cos(a), 0, Math.sin(a));
      const qq = new T.Quaternion().setFromAxisAngle(Y, -a - Math.PI / 2).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2 - 0.32));
      return { p: out.clone().multiplyScalar(len * 0.46).setY(0.17 + t * 0.103 - len * 0.03), q: qq, w: len * 0.95 * wide, h: len, n: out.clone().multiplyScalar(0.62).setY(0.78).normalize() };
    }); }));
    const frond = (a: number, droop: number, across: number, along: number) => {
      const g = new T.PlaneGeometry(0.62, 2.7, across, along).rotateX(-Math.PI / 2).translate(0, 0, -1.35), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = -p.getZ(i) / 2.7, w = Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI) ** 0.6; p.setXYZ(i, p.getX(i) * w, 0.55 * Math.sin(t * 2.4) - droop * t * t - Math.abs(p.getX(i)) * 0.55 * w, p.getZ(i) * (1 - droop * 0.12)); }
      g.computeVertexNormals(); return g.rotateY(a);
    };
    const fronds = (low: number, high: number, across: number, along: number) => mergeGeometries([...Array.from({ length: low }, (_, i) => frond((i / low) * 6.283, 1.5, across, along)), ...Array.from({ length: high }, (_, i) => frond((i / high) * 6.283 + 0.4, 0.5, across, along))])!;
    const arm = (s: number, y: number, k: number) => [new T.CapsuleGeometry(0.075, 0.2, k > 6 ? 3 : 1, k).rotateZ(Math.PI / 2).translate(s * 0.2, y, 0), new T.CapsuleGeometry(0.075, 0.24, k > 6 ? 3 : 1, k).translate(s * 0.31, y + 0.14, 0)];
    const cactus = (k: number) => mergeGeometries([new T.CapsuleGeometry(0.13, 0.78, k > 6 ? 4 : 1, k + 1).translate(0, 0.45, 0), ...arm(1, 0.42, k), ...arm(-1, 0.55, k)])!;
    const boughs = mergeGeometries([new T.CylinderGeometry(0.55, 1, 1, 8).translate(0, 0.5, 0), ...[0, 1, 2].map((i) => new T.CylinderGeometry(0.16, 0.36, 0.55, 5).translate(0, 0.27, 0).rotateZ(0.075).translate(0, 0.68, 0).rotateY(i * 2.1))])!;
    const stem = mergeGeometries(Array.from({ length: 7 }, (_, i) => new T.CylinderGeometry(0.15 - i * 0.008, 0.19 - i * 0.008, 1 / 7, 7).translate(0, (i + 0.5) / 7, 0)))!;

    const bark = M(0x5a4836, 1), core = M(0xffffff, 1, { envMapIntensity: 0.2 }), leaves = card(leafTex, 0.03), needles = card(boughTex, 0.035);
    const green = (t: L.Tree) => (t.tint > 0.93 ? c.setHSL(0.1, 0.6, 0.4) : c.setHSL(0.21 + t.tint * 0.08, 0.5, 0.33 + ((t.tint * 13) % 1) * 0.11));
    const dark = (t: L.Tree) => (snowy ? c.setHSL(0.45, 0.16, 0.42 + ((t.tint * 17) % 1) * 0.2) : c.setHSL(0.31 + t.tint * 0.07, 0.38, 0.24 + ((t.tint * 17) % 1) * 0.08));
    const round = (t: L.Tree): Spot => [new T.Vector3(t.x, t.y + t.h * 0.68, t.z), new T.Vector3(t.r * 1.22, t.h * 0.36, t.r * 1.22)], tall = (t: L.Tree): Spot => [new T.Vector3(t.x, t.y, t.z), new T.Vector3(t.r * 1.15, t.h * 1.03, t.r * 1.15)];
    const trunk = (t: L.Tree): Spot => [new T.Vector3(t.x, t.y - 0.2, t.z), new T.Vector3(0.13 + t.h * 0.012, t.h * 0.56, 0.13 + t.h * 0.012)];
    /** What a kind of tree is made of: shape up close, shape far away (null leaves it out), material, place and colour. */
    type Part = { near: T.BufferGeometry; far: T.BufferGeometry | null; mat: T.Material; spot: (t: L.Tree) => Spot; tint?: (t: L.Tree) => T.Color; cast?: boolean };
    const kinds: Record<L.Tree['kind'], Part[]> = {
      leaf: [{ near: boughs, far: new T.CylinderGeometry(0.55, 1, 1, 4).translate(0, 0.5, 0), mat: bark, spot: trunk }, { near: crown(60, 0.85), far: crown(13, 1.5), mat: leaves, spot: round, tint: green }, { near: new T.IcosahedronGeometry(0.66, 1), far: new T.IcosahedronGeometry(0.72, 0), mat: core, spot: round, tint: (t) => green(t).multiplyScalar(0.3), cast: false }],
      pine: [{ near: boughs, far: null, mat: bark, spot: trunk }, { near: tiers(8, 7, 1), far: tiers(5, 4, 1.5), mat: needles, spot: tall, tint: dark }, { near: new T.ConeGeometry(0.42, 0.84, 7).translate(0, 0.55, 0), far: new T.ConeGeometry(0.5, 0.9, 5).translate(0, 0.5, 0), mat: core, spot: tall, tint: (t) => dark(t).multiplyScalar(0.4), cast: false }],
      palm: [{ near: stem, far: new T.CylinderGeometry(0.13, 0.18, 1, 4).translate(0, 0.5, 0), mat: M(0x8a7355, 1), spot: (t) => [new T.Vector3(t.x, t.y - 0.2, t.z), new T.Vector3(1, t.h * 0.96, 1)] }, { near: fronds(9, 5, 4, 7), far: fronds(7, 3, 2, 3), mat: dress(M(0xffffff, 0.8, { side: T.DoubleSide }), { sway: 0.012 }), spot: (t) => [new T.Vector3(t.x, t.y + t.h * 0.95, t.z), new T.Vector3(1, 1, 1)], tint: (t) => c.setHSL(0.24 + t.tint * 0.06, 0.55, 0.26 + ((t.tint * 11) % 1) * 0.1) }],
      cactus: [{ near: cactus(9), far: cactus(4), mat: M(0xffffff, 0.9), spot: (t) => [new T.Vector3(t.x, t.y - 0.1, t.z), new T.Vector3(1.7, t.h, 1.7)], tint: (t) => c.setHSL(0.29 + t.tint * 0.05, 0.32, 0.27 + ((t.tint * 11) % 1) * 0.08) }],
    };

    const groups = new Map<string, L.Tree[]>(); for (const t of trees) { const k = `${Math.floor(t.x / SQUARE)},${Math.floor(t.z / SQUARE)}`, l = groups.get(k); if (l) l.push(t); else groups.set(k, [t]); }
    const m4 = new T.Matrix4(), q = new T.Quaternion();
    for (const list of groups.values()) {
      const near = new T.Group(), far = new T.Group(), ball = new T.Box3();
      for (const kind of Object.keys(kinds) as L.Tree['kind'][]) {
        const some = list.filter((t) => t.kind === kind); if (!some.length) continue;
        for (const p of kinds[kind]) {
          const o = new T.InstancedMesh(p.near, p.mat, some.length); some.forEach((t, i) => { const [at, s] = p.spot(t); o.setMatrixAt(i, m4.compose(at, q.setFromAxisAngle(Y, t.tint * 40), s)); if (p.tint) o.setColorAt(i, p.tint(t)); });
          o.castShadow = p.cast !== false; o.receiveShadow = true; near.add(o); if (!p.far) continue;
          const f = new T.InstancedMesh(p.far, p.mat, 0); f.instanceMatrix = o.instanceMatrix; f.instanceColor = o.instanceColor; f.count = some.length; f.castShadow = o.castShadow; f.receiveShadow = true; far.add(f);
        }
      }
      for (const t of list) { ball.expandByPoint(new T.Vector3(t.x, t.y, t.z)); ball.expandByPoint(new T.Vector3(t.x, t.y + t.h, t.z)); }
      const s = ball.getBoundingSphere(new T.Sphere()); this.squares.push({ x: s.center.x, z: s.center.z, r: s.radius, near, far }); near.visible = false; this.root.add(near, far);
    }
  }
  /** Shows the full shape close to the camera only. */
  update(eye: T.Vector3, zoom = 1) { for (const s of this.squares) { const near = Math.hypot(eye.x - s.x, eye.z - s.z) - s.r < this.reach * zoom; s.near.visible = near; s.far.visible = !near; } }
  setReach(v: number) { this.reach = v; }
}
