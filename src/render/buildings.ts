// Houses and towers. A few kinds of front are painted once and shared, so a street does not look like one building copied.
import * as T from 'three';
import * as L from '../sim/layout';
import { M, box, canvasTexture } from './tools';

type Add = (g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, cast?: boolean) => T.Mesh;
/** One painted front: colours, how shiny each spot is, and which windows glow after sunset. A tile is wide metres by high metres. */
interface Front { wide: number; high: number; mat: T.MeshStandardMaterial }
const N = 512;

function front(wide: number, high: number, paint: (g: CanvasRenderingContext2D, glass: (x: number, y: number, w: number, h: number) => void, r: () => number) => void, seed: number, night: number, wall = 0.85): Front {
  const panes: [number, number, number, number][] = []; let r = L.rng(seed); const map = canvasTexture(N, N, (g) => { r = L.rng(seed); panes.length = 0; paint(g, (x, y, w, h) => {
    const s = g.createLinearGradient(x, y, x + w * 0.6, y + h), v = 0.85 + r() * 0.3; s.addColorStop(0, `rgb(${118 * v},${150 * v},${172 * v})`); s.addColorStop(0.45, `rgb(${52 * v},${74 * v},${90 * v})`); s.addColorStop(1, `rgb(${26 * v},${38 * v},${47 * v})`); g.fillStyle = s; g.fillRect(x, y, w, h); panes.push([x, y, w, h]);
  }, r); }, [1, 1]); map.anisotropy = 8;
  // Green holds roughness and blue holds metalness: glass is smooth and mirrors the sky.
  const shine = canvasTexture(N, N, (g) => { g.fillStyle = `rgb(0,${Math.round(wall * 255)},0)`; g.fillRect(0, 0, N, N); g.fillStyle = 'rgb(0,28,150)'; for (const p of panes) g.fillRect(...p); }, [1, 1]); shine.colorSpace = T.NoColorSpace;
  const mat = new T.MeshStandardMaterial({ map, roughnessMap: shine, metalnessMap: shine, roughness: 1, metalness: 1, vertexColors: true });
  if (night) {
    const k = 4, lit = canvasTexture(1024, 1024, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); const s = 1024 / k / N; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) for (const [x, y, w, h] of panes) if (r() < night) { g.fillStyle = ['#ffcf87', '#ffe2b0', '#ffb765', '#cfe4ff'][Math.floor(r() * 4)]; g.globalAlpha = 0.35 + r() * 0.6; g.fillRect((i * N + x) * s, (j * N + y) * s, w * s, h * s); } });
    lit.wrapS = lit.wrapT = T.RepeatWrapping; lit.repeat.set(1 / k, 1 / k); mat.emissive.set(0xffffff); mat.emissiveMap = lit; mat.emissiveIntensity = 1.5;
  }
  return { wide, high, mat };
}
const speckle = (g: CanvasRenderingContext2D, r: () => number, n: number, dark: string, a: number) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${dark},${r() * a})`; g.fillRect(r() * N, r() * N, 3 + r() * 18, 1.5 + r() * 4); } };

function fronts(city: boolean, night: number): Front[] {
  const house = front(6, 3, (g, glass, r) => {
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, N, N); speckle(g, r, 2600, '90,80,70', 0.07); g.fillStyle = 'rgba(70,60,50,.22)'; g.fillRect(0, 500, N, 12);
    for (const x of [68, 320]) {
      g.fillStyle = 'rgba(40,36,32,.35)'; g.fillRect(x - 14, 120, 156, 264); g.fillStyle = '#fbfaf7'; g.fillRect(x - 16, 112, 156, 256); g.fillStyle = '#b9b5ad'; g.fillRect(x - 26, 368, 176, 18); glass(x, 128, 124, 224);
      g.fillStyle = 'rgba(235,228,214,.55)'; g.fillRect(x, 128, 22, 224); g.fillRect(x + 102, 128, 22, 224); g.fillStyle = '#fbfaf7'; g.fillRect(x + 56, 128, 12, 224); g.fillRect(x, 204, 124, 10);
    }
  }, 9, night); if (!city) return [house];
  return [
    house,
    front(6, 3.6, (g, glass, r) => { // glass from top to bottom with thin frames
      g.fillStyle = '#8f98a2'; g.fillRect(0, 0, N, N); for (let i = 0; i < 4; i++) { glass(i * 128 + 5, 8, 118, 380); g.fillStyle = `rgba(${40 + r() * 20},${52 + r() * 20},${62 + r() * 20},1)`; g.fillRect(i * 128 + 5, 398, 118, 104); }
    }, 21, night * 0.8, 0.4),
    front(12, 3.4, (g, glass, r) => { // long bands of windows
      g.fillStyle = '#e6e2da'; g.fillRect(0, 0, N, N); speckle(g, r, 1800, '80,76,70', 0.1); g.fillStyle = 'rgba(40,38,36,.4)'; g.fillRect(0, 118, N, 10); for (let i = 0; i < 6; i++) glass(i * 85.4 + 2, 128, 81, 232); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 360, N, 12);
    }, 33, night, 0.9),
    front(7.5, 3.3, (g, glass, r) => { // brick
      g.fillStyle = '#c9a08c'; g.fillRect(0, 0, N, N); for (let y = 0; y < 32; y++) for (let x = -1; x < 17; x++) { const v = 0.78 + r() * 0.3; g.fillStyle = `rgb(${205 * v},${160 * v},${140 * v})`; g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); }
      for (const x of [60, 206, 352]) { g.fillStyle = '#e9e4da'; g.fillRect(x - 8, 110, 116, 16); g.fillRect(x - 12, 372, 124, 20); glass(x, 126, 100, 246); g.fillStyle = '#efece4'; g.fillRect(x + 45, 126, 10, 246); g.fillRect(x, 240, 100, 9); }
    }, 47, night, 0.95),
    front(6, 3.5, (g, glass, r) => { // tall slots between stone ribs
      g.fillStyle = '#d8cfc0'; g.fillRect(0, 0, N, N); speckle(g, r, 1500, '90,80,66', 0.12); for (let i = 0; i < 3; i++) { const x = i * 170.7; g.fillStyle = 'rgba(60,54,46,.35)'; g.fillRect(x + 40, 0, 96, N); glass(x + 48, 20, 80, 400); g.fillStyle = 'rgba(120,110,96,1)'; g.fillRect(x + 48, 428, 80, 66); }
    }, 58, night, 0.9),
  ];
}

/** Returns the red lamps on the tallest roofs, so they can blink. */
export function buildBuildings(every: L.Building[], add: Add): T.MeshStandardMaterial | null {
  const list = every.filter((b) => !b.own); if (!list.length) return null;
  const id = L.MAP.id, city = id === 'city', kinds = fronts(city, L.MAP.look.stars ? 0.45 : 0), walls: T.BufferGeometry[][] = kinds.map(() => []), r = L.rng(21), c = new T.Color();
  const tiles = canvasTexture(128, 128, (q) => { const u = L.rng(4); q.fillStyle = '#b9b0aa'; q.fillRect(0, 0, 128, 128); for (let y = 0; y < 8; y++) for (let x = -1; x < 9; x++) { const v = 175 + u() * 80, ox = x * 16 + (y % 2) * 8; q.fillStyle = `rgb(${v},${v * 0.96},${v * 0.93})`; q.beginPath(); q.roundRect(ox + 0.7, y * 16 - 3, 14.6, 17.5, [0, 0, 6, 6]); q.fill(); q.fillStyle = 'rgba(0,0,0,.28)'; q.fillRect(ox, y * 16 + 14, 16, 1.6); } }, [0.42, 0.42]);
  const doors: T.BufferGeometry[] = [], trim: T.BufferGeometry[] = [], stacks: T.BufferGeometry[] = [], roofs: T.BufferGeometry[] = [], flats: T.BufferGeometry[] = [], plant: T.BufferGeometry[] = [], tanks: T.BufferGeometry[] = [], lamps: T.BufferGeometry[] = [];
  /** Roof colours: snow, straw, or a mix of clay, slate and brown. */
  const TILES = id === 'peak' ? [0xeef3f8] : id === 'island' ? [0xc49a58] : [0xb0573f, 0x9a4a38, 0x5d6166, 0x7a5a48, 0xb86a48, 0x6e7478];
  list.forEach((b, n) => {
    const kind = city ? (n * 7 + Math.floor(b.h)) % kinds.length : 0, F = kinds[kind], y = L.terrain(b.x, b.z), g = box(b.w, b.h + 1, b.d, b.x, y + b.h / 2 - 0.5, b.z), uv = g.attributes.uv, nrm = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((Math.abs(nrm.getX(i)) > 0.5 ? b.d : b.w) / F.wide)), uv.getY(i) * Math.max(1, Math.round(b.h / F.high)));
    c.set(b.color); if (kind === 1) c.lerp(new T.Color(0xffffff), 0.45); const col = new Float32Array(uv.count * 3); for (let i = 0; i < uv.count; i++) c.toArray(col, i * 3); g.setAttribute('color', new T.BufferAttribute(col, 3)); walls[kind].push(g);
    const dx = b.x + (r() - 0.5) * b.w * 0.3;
    for (const z of [-1, 1]) { doors.push(box(city ? 3.4 : 1.2, city ? 2.9 : 2.3, 0.12, dx, y + (city ? 1.45 : 1.15), b.z + z * (b.d / 2 + 0.03))); trim.push(box(city ? 5 : 1.9, city ? 0.25 : 0.12, city ? 1.8 : 0.9, dx, y + (city ? 3.1 : 2.55), b.z + z * (b.d / 2 + (city ? 0.8 : 0.4))), box(city ? 4 : 1.6, 0.18, 0.8, dx, y + 0.09, b.z + z * (b.d / 2 + 0.4))); }
    trim.push(box(b.w + 0.1, 0.35, b.d + 0.1, b.x, y + 0.15, b.z)); if (city) trim.push(box(b.w + 0.35, 0.5, b.d + 0.35, b.x, y + 4.2, b.z));
    if (b.roof) {
      stacks.push(box(0.75, 1.9, 0.75, b.x + b.w * (r() > 0.5 ? 0.28 : -0.28), y + b.h + b.roof * 0.78, b.z + b.d * 0.12)); for (const z of [-1, 1]) trim.push(box(b.w + 0.9, 0.16, 0.18, b.x, y + b.h + 0.02, b.z + z * (b.d / 2 + 0.55)));
      const s = new T.Shape(); s.moveTo(-b.d / 2 - 0.5, 0); s.lineTo(b.d / 2 + 0.5, 0); s.lineTo(0, b.roof); s.closePath();
      const cover = new T.ExtrudeGeometry(s, { depth: b.w + 0.8, bevelEnabled: false }).translate(0, 0, -b.w / 2 - 0.4).rotateY(Math.PI / 2).translate(b.x, y + b.h, b.z), k = cover.attributes.position.count, tone = new Float32Array(k * 3);
      c.set(TILES[id === 'valley' ? Math.floor(r() * TILES.length) : 0]).multiplyScalar(0.85 + r() * 0.3); for (let i = 0; i < k; i++) c.toArray(tone, i * 3); cover.setAttribute('color', new T.BufferAttribute(tone, 3)); roofs.push(cover); return;
    }
    const top = y + b.h; flats.push(box(b.w + 0.3, 0.25, b.d + 0.3, b.x, top - 0.12, b.z));
    plant.push(box(1.6, 1, 1.3, b.x + b.w * 0.2, top + 0.5, b.z - b.d * 0.15), box(0.9, 0.7, 0.9, b.x - b.w * 0.22, top + 0.35, b.z + b.d * 0.2)); for (const k of [-1, 1]) plant.push(box(b.w + 0.3, 0.5, 0.2, b.x, top + 0.25, b.z + (k * b.d) / 2), box(0.2, 0.5, b.d + 0.3, b.x + (k * b.w) / 2, top + 0.25, b.z));
    if (!city) return;
    for (let i = 0; i < 5; i++) plant.push(box(1.2 + r() * 2.4, 0.8 + r() * 1.2, 1.2 + r() * 2, b.x + (r() - 0.5) * b.w * 0.7, top + 0.6, b.z + (r() - 0.5) * b.d * 0.7));
    if (n % 3 === 0) { const x = b.x + b.w * 0.26, z = b.z + b.d * 0.24; tanks.push(new T.CylinderGeometry(1.5, 1.5, 2.6, 14).translate(x, top + 3, z), new T.ConeGeometry(1.65, 0.9, 14).translate(x, top + 4.75, z), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => box(0.14, 1.8, 0.14, x + i, top + 0.9, z + j))); }
    if (b.h > 70) { const h = 5 + (n % 4); plant.push(new T.CylinderGeometry(0.06, 0.12, h, 6).translate(b.x, top + h / 2, b.z)); lamps.push(new T.SphereGeometry(0.28, 10, 8).translate(b.x, top + h + 0.2, b.z)); }
  });
  walls.forEach((g, i) => { if (g.length) add(g, kinds[i].mat); });
  if (roofs.length) add(roofs, new T.MeshStandardMaterial({ map: tiles, vertexColors: true, roughness: 0.85 })); if (flats.length) add(flats, M(0x7d8084));
  add(doors, M(city ? 0x26323a : 0x4a5b52, city ? 0.2 : 0.6)); add(trim, M(0xcfcac0, 0.8)); if (stacks.length) add(stacks, M(0x8d5442)); if (plant.length) add(plant, M(0xa5a8aa, 0.7)); if (tanks.length) add(tanks, M(0x7a5c44, 0.9));
  if (!lamps.length) return null; const red = new T.MeshStandardMaterial({ color: 0x400808, emissive: 0xff2010, emissiveIntensity: 3 }); add(lamps, red, false); return red;
}
