// Tracks you build yourself, and links that let a friend race your ghost.
import { plan } from '../plan';
import type { Builder } from '../sim/build';
import { CRAFTS, craftOf, type CraftId } from '../sim/craft';
import type { TrialEvent } from '../sim/events';
import { MAPS, mapDef, type MapId } from '../sim/maps';
import { clock } from '../sim/mission';
import type { Track } from '../sim/track';
import { trackOf } from '../sim/tracks';
import { linkTo, unpack, type Shared } from '../share';
import { dropRuns, dropTrack, isMine, keepTrack, myTracks, newId, runOf } from '../tracks';
import { dist, distUnit, saveSettings, settings } from '../store';
import { careerPanel, outline } from './career';
import { h, icon, row, segmented } from './dom';
import { pictures } from './pictures';
import { closePanel, panel, type Nav } from './screens';

const GOLD = 0xffc928, FPV = CRAFTS.filter((c) => c.kind === 'fpv');
const go = (nav: Nav, e: NonNullable<typeof plan.event>) => () => { closePanel(true); plan.event = e; nav.fly(); };
const facts = (t: Track, craft: CraftId) => { const o = outline(t, true); return h('p.facts1', null, [t.loop && `${t.laps} laps`, `${t.gates.length} gates`, `${dist(Math.round(o.metres / 10) * 10)} ${distUnit()}`, craftOf(craft).name, mapDef(t.map).name].filter(Boolean).map((f) => h('span', null, f as string))); };
/** Flying a track alone, with your best flight on it beside you. */
export function trial(t: Track, craft: CraftId): TrialEvent { const run = runOf(t.id, craft); return { kind: 'trial', id: t.id, name: t.name, text: '', map: t.map, craft, track: t, ghosts: run ? [{ name: 'Your best', color: GOLD, run }] : [] }; }

/** The list of your own tracks, as part of the career screen. */
export function myLane(nav: Nav): Node[] {
  const list = myTracks(), paste = h<'input'>('input.text', { type: 'text', placeholder: 'Paste a link here', 'aria-label': 'Link from a friend', oninput: () => { const s = unpack(paste.value); if (s) challenge(nav, s); } });
  return [h('p', null, 'Build a track by flying it: wherever you want a gate, you put one. Then send a link, and your friends race your ghost in their browser.'),
    h('div.bar.top0', null, h('button.primary', { onclick: () => pickMap(nav) }, icon('flag'), 'Build a track'), paste),
    list.length ? h('div.tracks.own', null, list.map(({ track: t, craft }) => { const best = runOf(t.id, craft); return h('button.track', { onclick: () => trackPage(nav, t, craft) }, h('div.shape', { html: outline(t).svg }), h('span', null, h('b', null, t.name)), h('small', null, best ? `Best ${clock(best.time)}` : `${mapDef(t.map).name}, not flown yet`)); })) : h('p.empty', null, 'No tracks of your own yet.')];
}
function pickMap(nav: Nav) {
  panel('mid', 'Where do you want to build?', [h('div.cards', null, MAPS.map((m) => h('button', { onclick: go(nav, builder(m.id, null)) }, h('img', { src: pictures[m.id], alt: '' }), h('b', null, m.name), h('small', null, m.blurb))))], () => careerPanel(nav, 'own'));
}
const builder = (map: MapId, old: Track | null) => ({ kind: 'build' as const, id: 'build', name: 'Track builder', text: '', map, craft: 'atom' as CraftId, wind: 0, old });

/** One of your tracks: fly it, change it, send it, or throw it away. */
export function trackPage(nav: Nav, t: Track, craft: CraftId, sure = false) {
  const best = runOf(t.id, craft), again = (c = craft, s = false) => trackPage(nav, t, c, s);
  panel('large.brief', t.name, [h('div.cols', null, h('div', null, h('div.shape.wide1', { html: outline(t, true).svg }), facts(t, craft)),
    h('div', null, h('h3', null, 'Drone'), segmented(FPV.map((c) => [c.id, c.name] as [CraftId, string]), () => craft, (c) => { keepTrack(t, c); again(c); }), h('p.fine0', null, best ? `Your best with it: ${clock(best.time)}` : 'Fly it to the finish once. Then you can send it to others.'),
      row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); })),
      h('div.bar', null, h('button.wide', { disabled: !best, onclick: () => share(nav, { craft, id: null, track: t, run: best }, () => again()) }, icon('globe'), 'Challenge a friend'), h('button.wide', { onclick: go(nav, builder(t.map, t)) }, icon('tool'), 'Change the gates'), h('button.wide' + (sure ? '.bad' : ''), { onclick: () => { if (!sure) again(craft, true); else { dropTrack(t.id); careerPanel(nav, 'own'); } } }, icon('trash'), sure ? 'Really delete it?' : 'Delete'))))], () => careerPanel(nav, 'own'),
    h('button.primary', { onclick: go(nav, trial(t, craft)) }, 'Fly it', icon('flag')));
}

/** The builder is done for now: name it, test it, keep it or not. */
export function built(nav: Nav, b: Builder, keep: () => void) {
  const old = plan.event?.kind === 'build' ? plan.event.old : null, few = b.gates.length < 2, name = h<'input'>('input.text', { type: 'text', maxlength: 24, value: old?.name ?? `Track ${myTracks().length + 1}`, 'aria-label': 'Name' }); let craft: CraftId = myTracks().find((m) => m.track.id === old?.id)?.craft ?? 'fpv';
  const done = (then: (t: Track) => void) => () => { const t = b.track(old?.id ?? newId(), name.value.trim() || 'My track'); if (old) dropRuns(old.id); keepTrack(t, craft); closePanel(true); then(t); };
  panel('mid', 'Your track', [few ? h('p', null, 'A track needs at least two gates. Fly to where the next one should stand and place it.') : h('div', null,
    row('Name', name), row('Laps', segmented([1, 2, 3, 4, 5].map((n) => [n, String(n)] as [number, string]), () => b.laps, (n) => b.change({ laps: n })), 'With 1 lap the last gate is the finish. With more, it leads back to the first.'),
    row('Drone', segmented(FPV.map((c) => [c.id, c.name] as [CraftId, string]), () => craft, (c) => (craft = c)))),
    h('div.bar', null, !few && h('button.primary', { onclick: done((t) => { plan.event = trial(t, craft); nav.fly(); }) }, 'Test it', icon('flag')), h(few ? 'button.primary' : 'button.wide', { onclick: () => closePanel() }, 'Keep building'), !few && h('button.wide', { onclick: done(() => { nav.home(); careerPanel(nav, 'own'); }) }, 'Save and leave'), h('button.wide', { onclick: () => { closePanel(true); nav.home(); careerPanel(nav, 'own'); } }, old ? 'Leave it as it was' : 'Throw it away'))], keep);
}

/** Makes a link. The whole track and flight are in the link itself. */
export function share(nav: Nav, s: Shared, back: () => void) {
  const t = s.track ?? trackOf(s.id ?? ''), name = h<'input'>('input.text', { type: 'text', maxlength: 14, value: settings.name, placeholder: 'Your pilot name', 'aria-label': 'Your pilot name', oninput: () => { settings.name = name.value.trim(); saveSettings(); draw(); } }), box = h<'input'>('input.text.link1', { type: 'text', readonly: true, 'aria-label': 'Link', onfocus: () => box.select() }), copy = h('button.wide', { onclick: async () => { try { await navigator.clipboard.writeText(box.value); } catch { box.select(); document.execCommand('copy'); } copy.lastChild!.textContent = 'Copied'; setTimeout(() => (copy.lastChild!.textContent = 'Copy the link'), 1800); } }, icon('album'), h('span', null, 'Copy the link'));
  const draw = () => { box.value = linkTo({ ...s, run: s.run && { ...s.run, name: settings.name || 'A friend' } }); }; draw(); const say = () => `${settings.name || 'A friend'} flew ${t?.name} in ${s.run ? clock(s.run.time) : ''}. Can you beat that?`;
  panel('mid', 'Challenge a friend', [h('p', null, 'Whoever opens this link races your ghost, right in the browser. There is nothing to install.'), row('Name', name, 'Shown to whoever opens it'), box,
    h('div.bar', null, 'share' in navigator ? h('button.primary', { onclick: () => void navigator.share({ title: 'OpenDrone', text: say(), url: box.value }).catch(() => {}) }, icon('globe'), 'Send it') : false, copy), h('p.fine', null, 'The link holds only the track, your time and the path you flew. Nothing is stored on a server.')], back); void nav;
}

/** Somebody sent you a link. */
export function challenge(nav: Nav, s: Shared) {
  const t = s.track ?? trackOf(s.id ?? ''); if (!t) { panel('mid', 'This link does not work', [h('p', null, 'The track in it is not known here. Load the page again to get the newest version of the game, then open the link once more.')], () => nav.closed()); return; }
  const r = s.run, mine = runOf(t.id, s.craft), e: TrialEvent = { kind: 'trial', id: t.id, name: t.name, text: '', map: t.map, craft: s.craft, track: t, from: r?.name, ghosts: [...(r ? [{ name: r.name, color: 0xff3d9a, run: r }] : []), ...(mine ? [{ name: 'Your best', color: GOLD, run: mine }] : [])] }, own = !!s.track && !isMine(t.id), keepB = h<'button'>('button.wide', { onclick: () => { keepTrack({ ...t, id: newId() }, s.craft); keepB.replaceChildren(icon('check'), 'Saved'); keepB.disabled = true; } }, icon('download'), 'Keep this track');
  panel('large.brief', r ? `${r.name} challenges you` : t.name, [h('div.cols', null, h('div', null, h('div.shape.wide1', { html: outline(t, true).svg }), facts(t, s.craft)),
    h('div', null, h('h3', null, t.name), r && h('p.dare', null, h('span', null, 'Time to beat'), h('b', null, clock(r.time))), h('p', null, r ? `The drone with the pink light flies exactly as ${r.name} did. Be at the finish before it.` : 'Somebody built this track for you.'),
      row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); }), 'Assisted levels itself. Acro is full manual.'), own && h('div.bar', null, keepB)))], () => nav.closed(),
    h('button.primary', { onclick: go(nav, e) }, r ? `Race ${r.name}` : 'Fly it', icon('flag')));
}
