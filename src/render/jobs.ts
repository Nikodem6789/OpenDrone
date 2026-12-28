// What you see during a job: cars, boats, skiers, parcels, lost people, fires and balloons.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Balloons, Catch, Chase, Fires, Inspect, Parcels, Search, type Job } from '../sim/jobs';
import { WATER_Y } from '../sim/layout';
import { floorAt, type V } from '../sim/track';
import { Flyer, lean, merged, tint, type Heard, type MissionView } from './course';
import { free } from './look';
import { canvasTexture, rod } from './tools';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => tint(new T.BoxGeometry(w, h, d).translate(x, y, z), c), round = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, c: number) => tint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), c), tube = (r: number, h: number, x: number, y: number, z: number, c: number, n = 14) => tint(new T.CylinderGeometry(r, r, h, n).rotateZ(Math.PI / 2).translate(x, y, z), c);
const solid = (l: T.BufferGeometry[], more: T.MeshStandardMaterialParameters = {}) => { const m = new T.Mesh(merged(l), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...more })); m.castShadow = true; m.receiveShadow = true; return m; };
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const puffs = new Map<string, T.Texture>();
/** A soft round picture for dust, smoke, spray and flames. */
const soft = (kind: 'puff' | 'flame') => { let t = puffs.get(kind); if (!t) puffs.set(kind, (t = canvasTexture(64, 64, (g) => { if (kind === 'puff') { for (let i = 0; i < 9; i++) { const a = i * 0.7, x = 32 + Math.cos(a) * 11, y = 32 + Math.sin(a) * 11, q = g.createRadialGradient(x, y, 1, x, y, 19); q.addColorStop(0, 'rgba(255,255,255,.34)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } } else { const q = g.createRadialGradient(32, 44, 2, 32, 40, 24); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,220,120,.95)'); q.addColorStop(0.7, 'rgba(255,120,20,.6)'); q.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(52, 26, 58, 42, 46, 56); g.quadraticCurveTo(32, 66, 18, 56); g.bezierCurveTo(6, 42, 14, 28, 32, 2); g.fill(); } }))); return t; };
/** A cloud of small pictures whose places are worked out anew for every frame, so a replay looks the same. */
class Dust {
  readonly root = new T.Group(); private s: T.Sprite[];
  constructor(n: number, color: number, kind: 'puff' | 'flame' = 'puff', bright = false) { this.s = Array.from({ length: n }, () => { const o = new T.Sprite(new T.SpriteMaterial({ map: soft(kind), color, transparent: true, depthWrite: false, opacity: 0, ...(bright ? { blending: T.AdditiveBlending, toneMapped: false } : {}) })); o.visible = false; this.root.add(o); return o; }); }
  /** f(i) gives place, size and strength of each picture, or null to hide it. */
  set(f: (i: number) => [x: number, y: number, z: number, size: number, strength: number, tall?: number] | null) { this.s.forEach((o, i) => { const q = f(i); o.visible = !!q && q[4] > 0.01; if (!q || !o.visible) return; o.position.set(q[0], q[1], q[2]); o.scale.set(q[3], q[3] * (q[5] ?? 1), 1); o.material.opacity = q[4]; }); }
}
const turnTo = (o: T.Object3D, a: number, pitch = 0, roll = 0) => o.rotation.set(pitch, -a, roll, 'YXZ');

abstract class View implements MissionView {
  readonly root = new T.Group(); protected add(...o: T.Object3D[]) { this.root.add(...o); }
  protected moving() { this.root.traverse((o) => (o.userData.moves = true)); }
  abstract show(s: Float32Array, lag: number, time: number, dt: number, eye: T.PerspectiveCamera, at: T.Vector3): void;
  dispose() { free(this.root); this.root.removeFromParent(); }
}

function car() {
  const g = new T.Group(), W = 0xf4f6fb, B = 0x1d3fae, Y = 0xffc928, D = 0x14171d, G = 0x1a2430;
  g.add(solid([round(1.78, 0.5, 4.05, 0.16, 0, 0.58, 0, W), round(1.5, 0.5, 1.95, 0.2, 0, 1.02, 0.22, G), round(1.42, 0.08, 1.7, 0.04, 0, 1.29, 0.24, W), box(0.34, 0.02, 4.02, -0.25, 0.835, 0, B), box(0.34, 0.02, 4.02, 0.25, 0.835, 0, B), box(0.3, 0.012, 1.6, 0, 1.34, 0.24, Y), box(1.84, 0.14, 0.7, 0, 0.42, -1.75, D), box(1.84, 0.14, 0.6, 0, 0.42, 1.8, D), box(1.6, 0.05, 0.34, 0, 1.24, 1.98, B), box(0.06, 0.3, 0.2, -0.6, 1.08, 1.95, D), box(0.06, 0.3, 0.2, 0.6, 1.08, 1.95, D), box(0.02, 0.36, 0.5, 0.9, 0.62, 0.2, Y), box(0.02, 0.36, 0.5, -0.9, 0.62, 0.2, Y)], { roughness: 0.35, metalness: 0.1 }));
  const lamps = new T.Mesh(merged([box(0.36, 0.16, 0.04, -0.6, 0.66, -2.03, 0xffffff), box(0.36, 0.16, 0.04, 0.6, 0.66, -2.03, 0xffffff), ...[-0.42, -0.14, 0.14, 0.42].map((x) => box(0.2, 0.2, 0.06, x, 0.98, -1.5, 0xffffff))]), new T.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false })), back = new T.Mesh(merged([box(0.4, 0.13, 0.04, -0.6, 0.72, 2.03, 0xffffff), box(0.4, 0.13, 0.04, 0.6, 0.72, 2.03, 0xffffff)]), new T.MeshBasicMaterial({ color: 0xff2430, toneMapped: false })); g.add(lamps, back);
  const wheels = [[-0.8, -1.28], [0.8, -1.28], [-0.8, 1.28], [0.8, 1.28]].map(([x, z]) => { const w = solid([tube(0.34, 0.24, 0, 0, 0, D), tube(0.2, 0.25, 0, 0, 0, 0xc9d0dc, 5)]); w.position.set(x, 0.34, z); g.add(w); return w; }); return { g, wheels };
}
function boat() {
  const s = new T.Shape(); s.moveTo(0, -3.6); s.bezierCurveTo(1.1, -2.4, 1.25, -0.6, 1.2, 2.9); s.lineTo(-1.2, 2.9); s.bezierCurveTo(-1.25, -0.6, -1.1, -2.4, 0, -3.6);
  const hull = new T.ExtrudeGeometry(s, { depth: 0.75, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 10 }).rotateX(Math.PI / 2).translate(0, 0.7, 0), g = new T.Group();
  g.add(solid([tint(hull, 0xf5f7fb), round(2.1, 0.06, 3.6, 0.03, 0, 0.84, 0.9, 0x9a6a42), box(2.5, 0.12, 5.6, 0, 0.36, 0.2, 0xff5a3c), round(1.7, 0.42, 0.16, 0.05, 0, 1.12, -0.7, 0x223047), round(0.62, 0.5, 0.6, 0.08, -0.5, 1.08, 0.7, 0xe9edf5), round(0.62, 0.5, 0.6, 0.08, 0.5, 1.08, 0.7, 0xe9edf5), round(1.8, 0.5, 0.6, 0.08, 0, 1.05, 2.1, 0xe9edf5), round(0.5, 0.95, 0.55, 0.08, 0, 0.75, 3.15, 0x1b1f27), round(0.42, 0.55, 0.3, 0.1, -0.5, 1.5, 0.75, 0xffc928), tint(new T.SphereGeometry(0.17, 10, 8).translate(-0.5, 1.93, 0.72), 0xd9a47a)], { roughness: 0.35 })); return { g };
}
function skier() {
  const g = new T.Group(); g.add(solid([box(0.1, 0.03, 1.75, -0.14, 0.02, -0.05, 0xff3d7f), box(0.1, 0.03, 1.75, 0.14, 0.02, -0.05, 0xff3d7f), round(0.14, 0.22, 0.3, 0.04, -0.14, 0.14, 0, 0x20242c), round(0.14, 0.22, 0.3, 0.04, 0.14, 0.14, 0, 0x20242c), tint(rod([-0.14, 0.24, 0], [-0.13, 0.5, -0.2], 0.075, 7), 0x26335a), tint(rod([0.14, 0.24, 0], [0.13, 0.5, -0.2], 0.075, 7), 0x26335a), tint(rod([-0.13, 0.5, -0.2], [-0.1, 0.72, 0.12], 0.09, 7), 0x26335a), tint(rod([0.13, 0.5, -0.2], [0.1, 0.72, 0.12], 0.09, 7), 0x26335a), tint(rod([0, 0.72, 0.1], [0, 1.14, -0.22], 0.19, 9), 0xffc928), tint(new T.SphereGeometry(0.14, 12, 10).translate(0, 1.32, -0.34), 0xff3d7f), box(0.2, 0.08, 0.06, 0, 1.32, -0.45, 0x0e1424), tint(rod([-0.2, 1.05, -0.18], [-0.32, 0.82, -0.42], 0.055, 6), 0xffc928), tint(rod([0.2, 1.05, -0.18], [0.32, 0.82, -0.42], 0.055, 6), 0xffc928), tint(rod([-0.32, 0.82, -0.42], [-0.42, 0.5, 0.75], 0.012, 4), 0xdfe5ef), tint(rod([0.32, 0.82, -0.42], [0.42, 0.5, 0.75], 0.012, 4), 0xdfe5ef)])); return { g };
}
class ChaseView extends View {
  private thing: { g: T.Group; wheels?: T.Mesh[] }; private dust: Dust; private spin = 0;
  constructor(private job: Chase, private few: boolean) { super(); this.thing = job.subject === 'car' ? car() : job.subject === 'boat' ? boat() : skier(); this.dust = new Dust(few ? 14 : 30, { car: 0xb8a47e, boat: 0xf2f8ff, skier: 0xffffff }[job.subject]); this.add(this.thing.g, this.dust.root); this.moving(); }
  show(s: Float32Array, lag: number, _: number, dt: number) {
    const j = this.job, t = Math.max(0, s[0] - lag), on = (q: number) => j.on(Math.max(0, q)), p = on(t), a = on(t - 0.12), b = on(t + 0.12), x = b.x - a.x, z = b.z - a.z, l = Math.hypot(x, z), v = l / 0.24, g = this.thing.g, h = l > 0.01 ? Math.atan2(x, -z) : j.start.a, c = on(t + 0.24), a0 = on(t - 0.24), bend = l > 0.4 ? ((c.x - 2 * p.x + a0.x) * -z + (c.z - 2 * p.z + a0.z) * x) / l / 0.0576 : 0;
    const front = floorAt(p.x + Math.sin(h) * 1.3, p.z - Math.cos(h) * 1.3), rear = floorAt(p.x - Math.sin(h) * 1.3, p.z + Math.cos(h) * 1.3), R = floorAt(p.x + Math.cos(h) * 0.8, p.z + Math.sin(h) * 0.8), L = floorAt(p.x - Math.cos(h) * 0.8, p.z - Math.sin(h) * 0.8), wet = j.subject === 'boat', side = Math.max(-1, Math.min(1, bend / 14));
    // The car slides through bends, the boat lifts its nose, the skier leans into the turn.
    g.position.set(p.x, wet ? WATER_Y - 0.28 + Math.sin(t * 7) * 0.07 : p.y, p.z); turnTo(g, h + (j.subject === 'car' ? side * -0.4 : 0), wet ? 0.05 + Math.min(0.09, v * 0.005) + Math.sin(t * 5) * 0.02 : Math.atan2(front - rear, 2.6), wet ? side * 0.32 : Math.atan2(R - L, 1.6) + side * (j.subject === 'skier' ? 0.75 : -0.05)); this.spin -= (v * dt) / 0.34; this.thing.wheels?.forEach((w, i) => (w.rotation.set(this.spin, i < 2 ? -side * -0.5 : 0, 0, 'YXZ')));
    const step = this.few ? 0.09 : 0.05, k = wet ? 1.2 : j.subject === 'skier' ? 0.9 : 1; this.dust.set((i) => { const n = Math.floor(t / step) - i, q = n * step; if (q < 0.1) return null; const age = t - q, u = on(q), w = on(q + 0.1), sp = Math.hypot(w.x - u.x, w.z - u.z) / 0.1, r = hash(n), life = 1.45; if (age > life) return null; const back = 1.7, hx = (w.x - u.x) / (sp * 0.1 + 1e-3), hz = (w.z - u.z) / (sp * 0.1 + 1e-3), o = (r - 0.5) * (1.5 + age * (wet ? 5 : 2)); return [u.x - hx * back - hz * o, u.y + 0.2 + age * (wet ? 0.2 : 0.9) * (0.5 + r), u.z - hz * back + hx * o, (0.7 + age * 2.6) * k, Math.max(0, 1 - age / life) * Math.min(1, sp / 11) * (wet ? 0.75 : 0.42)]; });
  }
  heard(ear: T.Vector3): Heard[] { if (this.job.subject === 'skier') return []; return [{ far: this.thing.g.position.distanceTo(ear), shift: 0.32, load: 1.5 }]; }
}

class CatchView extends View {
  private flyers: Flyer[]; private chutes: T.Group[]; private q = new T.Quaternion(); private last = 0;
  constructor(private job: Catch, trails: number) {
    super(); this.flyers = job.ways.map(() => new Flyer('', 0xff2f46, trails, 1.25)); this.chutes = this.flyers.map(() => { const g = new T.Group(), dome = new T.Mesh(new T.SphereGeometry(0.62, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), new T.MeshStandardMaterial({ color: 0xff7a1a, side: T.DoubleSide, roughness: 0.9 })); dome.position.y = 0.5; dome.castShadow = true; g.add(dome, new T.Mesh(merged([0, 1, 2, 3, 4, 5].map((i) => tint(rod([0, 0, 0], [Math.cos(i * 1.047) * 0.58, 0.68, Math.sin(i * 1.047) * 0.58], 0.004, 3), 0xffffff))), new T.MeshBasicMaterial({ color: 0xffffff }))); g.visible = false; return g; }); this.add(...this.flyers.map((f) => f.root), ...this.chutes); this.moving();
  }
  show(s: Float32Array, lag: number, _: number, dt: number, eye: T.PerspectiveCamera) {
    const n = Math.round(s[2]), fall = s[3], done = fall > 8; this.last = n; this.flyers.forEach((f, i) => { const w = this.job.ways[i], on = i === n && !done; f.root.visible = on; this.chutes[i].visible = on && fall > 0; if (!on) return; const t = s[0] - (fall ? 0 : lag), p = w.at(t); lean(w, t, 0, this.q); if (fall > 0) { p.y -= Math.min(3.2 * fall, Math.max(0, p.y - floorAt(p.x, p.z) - 0.2)); this.q.identity().setFromEuler(new T.Euler(Math.sin(fall * 4) * 0.25, fall, Math.cos(fall * 3) * 0.25)); this.chutes[i].position.set(p.x, p.y + 0.55 * Math.min(1, fall * 3), p.z); this.chutes[i].scale.setScalar(Math.min(1, fall * 3) * 1.4); } f.set(p, this.q, eye, dt, fall > 0 ? 0 : 1, fall > 0 ? null : (j) => w.at(Math.max(0, t - j * 0.045))); });
  }
  heard(ear: T.Vector3) { return [this.flyers[Math.min(this.last, this.flyers.length - 1)].heard(ear)]; }
  dispose() { this.flyers.forEach((f) => f.dispose()); super.dispose(); }
}

/** A ring on the ground with a soft pillar of light, to be seen from far away. */
function beacon(r: number, color: number) {
  const g = new T.Group(), ring = new T.Mesh(new T.RingGeometry(r - 0.22, r, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })), fade = canvasTexture(4, 64, (x) => { const q = x.createLinearGradient(0, 0, 0, 64); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(255,255,255,.55)'); x.fillStyle = q; x.fillRect(0, 0, 4, 64); }), wall = new T.Mesh(new T.CylinderGeometry(r, r, 26, 40, 1, true).translate(0, 13, 0), new T.MeshBasicMaterial({ color, map: fade, transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.55, toneMapped: false })); ring.renderOrder = 3; wall.renderOrder = 4; g.add(ring, wall); return g;
}
const CARD = [0xc79a62, 0xb98a55, 0xd4a76e, 0xc09060];
class ParcelView extends View {
  private rope: T.Mesh; private hook: T.Mesh; private boxes: T.Mesh[]; private rings: T.Group[]; private table: T.Mesh;
  constructor(private job: Parcels, drops: { x: number; z: number; r: number }[], depot: { x: number; z: number }, low: (x: number, z: number) => number) {
    super(); this.rope = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 1, 5).translate(0, 0.5, 0), new T.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.8 })); this.hook = solid([tint(new T.SphereGeometry(0.075, 10, 8), 0xffc928), tint(new T.TorusGeometry(0.075, 0.018, 6, 14, 4.6).translate(0, -0.12, 0), 0x3a4152)]);
    this.boxes = job.items.map((_, i) => solid([round(0.5, 0.42, 0.5, 0.02, 0, 0, 0, CARD[i % 4]), box(0.505, 0.425, 0.09, 0, 0, 0, 0xf1e3c4), box(0.2, 0.004, 0.14, 0.1, 0.212, 0.14, 0xffffff), tint(new T.TorusGeometry(0.05, 0.012, 5, 12).translate(0, 0.25, 0), 0x3a4152)]));
    this.rings = drops.map((d) => { const g = beacon(d.r, 0xffc928); g.position.set(d.x, low(d.x, d.z) + 0.06, d.z); return g; }); const home = beacon(2.6, 0x2aa8ff); home.position.set(depot.x, low(depot.x, depot.z) + 0.05, depot.z); this.rings.push(home); this.table = solid([0, 1, 2, 3, 4].map((i) => box(6, 0.05, 0.2, 0, 0.03, -0.6 + i * 0.3, 0xa9835a))); this.table.position.set(depot.x, low(depot.x, depot.z), depot.z); this.add(this.rope, this.hook, ...this.boxes, ...this.rings, this.table); this.moving();
  }
  show(s: Float32Array, _: number, time: number, __: number, ___: T.PerspectiveCamera, at: T.Vector3) {
    const h = new T.Vector3(s[0], s[1], s[2]), on = Math.round(s[3]), top = at.clone(); top.y -= 0.02; const d = h.clone().sub(top), l = d.length(); this.rope.position.copy(top); this.rope.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); this.rope.scale.set(1, l, 1); this.hook.position.copy(h); if (on >= 0) this.hook.position.y += 0.32;
    this.boxes.forEach((b, i) => { b.position.set(s[4 + i * 4], s[5 + i * 4], s[6 + i * 4]); if (i === on) { b.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().negate().lerp(new T.Vector3(0, 1, 0), 0.35).normalize()); b.rotateY(time * 0.4); } else b.rotation.set(0, i * 0.5, 0); });
    this.rings.forEach((r, i) => { const home = i === this.rings.length - 1; r.visible = home ? on < 0 && this.job.items.some((_, k) => s[7 + k * 4] < 1) : i === on; r.children[0].scale.setScalar(1 + Math.sin(time * 4) * 0.05); });
  }
}

const HOT = new T.Color(48, 48, 48);
class SearchView extends View {
  private people: { g: T.Group; arm: T.Mesh[] }[]; private deer: T.Group[]; private warm: { m: T.Mesh; own: T.Material }[] = []; private hot = new T.MeshBasicMaterial({ color: HOT, toneMapped: false }); private on = false;
  constructor(private job: Search) {
    super(); const JACKETS = [0x3f6b4a, 0x6d5a3c, 0x44506b, 0x7a4a3a];
    this.people = job.people.map((p, i) => { const g = new T.Group(), j = JACKETS[i % 4], arm = [-1, 1].map((s) => { const a = solid([tint(rod([0, 0, 0], [0, 0.52, 0], 0.055, 6), j), tint(new T.SphereGeometry(0.06, 7, 6).translate(0, 0.56, 0), 0xe0b08a)]); a.position.set(s * 0.22, 1.32, 0); g.add(a); return a; }); g.add(solid([round(0.44, 0.62, 0.26, 0.1, 0, 1.08, 0, j), round(0.36, 0.3, 0.24, 0.08, 0, 0.72, 0, 0x2b3546), tint(rod([-0.1, 0.62, 0], [-0.12, 0.06, 0], 0.08, 7), 0x2b3546), tint(rod([0.1, 0.62, 0], [0.12, 0.06, 0], 0.08, 7), 0x2b3546), tint(new T.SphereGeometry(0.13, 12, 10).translate(0, 1.56, 0), 0xe0b08a), tint(new T.SphereGeometry(0.14, 12, 8, 0, 6.3, 0, 1.5).translate(0, 1.6, 0.01), 0x4a3526), round(0.34, 0.44, 0.18, 0.06, 0, 1.12, 0.2, 0x8a3b2e)])); g.position.set(p.x, p.y, p.z); g.rotation.y = i * 2.1; return { g, arm }; });
    this.deer = job.animals.map((p, i) => { const g = new T.Group(), B = 0x8a6440; g.add(solid([round(0.36, 0.42, 1.05, 0.14, 0, 0.92, 0, B), tint(rod([0, 1, -0.45], [0, 1.45, -0.7], 0.1, 7), B), round(0.16, 0.18, 0.36, 0.06, 0, 1.52, -0.84, B), ...[[-0.12, -0.38], [0.12, -0.38], [-0.12, 0.38], [0.12, 0.38]].map(([x, z]) => tint(rod([x, 0.8, z], [x, 0, z], 0.04, 5), 0x5d4128)), tint(new T.ConeGeometry(0.05, 0.16, 5).translate(-0.09, 1.66, -0.72), B), tint(new T.ConeGeometry(0.05, 0.16, 5).translate(0.09, 1.66, -0.72), B)])); g.position.set(p.x, p.y, p.z); g.rotation.y = i * 1.7 + 0.6; return g; });
    this.add(...this.people.map((q) => q.g), ...this.deer); this.moving();
  }
  /** Shows how warm things are instead of what they look like. */
  heat(on: boolean) { if (on === this.on) return; this.on = on; if (!this.warm.length) for (const g of [...this.people.map((q) => q.g), ...this.deer]) g.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) this.warm.push({ m, own: m.material as T.Material }); }); for (const w of this.warm) w.m.material = on ? this.hot : w.own; }
  show(s: Float32Array, _: number, time: number) { this.people.forEach((q, i) => { const w = s[i] ? 0 : 1; q.arm.forEach((a, k) => { a.rotation.z = (k ? -1 : 1) * (w ? 0.35 + Math.sin(time * 7 + i + k * 1.4) * 0.45 : 2.7); }); q.g.position.y = this.job.people[i].y + (w ? Math.abs(Math.sin(time * 3.5 + i)) * 0.06 : 0); }); this.deer.forEach((g, i) => (g.rotation.y = i * 1.7 + 0.6 + Math.sin(time * 0.21 + i * 2) * 0.7)); }
  dispose() { this.heat(false); this.hot.dispose(); super.dispose(); }
}

class InspectView extends View {
  private tags: T.Mesh[];
  constructor(job: Inspect) { super(); this.tags = job.spots.map((s, i) => { const map = canvasTexture(128, 128, (g) => { g.fillStyle = '#ffc928'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#16224f'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116); g.fillStyle = '#16224f'; g.font = '800 82px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 64, 70); }), m = new T.Mesh(new T.PlaneGeometry(0.85, 0.85), new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.35 })); m.position.set(s.p.x + Math.sin(s.a) * 0.12, s.p.y, s.p.z - Math.cos(s.a) * 0.12); m.rotation.y = Math.PI - s.a; return m; }); this.add(...this.tags); this.moving(); }
  show(s: Float32Array) { this.tags.forEach((t, i) => (t.visible = !s[i])); }
}

class FireView extends View {
  private flames: Dust[]; private smoke: Dust; private water: T.Mesh[]; private drops: Dust; private ash: T.Mesh[]; private was: number[] = [];
  constructor(private job: Fires, private few: boolean) {
    super(); const n = few ? 5 : 9; this.flames = job.fires.map(() => new Dust(n, 0xffffff, 'flame', true)); this.smoke = new Dust(job.fires.length * (few ? 4 : 8), 0x4a4c52); this.drops = new Dust(few ? 12 : 27, 0xdff1ff);
    this.water = Array.from({ length: Fires.at.blobs }, () => new T.Mesh(new T.SphereGeometry(0.34, 12, 8), new T.MeshStandardMaterial({ color: 0x8fd0ff, roughness: 0.1, transparent: true, opacity: 0.8 }))); this.ash = job.fires.map((f) => { const m = new T.Mesh(new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x15100c, map: soft('puff'), transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m.position.set(f.p.x, f.p.y + 0.12, f.p.z); m.visible = false; return m; }); this.add(...this.flames.map((f) => f.root), this.smoke.root, this.drops.root, ...this.water, ...this.ash); this.moving();
  }
  show(s: Float32Array, _: number, time: number) {
    const F = this.job.fires, m = this.few ? 4 : 8; F.forEach((f, i) => { const p = s[i]; if (p > 0) this.ash[i].visible = true; if (p <= 0 && this.was[i] === undefined) this.ash[i].visible = false; this.was[i] = Math.max(this.was[i] ?? 0, p) || (undefined as unknown as number); this.flames[i].set((k) => { if (p <= 0) return null; const a = k * 2.4 + i, q = k ? 1.7 * Math.sqrt(hash(k + i * 9)) : 0, w = 0.75 + 0.35 * Math.sin(time * (9 + k) + k * 2 + i), size = (k ? 1.5 : 2.4) * (0.45 + p * 0.75) * (0.85 + 0.25 * w); return [f.p.x + Math.cos(a) * q * p, f.p.y + size * 0.62 * w, f.p.z + Math.sin(a) * q * p, size, 0.85, 1.25 * w]; }); });
    this.smoke.set((k) => { const i = Math.floor(k / m), p = s[i]; if (!(p > 0)) return null; const u = (time * 0.16 + (k % m) / m + hash(k) * 0.1) % 1, f = F[i].p; return [f.x + Math.sin(u * 5 + k) * 1.2 * u + u * 7, f.y + 2 + u * 24, f.z + Math.cos(u * 4 + k) * 1.2 * u + u * 3, 2 + u * 8, (1 - u) * 0.5 * Math.min(1, u * 6) * (0.4 + p * 0.6)]; });
    this.water.forEach((w, i) => { const o = Fires.at.blob + i * 4; w.visible = s[o + 3] > 0.5; w.position.set(s[o], s[o + 1], s[o + 2]); w.scale.set(1, 1.35, 1); }); const per = this.few ? 4 : 9; this.drops.set((k) => { const i = Math.floor(k / per), o = Fires.at.blob + i * 4; if (!(s[o + 3] > 0.5)) return null; const a = hash(k) * 6.28, r = 0.3 + hash(k + 5) * 0.5, up = hash(k + 9) * 1.8; return [s[o] + Math.cos(a) * r, s[o + 1] + up, s[o + 2] + Math.sin(a) * r, 0.5, 0.7]; });
  }
}

const GAY = [0xff3d5a, 0x2aa8ff, 0x35c46a, 0xff7a1a, 0x9a6bff, 0xf2f5ff];
class BalloonView extends View {
  private skin: T.InstancedMesh; private lines: T.InstancedMesh; private bits: Dust; private pops: { p: V; t: number; c: T.Color }[] = []; private was: boolean[] = []; private m = new T.Matrix4();
  constructor(private job: Balloons) {
    super(); const n = job.list.length, g = new T.SphereGeometry(0.42, 18, 14), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i); a.setXYZ(i, a.getX(i) * (y < 0 ? 1 + y * 0.55 : 1), y * 1.18, a.getZ(i) * (y < 0 ? 1 + y * 0.55 : 1)); } g.computeVertexNormals();
    this.skin = new T.InstancedMesh(merged([tint(g, 0xffffff), tint(new T.ConeGeometry(0.05, 0.08, 8).translate(0, -0.52, 0), 0xffffff)]), new T.MeshStandardMaterial({ roughness: 0.22, vertexColors: true }), n); this.lines = new T.InstancedMesh(new T.CylinderGeometry(0.006, 0.006, 1.1, 3).translate(0, -1.1, 0), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }), n); this.skin.castShadow = true; this.skin.frustumCulled = this.lines.frustumCulled = false; const c = new T.Color(); job.list.forEach((b, i) => this.skin.setColorAt(i, c.set(b.gold ? 0xffc21a : GAY[i % GAY.length]))); this.bits = new Dust(36, 0xffffff); this.add(this.skin, this.lines, this.bits.root); this.moving();
  }
  show(s: Float32Array, _: number, time: number) {
    const J = this.job, gone = (i: number) => (i < 22 ? Math.floor(s[0] / 2 ** i) % 2 === 1 : Math.floor(s[1] / 2 ** (i - 22)) % 2 === 1); J.list.forEach((b, i) => { const p = J.place(i, s[2]), g = gone(i), k = (g ? 0 : b.gold ? 1.25 : 1) * J.size; if (g && this.was[i] === false) this.pops.push({ p, t: time, c: new T.Color(b.gold ? 0xffc21a : GAY[i % GAY.length]) }); this.was[i] = g; this.m.makeScale(k, k, k).setPosition(p.x, p.y, p.z); this.skin.setMatrixAt(i, this.m); this.lines.setMatrixAt(i, this.m); });
    this.skin.instanceMatrix.needsUpdate = this.lines.instanceMatrix.needsUpdate = true; this.pops = this.pops.filter((q) => time - q.t < 0.7 && time >= q.t).slice(-4); this.bits.set((k) => { const q = this.pops[Math.floor(k / 9)]; if (!q) return null; const t = time - q.t, a = hash(k) * 6.28, u = hash(k + 3) * 2 - 1, v = (3 + hash(k + 7) * 3) * J.size; return [q.p.x + Math.cos(a) * v * t, q.p.y + u * v * t - 4 * J.size * t * t, q.p.z + Math.sin(a) * v * t, 0.28 * J.size, 1 - t / 0.7]; }); (this.bits.root.children as T.Sprite[]).forEach((o, k) => { const q = this.pops[Math.floor(k / 9)]; if (q) o.material.color.copy(q.c); });
  }
}

export function jobView(j: Job, trails: number, few: boolean, spec: { depot?: { x: number; z: number }; drops?: { x: number; z: number; r: number }[] }, low: (x: number, z: number) => number): MissionView | null {
  if (j instanceof Chase) return new ChaseView(j, few); if (j instanceof Catch) return new CatchView(j, trails); if (j instanceof Parcels) return new ParcelView(j, spec.drops!, spec.depot!, low); if (j instanceof Search) return new SearchView(j); if (j instanceof Inspect) return new InspectView(j); if (j instanceof Fires) return new FireView(j, few); if (j instanceof Balloons) return new BalloonView(j); return null;
}
