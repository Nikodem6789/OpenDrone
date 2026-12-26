import * as T from 'three';
import { fbm, noise, rng, smooth } from '../sim/layout';

/** Home screen picture: a snowy peak above the clouds at dusk. Drawn once, then kept as an image. */
export function drawBackdrop(renderer: T.WebGLRenderer): string {
  const W = 1600, H = 900, scene = new T.Scene(), cam = new T.PerspectiveCamera(32, W / H, 1, 900);
  cam.position.set(0, 26, 150); cam.lookAt(0, 32, 0);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 576;
  const g = cv.getContext('2d')!, img = g.createImageData(1024, 576);
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  for (let y = 0; y < 576; y++) for (let x = 0; x < 1024; x++) {
    const v = y / 576, i = (y * 1024 + x) * 4;
    let c = mix([58, 104, 138], [140, 170, 178], smooth(0, 0.5, v)); c = mix(c, [196, 178, 152], smooth(0.35, 0.7, v) * 0.7);
    const n = fbm(x / 190 + y / 60, y / 34 + x / 300) * 0.7 + fbm(x / 60, y / 16) * 0.3, k = smooth(0.47, 0.72, n) * (1 - smooth(0.45, 0.7, v));
    c = mix(c, mix([224, 176, 128], [236, 214, 184], v * 2), k * 0.85);
    img.data.set([c[0], c[1], c[2], 255], i);
  }
  g.putImageData(img, 0, 0);
  const sky = new T.CanvasTexture(cv); sky.colorSpace = T.SRGBColorSpace; scene.background = sky;

  const n = 640, geo = new T.PlaneGeometry(300, 170, n, 360).rotateX(-Math.PI / 2), p = geo.attributes.position, col = new Float32Array(p.count * 3);
  const ridge = (x: number, z: number) => { let s = 0, a = 1, f = 1; for (let o = 0; o < 8; o++) { const r = 1 - Math.abs(noise(x * f + o * 17, z * f + o * 9) * 2 - 1); s += r * r * a; a *= 0.5; f *= 2.07; } return s; };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot((x - 6) * 0.72, z * 0.95), side = Math.hypot((x - 62) * 0.8, (z + 14)), left = Math.hypot((x + 60) * 0.7, z + 18), r = ridge(x / 26 + 3, z / 26 + 8);
    p.setY(i, Math.max(66 * Math.exp(-((d * d + 90) ** 0.5) / 31), 26 * Math.exp(-side / 24), 22 * Math.exp(-left / 26)) * (0.62 + r * 0.3) + r * 2.2);
  }
  geo.computeVertexNormals(); const nr = geo.attributes.normal, c = new T.Color();
  for (let i = 0; i < p.count; i++) { const s = smooth(0.42, 0.66, nr.getY(i) + (noise(p.getX(i), p.getZ(i)) - 0.5) * 0.25) * smooth(14, 34, p.getY(i)); c.set(0x39424f).lerp(new T.Color(0xf2f1ef), s); c.toArray(col, i * 3); }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  scene.add(new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  const sun = new T.DirectionalLight(0xffcfa0, 3.4); sun.position.set(-90, 42, 45); scene.add(sun, new T.HemisphereLight(0x86a4c8, 0x222c3c, 1.1));

  const puff = document.createElement('canvas'); puff.width = puff.height = 256; const q = puff.getContext('2d')!, pi = q.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const d = Math.hypot(x - 128, (y - 128) * 1.25) / 128, a = Math.max(0, 1 - d) ** 1.1 * smooth(0.22, 0.75, fbm(x / 42, y / 30) + (1 - d) * 0.25); pi.data.set([255, 255, 255, a * 255], (y * 256 + x) * 4); }
  q.putImageData(pi, 0, 0); const tex = new T.CanvasTexture(puff), r = rng(8);
  for (let i = 0; i < 230; i++) {
    const z = -70 + (i / 230) * 185, m = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.62, color: new T.Color(0xb9c2ca).lerp(new T.Color(0x2c3a4d), smooth(10, 115, z)) });
    const s = new T.Sprite(m); s.position.set((r() - 0.5) * 250, 9 + r() * 10 - smooth(0, 110, z) * 3, z); s.scale.set(60 + r() * 50, 15 + r() * 12, 1); scene.add(s);
  }
  const size = renderer.getSize(new T.Vector2()), pr = renderer.getPixelRatio(), exp = renderer.toneMappingExposure;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.toneMappingExposure = 0.85; renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/jpeg', 0.88);
  renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); renderer.toneMappingExposure = exp;
  scene.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); }); sky.dispose(); tex.dispose();
  return url;
}
