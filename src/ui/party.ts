// The screens of the party mode: who plays, whose turn it is, and who has won.
import { COLORS, MOST, Party, crew, party } from '../party';
import { plan } from '../plan';
import { CUPS } from '../sim/events';
import { CRAFTS, craftOf, type CraftId } from '../sim/craft';
import { mapDef } from '../sim/maps';
import { clock } from '../sim/mission';
import type { Track } from '../sim/track';
import { myTracks } from '../tracks';
import type { End } from '../game';
import { dayEvent, today } from '../today';
import { careerPanel, outline } from './career';
import { h, icon, icons, row, segmented } from './dom';
import { closePanel, panel, type Nav } from './screens';

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`, dot = (c: number) => h('i.dot2', { style: `background:${css(c)}` });
/** Every track there is, with the drone it was made for. */
const all = (): { track: Track; craft: CraftId; group: string }[] => [{ ...dayEvent(today()), group: 'Today' }, ...myTracks().map((m) => ({ ...m, group: 'My tracks' })), ...CUPS.flatMap((c) => c.events.map((e) => ({ track: e.track, craft: e.craft, group: c.name })))];
let pick = 'oval', craft: CraftId | null = null;

/** The lane in the career: names, a track, and off you go. */
export function partyLane(nav: Nav): { body: Node[]; foot: Node } {
  const names = crew(), list = h('div.crew'), tracks = all(), find = () => tracks.find((t) => t.track.id === pick) ?? tracks[0], read = () => [...list.querySelectorAll('input')].map((q) => q.value);
  const draw = () => { list.replaceChildren(...names.map((n, i) => h('label.who', null, dot(COLORS[i]), h<'input'>('input.text', { type: 'text', maxlength: 14, value: n, placeholder: `Player ${i + 1}`, 'aria-label': `Name of player ${i + 1}`, oninput: (e: Event) => { names[i] = (e.target as HTMLInputElement).value; } }), names.length > 2 && h('button.x2', { 'aria-label': `Remove player ${i + 1}`, onclick: (e: Event) => { e.preventDefault(); names.splice(i, 1); draw(); } }, icon('close')))), ...(names.length < MOST ? [h('button.wide.add', { onclick: () => { names.push(''); draw(); list.querySelectorAll('input')[names.length - 1]?.focus(); } }, icon('plus'), 'Add a player')] : [])); }; draw();
  const drone = h('div'), show = () => { const t = find(); drone.replaceChildren(row('Drone', segmented(CRAFTS.filter((c) => c.kind === 'fpv').map((c) => [c.id, c.name] as [CraftId, string]), () => craft ?? t.craft, (c) => (craft = c)))); }; show();
  const cards = h('div.tracks', { role: 'group', 'aria-label': 'Track' }, tracks.map((t) => h('button.track', { 'aria-pressed': String(t.track.id === find().track.id), onclick: (e: Event) => { pick = t.track.id; craft = null; for (const b of cards.children) b.setAttribute('aria-pressed', 'false'); (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true'); show(); } }, h('div.shape', { html: outline(t.track).svg }), h('span', null, h('b', null, t.track.name)), h('small', null, `${mapDef(t.track.map).name}, ${craftOf(t.craft).name}`))));
  return { body: [h('p', null, 'One device, two to six people. Everybody flies the same track, one after the other, and against the ghosts of those who went before. All tracks are open here.'), h('h3', null, 'Who plays?'), list, drone, h('h3', null, 'Where?'), cards],
    foot: h('button.primary', { onclick: () => { const t = find(); party.now = new Party(read(), t.track, craft ?? t.craft); handover(nav); } }, 'Start the party', icon('flag')) };
}
const fly = (nav: Nav) => () => { closePanel(true); plan.event = party.now!.event(); nav.fly(); };
const stop = (nav: Nav) => () => { party.now = null; closePanel(true); nav.home(); careerPanel(nav, 'party'); };
/** Whose turn it is. */
export function handover(nav: Nav) {
  const P = party.now!, p = P.now, first = !P.players.some((q) => q.run); panel('mid.done1', `${p.name}, your turn`, [h('p.pass', null, h('i', { html: icons.remote }), first ? `${p.name} starts. Take the controller.` : `Pass the controller to ${p.name}.`), table(P), h('div.bar', null, h('button.primary', { onclick: fly(nav) }, `${p.name} is ready`, icon('flag')), h('button.wide', { onclick: stop(nav) }, 'Stop here'))], null);
}
const table = (P: Party) => h('ol.table', null, P.ranking.map((p, i) => h('li' + (p === P.now && !P.over ? '.you' : ''), null, h('em', null, p.run ? String(i + 1) : ''), h('i', { style: `background:${css(p.color)}` }), h('b', null, p.name, p.wins > 0 && h('small', null, `${p.wins} won`)), h('span', null, p.run ? clock(p.run.time) : 'still to fly'))));
/** Somebody has reached the finish. */
export function landed(nav: Nav, end: End, replay: () => void) {
  const P = party.now, run = end.won!.run; if (!P || !run) { nav.home(); return; } if (!P.now.run || P.now.run !== run) if (!P.over && !P.players.some((p) => p.run === run)) P.land(run);
  if (!P.over) { handover(nav); return; } const [a, b] = P.ranking;
  panel('mid.done1.party1', `${a.name} wins!`, [h('p.pass', null, h('i', { html: icons.star }), b ? `${(b.run!.time - a.run!.time).toFixed(2)} seconds ahead of ${b.name}.` : ''), table(P),
    h('div.bar', null, h('button.primary', { onclick: () => { P.again(); handover(nav); } }, 'Another round', icon('spin')), h('button.wide', { onclick: () => { closePanel(true); replay(); } }, icon('replay'), 'Replay'), h('button.wide', { onclick: stop(nav) }, icon('flag'), 'Another track'), h('button.wide', { onclick: () => { party.now = null; closePanel(true); nav.home(); } }, 'Done'))], null);
}
