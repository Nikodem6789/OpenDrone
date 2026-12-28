import * as T from 'three';
import type { CraftId } from '../sim/craft';
import { WORN, type Damage } from '../sim/damage';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const mat = (color: number, rough = 0.5, metal = 0, extra: T.MeshPhysicalMaterialParameters = {}) => new T.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, ...extra });
const put = (parent: T.Object3D, g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const rbox = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z);
const cyl = (r1: number, r2: number, h: number, x = 0, y = 0, z = 0, n = 24) => new T.CylinderGeometry(r1, r2, h, n).translate(x, y, z);
type P3 = [number, number, number];

export interface DroneModel {
  root: T.Group; spin(speed: number, dt: number): void; gimbal?: T.Object3D; lights: T.MeshStandardMaterial[]; paint: T.MeshPhysicalMaterial[];
  /** One group per corner (front left, front right, back right, back left): the arm with its motor, propeller and guard. */
  corners: T.Group[]; hubs: T.Group[]; guards: T.Group[]; /** Where each motor sits. */ at: P3[];
  /** Shows what is broken: chipped blades, bent arms, a camera hanging loose, missing guards. */
  hurt(d: Damage): void;
  /** Bends an arm, in radians. 0 is straight. */
  bend(corner: number, angle: number): void;
}
/** Joins the parts of a group that share a material, so a detailed drone still draws quickly. */
function fuse(group: T.Object3D) {
  const by = new Map<T.Material, T.Mesh[]>(); for (const o of group.children) if (o instanceof T.Mesh && !o.children.length && !o.userData.keep) { const l = by.get(o.material as T.Material); if (l) l.push(o); else by.set(o.material as T.Material, [o]); }
  for (const [m, l] of by) {
    if (l.length < 2) continue; const parts = l.map((o) => { let g = (o.geometry as T.BufferGeometry); g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); o.updateMatrix(); return g.applyMatrix4(o.matrix); });
    const g = mergeGeometries(parts); if (!g) continue; for (const o of l) { o.removeFromParent(); o.geometry.dispose(); } parts.forEach((q) => q.dispose()); const o = put(group, g, m); o.castShadow = l.some((q) => q.castShadow);
  }
}
/** Guards that clip on: two hoops with ribs around each propeller, held by spokes under the motor. */
function cage(at: P3[], r: number, k: number): T.Group[] {
  const edge = mat(0xff7a1a, 0.55), dark = mat(0x24272c, 0.55);
  return at.map(([x, y, z]) => {
    const g = new T.Group(), R = r * 1.1, tube = 0.0017 * k, up = 0.013 * k, ring = (h: number, q: number, m: T.Material) => put(g, new T.TorusGeometry(q, tube, 8, 56).rotateX(Math.PI / 2).translate(x, y + h, z), m); ring(up, R * 0.985, edge); ring(-up, R, dark); ring(0, R * 1.02, dark);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; put(g, new T.CylinderGeometry(tube * 0.75, tube * 0.75, up * 2, 6).translate(x + Math.cos(a) * R * 1.005, y, z + Math.sin(a) * R * 1.005), dark); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832 + Math.atan2(z, x); put(g, new T.BoxGeometry(R - 0.012 * k, 0.0022 * k, 0.0032 * k).translate((R + 0.012 * k) / 2, 0, 0).rotateY(-a).translate(x, y - up, z), dark); } fuse(g); return g;
  });
}
/** Puts the finished parts together. joints: where each arm would bend. */
function assemble(base: Omit<DroneModel, 'spin' | 'hurt' | 'bend' | 'hubs'>, joints: T.Vector3[], p: { spin: DroneModel['spin']; hubs: T.Group[]; blades: T.Mesh[][] }): DroneModel {
  base.corners.forEach((c, i) => { c.add(p.hubs[i], base.guards[i]); fuse(c); }); fuse(base.root); if (base.gimbal) fuse(base.gimbal);
  const bend = (i: number, b: number) => { const c = base.corners[i], j = joints[i], side = Math.sign(j.x) || 1; c.quaternion.setFromEuler(new T.Euler(0, side * b * 0.5, -side * b)); c.position.copy(j).sub(j.clone().applyQuaternion(c.quaternion)); };
  return { ...base, spin: p.spin, hubs: p.hubs, bend, hurt(d) {
    base.corners.forEach((_, i) => {
      bend(i, d.arms[i] < WORN ? bent(d.arms[i]) : 0);
      base.guards[i].visible = d.guards[i] > 0.15; p.hubs[i].rotation.x = d.motors[i] < WORN ? (1 - d.motors[i]) * 0.3 : 0;
      p.blades[i].forEach((q, k) => { const h = d.props[i]; q.scale.x = h < 0.15 ? 0.22 + k * 0.13 : h < WORN && !k ? 0.6 : 1; });
    });
    if (base.gimbal) { base.gimbal.rotation.z = d.camera < WORN ? (1 - d.camera) * 0.6 : 0; base.gimbal.position.y = (base.gimbal.userData.y ??= base.gimbal.position.y) - (d.camera < WORN ? 0.006 : 0); }
  } };
}
/** How far an arm hangs down at a given health, in radians. */
export const bent = (health: number) => (1 - health) * 0.55;
const four = (root: T.Group) => [0, 1, 2, 3].map(() => { const g = new T.Group(); root.add(g); return g; });

function texture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Twisted, tapered propeller blade lying along +x. */
function blade(len: number, chord: number, sweep: number) {
  const n = 14, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = chord * (0.42 + 1.9 * t * (1 - t) ** 0.55 + 0.12 * (1 - t)) * (t > 0.96 ? 0.55 : 1), a = 0.42 - 0.3 * t, off = sweep * t * t;
    for (const s of [-0.42, 0, 0.58]) pos.push(len * (0.06 + 0.94 * t), -Math.sin(a) * c * s + (s ? 0 : c * 0.07), Math.cos(a) * c * s + off);
    if (i) for (let k = 0; k < 2; k++) { const q = i * 3 + k; idx.push(q - 3, q - 2, q, q, q - 2, q + 1); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function props(at: P3[], r: number, count: number, m: T.Material, chord: number, tint: string) {
  const disc = texture(128, 128, (g) => {
    const q = g.createRadialGradient(64, 64, 4, 64, 64, 63); q.addColorStop(0, `rgba(${tint},.1)`); q.addColorStop(0.75, `rgba(${tint},.5)`); q.addColorStop(0.95, `rgba(${tint},.75)`); q.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = q; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < count * 2; i++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 64, (i / count) * Math.PI, (i / count) * Math.PI + 0.7); g.fill(); }
  });
  const blur = new T.MeshBasicMaterial({ map: disc, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }), shapes = [blade(r, chord, -chord * 0.35), blade(r, chord, -chord * 0.35).scale(1, 1, -1)];
  const blades: T.Mesh[][] = [];
  const hubs = at.map(([x, y, z], i) => {
    const hub = new T.Group(); hub.position.set(x, y, z); hub.rotation.y = i * 1.3; blades.push([]);
    for (let k = 0; k < count; k++) { const b = put(hub, shapes[i % 2], m); b.rotation.y = (k / count) * Math.PI * 2; b.userData.keep = true; blades[i].push(b); }
    hub.add(new T.Mesh(new T.CircleGeometry(r, 40).rotateX(-Math.PI / 2), blur)); return hub;
  });
  return { hubs, blades, spin: (speed: number, dt: number) => {
    hubs.forEach((h, i) => (h.rotation.y += (i % 2 ? 1 : -1) * speed * 47 * dt)); blur.opacity = Math.min(0.55, speed * 0.5);
    for (const l of blades) for (const b of l) b.visible = speed < 0.75 || Math.floor(performance.now() / 16) % 3 === 0;
  } };
}
const outline = (pts: [number, number][], k = 1) => { const s = new T.Shape(); const all = [...pts, ...[...pts].reverse().map(([x, z]) => [-x, z] as [number, number])]; all.forEach(([x, z], i) => (i ? s.lineTo(x * k, -z * k) : s.moveTo(x * k, -z * k))); s.closePath(); return s; };
/** Same as outline, but with flowing sides instead of straight edges. */
const smooth = (pts: [number, number][], k = 1) => outline(new T.SplineCurve(pts.map(([x, z]) => new T.Vector2(x, z))).getPoints(26).map((p) => [p.x, p.y] as [number, number]), k);
const slab = (s: T.Shape, h: number, bevel: number, y: number) => new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, y, 0);

/** Folding camera drone, following the drawings in the Atom 2 manual. The nose points to -z. */
function folding(look: { shell: number; under: number; cam: 'single' | 'ball' | 'triple'; scale: number }, guards: boolean): DroneModel {
  const root = new T.Group(), corners = four(root), joints: T.Vector3[] = [], shell = mat(look.shell, 0.42, 0, { clearcoat: 0.25, clearcoatRoughness: 0.5 }), under = mat(look.under, 0.55), dark = mat(0x23262a, 0.5), metal = mat(0x4a4e54, 0.32, 0.85), rubber = mat(0x17181a, 0.8);
  const lights: T.MeshStandardMaterial[] = [];
  const hull: [number, number][] = [[0.026, -0.088], [0.041, -0.068], [0.045, -0.03], [0.041, 0.03], [0.036, 0.072], [0.029, 0.09]];
  put(root, slab(smooth(hull, 0.94), 0.02, 0.005, -0.016), under);           // lower body
  put(root, slab(smooth(hull), 0.012, 0.007, 0.01), shell);                    // canopy
  put(root, slab(smooth(hull, 0.985), 0.0016, 0, 0.0065), rubber);             // seam
  const lid: [number, number][] = [[0.019, -0.068], [0.028, -0.052], [0.029, 0.03], [0.025, 0.078], [0.019, 0.086]];
  put(root, slab(smooth(lid, 1.03), 0.001, 0, 0.0285), dark); put(root, slab(smooth(lid), 0.0035, 0.0032, 0.0275), shell); // battery lid
  put(root, rbox(0.012, 0.0012, 0.0045, 0.0005, 0, 0.0343, 0.058), dark);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) put(root, new T.BoxGeometry(0.003, 0.009, 0.0022).rotateX(0.35).translate(s * 0.0425, 0.004, 0.034 + i * 0.0062), rubber); // cooling slots
  put(root, rbox(0.05, 0.014, 0.022, 0.004, 0, 0.0005, 0.089), under); put(root, rbox(0.03, 0.006, 0.004, 0.001, 0, 0.002, 0.1005), dark);
  for (const s of [-1, 1]) put(root, cyl(0.0052, 0.0052, 0.003, s * 0.009, -0.0215, 0.012), mat(0x050608, 0.08, 0.4));           // downward sensors
  put(root, rbox(0.036, 0.003, 0.016, 0.0012, 0, -0.0205, 0.012), dark);
  for (let i = 0; i < 6; i++) put(root, new T.BoxGeometry(0.03, 0.0015, 0.0022).rotateY(0.6).translate(0, -0.0212, -0.012 - i * 0.0055), rubber);

  const at: P3[] = [[-0.128, 0.034, -0.092], [0.128, 0.034, -0.092], [0.122, 0.024, 0.104], [-0.122, 0.024, 0.104]];
  at.forEach(([x, y, z], i) => {
    const s = Math.sign(x), front = i < 2, a = new T.Vector3(s * 0.037, front ? 0.006 : -0.002, front ? -0.052 : 0.05), b = new T.Vector3(x, y - 0.022, z), d = b.clone().sub(a);
    const c = corners[i]; joints.push(a); put(root, cyl(0.0125, 0.0135, 0.019, a.x, a.y, a.z), shell);                // folding joint
    const arm = new T.Group(); arm.position.copy(a).addScaledVector(d, 0.5); arm.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.clone().normalize()); c.add(arm);
    put(arm, rbox(d.length(), 0.0115, 0.0185, 0.004), shell); put(arm, rbox(d.length() * 0.72, 0.0012, 0.0115, 0.0005, 0, 0.0059, 0), under);
    put(c, cyl(0.0165, 0.0145, 0.018, x, y - 0.0185, z), shell); put(c, cyl(0.0148, 0.0156, 0.0085, x, y - 0.0052, z), metal); put(c, cyl(0.008, 0.0145, 0.0022, x, y + 0.0001, z), metal); put(c, cyl(0.0055, 0.0065, 0.0065, x, y + 0.0032, z), dark);
    for (const k of [0, 1]) put(c, cyl(0.0016, 0.0016, 0.001, x + Math.cos(k * Math.PI) * 0.0034, y + 0.0068, z, 8), metal);
    if (front) { // long front legs hold the antennas
      const leg = put(c, new T.CylinderGeometry(0.0085, 0.005, 0.062, 4).rotateY(Math.PI / 4).scale(0.65, 1, 1.15), shell); leg.position.set(x + s * 0.007, y - 0.052, z); leg.rotation.z = s * 0.12;
      put(c, rbox(0.007, 0.004, 0.012, 0.0015, x + s * 0.0107, y - 0.083, z), rubber);
    } else put(c, new T.ConeGeometry(0.008, 0.024, 16).rotateX(Math.PI).translate(x, y - 0.038, z), under);
    const l = new T.MeshStandardMaterial({ color: 0x111111, emissive: front ? 0xff2a1a : 0x2aff5a, emissiveIntensity: 2 }); lights.push(l);
    put(c, rbox(0.009, 0.0035, 0.003, 0.001, x, y - 0.024, z + (front ? -0.0155 : 0.0155)), l);
  });
  // Three-axis gimbal: yaw post, roll arm, then the camera itself.
  const post = new T.Group(); post.position.set(0, -0.007, -0.092); root.add(post);
  put(post, cyl(0.0075, 0.0085, 0.009, 0, 0.007, 0.006), dark); put(post, rbox(0.0065, 0.021, 0.013, 0.002, 0.0245, -0.0035, 0), dark); put(post, rbox(0.03, 0.005, 0.01, 0.002, 0.012, 0.005, 0.006), dark); put(post, new T.CylinderGeometry(0.0072, 0.0072, 0.006, 20).rotateZ(Math.PI / 2).translate(0.0205, -0.004, 0), metal);
  const gimbal = new T.Group(); gimbal.position.set(0, -0.004, 0); post.add(gimbal);
  const glass = mat(0x0a0d18, 0.03, 0.1, { clearcoat: 1, clearcoatRoughness: 0, iridescence: 0.8 });
  const lens = (r: number, x: number, y: number, z: number) => { put(gimbal, new T.CylinderGeometry(r * 1.05, r * 1.12, 0.006, 28).rotateX(-Math.PI / 2).translate(x, y, z), dark); put(gimbal, new T.TorusGeometry(r * 0.97, r * 0.09, 8, 32).translate(x, y, z - 0.0032), metal); put(gimbal, new T.SphereGeometry(r * 1.23, 24, 12, 0, Math.PI * 2, 0, 0.78).rotateX(-Math.PI / 2).translate(x, y, z + r * 0.59), glass); };
  if (look.cam === 'single') { put(gimbal, rbox(0.034, 0.024, 0.025, 0.0055), mat(0x34383d, 0.45)); lens(0.0101, 0, 0, -0.0145); }
  if (look.cam === 'ball') { put(gimbal, rbox(0.032, 0.03, 0.028, 0.011), mat(0x2a2d31, 0.4)); lens(0.0115, 0, 0, -0.0155); }
  if (look.cam === 'triple') { put(gimbal, new T.SphereGeometry(0.0215, 28, 20).scale(1, 1, 0.92), mat(0x202226, 0.35)); lens(0.0085, 0.0005, 0.0085, -0.0175); lens(0.0062, -0.0085, -0.007, -0.0175); lens(0.0062, 0.0085, -0.007, -0.0175); }
  if (look.cam !== 'single') for (const s of [-1, 1]) for (const z of [-0.083, 0.088]) { put(root, new T.SphereGeometry(0.0062, 18, 12).translate(s * 0.0225, 0.0145, z), glass); put(root, rbox(0.017, 0.015, 0.012, 0.004, s * 0.022, 0.0145, z * 0.94), dark); } // obstacle sensors
  root.scale.setScalar(look.scale);
  fuse(post); const top = at.map(([x, y, z]) => [x, y + 0.0045, z] as P3), R = guards ? 0.071 : 0.077;
  return assemble({ root, gimbal, lights, paint: [shell], corners, at, guards: guards ? cage(top, R, 1) : at.map(() => new T.Group()) }, joints, props(top, R, 2, mat(0x3b3f45, 0.45, 0, { side: T.DoubleSide }), 0.0155, '55,60,66'));
}

/** Five-inch FPV quad: carbon frame, bare motors and strapped battery. The freestyle one also carries an action camera. */
function carbonQuad(race: boolean, guards: boolean): DroneModel {
  const root = new T.Group(), corners = four(root);
  const weave = texture(64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const q = (x + y) % 4 < 2; g.fillStyle = q ? '#3a3c41' : '#17181b'; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = q ? '#4a4d52' : '#222327'; g.fillRect(x * 8 + (q ? 2 : 0), y * 8 + (q ? 0 : 2), q ? 2 : 8, q ? 8 : 2); } });
  weave.wrapS = weave.wrapT = T.RepeatWrapping; weave.repeat.set(26, 26);
  const carbon = mat(0xffffff, 0.35, 0.2, { map: weave, clearcoat: 0.7, clearcoatRoughness: 0.25 }), red = mat(race ? 0x22d3b6 : 0xd8261c, 0.35, 0.75), black = mat(0x141518, 0.6), metal = mat(0x9298a0, 0.25, 0.95), tpu = mat(race ? 0xd6f02a : 0xff6a13, 0.65), board = mat(0x0d4a34, 0.5), gold = mat(0xd9a441, 0.3, 0.9);
  const lights = [new T.MeshStandardMaterial({ color: 0x200000, emissive: 0xff3020, emissiveIntensity: 3 })];
  const at: P3[] = [[-0.081, 0.031, -0.079], [0.081, 0.031, -0.079], [0.081, 0.031, 0.079], [-0.081, 0.031, 0.079]];
  for (const [i, [x, , z]] of at.entries()) {
    const c = corners[i], len = Math.hypot(x, z), a = Math.atan2(-z, x), s = new T.Shape();
    s.moveTo(0.012, -0.012); s.lineTo(len - 0.022, -0.0068); s.quadraticCurveTo(len - 0.013, -0.0135, len, -0.0135); s.absarc(len, 0, 0.0135, -Math.PI / 2, Math.PI / 2, false); s.quadraticCurveTo(len - 0.013, 0.0135, len - 0.022, 0.0068); s.lineTo(0.012, 0.012); s.closePath();
    put(c, slab(s, 0.0045, 0.0005, 0).rotateY(a), carbon);
    put(c, cyl(0.0125, 0.0125, 0.004, x, 0.007, z), black); put(c, cyl(0.0138, 0.0138, 0.0115, x, 0.0155, z, 32), red); put(c, cyl(0.0141, 0.0141, 0.0022, x, 0.0108, z, 32), metal); put(c, cyl(0.0085, 0.0136, 0.0028, x, 0.0226, z, 32), red); put(c, cyl(0.0025, 0.0025, 0.012, x, 0.029, z, 12), metal); put(c, cyl(0.0048, 0.0048, 0.0045, x, 0.0355, z, 6), red);
    for (let k = 0; k < 3; k++) { const w = put(c, new T.CapsuleGeometry(0.0009, len * 0.55, 3, 6).rotateZ(Math.PI / 2).translate(len * 0.55, 0.0058, (k - 1) * 0.0024).rotateY(a), black); w.castShadow = false; }
    put(c, new T.CapsuleGeometry(0.0055, 0.006, 4, 10).translate(x, -0.004, z), tpu);
  }
  const plate: [number, number][] = [[0.012, -0.076], [0.0185, -0.066], [0.0185, -0.034], [0.024, -0.02], [0.024, 0.02], [0.0185, 0.034], [0.0185, 0.066], [0.013, 0.074]];
  put(root, slab(outline(plate), 0.0022, 0.0003, 0.005), carbon); put(root, slab(outline(plate, 0.97), 0.0022, 0.0003, 0.0315), carbon);
  for (const s of [-1, 1]) for (const z of [-0.062, -0.028, 0.028, 0.062]) { put(root, cyl(0.0026, 0.0026, 0.024, s * 0.0145, 0.0193, z, 12), red); put(root, cyl(0.0024, 0.0024, 0.0014, s * 0.0145, 0.0348, z, 6), metal); }
  for (const [y, w] of [[0.011, 0.033], [0.0185, 0.03]]) { put(root, new T.BoxGeometry(w, 0.0014, w).translate(0, y, 0), board); for (const [a, b] of [[-0.006, 0.004], [0.007, -0.005], [0.002, 0.009]]) put(root, new T.BoxGeometry(0.007, 0.0018, 0.006).translate(a, y + 0.0016, b), black); for (const a of [-1, 1]) for (const b of [-1, 1]) put(root, cyl(0.0015, 0.0015, 0.004, a * w * 0.42, y, b * w * 0.42, 8), gold); }
  for (const s of [-1, 1]) put(root, rbox(0.002, 0.021, 0.024, 0.0008, s * 0.0135, 0.0195, -0.066), carbon);
  const cam = new T.Group(); cam.position.set(0, 0.0205, -0.068); cam.rotation.x = 0.4; root.add(cam);
  put(cam, rbox(0.019, 0.019, 0.016, 0.0025), black); put(cam, new T.CylinderGeometry(0.0072, 0.0085, 0.011, 24).rotateX(-Math.PI / 2).translate(0, 0, -0.012), black); put(cam, new T.SphereGeometry(0.0078, 20, 10, 0, Math.PI * 2, 0, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.0135), mat(0x1a0a2a, 0.02, 0.1, { clearcoat: 1, iridescence: 1 }));
  const label = texture(256, 96, (g) => { g.fillStyle = '#111317'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#ffd400'; g.fillRect(0, 0, 256, 13); g.fillRect(0, 83, 256, 13); g.fillStyle = '#fff'; g.font = 'italic 900 40px sans-serif'; g.fillText('6S', 24, 62); g.fillStyle = '#ffd400'; g.font = 'bold 19px sans-serif'; g.fillText('1300', 176, 46); g.fillText('22.2V', 176, 70); });
  put(root, rbox(0.036, 0.031, 0.074, 0.003, 0, 0.0505, 0.014), mat(0xffffff, 0.45, 0, { map: label })); put(root, rbox(0.0385, 0.0335, 0.013, 0.003, 0, 0.0505, 0.012), black); put(root, rbox(0.012, 0.003, 0.0135, 0.001, 0, 0.0677, 0.012), red);
  put(root, rbox(0.0085, 0.013, 0.016, 0.002, 0.011, 0.034, 0.066), mat(0xf0c419, 0.5)); for (const s of [-1, 1]) put(root, new T.TorusGeometry(0.012, 0.0014, 8, 16, Math.PI).rotateY(Math.PI / 2).translate(0.009 + s * 0.002, 0.045, 0.056), s > 0 ? mat(0xc01818, 0.5) : black);
  if (!race) {
  const gp = new T.Group(); gp.position.set(0, 0.051, -0.047); gp.rotation.x = 0.36; root.add(gp); put(gp, rbox(0.036, 0.012, 0.022, 0.003, 0, -0.017, 0.002), tpu); put(gp, rbox(0.04, 0.03, 0.02, 0.004), black); put(gp, rbox(0.017, 0.017, 0.006, 0.0025, 0.009, 0.004, -0.0112), mat(0x24272c, 0.4)); put(gp, new T.CylinderGeometry(0.006, 0.006, 0.002, 24).rotateX(Math.PI / 2).translate(0.009, 0.004, -0.0143), mat(0x090d1c, 0.03, 0.1, { clearcoat: 1 })); put(gp, rbox(0.012, 0.009, 0.001, 0.0004, -0.01, -0.004, -0.0104), mat(0x4a5a66, 0.2));
  } else root.scale.set(0.9, 0.82, 1);
  for (const s of [-1, 1]) { const t = new T.Group(); t.position.set(s * 0.009, 0.034, 0.072); t.rotation.set(0.85, 0, -s * 0.5); root.add(t); put(t, cyl(0.0022, 0.0022, 0.03, 0, 0.012, 0, 10), tpu); put(t, cyl(0.0012, 0.0012, 0.05, 0, 0.045, 0, 8), black); put(t, cyl(0.0068, 0.0068, 0.0085, 0, 0.073, 0, 20), black); }
  put(root, rbox(0.03, 0.006, 0.003, 0.001, 0, 0.0195, 0.075), lights[0]);
  fuse(cam); const top = at.map(([x, , z]) => [x, 0.0305, z] as P3);
  return assemble({ root, lights, paint: [red, tpu], corners, at, guards: guards ? cage(top, 0.0645, 0.95) : at.map(() => new T.Group()) }, at.map(([x, , z]) => new T.Vector3(x * 0.2, 0.004, z * 0.2)), props(top, 0.0645, 3, mat(race ? 0xff3d9a : 0x26b7ff, 0.25, 0, { transparent: true, opacity: 0.82, side: T.DoubleSide }), 0.0135, race ? '255,80,160' : '60,170,235'));
}

/** Small drones with rings around the propellers. */
function ducted(o: { r: number; x: number; z: number; tall: number; shell: number; body: number; grill: boolean; kind: 'neo' | 'avata' | 'whoop' }): DroneModel {
  const root = new T.Group(), corners = four(root), guards = four(root), shell = mat(o.shell, 0.45, 0, { clearcoat: 0.3 }), body = mat(o.body, 0.5), dark = mat(0x1b1d20, 0.55), metal = mat(0x9298a0, 0.3, 0.9), glass = mat(0x0a0d18, 0.03, 0.1, { clearcoat: 1, iridescence: 0.8 });
  const at: P3[] = [[-o.x, 0, -o.z], [o.x, 0, -o.z], [o.x, 0, o.z], [-o.x, 0, o.z]], wall = o.r * 0.06;
  const ring = new T.LatheGeometry([[o.r + wall * 0.4, 0], [o.r + wall * 1.5, o.tall * 0.3], [o.r + wall * 1.7, o.tall * 0.75], [o.r + wall, o.tall], [o.r + wall * 0.3, o.tall * 0.92], [o.r, o.tall * 0.5], [o.r + wall * 0.4, 0]].map(([x, y]) => new T.Vector2(x, y)), 48);
  for (const [n, [x, , z]] of at.entries()) {
    const c = corners[n]; put(guards[n], ring.clone().translate(x, 0, z), shell); put(c, cyl(o.r * 0.17, o.r * 0.2, o.tall * 0.5, x, o.tall * 0.3, z), dark); put(c, cyl(o.r * 0.12, o.r * 0.16, o.tall * 0.16, x, o.tall * 0.72, z), metal);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + Math.atan2(-z, -x); put(c, new T.BoxGeometry(o.r, o.tall * 0.12, o.r * 0.075).translate(o.r / 2, 0, 0).rotateY(-a).translate(x, o.tall * 0.12, z), shell); }
    if (o.grill) for (let i = 0; i < 9; i++) put(guards[n], new T.BoxGeometry(o.r * 0.98, o.tall * 0.05, o.r * 0.03).translate(o.r / 2, 0, 0).rotateY((i / 9) * 6.283).translate(x, o.tall * 0.97, z), shell);
  }
  const gimbal = new T.Group(), L = new T.MeshStandardMaterial({ color: 0x111111, emissive: o.kind === 'whoop' ? 0x31ff8a : 0x2aff5a, emissiveIntensity: 2 });
  if (o.kind === 'neo') {
    put(root, rbox(0.045, 0.026, 0.13, 0.011, 0, 0.018, 0.002), body); put(root, rbox(0.034, 0.003, 0.07, 0.0012, 0, 0.0315, 0.02), shell); put(root, cyl(0.006, 0.006, 0.0015, 0, 0.0335, -0.024), mat(0xdfe3e6, 0.4)); put(root, rbox(0.012, 0.0015, 0.003, 0.0005, 0, 0.0335, 0.02), L);
    gimbal.position.set(0, 0.018, -0.071); put(gimbal, rbox(0.026, 0.022, 0.02, 0.006), dark); put(gimbal, new T.SphereGeometry(0.0085, 20, 12).scale(1, 1, 0.5).translate(0, 0, -0.01), glass);
  } else if (o.kind === 'avata') {
    put(root, slab(smooth([[0.012, -0.088], [0.03, -0.07], [0.034, -0.02], [0.027, 0.03], [0.026, 0.085]]), 0.03, 0.006, 0.012), body); put(root, rbox(0.044, 0.034, 0.08, 0.008, 0, 0.045, 0.06), dark); put(root, rbox(0.018, 0.002, 0.006, 0.0008, 0, 0.0625, 0.05), L);
    for (const s of [-1, 1]) put(root, rbox(0.005, 0.02, 0.045, 0.002, s * 0.033, 0.03, -0.02), shell);
    gimbal.position.set(0, 0.034, -0.096); put(gimbal, rbox(0.037, 0.033, 0.026, 0.01), dark); put(gimbal, new T.CylinderGeometry(0.0125, 0.0135, 0.008, 28).rotateX(-Math.PI / 2).translate(0, 0, -0.015), metal); put(gimbal, new T.SphereGeometry(0.0135, 24, 12, 0, 6.283, 0, 0.9).rotateX(-Math.PI / 2).translate(0, 0, -0.0095), glass);
  } else {
    put(root, rbox(0.026, 0.004, 0.026, 0.001, 0, 0.007, 0), mat(0x0d4a34, 0.5)); put(root, new T.SphereGeometry(0.017, 24, 14, 0, 6.283, 0, 1.75).scale(0.85, 1.1, 1.15).translate(0, 0.012, 0), body); put(root, rbox(0.012, 0.009, 0.034, 0.002, 0, -0.002, 0), mat(0xf0c419, 0.5)); put(root, rbox(0.014, 0.002, 0.003, 0.0008, 0, 0.012, 0.0185), L);
    gimbal.position.set(0, 0.017, -0.017); gimbal.rotation.x = 0.4; put(gimbal, rbox(0.011, 0.011, 0.008, 0.002), dark); put(gimbal, new T.SphereGeometry(0.0048, 16, 10).scale(1, 1, 0.6).translate(0, 0, -0.004), glass); put(root, cyl(0.0007, 0.0007, 0.035, 0.004, 0.04, 0.01, 6), dark);
  }
  root.add(gimbal); guards.forEach(fuse);
  const white = o.kind === 'neo';
  return assemble({ root, lights: [L], paint: [shell], ...(o.kind === 'neo' ? { gimbal } : {}), corners, guards, at: at.map(([x, , z]) => [x, o.tall, z] as P3) }, at.map(([x, , z]) => new T.Vector3(x * 0.3, o.tall * 0.4, z * 0.3)), props(at.map(([x, , z]) => [x, o.tall * 0.82, z] as P3), o.r * 0.96, o.kind === 'neo' ? 2 : 3, mat(white ? 0xc9ced2 : o.kind === 'whoop' ? 0x36c8ff : 0x3c4046, 0.4, 0, { side: T.DoubleSide }), o.r * 0.2, white ? '190,196,202' : o.kind === 'whoop' ? '60,190,240' : '55,60,66'));
}

/** Builds the drone at its real size, in the chosen paint, with clip-on guards if it has none of its own. */
export function craftModel(id: CraftId, paint: number | null, guards = false): DroneModel {
  const m = id === 'atom' ? folding({ shell: 0xd4d7da, under: 0x8f959b, cam: 'single', scale: 1 }, guards) : id === 'mini4' ? folding({ shell: 0xb9bdc0, under: 0x74797e, cam: 'ball', scale: 1.02 }, guards) : id === 'mavic4' ? folding({ shell: 0x74787c, under: 0x45484c, cam: 'triple', scale: 1.5 }, guards)
    : id === 'neo' ? ducted({ r: 0.029, x: 0.044, z: 0.037, tall: 0.02, shell: 0xe9ebec, body: 0xd9dcde, grill: true, kind: 'neo' })
    : id === 'avata2' ? ducted({ r: 0.04, x: 0.062, z: 0.049, tall: 0.034, shell: 0x50545a, body: 0x8c9197, grill: false, kind: 'avata' })
    : id === 'whoop' ? ducted({ r: 0.0175, x: 0.0245, z: 0.0245, tall: 0.013, shell: 0xf23d5e, body: 0x23262b, grill: false, kind: 'whoop' }) : carbonQuad(id === 'racer', guards);
  if (paint !== null) for (const q of m.paint) q.color.set(paint);
  return m;
}
