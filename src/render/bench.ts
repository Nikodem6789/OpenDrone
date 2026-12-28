// The workbench: your drone on a cutting mat under a lamp, drawn at its real size.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Craft } from '../sim/craft';
import type { Damage } from '../sim/damage';
import { rng } from '../sim/noise';
import { craftModel, type DroneModel } from './drones';
import { free } from './look';
import { canvasTexture } from './tools';

/** A place on the drone: a corner, the camera, or the body. */
export type Spot = 0 | 1 | 2 | 3 | 'camera' | 'body';
const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => Object.assign(canvasTexture(w, h, draw), { anisotropy: 8 });
const MAT = [0.62, 0.44];

/** A cutting mat with a grid of one centimetre, so you can see how big the drone really is. */
const matTexture = () => canvas(1488, 1056, (g) => {
  const cm = 24, w = 1488, h = 1056; g.fillStyle = '#21408f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#cfe0ff'; const line = (a: number, b: number, c: number, d: number) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
  for (let i = 1; i <= 60; i++) { g.globalAlpha = i % 5 === 1 ? 0.5 : 0.15; g.lineWidth = i % 5 === 1 ? 2 : 1.2; line(i * cm, cm, i * cm, h - cm); if (i <= 43) line(cm, i * cm, w - cm, i * cm); }
  g.globalAlpha = 0.28; g.lineWidth = 2; line(cm, h - cm, h - cm, cm); line(w - cm, h - cm, w - h + cm, cm); g.globalAlpha = 0.75; g.lineWidth = 3; g.strokeRect(cm, cm, w - 2 * cm, h - 2 * cm);
  g.fillStyle = '#dbe7ff'; g.font = '600 15px Archivo, sans-serif'; g.textAlign = 'center'; for (let i = 0; i <= 60; i += 5) { g.fillText(String(i), (i + 1) * cm, h - 6); if (i && i <= 40) { g.fillText(String(i), 11, h - (i + 1) * cm + 5); } }
  g.font = '800 34px Archivo, sans-serif'; g.textAlign = 'right'; g.globalAlpha = 0.6; g.fillText('OpenDrone', w - 2 * cm, 2.6 * cm);
  const r = rng(5); g.strokeStyle = '#0d1f52'; g.lineWidth = 1; for (let i = 0; i < 26; i++) { g.globalAlpha = 0.1 + r() * 0.22; const x = r() * w, y = r() * h, a = r() * 6.3, l = 30 + r() * 190; line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l); } // old cuts
});
const woodTexture = () => canvas(1024, 1024, (g) => {
  const r = rng(9); g.fillStyle = '#5a3d27'; g.fillRect(0, 0, 1024, 1024);
  for (let p = 0; p < 6; p++) { const y = p * 171; g.fillStyle = `hsl(${24 + r() * 6} ${34 + r() * 10}% ${23 + r() * 7}%)`; g.fillRect(0, y, 1024, 171); for (let i = 0; i < 90; i++) { g.strokeStyle = r() < 0.5 ? '#2a180d' : '#8a6240'; g.globalAlpha = 0.05 + r() * 0.13; g.lineWidth = 0.6 + r() * 2.4; const q = y + r() * 171, a = r() * 6; g.beginPath(); for (let x = 0; x <= 1024; x += 64) { const v = q + Math.sin(x * 0.006 + a) * 5 + Math.sin(x * 0.019 + a) * 2; if (x) g.lineTo(x, v); else g.moveTo(x, v); } g.stroke(); } g.globalAlpha = 0.6; g.fillStyle = '#150b05'; g.fillRect(0, y, 1024, 2.5); g.globalAlpha = 1; }
});

export class Bench {
  readonly scene = new T.Scene(); readonly camera = new T.PerspectiveCamera(36, 16 / 9, 0.02, 12); readonly model: DroneModel;
  private stand = new T.Group(); private driver = new T.Group(); private arrow = new T.Group(); private span: number;
  private yaw = 0.7; private pitch = 0.72; private dist = 1; private aim = new T.Vector3(); private want = { yaw: 0.7, pitch: 0.72, dist: 1, aim: new T.Vector3() }; private first = true;
  private at: Spot | 'all' = 'all'; private work: { corner: number; turn: number; press: number } | null = null; private speed = [0, 0, 0, 0]; private env: { texture: T.Texture; dispose(): void } | null = null; private made: { dispose(): void }[] = [];

  constructor(r: T.WebGLRenderer, craft: Craft, paint: number | null, guards: boolean, shadow: number) {
    const s = this.scene, keep = <X extends { dispose(): void }>(x: X) => { this.made.push(x); return x; }; this.bake(r); s.environmentIntensity = 0.42; s.background = new T.Color(0x0a1024);
    const std = (color: number, roughness = 0.5, metalness = 0, more: T.MeshStandardMaterialParameters = {}) => keep(new T.MeshStandardMaterial({ color, roughness, metalness, ...more }));
    const add = (g: T.BufferGeometry, m: T.Material, p: T.Object3D = s) => { keep(g); const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    add(new T.PlaneGeometry(3.2, 2.2).rotateX(-Math.PI / 2).translate(0, -0.0031, -0.2), std(0xffffff, 0.62, 0, { map: keep(woodTexture()) })).castShadow = false;
    const pad = add(new RoundedBoxGeometry(MAT[0], 0.003, MAT[1], 2, 0.0014).translate(0, -0.0016, 0), std(0x1c3678, 0.85)); pad.castShadow = false; const top = add(new T.PlaneGeometry(MAT[0] - 0.006, MAT[1] - 0.006).rotateX(-Math.PI / 2).translate(0, 0.0001, 0), std(0xffffff, 0.8, 0, { map: keep(matTexture()) })); top.castShadow = false;

    this.model = craftModel(craft.id, paint, guards); this.model.root.position.set(0, 0, 0); this.stand.add(this.model.root); s.add(this.stand); this.model.root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(this.model.root); this.model.root.position.y = -box.min.y; this.span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);

    // Things a drone mechanic has lying around.
    const metal = std(0xb9c0ca, 0.28, 0.9), dark = std(0x1d2230, 0.6), yellow = std(0xffc21f, 0.42), k = Math.max(0.24, this.span * 0.62);
    for (let i = 0; i < 2; i++) { const p = this.model.hubs[i].clone(true); p.scale.multiply(this.model.root.getWorldScale(new T.Vector3())); p.position.set(-k - 0.035 + i * 0.07, 0.004, 0.13 + i * 0.05); p.rotation.set(0, 0.5 + i * 1.9, 0); p.traverse((o) => { if (o instanceof T.Mesh && (o.material as T.Material).transparent && (o.material as T.Material).opacity < 0.01) o.visible = false; }); s.add(p); }
    const tray = new T.Group(); tray.position.set(k + 0.03, 0, 0.12); tray.rotation.y = -0.2; s.add(tray); add(new RoundedBoxGeometry(0.1, 0.004, 0.07, 2, 0.002).translate(0, 0.002, 0), dark, tray); for (const [x, z, w, d] of [[0, 0.034, 0.1, 0.004], [0, -0.034, 0.1, 0.004], [0.048, 0, 0.004, 0.07], [-0.048, 0, 0.004, 0.07], [0, 0, 0.003, 0.066]] as const) add(new T.BoxGeometry(w, 0.013, d).translate(x, 0.0065, z), dark, tray);
    const q = rng(3); for (let i = 0; i < 15; i++) { const o = add(new T.CylinderGeometry(0.0009, 0.0009, 0.009, 8), metal, tray); add(new T.CylinderGeometry(0.0021, 0.0021, 0.0015, 12).translate(0, 0.0045, 0), metal, o); o.position.set((q() < 0.5 ? -1 : 1) * (0.008 + q() * 0.034), 0.0065, (q() - 0.5) * 0.052); o.rotation.set(1.57, 0, q() * 6.3); }
    const cell = add(new RoundedBoxGeometry(0.044, 0.022, 0.082, 3, 0.004).translate(0, 0.011, 0), std(0x2b303c, 0.5)); cell.position.set(k + 0.05, 0, -0.06); cell.rotation.y = 0.35; for (let i = 0; i < 4; i++) add(new T.BoxGeometry(0.004, 0.0006, 0.002).translate(-0.0105 + i * 0.007, 0.0222, 0.03), std(0x112211, 0.4, 0, { emissive: 0x3dff7a, emissiveIntensity: 1.6 }), cell);
    const roll = add(new T.TorusGeometry(0.026, 0.011, 14, 44).scale(1, 1, 0.9).rotateX(Math.PI / 2).translate(0, 0.0105, 0), std(0xff7a1a, 0.55)); roll.position.set(-k - 0.06, 0, -0.1);

    // The screwdriver lies on the mat until a screw needs it.
    add(new T.CylinderGeometry(0.0022, 0.0022, 0.075, 14).translate(0, 0.0375, 0), metal, this.driver); add(new T.CylinderGeometry(0.0085, 0.0066, 0.012, 20).translate(0, 0.08, 0), dark, this.driver); add(new T.CapsuleGeometry(0.0095, 0.045, 6, 20).translate(0, 0.112, 0), yellow, this.driver); for (let i = 0; i < 6; i++) add(new T.BoxGeometry(0.0015, 0.04, 0.003).translate(0.0094, 0.111, 0).rotateY(i * 1.047), dark, this.driver); s.add(this.driver);
    const bow = std(0xffc928, 0.5, 0, { emissive: 0xffc928, emissiveIntensity: 0.7 }), R = 0.026; add(new T.TorusGeometry(R, 0.0022, 10, 40, 4.6).rotateX(-Math.PI / 2), bow, this.arrow); add(new T.ConeGeometry(0.0066, 0.015, 18).rotateX(-Math.PI / 2).translate(R, 0, 0).rotateY(4.75), bow, this.arrow); this.arrow.traverse((o) => (o.castShadow = false)); this.arrow.visible = false; s.add(this.arrow);

    const lamp = new T.SpotLight(0xfff0da, 7.5, 0, 0.62, 0.55); lamp.position.set(-0.55, 0.95, 0.35); lamp.target.position.set(0, 0, 0); s.add(lamp, lamp.target); const rim = new T.DirectionalLight(0x9db8ff, 0.55); rim.position.set(0.7, 0.5, -0.8); s.add(rim, new T.HemisphereLight(0xdfe8ff, 0x3a2a1c, 0.35));
    if (shadow) { keep(lamp.shadow); lamp.castShadow = true; lamp.shadow.mapSize.set(shadow, shadow); lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.0006; lamp.shadow.radius = 3; lamp.shadow.camera.near = 0.3; lamp.shadow.camera.far = 2.4; }
    else { const b = add(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.0004, 0), keep(new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: keep(canvas(64, 64, (g) => { const f = g.createRadialGradient(32, 32, 2, 32, 32, 31); f.addColorStop(0, 'rgba(4,8,24,.75)'); f.addColorStop(1, 'rgba(4,8,24,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); })) }))); b.castShadow = false; b.scale.set(this.span * 1.15, 1, this.span * 1.15); }
    this.look('all'); this.update(0);
  }

  show(d: Damage) { this.model.hurt(d); }
  /** Where a part is, in metres. */
  place(k: Spot): T.Vector3 {
    const m = this.model, r = m.root; if (typeof k === 'number') return r.localToWorld(new T.Vector3(...m.at[k]).add(new T.Vector3(0, 0.004, 0)));
    if (k === 'camera') return m.gimbal ? m.gimbal.getWorldPosition(new T.Vector3()) : r.localToWorld(new T.Vector3(0, 0.02, -Math.abs(m.at[0][2]) * 0.62)); return r.localToWorld(new T.Vector3(0, 0.03, Math.abs(m.at[2][2]) * 0.6));
  }
  /** The same place on the picture, from 0 to 1. */
  point(k: Spot) { const v = this.place(k).project(this.camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; }
  /** Moves the camera to a part, or back to the whole drone. */
  look(k: Spot | 'all') {
    this.at = k; const w = this.want, a = this.camera.aspect, fit = a < 1 ? Math.min(2.1, 1.05 / a) : 1;
    if (k === 'all') { w.aim.set(0, this.span * 0.1, 0); w.dist = this.span * 2.15 * fit; w.pitch = 0.74; return; }
    const p = this.place(k); w.aim.copy(p); w.dist = Math.max(0.17, this.span * (k === 'body' ? 1.35 : k === 'camera' ? 0.8 : 0.98)) * Math.min(1.5, fit); w.pitch = k === 'camera' ? 0.3 : 0.62; const out = k === 'body' ? this.yaw : k === 'camera' ? Math.PI + 0.45 : Math.atan2(p.x, p.z) + 0.25; w.yaw = this.yaw + Math.atan2(Math.sin(out - this.yaw), Math.cos(out - this.yaw));
  }
  /** Drag to walk around the bench. */
  swing(dx: number, dy: number) { this.want.yaw -= dx; this.want.pitch = Math.max(0.12, Math.min(1.45, this.want.pitch + dy)); }
  /** Turns the drone itself on the mat. */
  turn(a: number) { this.stand.rotation.y = a; }
  /** Sets the screwdriver on a motor. press runs from 0 to 1. */
  screw(corner: number | null, turn = 0, press = 0) { this.work = corner === null ? null : { corner, turn, press }; }
  /** An arrow around a motor that shows which way it turns. */
  spinArrow(corner: number | null) { this.arrow.visible = corner !== null; if (corner === null) return; const p = this.place(corner as Spot); this.arrow.position.copy(p).y += 0.02; this.arrow.userData.way = corner % 2 ? 1 : -1; this.arrow.scale.set(1, 1, corner % 2 ? 1 : -1).multiplyScalar(Math.max(0.55, Math.min(1.5, this.span / 0.3))); }
  /** How fast a motor turns, from 0 to 1. */
  motor(i: number, v: number) { this.speed[i] = v; }

  update(dt: number) {
    const w = this.want, k = this.first ? 1 : 1 - Math.exp(-dt * 6), c = this.camera; this.first = false; this.yaw += (w.yaw - this.yaw) * k; this.pitch += (w.pitch - this.pitch) * k; this.dist += (w.dist - this.dist) * k; this.aim.lerp(w.aim, k);
    const f = Math.cos(this.pitch) * this.dist; c.position.set(this.aim.x + Math.sin(this.yaw) * f, Math.max(0.02, this.aim.y + Math.sin(this.pitch) * this.dist), this.aim.z + Math.cos(this.yaw) * f); c.lookAt(this.aim); c.updateMatrixWorld();
    const d = this.driver, q = 1 - Math.exp(-dt * 11); let p: T.Vector3, tilt: T.Quaternion;
    if (this.work) { p = this.place(this.work.corner as Spot); p.y += 0.006 + (1 - this.work.press) * 0.002; tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -this.work.turn); }
    else { p = new T.Vector3(-0.09, 0.0095, Math.min(0.19, this.span * 0.5 + 0.075)); tilt = new T.Quaternion().setFromEuler(new T.Euler(0, 0.12, -Math.PI / 2)); }
    d.position.lerp(p, dt ? q : 1); d.quaternion.slerp(tilt, this.work && d.position.distanceTo(p) < 0.01 ? 1 : dt ? q : 1);
    if (this.arrow.visible) this.arrow.rotation.y += this.arrow.userData.way * dt * 2.2;
    const m = Math.max(...this.speed); this.model.spin(m, 0); this.model.hubs.forEach((h, i) => { h.rotation.y += (i % 2 ? 1 : -1) * this.speed[i] * 47 * dt; });
  }
  /** lift: how far the drone moves up on the picture, to make room for the panel below. */
  size(w: number, h: number, side: number, lift: number) { const c = this.camera; c.aspect = w / h; c.setViewOffset(w, h, side * w, lift * h, w, h); c.updateProjectionMatrix(); this.look(this.at); }
  /** The reflections of the room. Needed again when the graphics chip has lost its memory. */
  bake(r: T.WebGLRenderer) { const pm = new T.PMREMGenerator(r), room = new RoomEnvironment(); this.env = pm.fromScene(room, 0.03); pm.dispose(); room.dispose(); this.scene.environment = this.env.texture; }
  dispose() {
    this.env?.dispose(); this.made.forEach((o) => o.dispose()); free(this.model.root);
  }
}
