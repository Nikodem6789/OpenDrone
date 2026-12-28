// Two sticks drawn small: what the teacher does, what you do, and the way a trick goes.
import type { Sticks } from '../sim/atom';
import { demo, type LessonSpec, type TrickSpec } from '../sim/school';
import { settings } from '../store';
import { h } from './dom';

/** Which stick does what depends on Mode 1 or Mode 2. */
export const pair = (s: Sticks): [number, number, number, number] => (settings.stickMode === 2 ? [s.yaw, s.throttle, s.roll, s.pitch] : [s.yaw, s.pitch, s.roll, s.throttle]);
const at = (x: number, y: number) => `${(50 + x * 40).toFixed(1)} ${(50 - y * 40).toFixed(1)}`;
const board = (path: string, x: number) => `<g transform="translate(${x} 0)"><rect x="2" y="2" width="96" height="96" rx="26" class="b"/><path d="M50 12V88M12 50H88" class="x"/><path d="${path}" class="w"/><circle r="9" cx="50" cy="50" class="d"/></g>`;
/** Both sticks with the way they go during a trick. */
export function ways(spec: TrickSpec) { const d = demo(spec), l: string[] = [], r: string[] = []; d.hands.forEach((q, i) => { if (i % 3) return; const p = pair(q.sticks); l.push(at(p[0], p[1])); r.push(at(p[2], p[3])); }); return { d, l: `M${l.join('L')}`, r: `M${r.join('L')}` }; }
export const still = (spec: LessonSpec) => { const w = spec.type === 'trick' ? ways(spec) : null, more = { steps: ['M50 50V14M50 50H86', 'M50 50V14M50 50H14'], orbit: ['M50 50H18', 'M50 50H78'], hold: ['M50 56V44', 'M44 50H56M50 44V56'], trick: ['', ''] }[spec.type]; return `<svg viewBox="-10 -12 230 124" aria-hidden="true">${board(w?.l ?? more[0], 0)}${board(w?.r ?? more[1], 110)}</svg>`; };
/** The sticks moving through a trick again and again, for the page of a lesson. */
export function moving(spec: TrickSpec): HTMLElement {
  const w = ways(spec), e = h('div.shape.wide1.pic.hands1', { html: `<svg viewBox="-10 -12 230 132" role="img" aria-label="How the sticks move">${board(w.l, 0)}${board(w.r, 110)}</svg>` }, h('p')), dots = e.querySelectorAll('.d'), say = e.querySelector('p')!, t0 = performance.now();
  const go = () => { if (!e.isConnected && performance.now() - t0 > 400) return; const i = Math.min(w.d.n - 1, Math.floor(((performance.now() - t0) / 1000 / (w.d.n / 60 + 0.7) % 1) * (w.d.n + 42))), q = w.d.hands[Math.max(0, i)], p = pair(q.sticks); dots.forEach((c, k) => { c.setAttribute('cx', String(50 + p[k * 2] * 40)); c.setAttribute('cy', String(50 - p[k * 2 + 1] * 40)); }); if (say.textContent !== q.say) say.textContent = q.say; requestAnimationFrame(go); }; requestAnimationFrame(go); return e;
}
