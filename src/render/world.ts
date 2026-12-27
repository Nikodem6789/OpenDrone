import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Grass, oneNormal } from './grass';
import * as L from '../sim/layout';
import { bladeTips, guyWires, powerLines } from '../sim/colliders';
import type { Region } from '../sim/rules';
import { zoneDistance } from '../sim/zones';
import type { Run } from '../sim/run';

type V3 = [number, number, number];
const M = (color: number, rough = 0.9, extra: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });

/** Paints level bands of rock on anything steep, so cliffs look layered. */
function strata<M extends T.MeshStandardMaterial>(m: M): M {
  m.onBeforeCompile = (q) => {
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 rockP; varying float rockN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nrockP = position; rockN = normal.y;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 rockP; varying float rockN;
      float rh(float p){ return fract(sin(p*91.7)*4375.5); }
      float rn(float p){ float i=floor(p),f=fract(p); return mix(rh(i),rh(i+1.),smoothstep(.0,1.,f)); }`).replace('#include <color_fragment>', `#include <color_fragment>
      { float w = sin(rockP.x*.11)*.5+sin(rockP.z*.13+1.)*.5+sin(rockP.x*.4+rockP.z*.33)*.18, y = rockP.y+w, k = smoothstep(.93,.6,abs(rockN));
        float b = rn(y*.42)*.55+rn(y*1.7)*.3+rn(y*6.)*.15, up = rn((rockP.x+rockP.z)*.9+y*.12)*rn((rockP.x-rockP.z)*.37);
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.5,.36,.32), vec3(1.42,1.3,1.18), smoothstep(.25,.72,b))*(.82+.36*up), k); }`);
  };
  return m;
}
/** Red sandstone in layers, or snow with rock showing on the steep parts. */
function bareGround(id: string, x: number, z: number, y: number, out: T.Color) {
  const f = L.noise(x / 6, z / 6), slope = Math.hypot(L.terrain(x + 2, z) - L.terrain(x - 2, z), L.terrain(x, z + 2) - L.terrain(x, z - 2)) / 4;
  if (id === 'canyon') {
    const band = L.noise(3, (y + L.noise(x / 30, z / 30) * 5) / 2.6), wall = L.smooth(0.35, 1.1, slope);
    out.setRGB(0.66, 0.4, 0.24).lerp(new T.Color(0.74, 0.5, 0.31), L.fbm(x / 40, z / 40));
    out.lerp(new T.Color(0.42, 0.16, 0.09).lerp(new T.Color(0.72, 0.36, 0.2), band), wall * 0.92);
  } else {
    out.setRGB(0.8, 0.85, 0.92).lerp(new T.Color(0.9, 0.93, 0.97), L.fbm(x / 30, z / 30));
    out.lerp(new T.Color(0.27, 0.28, 0.31), L.smooth(0.62, 1.05, slope + (f - 0.5) * 0.3));
  }
  return out.multiplyScalar((id === 'peak' ? 1.3 : 1) * (0.86 + f * 0.14 + L.noise(x / 2.7, z / 2.7) * 0.08));
}
/** Picks a natural-looking ground colour. The minimap uses it too. */
export function groundColor(x: number, z: number, y: number, out: T.Color) {
  const id = L.MAP.id; if (id === 'canyon' || id === 'peak') return bareGround(id, x, z, y, out);
  const n = L.fbm(x / 34, z / 34), f = L.noise(x / 6, z / 6);
  out.setRGB(0.20 + n * 0.13, 0.33 + n * 0.13, 0.12 + n * 0.06);
  if (n > 0.55) out.lerp(new T.Color(0.52, 0.49, 0.26), (n - 0.55) * 1.6);
  // Farm fields: a soft patchwork away from the training field.
  const u = x * 0.96 + z * 0.28 + L.noise(x / 60, z / 60) * 7, w = z * 0.96 - x * 0.28 + L.noise(x / 60 + 9, z / 60) * 7;
  const far = id !== 'valley' ? 0 : L.smooth(175, 215, Math.hypot(x, z)) * (1 - L.smooth(14, 34, y)), fi = Math.floor(u / 74), fj = Math.floor(w / 58), kind = L.noise(fi * 5.37 + 40.5, fj * 7.13 + 40.5);
  if (far > 0) {
    const row = 0.94 + 0.06 * Math.sin((kind > 0.5 ? u : w) * 1.15), edge = Math.min(u / 74 - fi, fi + 1 - u / 74, (w / 58 - fj) * 0.8, (fj + 1 - w / 58) * 0.8) < 0.022;
    const field = edge ? new T.Color(0.14, 0.22, 0.09) : kind < 0.36 ? new T.Color(0.55, 0.47, 0.22) : kind < 0.47 ? new T.Color(0.36, 0.27, 0.17) : kind < 0.62 ? new T.Color(0.25, 0.39, 0.13) : new T.Color(0.31, 0.42, 0.17);
    out.lerp(field.multiplyScalar(edge ? 1 : row), far * 0.72);
  }
  if (id === 'city') { const paved = (1 - L.smooth(240, 268, Math.abs(x))) * L.smooth(-450, -425, z) * (1 - L.smooth(-52, -44, z)); if (paved > 0) out.lerp(new T.Color(0.36, 0.36, 0.38), paved); }
  if (id === 'island') { out.multiplyScalar(0.92); const sand = 1 - L.smooth(2.6, 3.7, y + f * 0.8); if (sand > 0) out.lerp(new T.Color(0.8, 0.7, 0.5), sand); }
  const rock = id === 'island' ? L.smooth(22, 48, y + f * 14) : L.smooth(48, 95, y + f * 14);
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
  private parts!: { still: T.InstancedMesh[]; legs: T.InstancedMesh[]; arms: T.InstancedMesh[] };
  private rotors: T.Group[] = [];
  private zones = new T.Group();
  private waterMap: T.Texture | null = null;
  private plane = new T.Group();
  private beacons: T.Mesh[] = [];
  private gates: T.Mesh[] = [];
  private sky!: T.Mesh;

  private grass: Grass | null = null;
  private course = new T.Group(); private hoops: T.Mesh[] = []; private stars: T.InstancedMesh | null = null;
  private sunDir = new T.Vector3(...L.MAP.look.sunDir).normalize();

  constructor(buildings: L.Building[], trees: L.Tree[], people: L.Person[], shadows: boolean, renderer: T.WebGLRenderer) {
    this.people = people;
    const s = this.scene;
    const k = L.MAP.look; s.fog = new T.Fog(...k.fog); s.add(new T.HemisphereLight(...k.ambient));
    this.sun.color.set(k.sun); this.sun.intensity = k.sunPower;
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 420 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.25;
    s.add(this.sun, this.sun.target);
    this.buildSky(); this.buildReflections(renderer); this.buildGround(); this.buildRoads(); this.buildBuildings(buildings); this.buildTrees(trees);
    this.buildObstacles(); this.buildSites(); this.buildPeople();
    s.add(this.zones, this.course);
    if (k.grass) { this.grass = new Grass((x, z, c) => groundColor(x, z, L.terrain(x, z), c)); s.add(this.grass.mesh); }
  }

  /** Lets metal, glass and water mirror the sky. */
  private buildReflections(renderer: T.WebGLRenderer) {
    const g = new T.PMREMGenerator(renderer), room = new T.Scene(), dome = new T.Mesh(this.sky.geometry, this.sky.material);
    const floor = new T.Mesh(new T.CircleGeometry(900, 24).rotateX(-Math.PI / 2).translate(0, -30, 0), new T.MeshBasicMaterial({ color: L.MAP.look.floor }));
    room.add(dome, floor); this.scene.environment = g.fromScene(room, 0.02, 1, 3000).texture; this.scene.environmentIntensity = 0.55; g.dispose();
  }

  /** You, seen from outside. Hidden while looking through your eyes. */
  readonly pilot = new T.Group();
  private mesh(g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, cast = true) {
    const geo = Array.isArray(g) ? mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q)))! : g;
    const o = new T.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true;
    this.scene.add(o); return o;
  }

  private buildSky() {
    const k = L.MAP.look, raw = (c: number) => ({ value: new T.Vector3((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255) });
    const m = new T.ShaderMaterial({
      uniforms: { lo: raw(k.horizon), hi: raw(k.zenith), sc: raw(k.sun), sd: { value: this.sunDir }, cl: { value: k.clouds }, st: { value: k.stars } },
      side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 lo, hi, sc, sd; uniform float cl, st;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
          vec3 c=mix(lo,hi,pow(y,.55));
          float a=max(dot(v,sd),0.); c+=sc*sc*(pow(a,900.)*4.+pow(a,10.)*.14);
          if(st>0.&&v.y>.05){ vec2 q=v.xz/(v.y+.35)*90.; float s=h(floor(q)); c+=st*step(.985,s)*smoothstep(.45,.1,length(fract(q)-.5))*smoothstep(.05,.4,v.y)*2.2; }
          if(v.y>.02){ float k=smoothstep(.5,.78,fb(v.xz/(v.y+.12)*1.25)); c=mix(c,mix(vec3(.93,.94,.96),lo*1.05+.08,st),k*.8*cl*smoothstep(.02,.2,v.y)); }
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new T.Mesh(new T.SphereGeometry(1400, 32, 20), m); this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  private buildGround() {
    const n = L.CELLS, S = L.WORLD * 1.35, g = new T.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const j = Math.floor(i / (n + 1)), x = L.AXIS[i % (n + 1)] + L.BEND[j], z = L.AXIS[j], y = L.terrain(x, z);
      p.setXYZ(i, x, y, z); uv.setXY(i, x / S, z / S); groundColor(x, z, y, c); c.toArray(col, i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
    const grain = canvasTexture(512, 512, (q) => {
      const r = L.rng(3); q.fillStyle = '#c9c9c4'; q.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 15000; i++) { // short overlapping blades, wrapped so the tile has no seams
        const v = 120 + r() * 130, x = r() * 512, y = r() * 512, dx = (r() - 0.5) * 7, dy = -3 - r() * 7; q.strokeStyle = `rgba(${v * 0.98},${v},${v * 0.88},.5)`; q.lineWidth = 0.8 + r() * 1.3;
        for (const ox of x < 8 ? [0, 512] : x > 504 ? [0, -512] : [0]) for (const oy of y < 11 ? [0, 512] : [0]) { q.beginPath(); q.moveTo(x + ox, y + oy); q.lineTo(x + ox + dx, y + oy + dy); q.stroke(); }
      }
    }, [520, 520]);
    this.mesh(g, L.MAP.id === 'canyon' ? strata(new T.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 1 })) : new T.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 1 }), false).castShadow = L.MAP.id === 'canyon';
    const lake = L.MAP.lake; if (!lake && !L.MAP.sea) return;

    this.waterMap = canvasTexture(256, 256, (q) => {
      const img = q.createImageData(256, 256), P = 8;
      const w = (x: number, y: number) => { let v = 0; for (let k = 1; k <= 4; k++) v += Math.sin((x * k + y * (k % 2 ? k + 1 : -k)) * (Math.PI * 2 / 256) * P / 4 + k * 1.7) / k; return v; };
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4; img.data[i] = 128 + (w(x + 1, y) - w(x - 1, y)) * 60; img.data[i + 1] = 128 + (w(x, y + 1) - w(x, y - 1)) * 60; img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      q.putImageData(img, 0, 0);
    }, L.MAP.sea ? [150, 150] : [lake!.rx / 10, lake!.rz / 10]);
    this.waterMap.colorSpace = T.NoColorSpace;
    const water = this.mesh(new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: L.MAP.look.water, roughness: 0.18, metalness: 0.25, normalMap: this.waterMap, normalScale: new T.Vector2(0.22, 0.22), transparent: true, opacity: 0.9 }), false);
    if (lake) { water.scale.set(lake.rx * 1.12, 1, lake.rz * 1.12); water.position.set(lake.x, L.WATER_Y, lake.z); } else { water.scale.set(1500, 1, 1500); water.position.y = L.WATER_Y; }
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
    const wide = L.ROADS.filter((q) => q[4] >= 5), paths = L.ROADS.filter((q) => q[4] < 5), strips = (l: typeof wide, up: number) => l.map((q, i) => this.strip(q[0], q[1], q[2], q[3], q[4], up + i * 0.004));
    if (wide.length) this.mesh(strips(wide, 0.12), lay(M(0x4a4c4f), 2), false);
    if (paths.length) this.mesh(strips(paths, 0.1), lay(M(0xb5a47e), 2), false);
    const marks: T.BufferGeometry[] = [], a = L.zone('airfield');
    for (const [x1, z1, x2, z2, w] of wide) { if (w < 7) continue; const l = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / l, uz = (z2 - z1) / l; for (let t = 5; t < l - 6; t += 9) marks.push(this.strip(x1 + ux * t, z1 + uz * t, x1 + ux * (t + 4), z1 + uz * (t + 4), 0.18, 0.2)); }
    if (a) {
      this.mesh([this.strip(a.x - 95, a.z, a.x + 95, a.z, 18, 0.1), this.strip(a.x + 40, a.z - 45, a.x + 40, a.z, 10, 0.11)], lay(M(0x3f4246), 2), false);
      for (let i = -8; i <= 8; i++) marks.push(this.strip(a.x + i * 10 - 2.5, a.z, a.x + i * 10 + 2.5, a.z, 0.6, 0.16));
      for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) marks.push(this.strip(a.x + s * 92 - 4, a.z + i * 2.2, a.x + s * 92 + 4, a.z + i * 2.2, 1, 0.16));
    }
    if (marks.length) this.mesh(marks, lay(M(0xe9e9e2), 4), false);
    const pad = canvasTexture(512, 512, (q) => {
      q.translate(256, 256); q.fillStyle = '#20252b'; q.beginPath(); q.arc(0, 0, 253, 0, 7); q.fill();
      q.strokeStyle = '#f07a24'; q.lineWidth = 15; q.beginPath(); q.arc(0, 0, 238, 0, 7); q.stroke();
      q.strokeStyle = '#e9edf0'; q.lineWidth = 7; q.beginPath(); q.arc(0, 0, 150, 0, 7); q.stroke();
      q.fillStyle = '#e9edf0'; q.font = 'bold 190px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('H', 0, 10);
      q.fillStyle = '#f07a24'; for (let i = 0; i < 4; i++) { q.rotate(Math.PI / 2); q.beginPath(); q.moveTo(0, -222); q.lineTo(20, -186); q.lineTo(-20, -186); q.fill(); }
    });
    const d = this.mesh(new T.CircleGeometry(0.55, 48).rotateX(-Math.PI / 2), lay(new T.MeshStandardMaterial({ map: pad, transparent: true }), 6), false);
    d.position.y = L.terrain(0, 0) + 0.03;
  }

  private buildBuildings(list: L.Building[]) {
    if (!list.length) return;
    const win = canvasTexture(256, 256, (q) => {
      const r = L.rng(9); q.fillStyle = '#f4f2ee'; q.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) { q.fillStyle = `rgba(90,80,70,${r() * 0.07})`; q.fillRect(r() * 256, r() * 256, 2 + r() * 9, 1 + r() * 2); }
      q.fillStyle = 'rgba(70,60,50,.22)'; q.fillRect(0, 250, 256, 6);
      for (const x of [34, 160]) {
        q.fillStyle = 'rgba(40,36,32,.35)'; q.fillRect(x - 7, 60, 78, 132); q.fillStyle = '#fbfaf7'; q.fillRect(x - 8, 56, 78, 128); q.fillStyle = '#b9b5ad'; q.fillRect(x - 13, 184, 88, 9);
        const g = q.createLinearGradient(x, 62, x + 62, 180); g.addColorStop(0, '#8fb0c4'); g.addColorStop(0.45, '#3d5666'); g.addColorStop(1, '#1d2a33'); q.fillStyle = g; q.fillRect(x, 64, 62, 112);
        q.fillStyle = 'rgba(235,228,214,.55)'; q.fillRect(x, 64, 11, 112); q.fillRect(x + 51, 64, 11, 112); q.fillStyle = '#fbfaf7'; q.fillRect(x + 28, 64, 6, 112); q.fillRect(x, 102, 62, 5);
      }
    }, [1, 1]);
    const tiles = canvasTexture(128, 128, (q) => { const r = L.rng(4); q.fillStyle = '#b9b0aa'; q.fillRect(0, 0, 128, 128); for (let y = 0; y < 8; y++) for (let x = -1; x < 9; x++) { const v = 175 + r() * 80, ox = x * 16 + (y % 2) * 8; q.fillStyle = `rgb(${v},${v * 0.96},${v * 0.93})`; q.beginPath(); q.roundRect(ox + 0.7, y * 16 - 3, 14.6, 17.5, [0, 0, 6, 6]); q.fill(); q.fillStyle = 'rgba(0,0,0,.28)'; q.fillRect(ox, y * 16 + 14, 16, 1.6); } }, [0.42, 0.42]);
    const doors: T.BufferGeometry[] = [], trim: T.BufferGeometry[] = [], stacks: T.BufferGeometry[] = [], r = L.rng(21);
    const walls: T.BufferGeometry[] = [], roofs: T.BufferGeometry[] = [], flats: T.BufferGeometry[] = [];
    const c = new T.Color();
    for (const b of list) {
      const y = L.terrain(b.x, b.z), g = box(b.w, b.h + 1, b.d, b.x, y + b.h / 2 - 0.5, b.z), uv = g.attributes.uv, nrm = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round((Math.abs(nrm.getX(i)) > 0.5 ? b.d : b.w) / 6), uv.getY(i) * Math.max(1, Math.round(b.h / 3)));
      c.set(b.color); const col = new Float32Array(uv.count * 3); for (let i = 0; i < uv.count; i++) c.toArray(col, i * 3);
      g.setAttribute('color', new T.BufferAttribute(col, 3)); walls.push(g);
      const dx = b.x + (r() - 0.5) * b.w * 0.3;
      for (const z of [-1, 1]) { doors.push(box(1.2, 2.3, 0.12, dx, y + 1.15, b.z + z * (b.d / 2 + 0.03))); trim.push(box(1.9, 0.12, 0.9, dx, y + 2.55, b.z + z * (b.d / 2 + 0.4)), box(1.6, 0.18, 0.8, dx, y + 0.09, b.z + z * (b.d / 2 + 0.4))); }
      trim.push(box(b.w + 0.1, 0.35, b.d + 0.1, b.x, y + 0.15, b.z));
      if (b.roof) {
        stacks.push(box(0.75, 1.9, 0.75, b.x + b.w * (r() > 0.5 ? 0.28 : -0.28), y + b.h + b.roof * 0.78, b.z + b.d * 0.12)); for (const z of [-1, 1]) trim.push(box(b.w + 0.9, 0.16, 0.18, b.x, y + b.h + 0.02, b.z + z * (b.d / 2 + 0.55)));
        const s = new T.Shape(); s.moveTo(-b.d / 2 - 0.5, 0); s.lineTo(b.d / 2 + 0.5, 0); s.lineTo(0, b.roof); s.closePath();
        roofs.push(new T.ExtrudeGeometry(s, { depth: b.w + 0.8, bevelEnabled: false }).translate(0, 0, -b.w / 2 - 0.4).rotateY(Math.PI / 2).translate(b.x, y + b.h, b.z));
      } else flats.push(box(b.w + 0.3, 0.25, b.d + 0.3, b.x, y + b.h - 0.12, b.z));
    }
    const wallM = new T.MeshStandardMaterial({ map: win, vertexColors: true, roughness: 0.85 });
    if (L.MAP.look.stars) { // some windows are lit after sunset
      const q = L.rng(17), lit = canvasTexture(1024, 1024, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) for (const o of [17, 80]) if (q() > 0.55) { g.fillStyle = ['#ffcf87', '#ffe2b0', '#ffb765', '#cfe4ff'][Math.floor(q() * 4)]; g.globalAlpha = 0.45 + q() * 0.55; g.fillRect(x * 128 + o, y * 128 + 32, 31, 56); } });
      lit.wrapS = lit.wrapT = T.RepeatWrapping; lit.repeat.set(1 / 8, 1 / 8); wallM.emissive.set(0xffffff); wallM.emissiveMap = lit; wallM.emissiveIntensity = 1.5;
    }
    this.mesh(walls, wallM); if (roofs.length) this.mesh(roofs, new T.MeshStandardMaterial({ map: tiles, color: L.MAP.id === 'peak' ? 0xeef3f8 : L.MAP.id === 'island' ? 0xc49a58 : 0xb0573f, roughness: 0.85 })); if (flats.length) this.mesh(flats, M(0x7d8084));
    this.mesh(doors, M(0x4a5b52, 0.6)); this.mesh(trim, M(0xcfcac0, 0.8)); if (stacks.length) this.mesh(stacks, M(0x8d5442));
    const plant: T.BufferGeometry[] = []; // rooftop units and parapets on flat roofs
    for (const b of list) if (!b.roof) { const y = L.terrain(b.x, b.z) + b.h; plant.push(box(1.6, 1, 1.3, b.x + b.w * 0.2, y + 0.5, b.z - b.d * 0.15), box(0.9, 0.7, 0.9, b.x - b.w * 0.22, y + 0.35, b.z + b.d * 0.2)); for (const k of [-1, 1]) plant.push(box(b.w + 0.3, 0.5, 0.2, b.x, y + 0.25, b.z + k * b.d / 2), box(0.2, 0.5, b.d + 0.3, b.x + k * b.w / 2, y + 0.25, b.z)); }
    if (plant.length) this.mesh(plant, M(0xa5a8aa, 0.7));
  }

  private buildTrees(trees: L.Tree[]) {
    const m4 = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(), Y = new T.Vector3(0, 1, 0);
    const place = (list: L.Tree[], g: T.BufferGeometry, mat: T.Material, set: (t: L.Tree) => [T.Vector3, T.Vector3], color?: (t: L.Tree) => T.Color, cast = true) => {
      if (!list.length) return;
      const o = new T.InstancedMesh(g, mat, list.length);
      list.forEach((t, i) => { const [p, s] = set(t); o.setMatrixAt(i, m4.compose(p, q.setFromAxisAngle(Y, t.tint * 40), s)); if (color) o.setColorAt(i, color(t)); });
      o.castShadow = cast; o.receiveShadow = true; this.scene.add(o);
    };
    /** Flat leaf cards lit as if they were one round shape. */
    const cards = (list: { p: T.Vector3; q: T.Quaternion; w: number; h: number; n: T.Vector3 }[]) => {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], v = new T.Vector3();
      for (const k of list) {
        const b = pos.length / 3;
        for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { v.set(x * k.w, (y - 0.5) * k.h, 0).applyQuaternion(k.q).add(k.p); pos.push(v.x, v.y, v.z); nor.push(k.n.x, k.n.y, k.n.z); uv.push(x + 0.5, y); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
    };
    const r = L.rng(77);
    const leafTex = canvasTexture(256, 256, (g) => {
      for (let i = 0; i < 330; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 108, v = 0.55 + r() * 0.45 - d / 700; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.3); g.fillStyle = `rgb(${225 * v},${255 * v},${190 * v})`; g.beginPath(); g.ellipse(0, 0, 6 + r() * 6, 3 + r() * 3, 0, 0, 7); g.fill(); g.restore(); }
    });
    const boughTex = canvasTexture(256, 256, (g) => {
      g.lineCap = 'round'; g.strokeStyle = '#8a7a60'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 12); g.stroke();
      for (let y = 250; y > 8; y -= 3) for (const s of [-1, 1]) { const l = 20 + (y / 256) * 92 * (0.75 + r() * 0.35), v = 0.6 + r() * 0.4; g.strokeStyle = `rgb(${205 * v},${245 * v},${205 * v})`; g.lineWidth = 2 + r() * 2.2; g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * l, y - l * 0.42 + r() * 9); g.stroke(); }
    });
    const card = (map: T.Texture) => oneNormal(new T.MeshStandardMaterial({ map, alphaTest: 0.42, roughness: 0.95, envMapIntensity: 0.5, side: T.DoubleSide }));
    const pine = trees.filter((t) => t.pine), leaf = trees.filter((t) => t.kind === 'leaf'), palm = trees.filter((t) => t.kind === 'palm'), cactus = trees.filter((t) => t.kind === 'cactus');

    const crown = Array.from({ length: 58 }, () => {
      const n = new T.Vector3(r() - 0.5, r() * 0.95 - 0.35, r() - 0.5).normalize(), p = n.clone().multiplyScalar(0.55 + r() * 0.38); p.y *= 0.92;
      return { p, q: new T.Quaternion().setFromEuler(new T.Euler((r() - 0.5) * 2.4, r() * 6.3, (r() - 0.5) * 2)), w: 0.85, h: 0.85, n: n.clone().setY(n.y * 0.8 + 0.35).normalize() };
    });
    const tiers = Array.from({ length: 8 }, (_, k) => k).flatMap((k) => Array.from({ length: 7 - Math.floor(k / 3) }, (_, i) => {
      const a = (i / (7 - Math.floor(k / 3))) * 6.283 + k * 0.7, len = 1.12 * (1 - k / 8.6), out = new T.Vector3(Math.cos(a), 0, Math.sin(a));
      const qq = new T.Quaternion().setFromAxisAngle(Y, -a - Math.PI / 2).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2 - 0.32));
      return { p: out.clone().multiplyScalar(len * 0.46).setY(0.17 + k * 0.103 - len * 0.03), q: qq, w: len * 0.95, h: len, n: out.clone().multiplyScalar(0.62).setY(0.78).normalize() };
    }));
    const bark = M(0x5a4836, 1), branches = mergeGeometries([new T.CylinderGeometry(0.55, 1, 1, 8).translate(0, 0.5, 0), ...[0, 1, 2].map((i) => new T.CylinderGeometry(0.16, 0.36, 0.55, 5).translate(0, 0.27, 0).rotateZ(0.075).scale(1, 1, 1).translate(0, 0.68, 0).rotateY(i * 2.1))])!;
    place([...pine, ...leaf], branches, bark, (t) => [new T.Vector3(t.x, t.y - 0.2, t.z), new T.Vector3(0.13 + t.h * 0.012, t.h * 0.56, 0.13 + t.h * 0.012)]);
    const green = (t: L.Tree) => (t.tint > 0.93 ? c.setHSL(0.1, 0.6, 0.4) : c.setHSL(0.21 + t.tint * 0.08, 0.5, 0.33 + ((t.tint * 13) % 1) * 0.11));
    const size = (t: L.Tree): [T.Vector3, T.Vector3] => [new T.Vector3(t.x, t.y + t.h * 0.68, t.z), new T.Vector3(t.r * 1.22, t.h * 0.36, t.r * 1.22)];
    place(leaf, cards(crown), card(leafTex), size, green);
    place(leaf, new T.IcosahedronGeometry(0.66, 1), M(0xffffff, 1, { envMapIntensity: 0.2 }), size, (t) => green(t).multiplyScalar(0.3), false);
    const psize = (t: L.Tree): [T.Vector3, T.Vector3] => [new T.Vector3(t.x, t.y, t.z), new T.Vector3(t.r * 1.15, t.h * 1.03, t.r * 1.15)];
    const snowy = L.MAP.id === 'peak', dark = (t: L.Tree) => snowy ? c.setHSL(0.45, 0.16, 0.42 + ((t.tint * 17) % 1) * 0.2) : c.setHSL(0.31 + t.tint * 0.07, 0.38, 0.24 + ((t.tint * 17) % 1) * 0.08);
    place(pine, cards(tiers), card(boughTex), psize, dark);
    place(pine, new T.ConeGeometry(0.42, 0.84, 7).translate(0, 0.55, 0), M(0xffffff, 1, { envMapIntensity: 0.2 }), psize, (t) => dark(t).multiplyScalar(0.4), false);

    // Palms: a slim ringed trunk and drooping fronds.
    const frond = (a: number, droop: number) => {
      const g = new T.PlaneGeometry(0.62, 2.7, 4, 7).rotateX(-Math.PI / 2).translate(0, 0, -1.35), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = -p.getZ(i) / 2.7, w = Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI) ** 0.6; p.setXYZ(i, p.getX(i) * w, 0.55 * Math.sin(t * 2.4) - droop * t * t - Math.abs(p.getX(i)) * 0.55 * w, p.getZ(i) * (1 - droop * 0.12)); }
      g.computeVertexNormals(); return g.rotateY(a);
    };
    const trunkP = mergeGeometries(Array.from({ length: 7 }, (_, i) => new T.CylinderGeometry(0.15 - i * 0.008, 0.19 - i * 0.008, 1 / 7, 7).translate(0, (i + 0.5) / 7, 0)))!;
    place(palm, trunkP, M(0x8a7355, 1), (t) => [new T.Vector3(t.x, t.y - 0.2, t.z), new T.Vector3(1, t.h * 0.96, 1)]);
    place(palm, mergeGeometries([...Array.from({ length: 9 }, (_, i) => frond((i / 9) * 6.283, 1.5)), ...Array.from({ length: 5 }, (_, i) => frond((i / 5) * 6.283 + 0.4, 0.5))])!, M(0xffffff, 0.8, { side: T.DoubleSide }), (t) => [new T.Vector3(t.x, t.y + t.h * 0.95, t.z), new T.Vector3(1, 1, 1)], (t) => c.setHSL(0.24 + t.tint * 0.06, 0.55, 0.26 + ((t.tint * 11) % 1) * 0.1));
    const arm = (s: number, y: number) => [new T.CapsuleGeometry(0.075, 0.2, 4, 8).rotateZ(Math.PI / 2).translate(s * 0.2, y, 0), new T.CapsuleGeometry(0.075, 0.24, 4, 8).translate(s * 0.31, y + 0.14, 0)];
    place(cactus, mergeGeometries([new T.CapsuleGeometry(0.13, 0.78, 6, 10).translate(0, 0.45, 0), ...arm(1, 0.42), ...arm(-1, 0.55)])!, M(0xffffff, 0.9), (t) => [new T.Vector3(t.x, t.y - 0.1, t.z), new T.Vector3(1.7, t.h, 1.7)], (t) => c.setHSL(0.29 + t.tint * 0.05, 0.32, 0.27 + ((t.tint * 11) % 1) * 0.08));
  }

  private buildObstacles() {
    L.GATES.forEach((g, i) => {
      const y = L.terrain(g.x, g.z) + g.y, o = this.mesh(new T.TorusGeometry(g.r, 0.1, 10, 48).translate(g.x, y, g.z), M(0xff7a1a, 0.5, { emissive: 0xff5a00, emissiveIntensity: i ? 0.25 : 1.1 }));
      this.gates.push(o); this.mesh(rod([g.x, y - g.y, g.z], [g.x, y - g.r, g.z], 0.06, 8), M(0xe8e8e8));
    });
    if (L.POLES.length) this.mesh(L.POLES.map((p) => rod([p.x, L.terrain(p.x, p.z), p.z], [p.x, p.h, p.z], 0.07, 8)), M(0xf5f5f5));
    if (L.POLES.length) this.mesh(L.POLES.map((p) => box(0.9, 0.55, 0.03, p.x + 0.45, p.h - 0.3, p.z)), M(0xe33b2e, 0.8, { side: T.DoubleSide }));

    for (const c of L.CRANES) {
    const cy = L.terrain(c.x, c.z), top = cy + c.h, crane = lattice(c.x, cy, c.z, c.h + 6, 0.9, 0.9, 0.1, 2.2);
    for (let i = -c.back; i < c.jib; i += 2.4) {
      const e = Math.min(i + 2.4, c.jib), X = (v: number) => c.x - v;
      for (const s of [-0.6, 0.6]) crane.push(rod([X(i), top - 0.4, c.z + s], [X(e), top - 0.4, c.z + s], 0.08, 4), rod([X(i), top - 0.4, c.z + s], [X(e), top + 0.8, c.z], 0.05, 3));
      crane.push(rod([X(i), top + 0.8, c.z], [X(e), top + 0.8, c.z], 0.08, 4));
    }
    crane.push(rod([c.x, top + 6, c.z], [c.x - 27, top + 0.8, c.z], 0.05), rod([c.x, top + 6, c.z], [c.x + c.back, top + 0.8, c.z], 0.05), box(2, 2.2, 1.8, c.x - 1.6, top - 2, c.z + 1.2));
    this.mesh(crane, M(0xf2b51d, 0.6));
    this.mesh([box(3, 3, 1.6, c.x + c.back - 1, top - 1.5, c.z), rod([c.x - 27, top, c.z], [c.x - 27, cy + 14, c.z], 0.05), box(3, 1.4, 1.4, c.x - 27, cy + 13.3, c.z)], M(0x74777b));

    }

    if (L.MASTS.length) this.mesh([...L.MASTS.flatMap((m) => lattice(m.x, L.terrain(m.x, m.z), m.z, m.h, 0.45, 0.35, 0.05, 1.6)), ...guyWires().map(([a, b]) => rod(a, b, 0.03, 3))], M(0xc94b3c, 0.6));
    const steel = M(0x868c91, 0.55, { metalness: 0.4 });
    if (L.PYLONS.length) {
    this.mesh(L.PYLONS.flatMap((p, i) => {
      const n = L.PYLONS[Math.min(i + 1, L.PYLONS.length - 1)], q = L.PYLONS[Math.max(i - 1, 0)], a = -Math.atan2(-(n.z - q.z), n.x - q.x) + Math.PI / 2, y = L.terrain(p.x, p.z);
      return [...lattice(0, 0, 0, p.h, 1.9, 0.35, 0.09, 3), ...[18.4, 23.4].flatMap((h) => [rod([-5.6, h, 0], [5.6, h, 0], 0.12), rod([-5.6, h, 0], [0, h + 1.8, 0], 0.07), rod([5.6, h, 0], [0, h + 1.8, 0], 0.07)])].map((g) => g.rotateY(-a).translate(p.x, y, p.z));
    }), steel);
    this.mesh(powerLines().flatMap((w) => w.slice(1).map((b, i) => rod(w[i], b, 0.035, 3))), M(0x2b2d30), false);
    const balls: T.BufferGeometry[] = [];
    powerLines().forEach((w, i) => { if (i % 6 === 4) for (const k of [3, 5, 7]) balls.push(new T.SphereGeometry(0.45, 12, 8).translate(...w[k])); });
    if (balls.length) this.mesh(balls, M(0xff5a1f, 0.5));
    }
    this.buildRocks();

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

  /** Stone arches, rock and ice pillars, the lighthouse, and solid blocks such as signs and boats. */
  private buildRocks() {
    const rough = (g: T.BufferGeometry, amount: number) => {
      const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), red = L.MAP.id === 'canyon', icy = L.MAP.id === 'peak', c = new T.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (L.fbm(x / 2.6 + y / 3.1 + 40, z / 2.6 - y / 4 + 40) - 0.62) * amount, b = L.noise(3, (y + L.noise(x / 9, z / 9) * 3) / 1.8);
        p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k * 0.6, z + n.getZ(i) * k);
        if (red) c.setRGB(0.48, 0.2, 0.11).lerp(new T.Color(0.76, 0.42, 0.24), b); else if (icy) c.setRGB(0.55, 0.72, 0.85).lerp(new T.Color(0.9, 0.96, 1), b); else c.setRGB(0.24, 0.23, 0.21).lerp(new T.Color(0.42, 0.39, 0.34), b);
        c.toArray(col, i * 3);
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
    };
    const stone = M(0xffffff, L.MAP.id === 'peak' ? 0.3 : 0.95, { vertexColors: true, flatShading: true }); if (L.MAP.id === 'canyon') strata(stone);
    const arches = L.MAP.arches.map((q) => rough(new T.TubeGeometry(new T.CatmullRomCurve3(L.archPoints(q).map((v) => new T.Vector3(...v))), 30, q.r * 1.04, 11), q.r * 0.75));
    const pillars = L.MAP.spires.filter((q) => q.kind !== 'lighthouse').map((q) => { const y = L.terrain(q.x, q.z) - 2, h = q.h + 2; return rough(new T.LatheGeometry((q.kind === 'ice' ? [[1.7, 0], [1.25, 0.18], [0.95, 0.45], [0.55, 0.75], [0.02, 1]] : [[2.1, 0], [1.55, 0.08], [1.3, 0.3], [1.36, 0.33], [1.12, 0.6], [1.2, 0.63], [0.98, 0.9], [0.9, 1], [0.01, 1]]).map(([r, t]) => new T.Vector2(r * q.r, t * h)), q.kind === 'ice' ? 6 : 8).scale(1.12, 1, 0.92).rotateY(q.x).translate(q.x, y, q.z), q.r * (q.kind === 'ice' ? 0.2 : 0.7)); });
    for (const g of [arches, pillars]) if (g.length) this.mesh(g, stone);
    for (const q of L.MAP.spires) if (q.kind === 'lighthouse') {
      const y = L.terrain(q.x, q.z), ring = (r1: number, r2: number, a: number, b: number) => new T.CylinderGeometry(r2, r1, b - a, 28).translate(q.x, y + (a + b) / 2, q.z), R = (t: number) => q.r * (1 - t * 0.35), top = q.h - 5;
      for (const k of [0, 1]) this.mesh([0, 1, 2, 3, 4].filter((i) => i % 2 === k).map((i) => ring(R(i / 5), R((i + 1) / 5), (i / 5) * top - (i ? 0 : 1), ((i + 1) / 5) * top)), M(k ? 0xf3f1ec : 0xc8352c, 0.6));
      this.mesh([ring(q.r * 0.95, q.r * 0.95, top, top + 0.4), ring(q.r * 0.75, 0.1, top + 3.2, top + 4.8)], M(0x2d3338, 0.5));
      this.mesh(ring(q.r * 0.6, q.r * 0.6, top + 0.4, top + 3.2), new T.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0xffd977, emissiveIntensity: 1.2, transparent: true, opacity: 0.85 }), false);
    }
    for (const color of new Set(L.MAP.blocks.map((b) => b.color))) {
      const list = L.MAP.blocks.filter((b) => b.color === color), geo = list.map((b) => box(b.w, b.h, b.d, b.x, Math.max(L.WATER_Y, L.terrain(b.x, b.z)) + b.y + b.h / 2, b.z));
      this.mesh(geo, list[0].glow ? new T.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1.1 }) : M(color, 0.5, { metalness: 0.2 }));
      const rails = list.filter((b) => b.label === 'a footbridge').flatMap((b) => [-1, 1].map((s) => box(b.w, 1.1, 0.1, b.x, L.terrain(b.x, b.z) + b.y + b.h + 0.55, b.z + s * (b.d / 2 - 0.1)))); if (rails.length) this.mesh(rails, M(0x9fd0e8, 0.1, { transparent: true, opacity: 0.45 }));
    }
  }

  private buildSites() {
    const blocks = (list: L.Block[], base: number, m: (c: number) => T.Material, geo: (b: L.Block) => T.BufferGeometry[]) => { for (const c of new Set(list.map((b) => b.color))) this.mesh(list.filter((b) => b.color === c).flatMap((b) => geo(b).map((g) => g.translate(b.x, base + b.y, b.z))), m(c)); };
    const stain = canvasTexture(256, 256, (g) => { const r = L.rng(31); g.fillStyle = '#e2e0da'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '70,66,60' : '255,255,250'},${r() * 0.09})`; g.beginPath(); g.ellipse(r() * 256, r() * 256, 1 + r() * 9, 1 + r() * 9, 0, 0, 7); g.fill(); } g.strokeStyle = 'rgba(60,58,54,.25)'; for (const v of [0, 128]) { g.strokeRect(v, -2, 128, 260); } }, [1, 1]);
    for (const at of L.FRAMES) {
    const F = { ...L.FRAME, ...at }, fy = L.terrain(F.x, F.z);
    blocks(L.frameBlocks(at).map((b) => b), fy, (c) => new T.MeshStandardMaterial({ color: c, map: stain, roughness: 0.95 }), (b) => [box(b.w, b.h + (b.y ? 0 : 0.6), b.d, 0, b.h / 2 - (b.y ? 0 : 0.3), 0)]);
    const rebar: T.BufferGeometry[] = []; for (const x of [-1, 0, 1]) for (const z of [-1, 1]) for (const k of [0, 1, 2, 3]) { const X = F.x + x * (F.w / 2 - 0.4) + (k % 2 ? 0.18 : -0.18), Z = F.z + z * (F.d / 2 - 0.4) + (k > 1 ? 0.18 : -0.18), y = fy + F.floors * F.floor; rebar.push(rod([X, y - 0.1, Z], [X, y + 0.55, Z], 0.018, 4)); }
    this.mesh(rebar, M(0x7a4a32, 0.8, { metalness: 0.4 }));
    }
    for (const t of L.TUNNELS) blocks(L.containers(t), L.terrain(t.x, t.z), (c) => M(c, 0.55, { metalness: 0.25 }), (b) => {
      const g = [box(b.w - 0.14, b.h - 0.1, b.d - 0.14, 0, b.h / 2, 0)], along = b.d > b.w, len = Math.max(b.w, b.d), wide = Math.min(b.w, b.d);
      const add = (l: number, h: number, w: number, a: number, y: number, z: number) => g.push(along ? box(w, h, l, z, y, a) : box(l, h, w, a, y, z));
      for (const s of [-1, 1]) { for (let i = 0; i < 26; i++) add(0.22, b.h - 0.3, 0.05, -len / 2 + 0.45 + i * ((len - 0.9) / 25), b.h / 2, s * (wide / 2 - 0.045)); for (const y of [0.09, b.h - 0.09]) add(len, 0.18, 0.12, 0, y, s * (wide / 2 - 0.06)); for (const e of [-1, 1]) { add(0.16, b.h, 0.16, e * (len / 2 - 0.08), b.h / 2, s * (wide / 2 - 0.08)); add(0.05, b.h - 0.4, 0.05, len / 2 - 0.02, b.h / 2, s * 0.35 * e + s * 0.3); } }
      return g;
    });
    const p = L.zone('restricted'), e = L.zone('event'), m = L.zone('emergency'), a = L.zone('airfield');
    if (p && L.MAP.id === 'valley') {
    const tower = new T.LatheGeometry([[6.4, 0], [5.2, 9], [4.5, 18], [4.6, 25], [5.1, 30]].map(([x, y]) => new T.Vector2(x, y)), 28);
    for (const s of [-1, 1]) this.mesh(tower.clone().translate(p.x + s * 27, 0, p.z + 6), M(0xcac8c1, 0.9, { side: T.DoubleSide }));
    const fence: T.BufferGeometry[] = [];
    for (let i = 0; i < 60; i++) { const q = (i / 60) * 6.2832, u = ((i + 1) / 60) * 6.2832, R = 46, A: V3 = [p.x + Math.cos(q) * R, 0, p.z + Math.sin(q) * R], B: V3 = [p.x + Math.cos(u) * R, 0, p.z + Math.sin(u) * R]; A[1] = L.terrain(A[0], A[2]); B[1] = L.terrain(B[0], B[2]); fence.push(rod(A, [A[0], A[1] + 2.6, A[2]], 0.06, 4)); for (const h of [0.6, 1.5, 2.4]) fence.push(rod([A[0], A[1] + h, A[2]], [B[0], B[1] + h, B[2]], 0.025, 3)); }
    this.mesh(fence, M(0x777d82));
    }

    if (e) {
      const y = L.terrain(e.x, e.z - 20);
      this.mesh([box(18, 1.4, 8, e.x, y + 0.7, e.z - 20), box(18, 0.5, 8, e.x, y + 7.8, e.z - 20), box(18, 7, 0.4, e.x, y + 4.5, e.z - 23.8), ...[-1, 1].map((s) => box(1.8, 5, 1.6, e.x + s * 8, y + 3.9, e.z - 17))], M(0x24262b, 0.6));
      this.mesh([box(9, 4, 0.1, e.x, y + 4.4, e.z - 23.4)], new T.MeshStandardMaterial({ color: 0x5a3bd6, emissive: 0x7040ff, emissiveIntensity: 0.9 }), false);
    }
    // Vehicles: a side profile pulled across the width, with a glass cabin and proper wheels.
    const side = (pts: [number, number][], w: number, r = 0.05) => { const q = new T.Shape(); pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath(); return new T.ExtrudeGeometry(q, { depth: w - r * 2, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3 }).translate(0, 0, -w / 2 + r); };
    const glass = new T.MeshPhysicalMaterial({ color: 0x18222b, roughness: 0.06, clearcoat: 1 }), tyre = M(0x17181a, 0.9), rim = M(0xb9bec4, 0.3, { metalness: 0.9 }), lampF = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: 0.6 }), lampR = new T.MeshStandardMaterial({ color: 0x8c0f0f, emissive: 0xc01010, emissiveIntensity: 0.5 });
    const car = (x: number, z: number, color: number, w = 4.3, h = 1.4) => {
      const y = L.terrain(x, z) + 0.02, van = h > 2, k = w / 2, W = van ? 2.1 : 1.78, paint = new T.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }), at = (g: T.BufferGeometry) => g.translate(x, y, z);
      const body: [number, number][] = van ? [[-k, 0.4], [k, 0.4], [k, h], [-k + 1.3, h], [-k + 0.35, 1.45], [-k, 1.2]] : [[-k, 0.36], [k, 0.36], [k, 0.86], [k - 0.25, 0.94], [-k + 1.15, 0.92], [-k + 0.12, 0.76], [-k, 0.62]];
      this.mesh([at(side(body, W, 0.07))], paint);
      if (van) this.mesh([at(box(0.95, 0.75, W + 0.03, -k + 1.45, 1.72, 0)), at(box(1, 0.68, W * 0.86, -k + 0.74, 1.72, 0).rotateZ(0))], glass);
      else { this.mesh([at(side([[-k + 1.05, 0.9], [k - 0.35, 0.9], [k - 0.95, h - 0.03], [-k + 1.85, h - 0.03]], W * 0.88, 0.05))], glass); this.mesh([at(side([[-k + 1.82, h - 0.06], [k - 0.92, h - 0.06], [k - 1, h + 0.01], [-k + 1.95, h + 0.01]], W * 0.88, 0.04)), at(box(0.09, h - 0.92, W * 0.885, 0.12, (h + 0.88) / 2, 0))], paint); }
      const R = van ? 0.42 : 0.34, wheel = (r: number, t: number) => [-1, 1].flatMap((i) => [-1, 1].map((j) => at(new T.CylinderGeometry(r, r, t, 22).rotateX(Math.PI / 2).translate(i * w * 0.31, R, j * (W / 2 - 0.08)))));
      this.mesh(wheel(R, 0.24), tyre); this.mesh(wheel(R * 0.62, 0.26), rim);
      this.mesh([-1, 1].map((j) => at(box(0.06, 0.15, 0.36, -k - 0.02, van ? 0.95 : 0.66, j * W * 0.34))), lampF, false); this.mesh([-1, 1].map((j) => at(box(0.06, 0.15, 0.34, k + 0.02, van ? 1.1 : 0.76, j * W * 0.35))), lampR, false);
      this.mesh([at(box(w - 0.2, 0.2, W * 0.9, 0, 0.32, 0)), ...[-1, 1].map((j) => at(box(0.12, 0.12, 0.16, -k + (van ? 1 : 1.35), van ? 1.5 : 0.98, j * (W / 2 + 0.1))))], tyre);
      if (van) { this.mesh([-1, 1].map((j) => at(box(w - 1.9, 0.3, 0.02, 0.75, 1.3, j * (W / 2 + 0.012)))), M(color === 0xc62020 ? 0xf5d020 : 0xd42020, 0.4), false); this.mesh([at(box(w * 0.5, 0.12, W * 0.55, 0.9, h + 0.08, 0))], M(0x9aa0a5, 0.4, { metalness: 0.6 })); }
    };
    if (m) { car(m.x - 6, m.z, 0xf4f4f0, 6, 2.5); car(m.x + 5, m.z - 2, 0xc62020, 7, 2.8); car(m.x + 1, m.z + 7, 0x2d5fc4); car(m.x + 9, m.z + 7, 0x9a9da1);
    for (const [x, z] of [[m.x - 6, m.z], [m.x + 5, m.z - 2]]) { const b = new T.Mesh(new RoundedBoxGeometry(0.4, 0.2, 1.5, 3, 0.08), new T.MeshStandardMaterial({ color: 0x3377ff, emissive: 0x2266ff })); b.position.set(x - 1.4, L.terrain(x, z) + (x < m.x ? 2.68 : 2.98), z); this.beacons.push(b); this.scene.add(b); } }
    L.MAP.cars.forEach(([x, z, c]) => car(x, z, c));
    if (!a) return;

    const white = M(0xf2f3f4, 0.4), g = new T.Group();
    const add = (q: T.BufferGeometry, mat: T.Material = white) => { const o = new T.Mesh(q, mat); o.castShadow = true; g.add(o); };
    add(new T.CapsuleGeometry(0.75, 6, 6, 14).rotateZ(Math.PI / 2)); add(box(1.5, 0.14, 11, 0.8, 0.65)); add(box(0.9, 0.1, 3.4, -3.8, 0.2)); add(box(1.1, 1.6, 0.12, -3.8, 0.9)); add(box(0.05, 2, 0.12, 3.9), M(0x222222)); add(box(1.2, 0.5, 1.2, 1.4, 0.62), M(0x31424e, 0.2));
    this.plane = g; this.plane.position.set(a.x, 1.2, a.z); this.scene.add(g);
  }

  private buildPeople() {
    const n = this.people.length, all: T.InstancedMesh[] = [], mat = new T.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 0.6 });
    const make = (g: T.BufferGeometry, k: number) => { const o = new T.InstancedMesh(g, mat, k); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o); all.push(o); return o; };
    const pill = (r: number, l: number, y: number, x = 0, z = 0) => new T.CapsuleGeometry(r, l, 2, 6).translate(x, y, z);
    const merge = (g: T.BufferGeometry[]) => mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q)))!;
    const lathe = (pts: number[][]) => new T.LatheGeometry(pts.map(([x, y]) => new T.Vector2(x, y)), 10);
    const torso = merge([lathe([[0.01, 0.9], [0.165, 0.91], [0.165, 0.99], [0.15, 1.1], [0.175, 1.26], [0.19, 1.37], [0.15, 1.44], [0.07, 1.475], [0.05, 1.5]]).scale(1.02, 1, 0.66)]);
    const head = merge([new T.SphereGeometry(0.1, 10, 8).scale(0.88, 1.17, 1).translate(0, 1.645, 0), pill(0.048, 0.07, 1.5), new T.ConeGeometry(0.018, 0.04, 6).rotateX(-1.9).translate(0, 1.635, -0.1)]);
    const hair = merge([new T.SphereGeometry(0.108, 10, 6, 0, Math.PI * 2, 0, 1.55).scale(0.9, 1.1, 1.04).rotateX(0.38).translate(0, 1.665, 0.008)]);
    const hips = merge([lathe([[0.01, 0.82], [0.14, 0.83], [0.168, 0.9], [0.166, 0.98]]).scale(1.02, 1, 0.7)]);
    const leg = merge([new T.CylinderGeometry(0.082, 0.058, 0.44, 7).translate(0, -0.2, 0), new T.CylinderGeometry(0.06, 0.047, 0.42, 7).translate(0, -0.6, 0)]);
    const shoe = merge([new RoundedBoxGeometry(0.09, 0.075, 0.25, 1, 0.03).translate(0, -0.835, -0.045)]);
    const sleeve = merge([pill(0.053, 0.2, -0.13)]), fore = merge([pill(0.036, 0.2, -0.38, 0, -0.015), new T.SphereGeometry(0.042, 6, 5).scale(0.7, 1.2, 1).translate(0, -0.54, -0.02)]);
    const [bodies, heads, hairs, hip] = [torso, head, hair, hips].map((g) => make(g, n)), [legs, shoes, sleeves, fores] = [leg, shoe, sleeve, fore].map((g) => make(g, n * 2));
    this.parts = { still: [bodies, heads, hairs, hip], legs: [legs, shoes], arms: [sleeves, fores] };
    const c = new T.Color(), skin = [0xf0c9a5, 0xd9a47a, 0xa8714a, 0x6d4630], locks = [0x2a1d14, 0x5a3a20, 0xb08a4a, 0x8a8480, 0x151212], tops = [0xb23a35, 0x2f5d8a, 0xe8e4da, 0x3d6b4a, 0xe0a030, 0x6a4a7a, 0x30343a, 0xc9d3da], legsC = [0x2b3a55, 0x23252a, 0x6b5c48, 0x55606b];
    this.people.forEach((p, i) => {
      const k = (m: number, l: number) => Math.floor((p.tint * m) % l);
      bodies.setColorAt(i, c.set(tops[k(911, tops.length)])); for (const s of [0, 1]) sleeves.setColorAt(i * 2 + s, c);
      heads.setColorAt(i, c.set(skin[k(97, 4)])); for (const s of [0, 1]) fores.setColorAt(i * 2 + s, c);
      hairs.setColorAt(i, c.set(locks[k(433, locks.length)])); hip.setColorAt(i, c.set(legsC[k(271, 4)])); for (const s of [0, 1]) { legs.setColorAt(i * 2 + s, c); shoes.setColorAt(i * 2 + s, c.clone().set(k(131, 3) ? 0x222222 : 0xe6e6e6)); }
    });
    // You, the pilot, standing behind the pad with the controller.
    const before = this.scene.children.length, y = L.terrain(L.PILOT.x, L.PILOT.z), at = (g: T.BufferGeometry) => g.clone().translate(L.PILOT.x, y, L.PILOT.z), arm = (g: T.BufferGeometry, s: number) => g.clone().rotateX(0.95).rotateY(s * 0.4).translate(s * 0.225, 1.38, 0);
    this.mesh(at(torso), M(0x1f8fc9)); this.mesh(at(merge([head, arm(fore, 1), arm(fore, -1)])), M(0xd9a47a)); this.mesh(at(hair), M(0x3a2718));
    this.mesh([hips, ...[-1, 1].map((s) => leg.clone().translate(s * 0.09, 0.87, 0))].map(at), M(0x2b3546)); this.mesh([-1, 1].map((s) => at(shoe.clone().translate(s * 0.09, 0.87, 0))), M(0xdedede)); this.mesh([1, -1].map((s) => at(arm(sleeve, s))), M(0x1f8fc9));
    this.mesh([new RoundedBoxGeometry(0.27, 0.05, 0.1, 3, 0.02).translate(0, 1.08, -0.46), ...[-1, 1].map((s) => new T.CylinderGeometry(0.006, 0.006, 0.05, 6).translate(s * 0.1, 1.12, -0.46))].map(at), M(0x3a3f46, 0.5)); this.mesh(at(new RoundedBoxGeometry(0.15, 0.008, 0.075, 2, 0.003).rotateX(0.5).translate(0, 1.115, -0.47)), new T.MeshStandardMaterial({ color: 0x0a1018, emissive: 0x2a5a80, emissiveIntensity: 0.6, roughness: 0.1 }));
    this.pilot.add(...this.scene.children.slice(before)); this.scene.add(this.pilot);
  }

  /** Draws the see-through walls for the chosen country's restricted areas. */
  setRegion(r: Region | null) {
    this.zones.clear(); if (!r) return;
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
      let near = 1; while (near > 0.05 && zoneDistance(q, q.x * near, q.z * near) < 4) near -= 0.005;
      const sx = q.x * near, sz = q.z * near, y = L.terrain(sx, sz);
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

  /** Puts up the race rings or the stars for the chosen game mode. */
  setRun(run: Run | null) {
    this.course.clear(); this.hoops = []; this.stars = null;
    if (run?.mode === 'race') run.course.forEach((g, i) => {
      const last = i === run.course.length - 1, o = new T.Mesh(new T.TorusGeometry(g.r, 0.16, 10, 56), new T.MeshStandardMaterial({ color: 0x101418, emissive: last ? 0xffc82e : 0x18c8ff, transparent: true })), y = L.terrain(g.x, g.z) + g.y;
      o.position.set(g.x, y, g.z); o.rotation.y = -g.a; this.course.add(o); this.hoops.push(o);
    });
    if (run?.mode === 'stars') {
      const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.45 : 1; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -0.08);
      this.stars = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0xffc21a, emissive: 0xff9d00, emissiveIntensity: 0.9, metalness: 0.3, roughness: 0.3 }), run.stars.length); this.stars.frustumCulled = false; this.stars.castShadow = true; this.course.add(this.stars);
    }
  }
  private showRun(run: Run, time: number) {
    this.hoops.forEach((o, i) => { const m = o.material as T.MeshStandardMaterial, next = i === run.next; o.visible = i >= run.next && i < run.next + 4; m.emissiveIntensity = next ? 2.6 + Math.sin(time * 6) * 0.7 : 0.7; m.opacity = next ? 1 : 0.55; });
    if (this.stars) { const m = new T.Matrix4(); run.stars.forEach((s, i) => this.stars!.setMatrixAt(i, m.makeRotationY(time * 2 + i).setPosition(s.x, s.y + Math.sin(time * 2 + i * 2) * 0.12, s.z))); this.stars.instanceMatrix.needsUpdate = true; }
  }
  /** Frees the graphics memory when you move to another map. */
  dispose() {
    this.scene.traverse((o) => {
      const m = o as T.Mesh; if (!m.isMesh) return; m.geometry.dispose(); if ((o as T.InstancedMesh).isInstancedMesh) (o as T.InstancedMesh).dispose();
      for (const q of [m.material].flat()) { for (const v of Object.values(q)) if (v instanceof T.Texture) v.dispose(); q.dispose(); }
    });
    this.scene.environment?.dispose(); this.sun.shadow.dispose();
  }

  update(time: number, focus: T.Vector3, eye: T.Vector3, run: Run | null = null) {
    this.grass?.update(eye); if (run) this.showRun(run, time);
    this.sky.position.copy(focus);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(this.sunDir, 190);
    this.waterMap?.offset.set(time * 0.006, time * 0.004);
    this.rotors.forEach((g, i) => { const { hub, tips } = bladeTips(i, time); g.position.set(...hub); g.rotation.z = -Math.atan2(tips[0][0] - hub[0], tips[0][1] - hub[1]); });
    this.beacons.forEach((b, i) => { (b.material as T.MeshStandardMaterial).emissiveIntensity = Math.sin(time * 11 + i * 3) > 0 ? 4 : 0.2; });

    // A light aircraft flies circuits, which is why the airfield is off limits.
    const a = L.zone('airfield'); if (a) {
    const k = (time % 50) / 50, th = k * 6.2832, R = 330, cz = a.z + 120;
    const h = 1.2 + 55 * L.smooth(0.1, 0.35, k) * (1 - L.smooth(0.65, 0.9, k));
    const px = a.x + Math.sin(th) * R, pz = cz - Math.cos(th) * 120, qx = Math.cos(th) * R, qz = Math.sin(th) * 120;
    this.plane.position.set(px, Math.max(h, L.terrain(px, pz) + 1.2), pz); this.plane.rotation.set(0, -Math.atan2(qz, qx), 0);
    }

    const m = new T.Matrix4(), w = new T.Matrix4(), e = new T.Euler(), z = new T.Vector3(), { still, legs, arms } = this.parts;
    this.people.forEach((p, i) => {
      const k = 0.92 + ((p.tint * 31) % 1) * 0.15, beat = Math.abs(Math.sin(time * 4 + p.phase * 9)), y = L.terrain(p.x, p.z) + (p.crowd ? beat * 0.1 : 0);
      m.makeRotationY(-p.heading).scale(z.setScalar(k)).setPosition(p.x, y, p.z); for (const o of still) o.setMatrixAt(i, m);
      const sw = p.speed ? Math.sin(time * p.speed * 5 + p.phase * 9) * 0.5 : 0, cheer = p.crowd && (p.tint * 53) % 1 > 0.6;
      for (const s of [0, 1]) {
        const q = s ? 1 : -1;
        w.makeRotationFromEuler(e.set(q * sw, 0, 0)).setPosition(q * 0.09, 0.87, 0).premultiply(m); for (const o of legs) o.setMatrixAt(i * 2 + s, w);
        w.makeRotationFromEuler(e.set(cheer ? 2.7 + beat * 0.3 : -q * sw * 0.8 + 0.08, 0, q * (cheer ? -0.25 : 0.1))).setPosition(q * 0.215, 1.38, 0).premultiply(m); for (const o of arms) o.setMatrixAt(i * 2 + s, w);
      }
    });
    const near = this.people.some((p) => Math.hypot(p.x - focus.x, p.z - focus.z) < 90), seen = this.people.some((p) => Math.hypot(p.x - eye.x, p.z - eye.z) < 420);
    for (const o of [...still, ...legs, ...arms]) { o.instanceMatrix.needsUpdate = true; o.castShadow = near; o.visible = seen; }
  }
}
