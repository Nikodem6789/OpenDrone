// What FPV pilots see in their goggles: flight data written into the video in blocky letters, the way a flight controller does it.
import type { Game } from '../game';
import { dist, distUnit, settings } from '../store';
import { h } from './dom';
import { plan } from '../plan';

/** Lines in the picture of an analog camera, more or less. The browser draws it large and leaves the pixels visible. */
const LINES = 300, FONT = '"SF Mono", Menlo, Consolas, "DejaVu Sans Mono", ui-monospace, monospace';
const two = (n: number) => String(Math.floor(n)).padStart(2, '0');

export class Osd {
  readonly el = h<'canvas'>('canvas.osd', { 'aria-hidden': 'true' });
  private wait = 0; private blink = 0;

  /** low: the corners at the bottom are taken by the touch sticks. note: a line in the middle, such as a warning. */
  draw(g: Game, dt: number, low: boolean, note: string) {
    this.blink += dt; if ((this.wait -= dt) > 0) return; this.wait = 1 / 20; const e = this.el, cw = e.clientWidth, ch = e.clientHeight; if (!cw || !ch) return;
    const tall = cw < ch, H = tall ? Math.round((LINES * 0.8 * ch) / cw) : LINES, W = Math.round((H * cw) / ch), reach = Math.min(104, W / 2 - 60); if (e.width !== W || e.height !== H) { e.width = W; e.height = H; } const x = e.getContext('2d')!; x.clearRect(0, 0, W, H); x.lineJoin = 'round'; x.textBaseline = 'middle';
    const put = (t: string, px: number, py: number, align: CanvasTextAlign = 'left', size = 13) => { x.font = `700 ${size}px ${FONT}`; x.textAlign = align; x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.92)'; x.strokeText(t, Math.round(px), Math.round(py)); x.fillStyle = '#fff'; x.fillText(t, Math.round(px), Math.round(py)); };
    const bar = (x0: number, y0: number, x1: number, y1: number, w = 2) => { for (const [c, k] of [['rgba(0,0,0,.92)', w + 2], ['#fff', w]] as const) { x.strokeStyle = c; x.lineWidth = k; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); } };
    const f = g.fpv, cx = W / 2, cy = H / 2, v = g.vel, t = g.flightTime, cell = f.cell, on = Math.floor(this.blink * 2.4) % 2 === 0, link = g.senses.real ? Math.round(Math.min(1, g.senses.signal * 1.15) * 99) : 99;

    // Artificial horizon: it leans and moves with the real one, seen through a camera that points up.
    const a = g.attitude, pitch = a.pitch * 57.3 + g.tilt, roll = -a.roll, lift = (Math.max(-34, Math.min(34, pitch)) / 34) * H * 0.33;
    if (!g.fallen) { x.save(); x.translate(cx, cy); x.rotate(roll); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) bar(s * (26 + i * 15), lift, s * (35 + i * 15), lift, 2); x.restore(); for (const s of [-1, 1]) bar(cx + s * (reach - 20), cy, cx + s * (reach - 14), cy, 2); }
    bar(cx - 9, cy, cx - 4, cy); bar(cx + 4, cy, cx + 9, cy); bar(cx, cy - 1, cx, cy + 1);

    const pace = settings.imperial ? `${Math.round(v.length() * 2.237)} MPH` : `${Math.round(v.length() * 3.6)} KMH`, high = `${dist(Math.max(0, g.agl), g.agl < 10 ? 1 : 0)} ${distUnit().toUpperCase()}`;
    put(pace, cx - reach, cy, 'right'); put(high, cx + reach, cy);
    const volts = `${cell.toFixed(2)}V`, all = `${f.volts.toFixed(1)}V`, clock = `${two(t / 60)}:${two(t % 60)}`, used = `${f.used}MAH`, gas = `THR ${Math.round(f.gas * 100)}`, mode = g.fallen ? 'TURTLE' : plan.acro ? 'ACRO' : 'ANGL', weak = cell < 3.45 && !(cell < 3.3 && !on);
    const battery = (px: number, py: number) => { x.strokeStyle = 'rgba(0,0,0,.92)'; x.lineWidth = 4; x.strokeRect(px, py - 5, 17, 10); x.strokeStyle = '#fff'; x.lineWidth = 1.6; x.strokeRect(px, py - 5, 17, 10); x.fillStyle = '#fff'; x.fillRect(px + 18, py - 2, 2, 4); x.fillRect(px + 2, py - 3, 13 * Math.max(0, Math.min(1, g.battery / 100)), 6); };
    if (low || tall) { const y = H - (tall ? ((low ? 215 : 84) * H) / ch : 24); battery(cx - 76, y - 17); put(volts, cx - 52, y - 17); put(gas, cx + 40, y - 17, 'center'); put(clock, cx - 76, y); put(used, cx + 40, y, 'center'); const t = tall ? y - 34 : H * 0.13; put(mode, tall ? cx + 40 : cx, t, 'center'); if (tall || !(g.mission || g.run)) put(`LQ ${link}`, tall ? cx - 76 : cx - 96, t, tall ? 'left' : 'center'); }
    else { const m = 16, y = H - 17; battery(m, y - 17); if (!weak || on) put(volts, m + 24, y - 17); put(all, m, y); if (f.craft.cells > 1) put(`${f.craft.cells}S`, m + 52, y); put(gas, cx, y, 'center'); put(mode, cx, y - 17, 'center'); put(clock, W - m, y - 17, 'right'); put(used, W - m, y, 'right'); put(`LQ ${link}`, W * (g.mission ? 0.5 : 0.2), 17, 'center'); if (!g.mission) put(g.craft.name.toUpperCase().replace('"', ''), W * 0.74, 17, 'center'); }
    const warn = g.fallen?.state === 'rest' ? 'CRASH FLIP' : link < 25 ? 'LINK LOW' : g.battery < 8 ? 'LAND NOW' : cell < 3.35 ? 'LOW BATTERY' : note; if (warn && (on || warn === note)) put(warn.toUpperCase(), cx, H * 0.7, 'center', 15);
  }
  clear() { this.wait = 0; const e = this.el; if (e.width) e.getContext('2d')!.clearRect(0, 0, e.width, e.height); }
}
