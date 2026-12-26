import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as L from '../sim/layout';
import { bladeTips, guyWires, powerLines } from '../sim/colliders';
import type { Region } from '../sim/rules';

type V3 = [number, number, number];
const M = (color: number, rough = 0.9, extra: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });

/** Picks a natural-looking ground colour. The minimap uses it too. */
export function groundColor(x: number, z: number, y: number, out: T.Color) {
  const n = L.fbm(x / 34, z / 34), f = L.noise(x / 6, z / 6);
  out.setRGB(0.20 + n * 0.13, 0.33 + n * 0.13, 0.12 + n * 0.06);
  if (n > 0.55) out.lerp(new T.Color(0.52, 0.49, 0.26), (n - 0.55) * 1.6);
  const rock = L.smooth(48, 95, y + f * 14);
  if (rock > 0) out.lerp(new T.Color(0.42, 0.41, 0.39), rock);
  const d = L.lakeD(x, z);
  if (d < 1.13) out.lerp(new T.Color(0.68, 0.61, 0.44), 1 - L.smooth(1.03, 1.13, d));
  return out.multiplyScalar(0.78 + f * 0.24 + L.noise(x / 2.7, z / 2.7) * 0.2);
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);
function rod(a: V3, b: V3, r: number, seg = 5) {
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A);
  const g = new T.CylinderGeometry(r, r, d.length(), seg, 1);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** Four-legged lattice tower. */
function lattice(x: number, y: number, z: number, h: number, w0: number, w1: number, r: number, step: number) {
  const parts: T.BufferGeometry[] = [], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (i: number, t: number): V3 => { const w = w0 + (w1 - w0) * t; return [x + c[i % 4][0] * w, y + h * t, z + c[i % 4][1] * w]; };
  const n = Math.round(h / step);
  for (let i = 0; i < 4; i++) {
    parts.push(rod(at(i, 0), at(i, 1), r, 4));
    for (let k = 0; k < n; k++) parts.push(rod(at(i + (k % 2), k / n), at(i + ((k + 1) % 2), (k + 1) / n), r * 0.6, 3));
  }
  return parts;
}

export class WorldView {
  readonly scene = new T.Scene();
  readonly sun = new T.DirectionalLight(0xfff0d8, 3.7);
  private people: L.Person[];
  private bodies!: T.InstancedMesh; private heads!: T.InstancedMesh; private legs!: T.InstancedMesh;
  private rotors: T.Group[] = [];
  private zones = new T.Group();
  private waterMap!: T.Texture;
  private plane = new T.Group();
  private beacons: T.Mesh[] = [];
  private gates: T.Mesh[] = [];
  private sky!: T.Mesh;

  constructor(buildings: L.Building[], trees: L.Tree[], people: L.Person[], shadows: boolean) {
    this.people = people;
    const s = this.scene;
    s.fog = new T.Fog(0xc3d5e2, 350, 1250);
    s.add(new T.HemisphereLight(0xcfe4ff, 0x5b6640, 1.25));
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 420 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.25;
    s.add(this.sun, this.sun.target);
    this.buildSky(); this.buildGround(); this.buildRoads(); this.buildBuildings(buildings); this.buildTrees(trees);
    this.buildObstacles(); this.buildSites(); this.buildPeople();
    s.add(this.zones);
  }

  private mesh(g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, cast = true) {
    const geo = Array.isArray(g) ? mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q)))! : g;
    const o = new T.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true;
    this.scene.add(o); return o;
  }

  private buildSky() {
    const m = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
          vec3 c=mix(vec3(.55,.68,.78),vec3(.09,.25,.56),pow(y,.55));
          float sd=max(dot(v,normalize(vec3(.55,.62,.4))),0.); c+=vec3(1.,.8,.5)*(pow(sd,900.)*4.+pow(sd,10.)*.14);
          if(v.y>.02){ float k=smoothstep(.5,.78,fb(v.xz/(v.y+.12)*1.25)); c=mix(c,vec3(.93,.94,.96),k*.8*smoothstep(.02,.2,v.y)); }
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new T.Mesh(new T.SphereGeometry(1400, 32, 20), m); this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  private buildGround() {
    const n = 300, g = new T.PlaneGeometry(L.WORLD * 1.35, L.WORLD * 1.35, n, n).rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = L.terrain(x, z);
      p.setY(i, y); groundColor(x, z, y, c); c.toArray(col, i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
    const grain = canvasTexture(256, 256, (q) => {
      const r = L.rng(3); q.fillStyle = '#d2d2d2'; q.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) { const v = 90 + r() * 165; q.fillStyle = `rgba(${v},${v},${v * 0.93},.45)`; q.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 3); }
    }, [330, 330]);
    this.mesh(g, new T.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 1 }), false);

    this.waterMap = canvasTexture(256, 256, (q) => {
      const img = q.createImageData(256, 256), P = 8;
      const w = (x: number, y: number) => { let v = 0; for (let k = 1; k <= 4; k++) v += Math.sin((x * k + y * (k % 2 ? k + 1 : -k)) * (Math.PI * 2 / 256) * P / 4 + k * 1.7) / k; return v; };
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4; img.data[i] = 128 + (w(x + 1, y) - w(x - 1, y)) * 60; img.data[i + 1] = 128 + (w(x, y + 1) - w(x, y - 1)) * 60; img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      q.putImageData(img, 0, 0);
    }, [11, 8]);
    this.waterMap.colorSpace = T.NoColorSpace;
    const water = this.mesh(new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x1f5566, roughness: 0.18, metalness: 0.25, normalMap: this.waterMap, normalScale: new T.Vector2(0.22, 0.22), transparent: true, opacity: 0.9 }), false);
    water.scale.set(L.LAKE.rx * 1.12, 1, L.LAKE.rz * 1.12); water.position.set(L.LAKE.x, L.WATER_Y, L.LAKE.z);
  }

  private strip(x1: number, z1: number, x2: number, z2: number, w: number, lift: number) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(len / 5));
    const g = new T.PlaneGeometry(w, len, Math.max(1, Math.round(w / 4)), n).rotateX(-Math.PI / 2).rotateY(Math.atan2(x2 - x1, z2 - z1)).translate((x1 + x2) / 2, 0, (z1 + z2) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, L.terrain(p.getX(i), p.getZ(i)) + lift);
    g.computeVertexNormals(); return g;
  }
  private buildRoads() {
    const lay = (m: T.MeshStandardMaterial, k: number) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k * 2; return m; };
    this.mesh(L.ROADS.slice(1).map((q, i) => this.strip(q[0], q[1], q[2], q[3], q[4], 0.12 + i * 0.004)), lay(M(0x4a4c4f), 2), false);
    this.mesh([this.strip(-240, 95, 245, 95, 4, 0.1)], lay(M(0xb5a47e), 2), false);
    const a = L.zone('airfield');
    this.mesh([this.strip(a.x - 95, a.z, a.x + 95, a.z, 18, 0.1), this.strip(a.x + 40, a.z - 45, a.x + 40, a.z, 10, 0.11)], lay(M(0x3f4246), 2), false);
    const marks: T.BufferGeometry[] = [];
    for (let i = -8; i <= 8; i++) marks.push(this.strip(a.x + i * 10 - 2.5, a.z, a.x + i * 10 + 2.5, a.z, 0.6, 0.16));
    for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) marks.push(this.strip(a.x + s * 92 - 4, a.z + i * 2.2, a.x + s * 92 + 4, a.z + i * 2.2, 1, 0.16));
    for (const x of [245, 310]) for (let z = -135; z < 90; z += 9) marks.push(this.strip(x, z, x, z + 4, 0.18, 0.19));
    this.mesh(marks, lay(M(0xe9e9e2), 4), false);
    const pad = canvasTexture(256, 256, (q) => {
      q.fillStyle = '#f26a1b'; q.beginPath(); q.arc(128, 128, 126, 0, 7); q.fill();
      q.strokeStyle = '#fff'; q.lineWidth = 9; q.beginPath(); q.arc(128, 128, 104, 0, 7); q.stroke();
      q.fillStyle = '#fff'; q.font = 'bold 150px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('H', 128, 136);
    });
    const d = this.mesh(new T.CircleGeometry(0.75, 40).rotateX(-Math.PI / 2), lay(new T.MeshStandardMaterial({ map: pad, transparent: true }), 6), false);
    d.position.y = L.terrain(0, 0) + 0.03;
  }

  private buildBuildings(list: L.Building[]) {
    const win = canvasTexture(128, 128, (q) => {
      q.fillStyle = '#fff'; q.fillRect(0, 0, 128, 128);
      for (const x of [16, 76]) { q.fillStyle = '#ece8e0'; q.fillRect(x - 4, 32, 44, 60); q.fillStyle = '#33434f'; q.fillRect(x, 36, 36, 52); q.fillStyle = '#7d98a8'; q.fillRect(x, 36, 36, 16); q.fillStyle = '#ece8e0'; q.fillRect(x + 16, 36, 3, 52); }
    }, [1, 1]);
    const walls: T.BufferGeometry[] = [], roofs: T.BufferGeometry[] = [], flats: T.BufferGeometry[] = [];
    const c = new T.Color();
    for (const b of list) {
      const y = L.terrain(b.x, b.z), g = box(b.w, b.h + 1, b.d, b.x, y + b.h / 2 - 0.5, b.z), uv = g.attributes.uv, nrm = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round((Math.abs(nrm.getX(i)) > 0.5 ? b.d : b.w) / 6), uv.getY(i) * Math.max(1, Math.round(b.h / 3)));
      c.set(b.color); const col = new Float32Array(uv.count * 3); for (let i = 0; i < uv.count; i++) c.toArray(col, i * 3);
      g.setAttribute('color', new T.BufferAttribute(col, 3)); walls.push(g);
      if (b.roof) {
        const s = new T.Shape(); s.moveTo(-b.d / 2 - 0.5, 0); s.lineTo(b.d / 2 + 0.5, 0); s.lineTo(0, b.roof); s.closePath();
        roofs.push(new T.ExtrudeGeometry(s, { depth: b.w + 0.8, bevelEnabled: false }).translate(0, 0, -b.w / 2 - 0.4).rotateY(Math.PI / 2).translate(b.x, y + b.h, b.z));
      } else flats.push(box(b.w + 0.3, 0.25, b.d + 0.3, b.x, y + b.h - 0.12, b.z));
    }
    this.mesh(walls, new T.MeshStandardMaterial({ map: win, vertexColors: true, roughness: 0.85 }));
    this.mesh(roofs, M(0x8a4634)); this.mesh(flats, M(0x7d8084));
  }

  private buildTrees(trees: L.Tree[]) {
    const m4 = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(), Y = new T.Vector3(0, 1, 0);
    const lumpy = (g: T.BufferGeometry, k: number) => {
      const p = g.attributes.position, v = new T.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = 1 + (L.noise(v.x * 3 + 20 + v.y * 2, v.z * 3 + 20 - v.y) - 0.5) * k; p.setXYZ(i, v.x * f, v.y * f, v.z * f); }
      g.computeVertexNormals(); return g;
    };
    const place = (list: L.Tree[], g: T.BufferGeometry, mat: T.Material, set: (t: L.Tree) => [T.Vector3, T.Vector3], color?: (t: L.Tree) => T.Color) => {
      const o = new T.InstancedMesh(g, mat, list.length);
      list.forEach((t, i) => { const [p, s] = set(t); o.setMatrixAt(i, m4.compose(p, q.setFromAxisAngle(Y, t.tint * 40), s)); if (color) o.setColorAt(i, color(t)); });
      o.castShadow = true; o.receiveShadow = true; this.scene.add(o);
    };
    const pine = trees.filter((t) => t.pine), leaf = trees.filter((t) => !t.pine), leafMat = new T.MeshStandardMaterial({ roughness: 1, flatShading: true });
    place(trees, new T.CylinderGeometry(0.6, 1, 1, 6).translate(0, 0.5, 0), M(0x5c4632), (t) => [new T.Vector3(t.x, t.y - 0.2, t.z), new T.Vector3(0.2, t.h * 0.55, 0.2)]);
    place(leaf, lumpy(new T.IcosahedronGeometry(1, 2), 0.55), leafMat, (t) => [new T.Vector3(t.x, t.y + t.h * 0.68, t.z), new T.Vector3(t.r * 1.2, t.h * 0.34, t.r * 1.2)], (t) => c.setHSL(0.23 + t.tint * 0.07, 0.42, 0.22 + t.tint * 0.09));
    const cones = mergeGeometries([0, 1, 2].map((k) => lumpy(new T.ConeGeometry(1 - k * 0.27, 0.46, 9, 1), 0.2).translate(0, 0.35 + k * 0.23, 0)))!;
    place(pine, cones, leafMat, (t) => [new T.Vector3(t.x, t.y, t.z), new T.Vector3(t.r * 1.05, t.h, t.r * 1.05)], (t) => c.setHSL(0.33 + t.tint * 0.05, 0.34, 0.15 + t.tint * 0.06));
  }

  private buildObstacles() {
    L.GATES.forEach((g, i) => {
      const y = L.terrain(g.x, g.z) + g.y, o = this.mesh(new T.TorusGeometry(g.r, 0.1, 10, 48).translate(g.x, y, g.z), M(0xff7a1a, 0.5, { emissive: 0xff5a00, emissiveIntensity: i ? 0.25 : 1.1 }));
      this.gates.push(o); this.mesh(rod([g.x, y - g.y, g.z], [g.x, y - g.r, g.z], 0.06, 8), M(0xe8e8e8));
    });
    this.mesh(L.POLES.map((p) => rod([p.x, L.terrain(p.x, p.z), p.z], [p.x, p.h, p.z], 0.07, 8)), M(0xf5f5f5));
    this.mesh(L.POLES.map((p) => box(0.9, 0.55, 0.03, p.x + 0.45, p.h - 0.3, p.z)), M(0xe33b2e, 0.8, { side: T.DoubleSide }));

    const c = L.CRANE, cy = L.terrain(c.x, c.z), top = cy + c.h, crane = lattice(c.x, cy, c.z, c.h + 6, 0.9, 0.9, 0.1, 2.2);
    for (let i = -c.back; i < c.jib; i += 2.4) {
      const e = Math.min(i + 2.4, c.jib), X = (v: number) => c.x - v;
      for (const s of [-0.6, 0.6]) crane.push(rod([X(i), top - 0.4, c.z + s], [X(e), top - 0.4, c.z + s], 0.08, 4), rod([X(i), top - 0.4, c.z + s], [X(e), top + 0.8, c.z], 0.05, 3));
      crane.push(rod([X(i), top + 0.8, c.z], [X(e), top + 0.8, c.z], 0.08, 4));
    }
    crane.push(rod([c.x, top + 6, c.z], [c.x - 27, top + 0.8, c.z], 0.05), rod([c.x, top + 6, c.z], [c.x + c.back, top + 0.8, c.z], 0.05), box(2, 2.2, 1.8, c.x - 1.6, top - 2, c.z + 1.2));
    this.mesh(crane, M(0xf2b51d, 0.6));
    this.mesh([box(3, 3, 1.6, c.x + c.back - 1, top - 1.5, c.z), rod([c.x - 27, top, c.z], [c.x - 27, cy + 14, c.z], 0.05), box(3, 1.4, 1.4, c.x - 27, cy + 13.3, c.z)], M(0x74777b));

    const m = L.MAST, my = L.terrain(m.x, m.z);
    this.mesh([...lattice(m.x, my, m.z, m.h, 0.45, 0.35, 0.05, 1.6), ...guyWires().map(([a, b]) => rod(a, b, 0.03, 3))], M(0xc94b3c, 0.6));
    const steel = M(0x868c91, 0.55, { metalness: 0.4 });
    this.mesh(L.PYLONS.flatMap((p, i) => {
      const n = L.PYLONS[Math.min(i + 1, 2)], q = L.PYLONS[Math.max(i - 1, 0)], a = -Math.atan2(-(n.z - q.z), n.x - q.x) + Math.PI / 2, y = L.terrain(p.x, p.z);
      return [...lattice(0, 0, 0, p.h, 1.9, 0.35, 0.09, 3), ...[18.4, 23.4].flatMap((h) => [rod([-5.6, h, 0], [5.6, h, 0], 0.12), rod([-5.6, h, 0], [0, h + 1.8, 0], 0.07), rod([5.6, h, 0], [0, h + 1.8, 0], 0.07)])].map((g) => g.rotateY(-a).translate(p.x, y, p.z));
    }), steel);
    this.mesh(powerLines().flatMap((w) => w.slice(1).map((b, i) => rod(w[i], b, 0.035, 3))), M(0x2b2d30), false);
    const balls: T.BufferGeometry[] = [];
    powerLines().forEach((w, i) => { if (i % 6 === 4) for (const k of [3, 5, 7]) balls.push(new T.SphereGeometry(0.45, 12, 8).translate(...w[k])); });
    this.mesh(balls, M(0xff5a1f, 0.5));

    const white = M(0xeef0f1, 0.5);
    L.TURBINES.forEach((t) => {
      const y = L.terrain(t.x, t.z);
      this.mesh([new T.CylinderGeometry(0.8, 1.4, t.h, 14).translate(t.x, y + t.h / 2, t.z), box(1.8, 1.8, 4.4, t.x, y + t.h, t.z)], white);
      const g = new T.Group(), blade = new T.BoxGeometry(1.3, t.blade, 0.18, 1, 4).translate(0, t.blade / 2, 0), p = blade.attributes.position;
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1.05 - (0.85 * p.getY(i)) / t.blade));
      for (let k = 0; k < 3; k++) { const b = new T.Mesh(blade, white); b.rotation.z = -(k * Math.PI * 2) / 3; b.castShadow = true; g.add(b); }
      g.add(new T.Mesh(new T.SphereGeometry(0.9, 12, 10), white)); this.rotors.push(g); this.scene.add(g);
    });
  }

  private buildSites() {
    const p = L.zone('restricted'), e = L.zone('event'), m = L.zone('emergency'), a = L.zone('airfield');
    const tower = new T.LatheGeometry([[6.4, 0], [5.2, 9], [4.5, 18], [4.6, 25], [5.1, 30]].map(([x, y]) => new T.Vector2(x, y)), 28);
    for (const s of [-1, 1]) this.mesh(tower.clone().translate(p.x + s * 27, 0, p.z + 6), M(0xcac8c1, 0.9, { side: T.DoubleSide }));
    const fence: T.BufferGeometry[] = [];
    for (let i = 0; i < 60; i++) { const q = (i / 60) * 6.2832, u = ((i + 1) / 60) * 6.2832, R = 46, A: V3 = [p.x + Math.cos(q) * R, 0, p.z + Math.sin(q) * R], B: V3 = [p.x + Math.cos(u) * R, 0, p.z + Math.sin(u) * R]; A[1] = L.terrain(A[0], A[2]); B[1] = L.terrain(B[0], B[2]); fence.push(rod(A, [A[0], A[1] + 2.6, A[2]], 0.06, 4)); for (const h of [0.6, 1.5, 2.4]) fence.push(rod([A[0], A[1] + h, A[2]], [B[0], B[1] + h, B[2]], 0.025, 3)); }
    this.mesh(fence, M(0x777d82));

    this.mesh([box(18, 1.4, 8, e.x, 0.7, e.z - 20), box(18, 0.5, 8, e.x, 7.8, e.z - 20), box(18, 7, 0.4, e.x, 4.5, e.z - 23.8), ...[-1, 1].flatMap((s) => [box(1.8, 5, 1.6, e.x + s * 8, 3.9, e.z - 17)])], M(0x24262b, 0.6));
    this.mesh([box(9, 4, 0.1, e.x, 4.4, e.z - 23.4)], new T.MeshStandardMaterial({ color: 0x5a3bd6, emissive: 0x7040ff, emissiveIntensity: 0.9 }), false);
    const car = (x: number, z: number, color: number, w = 4.3, h = 1.4) => { this.mesh([box(w, h * 0.55, 1.8, x, h * 0.48, z), box(w * 0.55, h * 0.5, 1.6, x - w * 0.05, h, z)], M(color, 0.35, { metalness: 0.3 })); this.mesh([-1, 1].flatMap((i) => [-1, 1].map((j) => new T.CylinderGeometry(0.34, 0.34, 0.25, 12).rotateX(Math.PI / 2).translate(x + i * w * 0.32, 0.34, z + j * 0.85))), M(0x18191b)); };
    car(m.x - 6, m.z, 0xf4f4f0, 6, 2.5); car(m.x + 5, m.z - 2, 0xc62020, 7, 2.8); car(m.x + 1, m.z + 7, 0x2d5fc4); car(m.x + 9, m.z + 7, 0x9a9da1);
    for (const [x, z] of [[m.x - 6, m.z], [m.x + 5, m.z - 2]]) { const b = new T.Mesh(box(0.9, 0.3, 1.4), new T.MeshStandardMaterial({ color: 0x3377ff, emissive: 0x2266ff })); b.position.set(x, 3.4, z); this.beacons.push(b); this.scene.add(b); }
    [[240, -90, 0xb23a35], [313, -30, 0x3a6fb2], [248, 40, 0xe2e2df], [307, 60, 0x4b4f55]].forEach(([x, z, c]) => car(x, z, c));

    const white = M(0xf2f3f4, 0.4), g = new T.Group();
    const add = (q: T.BufferGeometry, mat: T.Material = white) => { const o = new T.Mesh(q, mat); o.castShadow = true; g.add(o); };
    add(new T.CapsuleGeometry(0.75, 6, 6, 14).rotateZ(Math.PI / 2)); add(box(1.5, 0.14, 11, 0.8, 0.65)); add(box(0.9, 0.1, 3.4, -3.8, 0.2)); add(box(1.1, 1.6, 0.12, -3.8, 0.9)); add(box(0.05, 2, 0.12, 3.9), M(0x222222)); add(box(1.2, 0.5, 1.2, 1.4, 0.62), M(0x31424e, 0.2));
    this.plane = g; this.plane.position.set(a.x, 1.2, a.z); this.scene.add(g);
  }

  private buildPeople() {
    const n = this.people.length, make = (g: T.BufferGeometry, k: number) => { const o = new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: 0.9 }), k); o.castShadow = true; o.frustumCulled = false; this.scene.add(o); return o; };
    const torso = mergeGeometries([new T.CapsuleGeometry(0.19, 0.36, 4, 10).scale(1.1, 1, 0.75).translate(0, 1.15, 0), ...[-1, 1].map((s) => new T.CapsuleGeometry(0.055, 0.48, 3, 6).rotateZ(s * 0.1).translate(s * 0.28, 1.1, 0))])!;
    this.bodies = make(torso, n); this.heads = make(new T.SphereGeometry(0.125, 12, 10).translate(0, 1.63, 0), n); this.legs = make(new T.CapsuleGeometry(0.075, 0.68, 3, 6).translate(0, -0.4, 0), n * 2);
    const c = new T.Color(), skin = [0xf0c9a5, 0xd9a47a, 0xa8714a, 0x6d4630];
    this.people.forEach((p, i) => { this.bodies.setColorAt(i, c.setHSL((p.tint * 7) % 1, 0.45, 0.35 + p.tint * 0.3)); this.heads.setColorAt(i, c.set(skin[Math.floor(p.tint * 97) % 4])); c.setHSL(0.6, 0.2, 0.15 + p.tint * 0.2); this.legs.setColorAt(i * 2, c); this.legs.setColorAt(i * 2 + 1, c); });
    // You, the pilot, standing behind the pad with the controller.
    const y = L.terrain(L.PILOT.x, L.PILOT.z), at = (g: T.BufferGeometry) => g.translate(L.PILOT.x, y, L.PILOT.z);
    this.mesh(at(torso.clone()), M(0x1f9bd6)); this.mesh(at(new T.SphereGeometry(0.125, 12, 10).translate(0, 1.63, 0)), M(0xd9a47a));
    this.mesh([-1, 1].map((s) => at(new T.CapsuleGeometry(0.075, 0.68, 3, 6).translate(s * 0.1, 0.45, 0))), M(0x2a2f38)); this.mesh(at(box(0.34, 0.06, 0.16, 0, 1.12, -0.28)), M(0x222326));
  }

  /** Draws the see-through walls for the chosen country's restricted areas. */
  setRegion(r: Region) {
    this.zones.clear();
    const fade = canvasTexture(8, 128, (g) => { const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.75, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,.9)'); g.fillStyle = q; g.fillRect(0, 0, 8, 128); });
    for (const q of L.ZONES) {
      const rule = r.zones[q.id]; if (!rule) continue;
      const color = rule.ceiling ? 0xffb020 : 0xff3b30, H = rule.ceiling || 60;
      const mat = new T.MeshBasicMaterial({ color, map: fade, transparent: true, opacity: 0.3, side: T.DoubleSide, depthWrite: false, fog: false });
      const ring = q.shape === 'circle' ? Array.from({ length: 65 }, (_, i) => [q.x + Math.cos((i / 64) * 6.28319) * q.r, q.z + Math.sin((i / 64) * 6.28319) * q.r])
        : [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => [q.x + i * q.hw, q.z + j * q.hd]);
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      ring.forEach(([x, z], i) => { const y = Math.max(L.terrain(x, z), L.WATER_Y); pos.push(x, y - 0.5, z, x, y + H, z); uv.push(0, 0, 0, 1); if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b, b + 1, b - 1); } });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      this.zones.add(new T.Mesh(g, mat));

      // A sign on the side that faces home.
      const d = Math.hypot(q.x, q.z), near = q.shape === 'circle' ? 1 - (q.r + 4) / d : (q.x - q.hw - 4) / q.x, sx = q.x * near, sz = q.z * near, y = L.terrain(sx, sz);
      const tex = canvasTexture(512, 320, (c) => {
        c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 320); c.strokeStyle = rule.ceiling ? '#e08a00' : '#d92318'; c.lineWidth = 22; c.strokeRect(11, 11, 490, 298);
        c.fillStyle = c.strokeStyle; c.font = 'bold 62px sans-serif'; c.textAlign = 'center'; c.fillText(rule.ceiling ? `MAX ${rule.ceiling} m` : 'NO DRONE ZONE', 256, 135, 440);
        c.fillStyle = '#222'; c.font = '44px sans-serif'; c.fillText(q.name, 256, 215, 440); c.font = '28px sans-serif'; c.fillText(r.name, 256, 264, 440);
      });
      const sign = new T.Mesh(new T.PlaneGeometry(6.4, 4), new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide }));
      sign.position.set(sx, y + 4.4, sz); sign.lookAt(0, y + 4.4, 0);
      const post = new T.Mesh(rod([sx, y - 0.5, sz], [sx, y + 2.5, sz], 0.1, 8), M(0x777b80)); this.zones.add(sign, post);
    }
  }
  nextGate(i: number) { this.gates.forEach((g, k) => { const m = g.material as T.MeshStandardMaterial; m.emissiveIntensity = k === i ? 1.1 : 0.15; m.color.set(k < i ? 0x35c46a : 0xff7a1a); m.emissive.set(k < i ? 0x18a04a : 0xff5a00); }); }

  update(time: number, focus: T.Vector3) {
    this.sky.position.copy(focus);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).add(new T.Vector3(110, 124, 80));
    this.waterMap.offset.set(time * 0.006, time * 0.004);
    this.rotors.forEach((g, i) => { const { hub, tips } = bladeTips(i, time); g.position.set(...hub); g.rotation.z = -Math.atan2(tips[0][0] - hub[0], tips[0][1] - hub[1]); });
    this.beacons.forEach((b, i) => { (b.material as T.MeshStandardMaterial).emissiveIntensity = Math.sin(time * 11 + i * 3) > 0 ? 4 : 0.2; });

    // A light aircraft flies circuits, which is why the airfield is off limits.
    const a = L.zone('airfield'), k = (time % 50) / 50, th = k * 6.2832, R = 330, cz = a.z + 120;
    const h = 1.2 + 55 * L.smooth(0.1, 0.35, k) * (1 - L.smooth(0.65, 0.9, k));
    const px = a.x + Math.sin(th) * R, pz = cz - Math.cos(th) * 120, qx = Math.cos(th) * R, qz = Math.sin(th) * 120;
    this.plane.position.set(px, Math.max(h, L.terrain(px, pz) + 1.2), pz); this.plane.rotation.set(0, -Math.atan2(qz, qx), 0);

    const m = new T.Matrix4(), w = new T.Matrix4(), e = new T.Euler();
    this.people.forEach((p, i) => {
      const y = L.terrain(p.x, p.z) + (p.crowd ? Math.abs(Math.sin(time * 4 + p.phase * 9)) * 0.12 : 0);
      m.makeRotationY(-p.heading).setPosition(p.x, y, p.z); this.bodies.setMatrixAt(i, m); this.heads.setMatrixAt(i, m);
      const sw = p.speed ? Math.sin(time * p.speed * 5 + p.phase * 9) * 0.5 : 0;
      for (const s of [0, 1]) { w.makeRotationFromEuler(e.set(s ? sw : -sw, 0, 0)).setPosition(s ? 0.1 : -0.1, 0.88, 0); this.legs.setMatrixAt(i * 2 + s, w.premultiply(m)); }
    });
    for (const o of [this.bodies, this.heads, this.legs]) o.instanceMatrix.needsUpdate = true;
  }
}
