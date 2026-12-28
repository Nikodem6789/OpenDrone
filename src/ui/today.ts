// The page of the day: today's track, a calendar with all the others, and how many days in a row you flew.
import { startAudio } from '../audio';
import { plan } from '../plan';
import { craftOf } from '../sim/craft';
import { monthName } from '../sim/days';
import { mapDef } from '../sim/maps';
import { clock } from '../sim/mission';
import { ORDER, PILOTS } from '../sim/race';
import { middle, through, type Track } from '../sim/track';
import { dist, distUnit, saveSettings, settings } from '../store';
import { dayEvent, dayOn, daysFlown, flewOn, partsOf, streak, today } from '../today';
import { careerPanel, outline } from './career';
import { controls } from './controls';
import { h, icon, icons, row, segmented } from './dom';
import { trial } from './mytracks';
import { closePanel, panel, type Nav } from './screens';

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`, drawn = new Map<string, string>();
/** A small drawing of a track. It takes the bends from the gates alone, so that a whole month is quick to draw. */
export function sketch(t: Track): string {
  let s = drawn.get(t.id); if (s) return s; const l = [...t.gates.map((g, i) => ({ p: middle(g), f: through(g), at: i })), ...t.via.map((v) => ({ p: v, f: { x: 0, y: 0, z: 0 }, at: v.before - 0.5 }))].sort((a, b) => a.at - b.at), xs = l.map((q) => q.p.x), zs = l.map((q) => q.p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0, turn = d > w * 1.25, W = turn ? d : w, H = turn ? w : d, k = Math.min(100 / W, 58 / H), at = (x: number, z: number) => { const u = turn ? d - (z - z0) : x - x0, v = turn ? x - x0 : z - z0; return `${((u - W / 2) * k + 60).toFixed(1)} ${((v - H / 2) * k + 37).toFixed(1)}`; };
  s = `M${at(l[0].p.x, l[0].p.z)}`; for (let i = 1; i < l.length + (t.loop ? 1 : 0); i++) { const a = l[i - 1], b = l[i % l.length], n = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) / 3; s += `C${at(a.p.x + a.f.x * n, a.p.z + a.f.z * n)} ${at(b.p.x - b.f.x * n, b.p.z - b.f.z * n)} ${at(b.p.x, b.p.z)}`; } s = `<svg viewBox="0 0 120 74" aria-hidden="true"><path d="${s}"/></svg>`; drawn.set(t.id, s); return s;
}
export const inRow = (n: number) => (n === 1 ? '1 day so far' : `${n} days in a row`), sunday = /-(US|CA|MX|BR|JP|IL|IN|ZA|AU)$/i.test(navigator.language);
/** A month with a drawing for every day that has begun. */
function calendar(show: string, pick: (day: string) => void, turn: (day: string) => void) {
  const { y, m } = partsOf(show), now = today(), at = partsOf(now), days = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + (sunday ? 0 : 6)) % 7, day = (d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, last = y === at.y && m === at.m, names = sunday ? 'SMTWTFS' : 'MTWTFSS';
  return h('div.cal', null, h('div.calh', null, h('button', { 'aria-label': 'Month before', disabled: at.y * 12 + at.m - y * 12 - m >= 11, onclick: () => turn(dayOn(day(1), -1)) }, icon('back')), h('b', null, `${monthName(m)} ${y}`), h('button.next', { 'aria-label': 'Month after', disabled: last, onclick: () => { const n = dayOn(day(days), 1); turn(n.slice(0, 7) === now.slice(0, 7) ? now : n); } }, icon('back'))),
    h('div.calg', null, [...names].map((c) => h('i', { 'aria-hidden': 'true' }, c)), Array.from({ length: lead }, () => h('span')), Array.from({ length: days }, (_, i) => {
      const q = day(i + 1), won = flewOn(q); if (q > now) return h('span.later', null, String(i + 1)); const e = dayEvent(q);
      return h('button' + (q === now ? '.now' : '') + (won ? `.p${Math.min(4, won.place)}` : ''), { 'aria-pressed': String(q === show), 'aria-label': `${e.name}, ${mapDef(e.map).name}${won ? `, ${ORDER[won.place] ?? 'finished'}, ${clock(won.time)}` : ''}`, onclick: () => pick(q) }, h('small', null, String(i + 1)), h('span', { html: sketch(e.track) }), won && h('em', { html: won.place > 3 ? icons.check : '' }, won.place > 3 ? null : String(won.place)));
    })));
}
const go = (nav: Nav, e: NonNullable<typeof plan.event>) => () => { closePanel(true); plan.event = e; nav.fly(); };
/** One day, which is today unless you pick another one. */
export function dayPage(nav: Nav, day = today(), back: (() => void) | null = null) {
  startAudio(); const e = dayEvent(day), t = e.track, o = outline(t, true), won = flewOn(day), n = streak(), again = (d: string) => dayPage(nav, d, back), now = day === today(), facts = [mapDef(e.map).name, craftOf(e.craft).name, t.loop && `${t.laps} laps`, `${t.gates.length} gates`, `${dist(Math.round(o.metres / 10) * 10)} ${distUnit()}`].filter(Boolean) as string[];
  panel('large.brief.dayp', now ? 'Track of the day' : `Track of ${e.name}`, [h('div.cols', null,
    h('div', null, h('div.shape.wide1', { html: o.svg }), h('p.facts1', null, facts.map((f) => h('span', null, f))), h('p', null, `${e.text}.`),
      h('p.foes', null, 'Against', e.rivals.map((i) => h('span', null, h('i', { style: `background:${css(PILOTS[i].color)}` }), PILOTS[i].name))),
      row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); again(day); }), settings.acro ? 'Full manual, like a real FPV drone' : 'Levels itself and holds its height'),
      h('details', null, h('summary', null, 'Controls'), controls(nav.input, true))),
    h('div', null, h('p.row1', null, h('span.flame' + (n ? '.on' : ''), null, icon('fire')), h('span', null, h('b', null, n ? inRow(n) : 'A new track every day'), h('small', null, n ? (flewOn(today())?.fresh ? 'See you tomorrow' : 'Fly today to keep it going') : 'The same one for everyone in the world'))),
      calendar(day, again, again), h('p.fine0', null, daysFlown() ? `${daysFlown()} flown so far. The number is the place you came in.` : 'The days before today can still be flown, but only today counts for days in a row.')))], () => (back ? back() : nav.closed()),
    h('div.foot2', null, h('span', null, won && `Best ${clock(won.time)}`), h('div.bar.end1', null, won && h('button.wide', { title: 'Alone, against your best flight', onclick: go(nav, trial(t, e.craft)) }, 'Time trial'), h('button.primary', { onclick: go(nav, e) }, won ? 'Race again' : 'Start the race', icon('flag')))));
}
/** The way in from the races of the career. */
export function dayBox(nav: Nav) {
  const e = dayEvent(today()), won = flewOn(today()), n = streak(); return h('button.dayb', { onclick: () => dayPage(nav, today(), () => careerPanel(nav, 'races')) }, h('span.shape', { html: sketch(e.track) }), h('span', null, h('small', null, 'Track of the day'), h('b', null, `${e.name}, ${mapDef(e.map).name}`), h('small', null, won ? `You came ${ORDER[won.place] ?? 'in'}, ${clock(won.time)}` : `With the ${craftOf(e.craft).name}${n ? `. Fly it for ${n + 1} days in a row` : ''}`)), h('i', { html: icons.back }));
}
