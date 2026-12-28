// The flying teacher, and what stands around in a lesson.
import * as T from 'three';
import { FirstSteps, Hold, Orbit, TrickLesson, type School } from '../sim/school';
import { floorAt, type V } from '../sim/track';
import { Flyer, merged, tint, type MissionView } from './course';
import { free } from './look';

export class SchoolView implements MissionView {
  readonly root = new T.Group(); private teacher: Flyer | null = null; private box: T.LineSegments | null = null; private light: T.Group | null = null; private p = new T.Vector3(); private q = new T.Quaternion(); private far = new T.Vector3(); private spare = new T.Quaternion();
  constructor(private s: School) {
    if (s instanceof TrickLesson) { this.teacher = new Flyer('Teacher', 0xffc928, 46, 1.5); this.root.add(this.teacher.root); }
    if (s instanceof Hold) { const n = s.size, g = new T.EdgesGeometry(new T.BoxGeometry(n * 2, n * 2, n * 2)); this.box = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xffc928, toneMapped: false })); this.box.position.set(s.start.x, s.start.y, s.start.z); const wall = new T.Mesh(new T.BoxGeometry(n * 2, n * 2, n * 2), new T.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.07, side: T.BackSide, depthWrite: false })); this.box.add(wall); this.root.add(this.box); }
    if (s instanceof Orbit) { const y = floorAt(s.pole.x, s.pole.z), m = new T.Mesh(merged(Array.from({ length: 8 }, (_, i) => tint(new T.CylinderGeometry(0.12, 0.12, 1, 14).translate(0, i + 0.5, 0), i % 2 ? 0xffffff : 0xe0392e))), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); m.castShadow = true; m.position.set(s.pole.x, y, s.pole.z); this.root.add(m); for (const [r, c] of [[4, 0xff5d7a], [13, 0xff5d7a], [8, 0xffc928]]) { const o = new T.Mesh(new T.RingGeometry(r - 0.09, r + 0.09, 72).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 })); o.position.set(s.pole.x, y + 0.08, s.pole.z); this.root.add(o); } }
    if (s instanceof FirstSteps) { const g = this.light = new T.Group(), ring = new T.Mesh(new T.TorusGeometry(2.6, 0.09, 8, 48).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffc928, toneMapped: false })), ball = new T.Mesh(new T.SphereGeometry(0.42, 18, 12), new T.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false })); g.add(ring, ball); g.visible = false; this.root.add(g); }
    this.root.traverse((o) => (o.userData.moves = true));
  }
  show(st: Float32Array, lag: number, time: number, dt: number, eye: T.PerspectiveCamera) {
    const s = this.s; if (s instanceof TrickLesson && this.teacher) { const on = st[0] > 0.5, t = Math.max(0, st[1] - (on ? lag : 0)); this.teacher.root.visible = on; if (on) { s.place(t, this.p, this.q); const at = this.p.clone(); this.teacher.set(at, this.q.clone(), eye, dt, 1, (j): V => { s.place(Math.max(0, t - j * 0.035), this.far, this.spare); return { x: this.far.x, y: this.far.y, z: this.far.z }; }); } }
    if (this.box) (this.box.material as T.LineBasicMaterial).color.set(st[0] > 0.5 ? 0x4be08a : 0xff5d7a);
    if (this.light) { this.light.visible = st[2] > -90; this.light.position.set(st[1], st[2] + Math.sin(time * 2) * 0.12, st[3]); this.light.children[0].rotation.y = time; }
  }
  heard(ear: T.Vector3) { return this.teacher?.root.visible ? [this.teacher.heard(ear)] : []; }
  dispose() { this.teacher?.dispose(); free(this.root); this.root.removeFromParent(); }
}
