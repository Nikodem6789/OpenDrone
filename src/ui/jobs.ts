// Jobs in the career: the list, and the page before one.
import { bestIn, flown, starsOf, starsTotal } from '../career';
import { plan } from '../plan';
import { craftOf } from '../sim/craft';
import { JOBS, type JobEvent } from '../sim/events';
import type { JobSpec } from '../sim/jobs';
import { mapDef } from '../sim/maps';
import { clock } from '../sim/mission';
import { saveSettings, settings } from '../store';
import { careerPanel, starRow } from './career';
import { controls } from './controls';
import { h, icon, icons, row, segmented } from './dom';
import { closePanel, panel, type Nav } from './screens';

const drone = (x: number, y: number, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-30 -8H-12M12 -8H30M-21 -8V0L-9 4M21 -8V0L9 4"/><path class="f" d="M-11 -3H11V9H-11Z"/></g>`;
const PICTURE: Record<string, string> = {
  balloons: '<path class="a" d="M92 30c-15 0-23 11-23 24s12 27 23 27 23-14 23-27-8-24-23-24zM92 81v34"/><path d="M134 22c-15 0-23 11-23 24 0 6 3 13 7 18M134 22c15 0 23 11 23 24s-12 27-23 27c-6 0-11-4-15-8M134 73v42M168 48c-6 0-10 2-13 5M168 48c12 0 19 9 19 20s-10 23-19 23c-7 0-14-6-17-14M168 91v24"/>',
  parcel: `${drone(120, 26, 1.1)}<path d="M120 37V66"/><path class="a" d="M98 66H142V104H98ZM98 80H142M120 66V80"/><path d="M70 116H170"/>`,
  car: '<path d="M52 92H46V74L74 68L92 46H142L162 68L190 74V92H184M80 92H156M106 46V68M74 68H162"/><circle class="a" cx="66" cy="94" r="13"/><circle class="a" cx="170" cy="94" r="13"/><path d="M28 60H12M30 76H18"/>',
  boat: '<path d="M52 70H188L170 98H78ZM104 70V52H136L146 70"/><path class="a" d="M36 112q12 -10 24 0t24 0t24 0t24 0t24 0t24 0t24 0"/><path d="M46 60H28M42 76H20"/>',
  skier: '<circle class="a" cx="140" cy="36" r="9"/><path d="M132 48L108 66L128 82L114 104M130 52L150 68L170 62M108 66L92 58M78 88L150 116M96 82L168 110"/>',
  search: '<circle class="a" cx="120" cy="50" r="11"/><path class="a" d="M120 61V88M120 70L98 54M120 70L142 54M120 88L108 110M120 88L132 110"/><path d="M84 42a44 44 0 0 0 0 44M156 42a44 44 0 0 1 0 44M68 32a66 66 0 0 0 0 64M172 32a66 66 0 0 1 0 64"/>',
  inspect: '<path d="M112 120L116 56M120 120L124 56"/><path d="M120 50L120 12M120 50L87 69M120 50L153 69"/><path class="a" d="M94 38V26H106M134 26H146V38M146 62V74H134M106 74H94V62"/>',
  catch: `${drone(120, 66, 1.25)}<circle class="a" cx="120" cy="66" r="50" stroke-dasharray="220 95"/><path d="M120 4V22M120 110V128M58 66H76M164 66H182"/>`,
  fire: '<path class="a" d="M112 116c-26 0-36-18-30-38 4-14 16-20 18-40 16 8 20 20 20 30 6-4 8-10 8-16 14 14 20 28 16 42-4 14-14 22-32 22z"/><path d="M172 26c10 14 14 21 14 28a14 14 0 0 1-28 0c0-7 4-14 14-28z"/>',
};
export const jobPicture = (s: JobSpec) => `<svg viewBox="0 0 240 132" aria-hidden="true">${PICTURE[s.type === 'chase' ? s.subject : s.type]}</svg>`;
/** How a result is written on the card. */
const best = (e: JobEvent) => { const v = bestIn(e.id)!; return e.spec.type === 'chase' ? `Best ${Math.round(v)}%` : e.spec.type === 'balloons' ? `Best ${v} points` : `Best ${clock(v)}`; };
const goal = (s: JobSpec, i: number) => (s.type === 'chase' ? `${s.goals[i]}% good film` : s.type === 'balloons' ? `${s.goals[i]} points` : clock(s.goals[i], 0));

export function jobLane(nav: Nav): Node[] {
  const have = starsTotal(); return [h('section.cup', null, h('div.cuph', null, h('div', null, h('h3', null, 'Work for a drone'), h('p', null, 'Each job is different, and every one needs careful flying')), h('b.sum', null, h('i', { html: icons.star }), `${starsTotal(JOBS)}/${JOBS.length * 3}`)),
    h('div.tracks', null, JOBS.map((e) => { const open = have >= e.need; return h('button.track.job' + (open ? '' : '.shut1'), { disabled: !open, onclick: () => jobPage(nav, e) }, h('div.shape.pic', { html: jobPicture(e.spec) }), h('span', null, h('b', null, e.name), starRow(starsOf(e.id))), h('small', null, !open ? `Opens with ${e.need - have} more star${e.need - have === 1 ? '' : 's'}` : flown(e.id) ? best(e) : e.text)); })))];
}
export const nextJob = (after?: string): JobEvent | null => { const open = JOBS.filter((e) => starsTotal() >= e.need), i = open.findIndex((e) => e.id === after) + 1, l = [...open.slice(i), ...open.slice(0, i)].filter((e) => e.id !== after); return l.find((e) => !flown(e.id)) ?? l.find((e) => starsOf(e.id) < 3) ?? null; };

const HOW: Record<JobSpec['type'], string> = {
  chase: 'Stay 5 to 20 m behind and keep the frame green. If you fall back, the driver waits for you a little.', catch: 'Get closer than 15 m, keep the drone in the middle, and hold it there until the ring is full.',
  parcel: 'A hook hangs 3 m below the drone. Touch a parcel with it, and it holds on. Everything on the rope swings, so brake early and set it down slower than walking.', search: 'Switch the thermal camera on. People glow, and so do animals: look at the shape before you report somebody.',
  inspect: 'Fly to each mark, stop, get it into the middle, and take the photo. It has to be the right side.', fire: 'Fly lower than 5 m over the lake to fill the tank. It holds three loads. Drop them from right above, or a little before.', balloons: 'Just fly into them. Gold ones count three times.',
};
export function jobPage(nav: Nav, e: JobEvent) {
  const c = craftOf(e.craft), fpv = c.kind === 'fpv', s = e.spec, again = () => jobPage(nav, e);
  panel('large.brief', e.name, [h('div.cols', null,
    h('div', null, h('div.shape.wide1.pic', { html: jobPicture(s) }), h('p.facts1', null, [c.name, mapDef(e.map).name, (e.wind ?? 2) >= 5 ? 'Strong wind' : ''].filter(Boolean).map((f) => h('span', null, f))), h('p', null, `${e.text}.`)),
    h('div', null, h('h3', null, 'How it works'), h('p', null, HOW[s.type]), h('ul.goals1', null, [0, 1, 2].map((i) => h('li', null, starRow(3 - i), h('span', null, `${s.type === 'chase' || s.type === 'balloons' ? '' : 'Within '}${goal(s, i)}`)))),
      fpv && row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); again(); }), settings.acro ? 'Full manual, like a real FPV drone' : 'Levels itself and holds its height'),
      h('details', null, h('summary', null, 'Controls'), controls(nav.input, fpv))))], () => careerPanel(nav, 'jobs'),
    h('div.foot2', null, h('span', null, starRow(starsOf(e.id)), flown(e.id) && best(e)), h('button.primary', { onclick: () => { closePanel(true); plan.event = e; nav.fly(); } }, 'Take the job', icon('flag'))));
}
