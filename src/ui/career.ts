// The career screens: what there is to win, the page before a race, and how it went.
import { plan } from '../plan';
import { bestIn, cupOpen, flown, starsOf, starsTotal } from '../career';
import { CUPS, JOBS, type Cup, type Event, type JobEvent, type LessonEvent, type RaceEvent, type TrialEvent } from '../sim/events';
import { craftOf, type Quad } from '../sim/craft';
import { mapDef } from '../sim/maps';
import { clock } from '../sim/mission';
import { PILOTS, handOf } from '../sim/race';
import { Line, middle, type Track } from '../sim/track';
import { trackOf } from '../sim/tracks';
import { isMine, runOf } from '../tracks';
import { dist, distUnit, saveSettings, settings } from '../store';
import { startAudio } from '../audio';
import type { End } from '../game';
import { controls } from './controls';
import { h, icon, icons, row, segmented } from './dom';
import { closePanel, panel, xpBar, type Nav } from './screens';
import { myLane, share, trackPage, trial } from './mytracks';
import { jobLane, jobPage, nextJob } from './jobs';
import { lessonPage, nextLesson, schoolLane } from './school';
import { landed, partyLane } from './party';
import { dayBox, dayPage, inRow } from './today';

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
export const starRow = (n: number, cls = '') => h('span.stars' + cls, { role: 'img', 'aria-label': `${n} of 3 stars` }, [1, 2, 3].map((i) => h('i' + (i <= n ? '.on' : ''), { html: icons.star })));

const drawn = new Map<string, { svg: string; metres: number }>();
/** The shape of a track seen from above, drawn along the fast line. */
export function outline(t: Track, marks = false) {
  const key = `${t.id}.${marks}.${t.gates.length}.${t.laps}.${t.gates.reduce((s, g) => s + g.x * 3 + g.z * 7 + g.y, 0).toFixed(1)}`, old = drawn.get(key); if (old) return old; const l = new Line({ ...t, laps: 1 }, handOf(craftOf('fpv') as unknown as Quad)), end = l.time, P = [...l.points()].filter((p) => p.t <= end), xs = P.map((p) => p.x), zs = P.map((p) => p.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), W = marks ? 460 : 240, H = marks ? 300 : 132, pad = marks ? 30 : 18;
  // A track that is taller than wide is turned on its side, so that it fills the picture.
  const turn = (z1 - z0) / (x1 - x0) > 1.25, w = turn ? z1 - z0 : x1 - x0, d = turn ? x1 - x0 : z1 - z0, k = Math.min((W - pad * 2) / w, (H - pad * 2) / d), at = (p: { x: number; z: number }): [number, number] => { const a = turn ? z1 - p.z : p.x - x0, b = turn ? p.x - x0 : p.z - z0; return [W / 2 + (a - w / 2) * k, H / 2 + (b - d / 2) * k]; };
  let far = 0; P.forEach((p, i) => { if (i) far += Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y, p.z - P[i - 1].z); }); const first = t.loop ? P.findIndex((p) => p.t >= l.gates[0]) : 0, line = P.slice(first).map((p) => at(p).map((v) => v.toFixed(1)).join(' ')).join('L'), [sx, sy] = at(t.loop ? middle(t.gates[t.gates.length - 1]) : t.start);
  const dots = marks ? t.gates.map((g, i) => { const [x, y] = at(middle(g)); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8.500" class="g"/><text x="${x.toFixed(1)}" y="${(y + 3.7).toFixed(1)}">${i + 1}</text>`; }).join('') : '';
  const out = { svg: `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="M${line}${t.loop ? 'Z' : ''}"/>${dots}${marks ? '' : `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6" class="s"/>`}</svg>`, metres: far * t.laps }; drawn.set(key, out); return out;
}

/** Titles you earn with stars. */
const RANKS: [number, string][] = [[0, 'Rookie'], [8, 'Club pilot'], [22, 'Racer'], [42, 'Pro'], [68, 'Expert'], [98, 'Ace'], [130, 'Legend']];
const rank = (n: number) => { const i = RANKS.filter(([k]) => n >= k).length - 1; return { name: RANKS[i][1], from: RANKS[i][0], next: RANKS[i + 1] ?? null }; };
const need = (n: number) => `${n} star${n === 1 ? '' : 's'}`;

function cupBox(nav: Nav, c: Cup, i: number) {
  const open = cupOpen(i), left = c.need - starsTotal();
  return h('section.cup' + (open ? '' : '.shut'), null, h('div.cuph', null, h('div', null, h('h3', null, c.name), h('p', null, `${mapDef(c.map).name}. ${c.text}`)), open ? h('b.sum', null, h('i', { html: icons.star }), `${starsTotal(c.events)}/${c.events.length * 3}`) : h('b.sum', null, `Opens with ${need(left)} more`)),
    h('div.tracks', null, c.events.map((e) => h('button.track', { disabled: !open, onclick: () => briefing(nav, e) }, h('div.shape', { html: outline(e.track).svg }), h('span', null, h('b', null, e.name), starRow(starsOf(e.id))), h('small', null, flown(e.id) ? `Best ${clock(bestIn(e.id)!)}` : e.text)))));
}
export type Lane = 'races' | 'jobs' | 'school' | 'party' | 'own';
let lane: Lane = 'races';
/** Everything you can win, with what is open and what is not. */
export function careerPanel(nav: Nav, show: Lane = lane) {
  lane = show; startAudio(); const crowd = lane === 'party' ? partyLane(nav) : null, n = starsTotal(), r = rank(n), next = nextUp(), job = nextJob(), les = nextLesson();
  panel('large.career', 'Career', [h('div.rank', null, h('div', null, h('b', null, r.name), h('span', null, r.next ? `${need(r.next[0] - n)} to ${r.next[1]}` : 'The highest title there is')), h('div.xpb', { 'aria-hidden': 'true' }, h('i', { style: `width:${r.next ? ((n - r.from) / (r.next[0] - r.from)) * 100 : 100}%` })), h('b.sum', null, h('i', { html: icons.star }), String(n))),
    h('div.lanes', null, segmented([['races', 'Races'], ['jobs', 'Jobs'], ['school', 'School'], ['party', 'Party'], ['own', 'My tracks']] as [Lane, string][], () => lane, (v) => careerPanel(nav, v))), ...(crowd ? crowd.body : lane === 'own' ? myLane(nav) : lane === 'jobs' ? jobLane(nav) : lane === 'school' ? schoolLane(nav) : [dayBox(nav), ...CUPS.map((c, i) => cupBox(nav, c, i))])], () => nav.closed(),
    crowd ? crowd.foot : lane === 'school' ? !!les && h('button.primary', { onclick: () => lessonPage(nav, les) }, `${flown(les.id) ? 'Go on with' : 'Next'}: ${les.name}`, icon('cap')) : lane === 'jobs' ? !!job && h('button.primary', { onclick: () => jobPage(nav, job) }, `${flown(job.id) ? 'Go on with' : 'Next'}: ${job.name}`, icon('flag')) : lane === 'races' && !!next && h('button.primary', { onclick: () => briefing(nav, next) }, `${flown(next.id) ? 'Go on with' : 'Next'}: ${next.name}`, icon('flag')));
}
/** The next event worth flying: something new first, then whatever still has stars left. */
export function nextUp(after?: Event): RaceEvent | null {
  const open = CUPS.flatMap((c, i) => (cupOpen(i) ? c.events : [])), from = after ? open.findIndex((e) => e.id === after.id) + 1 : 0, l = [...open.slice(from), ...open.slice(0, from)].filter((e) => e.id !== after?.id); return l.find((e) => !flown(e.id)) ?? l.find((e) => starsOf(e.id) < 3) ?? l[0] ?? null;
}
const go = (nav: Nav, e: Event) => () => { closePanel(true); plan.event = e; nav.fly(); };

/** The page before a race: the track, who takes part, and how you want to fly. */
export function briefing(nav: Nav, e: RaceEvent) {
  const t = e.track, o = outline(t, true), c = craftOf(e.craft), again = () => briefing(nav, e), facts = [t.loop && `${t.laps} laps`, `${t.gates.length} gates`, `${dist(Math.round(o.metres / 10) * 10)} ${distUnit()}`, c.name].filter(Boolean) as string[];
  panel('large.brief', e.name, [h('div.cols', null,
    h('div', null, h('div.shape.wide1', { html: o.svg }), h('p.facts1', null, facts.map((f) => h('span', null, f))), h('p', null, `${e.text}.`)),
    h('div', null, h('h3', null, 'You race against'), h('ul.pilots', null, e.rivals.map((i) => h('li', null, h('i', { style: `background:${css(PILOTS[i].color)}` }), h('b', null, PILOTS[i].name), h('span', null, PILOTS[i].about)))),
      row('Rivals', segmented([['auto', 'Auto'], ['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']] as [typeof settings.rivals, string][], () => settings.rivals, (v) => { settings.rivals = v; saveSettings(); }), 'Auto follows how fast you fly'),
      row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); again(); }), settings.acro ? 'Full manual, like a real FPV drone' : 'Levels itself and holds its height'),
      h('p.fine0', null, 'First place wins 3 stars, second 2, third 1. After a crash you go on from the last gate.'),
      h('details', null, h('summary', null, 'Controls'), controls(nav.input, true))))], () => careerPanel(nav, 'races'),
    h('div.foot2', null, h('span', null, starRow(starsOf(e.id)), flown(e.id) && `Best ${clock(bestIn(e.id)!)}`), h('div.bar.end1', null, h('button.wide', { title: 'Alone, against your best flight', onclick: go(nav, trial(t, e.craft)) }, 'Time trial'), h('button.primary', { onclick: go(nav, e) }, 'Start the race', icon('flag')))));
}

/** What the new stars have opened. */
function opens(w: { stars: number; had: number }): Node[] {
  const now = starsTotal(), was = now - Math.max(0, w.stars - w.had), list = [...CUPS.filter((c) => c.need > was && c.need <= now).map((c) => [`The ${c.name} is open`, mapDef(c.map).name]), ...JOBS.filter((j) => j.need > was && j.need <= now).map((j) => [`New job: ${j.name}`, j.text])]; return list.map(([a, b]) => h('p.open1', null, icon('star'), h('span', null, h('b', null, a), ` ${b}`)));
}
/** Your fastest flight on the track of an event, ready to be sent to somebody. */
const mine = (e: RaceEvent | TrialEvent) => { const id = e.track.id, run = runOf(id, e.craft); return run && { craft: e.craft, id: trackOf(id) ? id : null, track: trackOf(id) ? null : e.track, run }; };
/** How it went. */
export function wonPanel(nav: Nav, end: End, replay: () => void) {
  if (plan.event?.kind === 'job' || plan.event?.kind === 'lesson') { jobDone(nav, end, plan.event, replay); return; }
  if (plan.event?.kind === 'trial' && plan.event.party) { landed(nav, end, replay); return; }
  const w = end.won!, e = plan.event as RaceEvent | TrialEvent, back = () => wonPanel(nav, end, replay), leave = (f: () => void) => () => { closePanel(true); f(); }, send = mine(e), race = e.kind === 'race', day = e.kind === 'race' ? e.day : undefined, from = e.kind === 'trial' ? e.from : undefined, place = (w.table?.findIndex((q) => q.you) ?? 0) + 1, beat = from ? w.table!.findIndex((q) => q.name === from) + 1 > place : false;
  const next = nextUp(e), title = race ? w.title : from ? (beat ? `You beat ${from}!` : `${from} is still faster`) : w.isBest ? 'Your best time' : 'At the finish';
  const table = !!w.table && w.table.length > 1 && h('ol.table', null, w.table.map((q, i) => h('li' + (q.you ? '.you' : ''), null, h('em', null, String(i + 1)), h('i', { style: `background:${css(q.color)}` }), h('b', null, q.name), h('span', null, q.time)))), champ = !!day && place === 1, dare = send && h(!champ && (race || (from && !beat)) ? 'button.wide' : 'button.primary', { onclick: () => share(nav, send, back) }, icon('globe'), from && beat ? 'Send your time back' : 'Challenge a friend'), first = race && !day && w.stars && next;
  panel('mid.done1', title, [h('div.done2', null, race && starRow(w.stars, '.pop3'), h('div', null, h('b', null, w.show(w.value)), w.isBest && race ? h('span.new', null, 'New best') : w.best !== null && h('span', null, w.isBest ? `Before ${w.show(w.best)}` : `Best ${w.show(w.best)}`), w.text && h('span', null, w.text))), table,
    ...(race && !day ? opens(w) : []), !!w.days && h('p.open1', null, icon('fire'), h('span', null, h('b', null, inRow(w.days)), '. There is a new track tomorrow')),
    h('p.fine0', null, `+${w.xp} XP${!day && w.stars > w.had && w.had ? `, ${need(w.stars - w.had)} more than before` : ''}`), xpBar(),
    h('div.bar', null, first ? h('button.primary', { onclick: leave(() => briefing(nav, next)) }, 'Next race', icon('flag')) : !champ && (race || (from && !beat)) && h('button.primary', { onclick: leave(nav.restart) }, 'Try again', icon('spin')), dare, (first || champ || (!race && !(from && !beat))) && h('button.wide', { onclick: leave(nav.restart) }, icon('spin'), 'Again'), h('button.wide', { onclick: leave(replay) }, icon('replay'), 'Replay'), h('button.wide', { onclick: leave(() => { nav.home(); if (day) dayPage(nav, day); else if (!race && isMine(e.id)) trackPage(nav, e.track, e.craft); else careerPanel(nav); }) }, day ? 'Calendar' : race ? 'Career' : 'Leave'))], null);
}
/** How a job went. */
function jobDone(nav: Nav, end: End, e: JobEvent | LessonEvent, replay: () => void) {
  const w = end.won!, les = e.kind === 'lesson', next = !w.stars ? null : les ? nextLesson(e.id) : nextJob(e.id), open = (q: JobEvent | LessonEvent) => (q.kind === 'lesson' ? lessonPage(nav, q) : jobPage(nav, q)), leave = (f: () => void) => () => { closePanel(true); f(); };
  panel(w.stars ? 'mid.done1' : 'mid.done1.over', w.title, [h('div.done2', null, starRow(w.stars, '.pop3'), h('div', null, w.stars > 0 && h('b', null, w.show(w.value)), w.isBest ? h('span.new', null, 'New best') : w.best !== null && w.stars > 0 && h('span', null, `Best ${w.show(w.best)}`))), h('p', null, `${w.text}.`), ...opens(w),
    h('p.fine0', null, `+${w.xp} XP${w.stars > w.had && w.had ? `, ${need(w.stars - w.had)} more than before` : ''}`), xpBar(),
    h('div.bar', null, next ? h('button.primary', { onclick: leave(() => open(next)) }, les ? 'Next lesson' : 'Next job', icon(les ? 'cap' : 'flag')) : h('button.primary', { onclick: leave(nav.restart) }, w.stars ? 'Again' : 'Try again', icon('spin')), next && h('button.wide', { onclick: leave(nav.restart) }, icon('spin'), 'Again'), h('button.wide', { onclick: leave(replay) }, icon('replay'), 'Replay'), h('button.wide', { onclick: leave(() => { nav.home(); careerPanel(nav, les ? 'school' : 'jobs'); }) }, 'Career'))], null);
}
