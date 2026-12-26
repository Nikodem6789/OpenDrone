import * as T from 'three';

const mat = (color: number, rough = 0.5, metal = 0.1) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const mesh = (g: T.BufferGeometry, m: T.Material, parent: T.Object3D) => { const o = new T.Mesh(g, m); o.castShadow = true; parent.add(o); return o; };

export interface DroneModel { root: T.Group; spin(speed: number, dt: number): void; gimbal?: T.Object3D; lights: T.MeshStandardMaterial[] }

function props(parent: T.Object3D, at: [number, number, number][], r: number, color: number) {
  const m = mat(color, 0.6), blur = new T.MeshBasicMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false });
  const hubs = at.map(([x, y, z]) => {
    const h = new T.Group(); h.position.set(x, y, z); parent.add(h);
    for (const s of [0, Math.PI]) { const b = mesh(new T.BoxGeometry(r, 0.0025, r * 0.17).translate(r / 2, 0, 0), m, h); b.rotation.set(0.12, s, 0); }
    const d = new T.Mesh(new T.CircleGeometry(r, 28).rotateX(-Math.PI / 2), blur); h.add(d); return h;
  });
  return (speed: number, dt: number) => { hubs.forEach((h, i) => (h.rotation.y += (i % 2 ? 1 : -1) * speed * 55 * dt)); blur.opacity = speed * 0.22; };
}

/** Folding camera drone in light grey: slim body, four arms and a front gimbal. Nose points to -z. */
export function atomModel(): DroneModel {
  const root = new T.Group(), body = mat(0xc9ccd0, 0.55), dark = mat(0x2b2d31, 0.45), lights: T.MeshStandardMaterial[] = [];
  const s = new T.Shape(); s.moveTo(-0.036, -0.075); s.quadraticCurveTo(-0.045, 0, -0.034, 0.075); s.quadraticCurveTo(0, 0.09, 0.034, 0.075); s.quadraticCurveTo(0.045, 0, 0.036, -0.075); s.quadraticCurveTo(0, -0.088, -0.036, -0.075);
  mesh(new T.ExtrudeGeometry(s, { depth: 0.034, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.008, bevelSegments: 4 }).rotateX(Math.PI / 2).translate(0, 0.022, 0), body, root);
  mesh(new T.BoxGeometry(0.05, 0.006, 0.09).translate(0, 0.031, 0.012), dark, root);
  const at: [number, number, number][] = [[-0.115, 0.036, -0.085], [0.115, 0.036, -0.085], [0.12, 0.026, 0.095], [-0.12, 0.026, 0.095]];
  at.forEach(([x, y, z], i) => {
    const a = new T.Vector3(Math.sign(x) * 0.032, 0.004, z * 0.72), b = new T.Vector3(x, y - 0.02, z), d = b.clone().sub(a);
    const arm = mesh(new T.CapsuleGeometry(0.0085, d.length(), 4, 8), body, root); arm.position.copy(a).addScaledVector(d, 0.5); arm.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    mesh(new T.CylinderGeometry(0.0135, 0.0135, 0.026, 14).translate(x, y - 0.013, z), dark, root);
    if (i < 2) mesh(new T.CapsuleGeometry(0.006, 0.04, 3, 8).translate(x, y - 0.048, z), body, root);
    const l = new T.MeshStandardMaterial({ color: 0x111111, emissive: i < 2 ? 0xff2a1a : 0x2aff5a, emissiveIntensity: 2 }); lights.push(l);
    mesh(new T.SphereGeometry(0.006, 8, 6).translate(x, y - 0.03, z + (i < 2 ? -0.012 : 0.012)), l, root);
  });
  const gimbal = new T.Group(); gimbal.position.set(0, -0.008, -0.092); root.add(gimbal);
  mesh(new T.BoxGeometry(0.034, 0.028, 0.026), dark, gimbal);
  mesh(new T.CylinderGeometry(0.0105, 0.0105, 0.012, 18).rotateX(Math.PI / 2).translate(0, 0, -0.018), mat(0x0a0a0c, 0.1, 0.6), gimbal);
  root.scale.setScalar(1.15);
  return { root, gimbal, lights, spin: props(root, at, 0.075, 0x3a3d42) };
}

/** Generic five-inch style carbon FPV quad. */
export function fpvModel(): DroneModel {
  const root = new T.Group(), carbon = mat(0x1b1c1f, 0.4, 0.3), red = mat(0xe5352b, 0.5), lights = [new T.MeshStandardMaterial({ color: 0x200000, emissive: 0xff3020, emissiveIntensity: 3 })];
  for (const a of [0.78, -0.78]) mesh(new T.BoxGeometry(0.024, 0.005, 0.24).rotateY(a), carbon, root);
  for (const y of [0.006, 0.036]) mesh(new T.BoxGeometry(0.042, 0.003, 0.13).translate(0, y, 0), carbon, root);
  mesh(new T.BoxGeometry(0.034, 0.03, 0.074).translate(0, 0.055, 0.006), red, root);
  const cam = mesh(new T.CylinderGeometry(0.009, 0.009, 0.02, 14).rotateX(Math.PI / 2 + 0.4).translate(0, 0.024, -0.066), mat(0x08080a, 0.1, 0.6), root); void cam;
  mesh(new T.CylinderGeometry(0.0015, 0.0015, 0.08, 6).rotateX(0.7).translate(0, 0.06, 0.09), carbon, root); mesh(new T.BoxGeometry(0.03, 0.006, 0.003).translate(0, 0.022, 0.067), lights[0], root);
  const at: [number, number, number][] = [[-0.084, 0.024, -0.084], [0.084, 0.024, -0.084], [0.084, 0.024, 0.084], [-0.084, 0.024, 0.084]];
  for (const [x, , z] of at) mesh(new T.CylinderGeometry(0.013, 0.013, 0.018, 14).translate(x, 0.012, z), red, root);
  return { root, lights, spin: props(root, at, 0.064, 0xff7a2a) };
}
