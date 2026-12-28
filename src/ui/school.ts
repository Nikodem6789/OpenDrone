// The flying school in the career: all lessons, and the page before one.
import { flown, starsOf, starsTotal } from '../career';
import { plan } from '../plan';
import { LESSONS, type LessonEvent } from '../sim/events';
import { craftOf } from '../sim/craft';
import { careerPanel, starRow } from './career';
import { controls } from './controls';
import { h, icon, icons } from './dom';
import { moving, still } from './hands';
import { closePanel, panel, type Nav } from './screens';

export function schoolLane(nav: Nav): Node[] {
  return [h('section.cup', null, h('div.cuph', null, h('div', null, h('h3', null, 'Flying school'), h('p', null, 'A teacher shows you every trick with real sticks. Then it is your turn')), h('b.sum', null, h('i', { html: icons.star }), `${starsTotal(LESSONS)}/${LESSONS.length * 3}`)),
    h('div.tracks', null, LESSONS.map((e) => h('button.track.job', { onclick: () => lessonPage(nav, e) }, h('div.shape.pic', { html: still(e.spec) }), h('span', null, h('b', null, e.name), starRow(starsOf(e.id))), h('small', null, e.text)))))];
}
export const nextLesson = (after?: string): LessonEvent | null => { const i = LESSONS.findIndex((e) => e.id === after) + 1, l = [...LESSONS.slice(i), ...LESSONS.slice(0, i)].filter((e) => e.id !== after); return l.find((e) => !flown(e.id)) ?? l.find((e) => starsOf(e.id) < 3) ?? null; };

export function lessonPage(nav: Nav, e: LessonEvent) {
  const s = e.spec;
  panel('large.brief', e.name, [h('div.cols', null,
    h('div', null, s.type === 'trick' ? moving(s) : h('div.shape.wide1.pic.hands1', { html: still(s) }), h('p', null, `${e.text}.`)),
    h('div', null, h('h3', null, 'How it goes'), h('ol.steps1', null, e.how.map((t) => h('li', null, t))), h('p.fine0', null, e.acro ? 'Flown in Acro, whatever you use otherwise.' : 'The drone levels itself in this lesson.'), s.type === 'trick' && h('p.fine0', null, 'Each clean one gives a star. Clean means that you are level again right after it.'), h('details', null, h('summary', null, 'Controls'), controls(nav.input, craftOf(e.craft).kind === 'fpv'))))], () => careerPanel(nav, 'school'),
    h('div.foot2', null, h('span', null, starRow(starsOf(e.id))), h('button.primary', { onclick: () => { closePanel(true); plan.event = e; nav.fly(); } }, 'Start the lesson', icon('cap'))));
}
