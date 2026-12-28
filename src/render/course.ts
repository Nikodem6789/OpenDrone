// Race gates, the pilots you race against, their light trails and name tags.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Race } from '../sim/race';
import { AT } from '../sim/race';
import { Line, floorAt, type TrackGate, type V, type Way } from '../sim/track';
import type { Builder } from '../sim/build';
import { free } from './look';
import { canvasTexture, rod } from './tools';

const INK = 0x1b2a63, WHITE = 0xf3f5fb, GO = 0xffc928, BLACK = 0x15181f;
/** Paints a whole shape in one colour, so that many parts can be drawn in one go. */
export function tint(g: T.BufferGeometry, color: number) { const q = g.index ? g.toNonIndexed() : g, c = new T.Color(color), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); q.setAttribute('color', new T.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; }
export const merged = (l: T.BufferGeometry[]) => mergeGeometries(l)!;

/** What draws an event. It is shown from the same numbers in flight and in a replay. */
export interface MissionView { readonly root: T.Object3D; /** lag: seconds between the picture and the last step of the flight. at: where the drone is drawn. */ show(s: Float32Array, lag: number, time: number, dt: number, eye: T.PerspectiveCamera, at: T.Vector3): void; /** Shows warm things as warm, for the thermal camera. */ heat?(on: boolean): void; /** Other motors you can hear: how far away, and how their movement shifts the pitch. */ heard?(ear: T.Vector3): Heard[]; dispose(): void }
export interface Heard { far: number; shift: number; load: number }

interface Built { root: T.Group; led: T.MeshBasicMaterial; hint: T.Object3D | null }
/** Colours of a gate: yellow is the next one, blue the one after it. */
const NEXT = new T.Color(GO).multiplyScalar(1.7), SOON = new T.Color(0x2aa8ff), CALM = new T.Color(0x5c6680);

/** The gates of a track. All of them stand there all the time, and light shows where to go. */
export class CourseView {
  readonly root = new T.Group(); private gates: Built[] = [];
  constructor(gates: TrackGate[], finish = gates.length - 1, private legs = true) { gates.forEach((g, i) => { const b = this.build(g, i === finish); this.gates.push(b); this.root.add(b.root); }); }
  private build(g: TrackGate, last: boolean): Built {
    const root = new T.Group(), led = new T.MeshBasicMaterial({ color: CALM.clone(), toneMapped: false }), solid: T.BufferGeometry[] = [], light: T.BufferGeometry[] = [], r = g.r, k = Math.min(1, r / 2.2), y0 = floorAt(g.x, g.z), wide = 0.36 * k, deep = 0.16 * k, flat = g.kind === 'dive'; let hint: T.Object3D | null = null;
    root.position.set(g.x, y0 + (g.kind === 'flag' ? 0 : g.y), g.z); root.rotation.y = -g.a;
    const stripe = (i: number) => (last ? (i % 2 ? WHITE : BLACK) : i % 2 ? WHITE : INK), foot = (x: number, z: number, top: number) => { if (!this.legs || g.bare) return; const wx = g.x + Math.cos(g.a) * x - Math.sin(g.a) * z, wz = g.z + Math.sin(g.a) * x + Math.cos(g.a) * z, low = floorAt(wx, wz) - y0 - g.y; if (top - low > 0.15) solid.push(tint(rod([x, low, z], [x, top, z], 0.05 * k, 6), 0x3a4152), tint(new T.CylinderGeometry(0.26 * k, 0.3 * k, 0.05, 10).translate(x, low + 0.03, z), 0x3a4152)); };
    if (g.kind === 'flag') {
      const tall = 6; solid.push(tint(rod([0, 0, 0], [0, tall, 0], 0.05, 8), 0xc9d0dc), tint(new T.CylinderGeometry(0.34, 0.4, 0.08, 12).translate(0, 0.04, 0), 0x3a4152));
      const s = new T.Shape(), side = -g.turn; s.moveTo(0, 1.1); s.lineTo(side * 0.95, 1.5); s.quadraticCurveTo(side * 1.25, 4.2, side * 0.55, 5.6); s.quadraticCurveTo(side * 0.3, 6, 0, tall); s.closePath(); const cloth = new T.ShapeGeometry(s, 10); for (const q of [cloth, cloth.clone().rotateY(Math.PI).scale(-1, 1, 1)]) solid.push(tint(q.translate(0, 0, 0), INK));
      light.push(tint(new T.BoxGeometry(0.05, 3.6, 0.03).translate(side * 0.42, 3.4, 0.02), 0xffffff), tint(new T.BoxGeometry(0.05, 3.6, 0.03).translate(side * 0.42, 3.4, -0.02), 0xffffff));
      hint = arrow(1.5); hint.position.set(side * 2.2, g.y, 0); hint.rotation.set(-Math.PI / 2, 0, 0); hint.scale.setScalar(0.8);
    } else if (g.kind === 'ring') {
      const n = 12; for (let i = 0; i < n; i++) solid.push(tint(new T.TorusGeometry(r + wide / 2, wide / 2, 8, 5, (Math.PI * 2) / n).rotateZ((i / n) * Math.PI * 2), stripe(i))); light.push(tint(new T.TorusGeometry(r + 0.01, 0.045 * k, 6, 48), 0xffffff)); foot(0, 0, -r - wide);
    } else {
      const side = (len: number, turn: number, x: number, y: number) => { const n = 6; for (let i = 0; i < n; i++) solid.push(tint(new T.BoxGeometry(len / n, wide, deep).translate(-len / 2 + (len / n) * (i + 0.5), 0, 0).rotateZ(turn).translate(x, y, 0), stripe(i))); }, at = r + wide / 2;
      side(2 * r + 2 * wide, 0, 0, at); side(2 * r + 2 * wide, 0, 0, -at); side(2 * r, Math.PI / 2, -at, 0); side(2 * r, Math.PI / 2, at, 0);
      for (const [w, h, x, y] of [[2 * r, 0.07 * k, 0, r], [2 * r, 0.07 * k, 0, -r], [0.07 * k, 2 * r, -r, 0], [0.07 * k, 2 * r, r, 0]]) light.push(tint(new T.BoxGeometry(w, h, deep + 0.05).translate(x, y, 0), 0xffffff));
      if (flat) { for (const l of [solid, light]) for (const q of l) q.rotateX(-Math.PI / 2); for (const x of [-at, at]) for (const z of [-at, at]) foot(x, z, 0); hint = arrow(1.6 * k); hint.position.y = 2.2 * k; hint.rotation.x = Math.PI; }
      else { for (const x of [-at, at]) foot(x, 0, -r - wide); if (last && g.y - r > 0.2) for (const x of [-at, at]) foot(x, 0, r); }
    }
    const body = new T.Mesh(merged(solid), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: g.kind === 'flag' ? T.DoubleSide : T.FrontSide })); body.castShadow = true; root.add(body, new T.Mesh(merged(light), led)); if (hint) { hint.userData.at = hint.position.y; root.add(hint); }
    return { root, led, hint };
  }
  /** Lights up the gate you have to fly through next. Below zero: none. */
  mark(next: number, time: number) {
    const n = this.gates.length; this.gates.forEach((b, i) => { const now = next >= 0 && next % n === i, soon = next >= 0 && (next + 1) % n === i; b.led.color.copy(now ? NEXT : soon ? SOON : CALM); if (now) b.led.color.multiplyScalar(1 + Math.sin(time * 7) * 0.25); if (b.hint) { b.hint.visible = now || soon; b.hint.position.y = (b.hint.userData.at as number) + Math.sin(time * 4) * 0.15; (b.hint.children[0] as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>).material.color.copy(now ? NEXT : SOON); } });
  }
  /** Gives the first gate another colour. */
  tone(c: number) { this.gates[0]?.led.color.set(c); }
  dispose() { free(this.root); this.root.removeFromParent(); }
}
/** An arrow that points up. */
function arrow(size: number) {
  const s = new T.Shape([[0, 0.6], [0.5, 0], [0.2, 0], [0.2, -0.6], [-0.2, -0.6], [-0.2, 0], [-0.5, 0]].map(([x, y]) => new T.Vector2(x * size, y * size))), g = new T.Group(), m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }).translate(0, 0, -0.04), new T.MeshBasicMaterial({ color: GO, toneMapped: false, transparent: true, opacity: 0.85 })); g.add(m); return g;
}

/** Rivals are drawn larger than they are, or you would never see them. */
const LARGE = 1.75;
let quad: { body: T.BufferGeometry; glow: T.BufferGeometry; discs: T.BufferGeometry } | null = null;
function shape() {
  if (quad) return quad; const w = 0.078, solid: T.BufferGeometry[] = [], box = (a: number, b: number, c: number, x: number, y: number, z: number, color: number) => tint(new T.BoxGeometry(a, b, c).translate(x, y, z), color);
  solid.push(box(0.046, 0.005, 0.15, 0, 0.012, 0, 0x23262c), box(0.046, 0.005, 0.15, 0, -0.012, 0, 0x23262c), box(0.03, 0.018, 0.05, 0, 0, 0.01, 0x3c4450), box(0.034, 0.03, 0.03, 0, 0.004, -0.076, 0x0c0e12));
  for (const s of [1, -1]) solid.push(tint(new T.BoxGeometry(0.228, 0.007, 0.018).rotateY((s * Math.PI) / 4), 0x2b2f37)); for (const x of [-w, w]) for (const z of [-w, w]) solid.push(tint(new T.CylinderGeometry(0.014, 0.014, 0.018, 8).translate(x, 0.012, z), 0x8f98a8));
  const glow = [new T.BoxGeometry(0.036, 0.03, 0.078).translate(0, 0.031, 0.012), new T.BoxGeometry(0.056, 0.014, 0.006).translate(0, 0.004, 0.078), ...[1, -1].map((s) => new T.BoxGeometry(0.2, 0.003, 0.006).translate(0, -0.005, 0).rotateY((s * Math.PI) / 4))].map((q) => tint(q, 0xffffff));
  const discs = [-w, w].flatMap((x) => [-w, w].map((z) => new T.CircleGeometry(0.064, 18).rotateX(-Math.PI / 2).translate(x, 0.024, z)));
  for (const l of [solid, glow, discs]) for (const q of l) q.scale(LARGE, LARGE, LARGE); return (quad = { body: merged(solid), glow: merged(glow), discs: merged(discs) });
}
let halo: T.Texture | null = null;
const spot = () => (halo ??= canvasTexture(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 1, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }));

/** One other drone in the air: a small model that shines in its own colour, with a trail and a name. */
export class Flyer {
  readonly root = new T.Group(); readonly craft = new T.Group(); private trail: T.Mesh; private glow: T.Sprite; private tag: T.Sprite | null = null; private discs: T.Mesh; private at: Float32Array; private pts: V[] = [];
  /** Where it is and how it moves, for the sound. */ readonly pos = new T.Vector3(0, -999, 0); readonly vel = new T.Vector3(); private spin = 0;
  constructor(name: string, readonly color: number, private long = 20, size = 1) {
    const q = shape(), c = new T.Color(color); this.craft.add(Object.assign(new T.Mesh(q.body, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), { castShadow: true }), new T.Mesh(q.glow, new T.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.3), toneMapped: false }))); this.craft.scale.setScalar(size);
    this.discs = new T.Mesh(q.discs, new T.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.22, depthWrite: false, side: T.DoubleSide })); this.craft.add(this.discs);
    this.glow = new T.Sprite(new T.SpriteMaterial({ map: spot(), color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.85 }));
    const g = new T.BufferGeometry(), idx: number[] = [], fade = new Float32Array(long * 6); this.at = new Float32Array(long * 6); for (let i = 0; i < long; i++) { const f = (1 - i / (long - 1)) ** 1.6 * 0.6; for (const s of [0, 3]) { fade[i * 6 + s] = c.r * f; fade[i * 6 + s + 1] = c.g * f; fade[i * 6 + s + 2] = c.b * f; } if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } }
    g.setIndex(idx); g.setAttribute('position', new T.BufferAttribute(this.at, 3)); g.setAttribute('color', new T.BufferAttribute(fade, 3)); this.trail = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })); this.trail.frustumCulled = false; this.trail.renderOrder = 5;
    if (name) { const map = canvasTexture(256, 64, (x) => { x.font = '800 34px Archivo, sans-serif'; const w = Math.min(196, x.measureText(name).width); x.fillStyle = 'rgba(22,34,79,.82)'; x.beginPath(); x.roundRect(128 - w / 2 - 28, 8, w + 56, 48, 24); x.fill(); x.fillStyle = `#${color.toString(16).padStart(6, '0')}`; x.beginPath(); x.arc(128 - w / 2 - 8, 32, 9, 0, 7); x.fill(); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(name, 128 - w / 2 + 10, 34, 196); }); this.tag = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false })); this.tag.renderOrder = 6; }
    this.root.add(this.craft, this.glow, this.trail); if (this.tag) this.root.add(this.tag); this.root.traverse((o) => (o.userData.moves = true));
  }
  heard(ear: T.Vector3): Heard { const d = this.pos.clone().sub(ear), far = d.length(), away = this.vel.dot(d) / Math.max(0.5, far); return { far, shift: 1 / (1 + Math.max(-60, Math.min(60, away)) / 343), load: this.spin * (1.1 + Math.min(1.2, this.vel.length() / 26)) }; }
  /** past(i): where it was i steps ago, for the trail. */
  set(p: V, q: T.Quaternion, eye: T.PerspectiveCamera, dt: number, spin: number, past: ((i: number) => V) | null) {
    const e = eye.position, d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z), s = this.craft.scale.x; this.craft.position.set(p.x, p.y, p.z); this.craft.quaternion.copy(q); this.discs.visible = spin > 0.05; (this.discs.material as T.MeshBasicMaterial).opacity = 0.22 * spin; if (dt > 0.001) { const v = new T.Vector3((p.x - this.pos.x) / dt, (p.y - this.pos.y) / dt, (p.z - this.pos.z) / dt); if (v.lengthSq() < 6400) this.vel.lerp(v, 0.35); else this.vel.set(0, 0, 0); } this.pos.set(p.x, p.y, p.z); this.spin = spin;
    const back = new T.Vector3(0, 0, 0.13 * s).applyQuaternion(q); this.glow.position.set(p.x + back.x, p.y + back.y, p.z + back.z); this.glow.scale.setScalar(Math.max(0.34 * s, d * 0.016)); this.glow.visible = spin > 0.05;
    if (this.tag) { this.tag.visible = d > 2.2 && d < 130; this.tag.position.set(p.x, p.y + 0.32 * s + d * 0.03, p.z); const w = d * 0.15 * Math.min(1, Math.tan((eye.fov * Math.PI) / 360) * 1.1); this.tag.scale.set(w, w / 4, 1); (this.tag.material as T.SpriteMaterial).opacity = Math.min(1, Math.max(0, (130 - d) / 60)) * 0.95; }
    this.trail.visible = !!past; if (!past) return; const n = this.long, a = this.at, P = this.pts; for (let i = 0; i < n; i++) P[i] = past(i);
    for (let i = 0; i < n; i++) { const A = P[Math.max(0, i - 1)], B = P[Math.min(n - 1, i + 1)], x = P[i], tx = B.x - A.x, ty = B.y - A.y, tz = B.z - A.z, vx = e.x - x.x, vy = e.y - x.y, vz = e.z - x.z; let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx; const l = Math.hypot(sx, sy, sz) || 1, D = Math.hypot(vx, vy, vz), w = Math.min(D * 0.005, 0.045 * s + D * 0.0012) * (1 - (i / n) * 0.7); sx *= w / l; sy *= w / l; sz *= w / l; a.set([x.x - sx, x.y - sy, x.z - sz, x.x + sx, x.y + sy, x.z + sz], i * 6); }
    this.trail.geometry.attributes.position.needsUpdate = true;
  }
  dispose() { for (const o of [this.craft.children[0], this.craft.children[1], this.discs] as T.Mesh[]) (o.material as T.Material).dispose(); this.trail.geometry.dispose(); (this.trail.material as T.Material).dispose(); this.glow.material.dispose(); if (this.tag) { this.tag.material.map?.dispose(); this.tag.material.dispose(); } this.root.removeFromParent(); }
}
/** How a drone has to lean to fly along a line at this moment. */
export function lean(l: Way, t: number, heading: number, out = new T.Quaternion()) {
  const h = 0.13, a = l.at(t - h), b = l.at(t), c = l.at(t + h), v = new T.Vector3(c.x - a.x, c.y - a.y, c.z - a.z).divideScalar(2 * h), up = new T.Vector3((a.x - 2 * b.x + c.x) / h ** 2, (a.y - 2 * b.y + c.y) / h ** 2 + 9.81, (a.z - 2 * b.z + c.z) / h ** 2).addScaledVector(v, 0.42); if (t < h * 2) up.set(0, 1, 0); if (up.lengthSq() < 4) up.set(0, 1, 0); up.normalize();
  const f = v.lengthSq() > 1 && Math.hypot(v.x, v.z) > 0.6 ? new T.Vector3(v.x, 0, v.z) : new T.Vector3(Math.sin(heading), 0, -Math.cos(heading)); f.addScaledVector(up, -f.dot(up)); if (f.lengthSq() < 1e-4) f.set(Math.sin(heading), 0, -Math.cos(heading)); f.normalize(); const x = new T.Vector3().crossVectors(f, up).normalize(); return out.setFromRotationMatrix(new T.Matrix4().makeBasis(x, up, f.negate()));
}

/** The track being built: its gates with numbers, the way between them, and a see-through gate where the next one would go. */
export class BuildView implements MissionView {
  readonly root = new T.Group(); private gates: CourseView | null = null; private next: CourseView | null = null; private extra = new T.Group(); private version = -1;
  constructor(private b: Builder, private finish: (o: T.Object3D) => void) { this.root.add(this.extra); }
  private rebuild() {
    const b = this.b; this.version = b.version; this.gates?.dispose(); this.next?.dispose(); free(this.extra); this.extra.clear();
    this.gates = new CourseView(b.gates); this.next = new CourseView([b.preview], -1, false); this.root.add(this.gates.root, this.next.root);
    this.next.root.traverse((o) => { const m = (o as T.Mesh).material as T.Material | undefined; if (m) { m.transparent = true; m.opacity = 0.6; m.depthWrite = false; } (o as T.Mesh).castShadow = false; });
    b.gates.forEach((g, i) => { const map = canvasTexture(64, 64, (x) => { x.fillStyle = '#ffc928'; x.beginPath(); x.arc(32, 32, 29, 0, 7); x.fill(); x.fillStyle = '#16224f'; x.font = '800 34px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), 32, 35); }), s = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false })); s.scale.setScalar(1.3); s.position.set(g.x, floorAt(g.x, g.z) + (g.kind === 'flag' ? 7 : g.y + (g.kind === 'dive' ? 1 : g.r + 1.3)), g.z); this.extra.add(s); });
    if (b.gates.length > 1) { const P = [...new Line({ ...b.track('', ''), laps: 1 }, { top: 20, grip: 20, push: 12 }).points()].filter((_, i) => i % 2 === 0), g = new T.BufferGeometry().setFromPoints(P.map((p) => new T.Vector3(p.x, p.y, p.z))), l = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false })); this.extra.add(l); }
    this.root.traverse((o) => (o.userData.moves = true)); this.finish(this.root);
  }
  show(_: Float32Array, __: number, time: number) {
    const b = this.b, g = b.preview; if (b.version !== this.version) this.rebuild(); this.gates!.mark(b.near, time); const o = this.next!.root.children[0]; o.position.set(g.x, floorAt(g.x, g.z) + (g.kind === 'flag' ? 0 : g.y), g.z); o.rotation.y = -g.a; this.next!.mark(0, time); this.next!.root.visible = b.near < 0;
    if (!b.ok) this.next!.tone(0xff3d5a);
  }
  dispose() { this.gates?.dispose(); this.next?.dispose(); free(this.extra); this.root.removeFromParent(); }
}

export class RaceView implements MissionView {
  readonly root = new T.Group(); private course: CourseView; private flyers: Flyer[]; private q = new T.Quaternion();
  constructor(private race: Race, trails: number, size = 1) {
    this.course = new CourseView(race.track.gates); this.flyers = race.pilots.map((p) => new Flyer(p.name, p.color, trails, size)); this.root.add(this.course.root, ...this.flyers.map((f) => f.root));
  }
  show(s: Float32Array, lag: number, time: number, dt: number, eye: T.PerspectiveCamera) {
    const R = this.race; this.course.mark(s[AT.next] >= R.course.length ? -1 : Math.floor(s[AT.next]), time);
    this.flyers.forEach((f, i) => {
      const l = R.lines[i], fall = s[AT.fall + i], go = s[AT.wait] <= 0, t = Math.max(0, s[AT.tau + i] - (go && !fall ? lag : 0)), p = l.at(t); lean(l, t, R.track.start.a, this.q);
      if (fall > 0) { const sec = fall * 2.6, low = floorAt(p.x, p.z) + 0.12, y = Math.max(low, p.y - 4.9 * sec * sec); p.y = y; this.q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0.7, 0.2, 0.68), Math.min(sec, 1.1) * 11)); }
      f.set(p, this.q, eye, dt, fall > 0 ? 0 : 1, fall > 0 || t < 0.05 ? null : (j) => l.at(Math.max(0, t - j * 0.042)));
    });
  }
  heard(ear: T.Vector3) { return this.flyers.map((f) => f.heard(ear)); }
  dispose() { this.course.dispose(); this.flyers.forEach((f) => f.dispose()); this.root.removeFromParent(); }
}
