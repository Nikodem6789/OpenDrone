// How the sticks turn an FPV drone in Acro. The same numbers as "Actual" rates in Betaflight, with the curve drawn while you change them.
import { RATES, actual, type Rates, type RateSet } from '../sim/fpv';
import { settings } from '../store';
import { h, row, segmented, slider } from './dom';

const set = (r: Rates, y: Rates): RateSet => ({ roll: { ...r }, pitch: { ...r }, yaw: { ...y } });
/** Starting points. The names say who they suit. */
const KITS: [string, RateSet][] = [
  ['Gentle', set({ center: 90, max: 380, expo: 0.5 }, { center: 70, max: 260, expo: 0.4 })], ['Freestyle', RATES],
  ['Race', set({ center: 210, max: 540, expo: 0 }, { center: 180, max: 430, expo: 0 })], ['Betaflight', set({ center: 70, max: 670, expo: 0 }, { center: 70, max: 670, expo: 0 })],
];
const same = (a: RateSet, b: RateSet) => (['roll', 'pitch', 'yaw'] as const).every((k) => a[k].center === b[k].center && a[k].max === b[k].max && a[k].expo === b[k].expo);

export function ratesPage(save: (f: () => void) => void): Node[] {
  let yaw = false; const box = h('div.rates');
  const draw = () => {
    const r = settings.rates, now = yaw ? r.yaw : r.roll, put = (k: keyof Rates, v: number) => save(() => { const n: RateSet = { roll: { ...r.roll }, pitch: { ...r.pitch }, yaw: { ...r.yaw } }; if (yaw) n.yaw[k] = v; else n.roll[k] = n.pitch[k] = v; settings.rates = n; });
    const plot = h('div.curve', { role: 'img' }), paint = () => {
      const q = yaw ? settings.rates.yaw : settings.rates.roll, W = 300, H = 150, top = Math.max(300, Math.ceil(q.max / 100) * 100), at = (s: number) => `${(8 + s * (W - 16)).toFixed(1)} ${(H - 8 - (Math.min(top, actual(s, q)) / top) * (H - 20)).toFixed(1)}`; plot.setAttribute('aria-label', `At half stick ${Math.round(actual(0.5, q))} degrees per second, at full stick ${Math.round(actual(1, q))}`);
      plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><path d="M8 ${H - 8}H${W - 8}M8 ${H - 8}V8" stroke="var(--line)" stroke-width="2" fill="none"/><path d="M${W / 2} ${H - 8}V12" stroke="var(--line)" stroke-dasharray="3 4"/><path d="M${Array.from({ length: 41 }, (_, i) => at(i / 40)).join('L')}" fill="none" stroke="var(--text)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${at(0.5).split(' ')[0]}" cy="${at(0.5).split(' ')[1]}" r="6" fill="#ffc928" stroke="var(--text)" stroke-width="2.5"/></svg><p><b>${Math.round(actual(0.5, q))}°/s</b> at half stick, <b>${Math.round(actual(1, q))}°/s</b> at full stick</p>`;
    }; paint();
    const s = (label: string, k: keyof Rates, a: number, b: number, st: number, show: (v: number) => string, note: string) => row(label, slider(label, a, b, st, () => (k === 'expo' ? Math.round(now[k] * 100) : now[k]), (v) => { put(k, k === 'expo' ? v / 100 : v); paint(); }, show), note), deg = (v: number) => `${v}°/s`;
    box.replaceChildren(
      row('Start from', segmented(KITS.map(([n], i) => [i, n] as [number, string]), () => KITS.findIndex(([, k]) => same(k, settings.rates)), (i) => { save(() => (settings.rates = set(KITS[i][1].roll, KITS[i][1].yaw))); draw(); })),
      row('Axis', segmented([[false, 'Roll and pitch'], [true, 'Yaw']], () => yaw, (v) => { yaw = v; draw(); })), plot,
      s('Center', 'center', 30, 400, 10, deg, 'How lively it is around the middle'), s('Max rate', 'max', 200, 1200, 10, deg, 'How fast it turns at full stick'), s('Expo', 'expo', 0, 100, 5, (v) => `${v}%`, 'Keeps the middle gentle and saves the speed for the end'));
  };
  draw(); return [h('h4', null, 'Acro rates'), h('p.fine0', null, 'If you fly for real, copy your "Actual" rates from Betaflight. Then the simulator turns like your own drone.'), box];
}
