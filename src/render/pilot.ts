// What the pilot sees: hands holding a controller, with sticks that move and the drone's picture on the phone.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const box = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 4, r).translate(x, y, z);
const M = (color: number, roughness = 0.6, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
export interface StickPos { x: number; y: number }

export class PilotView {
  /** Placed at the pilot's eyes and turned with the body. -z is forward. */
  readonly root = new T.Group();
  readonly feed = new T.WebGLRenderTarget(384, 216, { samples: 2 });
  readonly lens = new T.PerspectiveCamera(45, 16 / 9, 0.05, 7000);
  private sticks: T.Group[] = []; private thumbs: T.Group[] = []; private lamp: T.MeshStandardMaterial;

  constructor() {
    const rc = new T.Group(), grey = M(0x343a45, 0.55), dark = M(0x1a1e26, 0.5), skin = M(0xd9a47a, 0.75), sleeve = M(0x1f8fc9, 0.85), add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D = rc) => { const o = new T.Mesh(g, m); to.add(o); return o; };
    // The controller lies flat: x is right, z is towards the pilot, y is up out of its face.
    add(box(0.2, 0.034, 0.096, 0.016), grey); for (const s of [-1, 1]) add(box(0.046, 0.036, 0.105, 0.017, s * 0.083, -0.003, 0.012), dark);
    add(box(0.05, 0.004, 0.012, 0.002, 0, 0.018, 0.034), dark); this.lamp = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xff3b30, emissiveIntensity: 1.5 }); add(new T.CylinderGeometry(0.0028, 0.0028, 0.003, 12).translate(0, 0.0195, 0.034), this.lamp);
    for (const s of [-1, 1]) add(new T.CylinderGeometry(0.0075, 0.0075, 0.005, 20).translate(s * 0.03, 0.018, 0.012), s < 0 ? dark : M(0xffc928, 0.5));
    for (const s of [-1, 1]) add(new T.CylinderGeometry(0.004, 0.005, 0.09, 10).rotateZ(-s * 0.35).translate(s * 0.075, 0.03, -0.045), dark);
    // Phone in its holder, standing up behind the controller.
    const phone = new T.Group(); phone.position.set(0, 0.022, -0.05); phone.rotation.x = -0.5; rc.add(phone);
    add(box(0.17, 0.084, 0.009, 0.004, 0, 0.044, 0), M(0x0c0e13, 0.25), phone); for (const s of [-1, 1]) add(box(0.012, 0.03, 0.018, 0.004, s * 0.085, 0.03, 0), grey, phone);
    const screen = new T.Mesh(new T.PlaneGeometry(0.144, 0.081).translate(0, 0.044, 0.0052), new T.MeshBasicMaterial({ map: this.feed.texture })); phone.add(screen);
    for (const s of [-1, 1]) {
      const x = s * 0.062, z = 0.004;
      add(new T.CylinderGeometry(0.0225, 0.0235, 0.004, 32).translate(x, 0.0185, z), dark); add(new T.SphereGeometry(0.014, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(x, 0.019, z), M(0x0e1015, 0.4));
      const st = new T.Group(); st.position.set(x, 0.016, z); rc.add(st); this.sticks.push(st);
      add(new T.CylinderGeometry(0.0028, 0.0032, 0.024, 12).translate(0, 0.012, 0), M(0xb9bfca, 0.3, 0.8), st); add(new T.CylinderGeometry(0.0068, 0.0055, 0.006, 20).translate(0, 0.026, 0), M(0x4a515e, 0.7), st);
      // Hand: palm and fingers around the grip, thumb on the stick.
      const hand = new T.Group(); rc.add(hand);
      add(box(0.042, 0.05, 0.085, 0.02, s * 0.112, -0.016, 0.03), skin, hand);
      for (let f = 0; f < 4; f++) add(new T.CapsuleGeometry(0.0088, 0.04, 4, 10).rotateZ(Math.PI / 2).translate(s * 0.084, -0.028, -0.012 + f * 0.0185), skin, hand);
      add(new T.CapsuleGeometry(0.031, 0.17, 6, 14).rotateX(Math.PI / 2).rotateY(s * 0.38).rotateX(0.12).translate(s * 0.155, -0.04, 0.155), skin, hand);
      add(new T.CapsuleGeometry(0.048, 0.2, 6, 14).rotateX(Math.PI / 2).rotateY(s * 0.38).rotateX(0.12).translate(s * 0.215, -0.066, 0.31), sleeve, hand);
      const thumb = new T.Group(); thumb.position.set(s * 0.108, 0.012, 0.034); rc.add(thumb); this.thumbs.push(thumb);
      // Its length changes with the stick: only the bone stretches, the round tip and the nail do not.
      add(new T.CylinderGeometry(0.0092, 0.0118, 1, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.5), skin, thumb); const tip = add(new T.SphereGeometry(0.0096, 16, 12).scale(1, 0.85, 1.25), skin, thumb); add(new T.SphereGeometry(0.0062, 12, 8).scale(1, 0.4, 1.25).translate(0, 0.0066, -0.003), M(0xf0cdb0, 0.35), tip); add(new T.SphereGeometry(0.0135, 14, 10), skin, thumb);
    }
    rc.position.set(0, -0.36, -0.3); rc.rotation.x = 0.62; this.root.add(rc); this.root.visible = false;
    this.root.traverse((o) => { if (o instanceof T.Mesh) { o.castShadow = false; o.receiveShadow = false; } });
  }

  /** left and right as they are on a real controller: x right, y up. */
  move(left: StickPos, right: StickPos, armed: boolean) {
    [left, right].forEach((p, i) => {
      const st = this.sticks[i], th = this.thumbs[i]; st.rotation.set(-p.y * 0.42, 0, -p.x * 0.42);
      const tip = new T.Vector3(0, 0.034, 0).applyEuler(st.rotation).add(st.position), d = tip.clone().sub(th.position), n = d.length();
      th.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1), d.normalize()); th.children[0].scale.z = n; th.children[1].position.z = -n;
    });
    this.lamp.emissive.set(armed ? 0x35e06a : 0xff3b30);
  }
}
