import { Color } from 'three';
import * as L from '../sim/layout';
import { groundColor } from '../render/world';
import type { Region } from '../sim/rules';
import { AIRPORT, type Plane } from '../sim/traffic';

/** Outline of a plane seen from above. */
const PLANE = [[0, -1], [0.15, -0.7], [0.15, -0.25], [1, 0.15], [1, 0.38], [0.15, 0.15], [0.12, 0.62], [0.4, 0.85], [0.4, 1], [0, 0.9], [-0.4, 1], [-0.4, 0.85], [-0.12, 0.62], [-0.15, 0.15], [-1, 0.38], [-1, 0.15], [-0.15, -0.25], [-0.15, -0.7]];
const S = 0.5, HALF = L.WORLD / 2; // pixels per metre in the base picture
export class MiniMap {
  private base = document.createElement('canvas');
  private withZones = document.createElement('canvas');

  /** Redraws the picture for the current map. */
  build(buildings: L.Building[], trees: L.Tree[]) {
    const n = L.WORLD * S; this.base.width = this.base.height = this.withZones.width = this.withZones.height = n;
    const g = this.base.getContext('2d')!, img = g.createImageData(n, n), c = new Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i / S - HALF, z = j / S - HALF, k = (j * n + i) * 4, y = L.terrain(x, z);
      if (L.isWater(x, z)) c.setRGB(0.4, 0.72, 0.9);
      else { groundColor(x, z, y, c); const e = (L.terrain(x + 3, z + 3) - y) * 0.06; c.r = c.r * 0.55 + 0.52 - e; c.g = c.g * 0.55 + 0.6 - e; c.b = c.b * 0.55 + 0.46 - e; }
      img.data[k] = c.r * 255; img.data[k + 1] = c.g * 255; img.data[k + 2] = c.b * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0); g.setTransform(S, 0, 0, S, n / 2, n / 2);
    g.fillStyle = 'rgba(70,130,70,.55)'; for (const t of trees) { g.beginPath(); g.arc(t.x, t.z, t.r + 1, 0, 7); g.fill(); }
    g.lineCap = 'round'; for (const q of L.ROADS) { g.strokeStyle = '#fff'; g.lineWidth = q[4] + 1; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[2], q[3]); g.stroke(); }
    if (L.MAP.id === 'valley') { const a = AIRPORT, q = a.apron; g.fillStyle = '#a4a8ab'; g.fillRect(q.x - q.w / 2, q.z - q.d / 2, q.w, q.d); g.strokeStyle = '#8b9096'; g.lineWidth = 12; g.lineCap = 'butt'; for (const w of a.ways) { g.beginPath(); g.moveTo(w[0], w[1]); g.lineTo(w[2], w[3]); g.stroke(); } g.strokeStyle = '#6f757d'; g.lineWidth = a.wide; g.beginPath(); g.moveTo(a.x0 - 14, a.z); g.lineTo(a.x1 + 14, a.z); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([14, 12]); g.beginPath(); g.moveTo(a.x0 + 20, a.z); g.lineTo(a.x1 - 20, a.z); g.stroke(); g.setLineDash([]); }
    g.fillStyle = '#c9b9a4'; g.strokeStyle = '#96836c'; g.lineWidth = 1; for (const b of buildings) { g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); g.strokeRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); }
    for (const b of [...L.FRAMES.flatMap(L.frameBlocks).filter((q) => q.w > 2), ...L.TUNNELS.flatMap(L.containers), ...L.MAP.blocks]) { g.fillStyle = b.color === 0xb3b0a8 ? '#8f8d88' : `#${b.color.toString(16).padStart(6, '0')}`; g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); }
    g.strokeStyle = '#555'; g.lineWidth = 1; g.beginPath(); L.PYLONS.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke();
    g.fillStyle = '#d9480f'; for (const p of [...L.PYLONS, ...L.CRANES, ...L.MASTS, ...L.TURBINES, ...L.MAP.spires]) { g.beginPath(); g.moveTo(p.x, p.z - 6); g.lineTo(p.x + 5, p.z + 4); g.lineTo(p.x - 5, p.z + 4); g.fill(); }
    g.strokeStyle = '#f26a1b'; g.lineWidth = 1.6; for (const q of L.MAP.arches) { g.beginPath(); g.moveTo(q.x - Math.cos(q.a) * q.span, q.z - Math.sin(q.a) * q.span); g.lineTo(q.x + Math.cos(q.a) * q.span, q.z + Math.sin(q.a) * q.span); g.stroke(); }
    for (const q of L.GATES) { g.beginPath(); g.moveTo(q.x - 3, q.z); g.lineTo(q.x + 3, q.z); g.stroke(); }
  }
  setRegion(r: Region | null) {
    const g = this.withZones.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.base, 0, 0); g.setTransform(S, 0, 0, S, this.base.width / 2, this.base.height / 2); if (!r) return;
    for (const q of L.ZONES) {
      const rule = r.zones[q.id]; if (!rule) continue;
      const c = rule.ceiling ? '255,165,20' : '235,50,40'; g.fillStyle = `rgba(${c},.28)`; g.strokeStyle = `rgba(${c},.95)`; g.lineWidth = 3; g.beginPath();
      if (q.shape === 'circle') g.arc(q.x, q.z, q.r, 0, 7); else g.rect(q.x - q.hw, q.z - q.hd, q.hw * 2, q.hd * 2);
      g.fill(); g.stroke();
    }
  }
  draw(cv: HTMLCanvasElement, d: { x: number; z: number; yaw: number; home: { x: number; z: number }; people: L.Person[]; next: { x: number; z: number } | null; big: boolean; planes?: Plane[]; /** A race: its gates, and the other pilots. */ course?: { x: number; z: number }[]; loop?: boolean; others?: { x: number; z: number; color: number }[]; /** Where to search. */ area?: { x: number; z: number; r: number } }) {
    const w = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio); if (!w) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!, k = d.big ? 0.42 : 0.55;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#a9bfa0'; g.fillRect(0, 0, w, H);
    const P = (x: number, z: number): [number, number] => [w / 2 + (x - d.x) * k, H / 2 + (z - d.z) * k];
    const [ox, oz] = P(-HALF, -HALF); g.drawImage(this.withZones, ox, oz, L.WORLD * k, L.WORLD * k);
    if (d.course?.length) { g.lineJoin = 'round'; for (const [c, q] of [['#16224f', 5], ['#fff', 2.5]] as const) { g.strokeStyle = c; g.lineWidth = q; g.beginPath(); for (const p of d.course) g.lineTo(...P(p.x, p.z)); if (d.loop) g.closePath(); g.stroke(); } }
    if (d.area) { const [x, y] = P(d.area.x, d.area.z); g.beginPath(); g.arc(x, y, d.area.r * k, 0, 7); g.fillStyle = 'rgba(255,201,40,.22)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#ffc928'; g.stroke(); }
    g.fillStyle = '#3b3f8f'; for (const p of d.people) if (!p.crowd) { const [x, y] = P(p.x, p.z); g.fillRect(x - 1, y - 1, 2, 2); }
    for (const p of d.planes ?? []) { const [x, y] = P(p.x, p.z), s = p.kind === 'light' ? 6 : 9; if (p.y > 900 || x < -12 || y < -12 || x > w + 12 || y > H + 12) continue; g.save(); g.translate(x, y); g.rotate(p.heading); g.beginPath(); for (const [a, b] of PLANE) g.lineTo(a * s, b * s); g.closePath(); g.lineWidth = 2.5; g.strokeStyle = '#16224f'; g.stroke(); g.fillStyle = '#fff'; g.fill(); g.restore(); }
    for (const o of d.others ?? []) { const [x, y] = P(o.x, o.z); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = `#${o.color.toString(16).padStart(6, '0')}`; g.fill(); g.lineWidth = 2; g.strokeStyle = '#16224f'; g.stroke(); }
    const [hx, hy] = P(d.home.x, d.home.z), round = !d.big, edge = (x: number, y: number): [number, number] => { if (!round) return [Math.max(9, Math.min(w - 9, x)), Math.max(9, Math.min(H - 9, y))]; const a = x - w / 2, b = y - H / 2, m = Math.min(1, (w / 2 - 11) / (Math.hypot(a, b) || 1)); return [w / 2 + a * m, H / 2 + b * m]; }, [hX, hY] = edge(hx, hy);
    if (d.next) { const [x, y] = edge(...P(d.next.x, d.next.z)); g.strokeStyle = '#16224f'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); g.strokeStyle = '#ffc928'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
    const [px, py] = edge(...P(L.PILOT.x, L.PILOT.z + 9)); g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 5.5, 0, 7); g.fill(); g.fillStyle = '#2747c7'; g.beginPath(); g.arc(px, py, 4, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(hX, hY, 8, 0, 7); g.fill(); g.fillStyle = '#16224f'; g.beginPath(); g.arc(hX, hY, 6.8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 9px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', hX, hY + 0.5);
    g.translate(w / 2, H / 2); g.rotate(d.yaw);
    const q = g.createLinearGradient(0, 0, 0, -40); q.addColorStop(0, 'rgba(255,201,40,.75)'); q.addColorStop(1, 'rgba(255,201,40,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.lineTo(-22, -40); g.lineTo(22, -40); g.fill();
    g.fillStyle = '#ffc928'; g.strokeStyle = '#16224f'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -10); g.lineTo(7.5, 8); g.lineTo(0, 4); g.lineTo(-7.5, 8); g.closePath(); g.fill(); g.stroke();
  }
  attitude(cv: HTMLCanvasElement, d: { pitch: number; roll: number; yaw: number; x: number; z: number; home: { x: number; z: number } }) {
    const s = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio); if (!s) return;
    if (cv.width !== Math.round(s * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(s * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!, R = Math.min(s, H) / 2, tilt = Math.hypot(d.pitch, d.roll) * 57.3, c = tilt < 16 ? '120,170,235' : tilt < 28 ? '255,201,40' : '207,27,87';
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, s, H); g.translate(s / 2, H / 2);
    g.fillStyle = '#16224f'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.save(); g.clip(); g.rotate(-d.roll); g.fillStyle = `rgba(${c},.6)`; g.fillRect(-R * 2, -d.pitch * R * 1.3, R * 4, R * 4); g.restore();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    g.font = '10px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; ['N', 'E', 'S', 'W'].forEach((t, i) => { const a = (i * Math.PI) / 2 - d.yaw; g.fillStyle = i ? '#cfd6da' : '#ffc928'; g.fillText(t, Math.sin(a) * (R - 9), -Math.cos(a) * (R - 9)); });
    const dx = d.home.x - d.x, dz = d.home.z - d.z, l = Math.hypot(dx, dz), a = Math.atan2(dx, -dz) - d.yaw, r = Math.min(R - 20, l * 0.4);
    g.fillStyle = '#16224f'; g.beginPath(); g.arc(Math.sin(a) * r, -Math.cos(a) * r, 6, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 8px Archivo, sans-serif'; g.fillText('H', Math.sin(a) * r, -Math.cos(a) * r + 0.5);
    g.strokeStyle = '#fff'; g.fillStyle = '#ffc928'; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
  }
}
