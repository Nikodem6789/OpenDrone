import * as T from 'three';
import * as L from '../sim/layout';
import { dress } from './look';
import { paved } from '../sim/traffic';

const SPAN = 52;
/** Both sides of a leaf or blade use the same normal, so the back is not lit as if it faced away. */
export function oneNormal(m: T.MeshStandardMaterial) {
  m.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal ); nonPerturbedNormal = normal;'); };
  return m;
}
/** Grass around the camera only. Tufts that fall behind are moved to the front, so it looks endless. */
export class Grass {
  readonly mesh: T.InstancedMesh;
  private seeds: { x: number; z: number; a: number; s: number }[];
  private cell: Int32Array; private shown: number;
  private strip = L.MAP.id === 'valley';

  constructor(private tint: (x: number, z: number, c: T.Color) => T.Color, count: number) {
    const COUNT = count; this.shown = count; this.cell = new Int32Array(count * 2).fill(1 << 30);
    const r = L.rng(64), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i < 11; i++) { // one tuft is eleven bent blades
      const a = r() * 6.283, d = r() * 0.16, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.09 + r() * 0.14, w = 0.007 + r() * 0.006, t = r() * 6.283, lx = Math.cos(t) * h * 0.45, lz = Math.sin(t) * h * 0.45, sx = -Math.sin(t) * w, sz = Math.cos(t) * w, b = pos.length / 3;
      pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x - sx * 0.7 + lx * 0.35, h * 0.6, z - sz * 0.7 + lz * 0.35, x + sx * 0.7 + lx * 0.35, h * 0.6, z + sz * 0.7 + lz * 0.35, x + lx, h, z + lz);
      for (let k = 0; k < 5; k++) { nor.push(0, 1, 0); const v = k < 2 ? 0.75 : k < 4 ? 1.25 : 1.7; col.push(v, v, v * 0.85); }
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    this.mesh = new T.InstancedMesh(g, dress(oneNormal(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.6, side: T.DoubleSide })), { sway: 2.2 }), COUNT); this.mesh.userData.moves = true;
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.seeds = Array.from({ length: COUNT }, () => ({ x: r() * SPAN, z: r() * SPAN, a: r() * 6.283, s: 0.4 + r() * 0.55 }));
    const c = new T.Color(1, 1, 1); for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, c);
  }
  /** Shows fewer tufts, for when the device cannot keep up. */
  thin(count: number) { this.shown = Math.min(this.cell.length / 2, count); this.mesh.count = this.shown; }
  update(eye: T.Vector3) {
    this.mesh.visible = eye.y - L.terrain(eye.x, eye.z) < 32; if (!this.mesh.visible) return;
    const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(), Y = new T.Vector3(0, 1, 0), c = new T.Color(); let moved = false;
    for (let i = 0; i < this.shown; i++) {
      const d = this.seeds[i], cx = Math.round((eye.x - d.x) / SPAN), cz = Math.round((eye.z - d.z) / SPAN);
      if (cx === this.cell[i * 2] && cz === this.cell[i * 2 + 1]) continue;
      this.cell[i * 2] = cx; this.cell[i * 2 + 1] = cz; moved = true;
      const x = d.x + cx * SPAN, z = d.z + cz * SPAN, bare = Math.hypot(x, z) < 0.85 || L.roadD(x, z) < 0.4 || L.lakeD(x, z) < 1.12 || L.FRAMES.some((f) => Math.abs(x - f.x) < L.FRAME.w / 2 && Math.abs(z - f.z) < L.FRAME.d / 2) || (this.strip && paved(x, z, 0.5))
        || L.MAP.bare?.(x, z) || (L.MAP.sea && L.terrain(x, z) < 3.4) || (L.MAP.id === 'city' && z < -44 && z > -450 && Math.abs(x) < 262);
      this.mesh.setMatrixAt(i, m.compose(p.set(x, L.terrain(x, z) - 0.02, z), q.setFromAxisAngle(Y, d.a), s.setScalar(bare ? 0 : d.s * (L.MAP.tight ? 0.34 : 1))));
      this.mesh.setColorAt(i, this.tint(x, z, c));
    }
    if (moved) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  }
}
