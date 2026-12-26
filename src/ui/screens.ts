import { REGIONS, SIGHT_RANGE, region, type Region, type RegionId } from '../sim/rules';
import { mapDef, MAPS } from '../sim/maps';
import { CRAFTS, PAINTS, craftOf, topSpeed } from '../sim/craft';
import { MEDALS, MODE_INFO, levelAt, xpFor, type Mode } from '../sim/run';
import { bestOf, level, medalCount } from '../progress';
import { pictures } from './pictures';
import { GRACE, MAX_STRIKES } from '../sim/referee';
import { album } from '../album';
import type { End, Game } from '../game';
import { dist, distUnit, speed, speedUnit, saveSettings, settings, stats } from '../store';
import { h, icon, row, segmented, slider, toggle } from './dom';

export interface Nav { fly(): void; home(): void; restart(): void; changed(): void }
let host: HTMLElement; let onClose: () => void = () => {};
let lastFocus: Element | null = null;
export const setHost = (e: HTMLElement) => (host = e);
export const isOpen = () => !!host.firstChild;
export function closePanel(silent = false) { if (!isOpen()) return; host.replaceChildren(); (lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true }); if (!silent) onClose(); }
export function panel(cls: string, title: string, body: (Node | false | null)[], close: (() => void) | null = () => {}, footer: Node | false = false) {
  if (!isOpen()) lastFocus = document.activeElement;
  // Redrawing the same panel after a choice keeps your place in it.
  const old = host.querySelector('.panel'), keep = old?.getAttribute('aria-label') === title ? old.querySelector('.body')!.scrollTop : 0;
  onClose = close ?? (() => {});
  const p = h('section.panel.' + cls, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 }, h('header', null, h('h2', null, title), close && h('button.x', { 'aria-label': 'Close', onclick: () => closePanel() }, icon('close'))), h('div.body', null, body), footer && h('footer', null, footer));
  host.replaceChildren(h('div.shade', { onclick: () => close && closePanel() }), p); p.focus({ preventScroll: true }); p.querySelector('.body')!.scrollTop = keep; return p;
}

function rulesList(r: Region) {
  const li = (kind: 'law' | 'advice' | 'cap', head: string, text: string) => h('li', null, h('span.tag.' + kind, null, kind === 'law' ? 'Law' : kind === 'cap' ? 'Limit' : 'Advice'), h('div', null, h('b', null, head), h('p', null, text)));
  return h('ul.rules', null,
    li('law', `Max ${r.maxHeight} m high`, r.height),
    li('law', 'Keep it in sight', `You must see the drone directly. The simulator counts it as out of sight past ${SIGHT_RANGE} m, or behind a hill or building.`),
    r.people ? li(r.people.basis, 'People', r.people.text) : li('law', 'People', 'A drone under 250 g may fly near or over single people, but never over a crowd.'),
    r.property && li('law', 'Buildings', r.property.text),
    mapDef(settings.map).zones.map((q) => { const z = r.zones[q.id]; return z && li(z.ceiling ? 'cap' : z.basis, q.name, z.text); }),
    li('law', 'Before you fly for real', r.paperwork));
}
const source = (r: Region) => h('p.fine', null, `A teaching summary for drones under 250 g, checked December 2026. Distances to the airfield are shrunk to fit the map. Read the current rules at `, h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.authority), ' before a real flight.');

export function regionPicker(nav: Nav, then?: () => void) {
  const pick = (f: () => void) => () => { f(); saveSettings(); nav.changed(); closePanel(true); then?.(); };
  panel('mid', 'Rules', [
    h('button.norule' + (settings.rules ? '' : '.on'), { onclick: pick(() => (settings.rules = false)) }, h('b', null, 'No rules'), h('small', null, 'Fly anywhere, as high and as far as you like. No zones and no strikes.')),
    h('h4', null, 'Or fly by the real rules of a country'),
    h('div.regions', null, REGIONS.map((r) => h('button' + (settings.rules && settings.region === r.id ? '.on' : ''), { onclick: pick(() => { settings.region = r.id as RegionId; settings.rules = true; }) }, h('b.code', null, r.code), h('span', null, h('b', null, r.name), h('small', null, `${r.authority}, max ${r.maxHeight} m`))))),
  ]);
}
const value = (m: Mode, v: number) => (m === 'race' ? `${v.toFixed(2)} s` : m === 'stars' ? `${v} star${v === 1 ? '' : 's'}` : `${v.toLocaleString()} pts`);
const medalDot = (n: number) => h('i.medal.m' + n, { title: MEDALS[n] });

export function preflight(nav: Nav) {
  if (settings.rules && !settings.region && settings.mode === 'free') { regionPicker(nav, () => preflight(nav)); return; }
  const c = craftOf(settings.craft), fpv = c.kind === 'fpv', free = settings.mode === 'free', rules = free && settings.rules, r = region(settings.region ?? 'us');
  const set = (f: () => void) => () => { f(); saveSettings(); nav.changed(); preflight(nav); };
  const flag = (k: 'training' | 'beginner' | 'unbreakable', label: string) => toggle(label, () => settings[k], (v) => { settings[k] = v; saveSettings(); nav.changed(); });
  panel('wide', 'Before you fly', [h('div.cols', null,
    h('div', null,
      h('h3', null, 'Game'),
      h('div.games', { role: 'group', 'aria-label': 'Game' }, (Object.keys(MODE_INFO) as Mode[]).map((m) => h('button', { 'aria-pressed': String(settings.mode === m), onclick: set(() => { settings.mode = m; if (m === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.craft = 'fpv'; }) }, h('b', null, MODE_INFO[m].name), h('small', null, MODE_INFO[m].text)))),
      h('h3', null, 'Map'),
      h('div.cards', { role: 'group', 'aria-label': 'Map' }, MAPS.map((m) => { const b = free ? null : bestOf(settings.mode, m.id, c.id); return h('button', { 'aria-pressed': String(settings.map === m.id), onclick: set(() => (settings.map = m.id)) }, h('img', { src: pictures[m.id], alt: '' }), h('b', null, m.name, b && medalDot(b.medal)), h('small', null, m.blurb)); })),
      h('h3', null, 'Drone'),
      h('div.cards.drones', { role: 'group', 'aria-label': 'Drone' }, CRAFTS.map((q) => h('button', { 'aria-pressed': String(settings.craft === q.id), disabled: settings.mode === 'tricks' && q.kind !== 'fpv', onclick: set(() => (settings.craft = q.id)) }, h('img', { src: pictures[q.id], alt: '' }), h('small.maker', null, q.maker), h('b', null, q.name), h('small', null, q.blurb))))),
    h('div', null,
      h('h3', null, c.name),
      h('div.specs', null, ...[[`${speed(topSpeed(c)).replace('.0', '')} ${speedUnit()}`, fpv ? 'top speed, est.' : 'top speed'], [`${c.minutes} min`, 'flight time'], [`${c.grams.toLocaleString()} g`, 'weight']].map(([a, b]) => h('div', null, h('b', null, a), h('span', null, b)))),
      h('div.paints', { role: 'group', 'aria-label': 'Paint' }, PAINTS.map((q, i) => { const locked = q.level > level(); return h('button', { 'aria-pressed': String(settings.paint === i), disabled: locked, title: locked ? `${q.name}: reach level ${q.level}` : q.name, 'aria-label': locked ? `${q.name}, unlocks at level ${q.level}` : q.name, style: `--p:${q.color === null ? 'linear-gradient(135deg,#d4d7da 50%,#5a5e63 50%)' : '#' + q.color.toString(16).padStart(6, '0')}`, onclick: set(() => (settings.paint = i)) }, locked ? String(q.level) : ''); })),
      free && h('h3', null, 'Rules'),
      free && h('div.games.two', { role: 'group', 'aria-label': 'Rules' }, h('button', { 'aria-pressed': String(!settings.rules), onclick: set(() => (settings.rules = false)) }, h('b', null, 'No rules'), h('small', null, 'Fly anywhere, any height')), h('button', { 'aria-pressed': String(settings.rules), onclick: () => { settings.rules = true; saveSettings(); nav.changed(); preflight(nav); } }, h('b', null, 'Country rules'), h('small', null, settings.region ? r.name : 'Pick a country'))),
      !free && h('p.fine0', null, 'Games have no rules, zones or strikes. Win medals to earn XP and unlock paint.'),
      free && row('Training', flag('training', 'Training'), 'Tasks to complete, and tips about obstacles'),
      row('Unbreakable', flag('unbreakable', 'Unbreakable'), free ? 'Bounce off things instead of crashing' : 'Bounce off things. No medals while this is on'),
      fpv ? row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); }), 'Assisted levels itself and has one-button flips. Acro is full manual.') : free && row('Beginner Mode', flag('beginner', 'Beginner Mode'), 'Keeps you slow and within 30 m'),
      batteryRow(), windRow(),
      rules && h('details', null, h('summary', null, `${r.name} rules`), h('button.link', { onclick: () => regionPicker(nav, () => preflight(nav)) }, 'Change country'), h('p.fine0', null, `Break a rule and you have ${GRACE} seconds to fix it. Too long or too often costs a strike. ${MAX_STRIKES} strikes and you start again.`), c.grams >= 250 && h('p.fine0', null, `These are the rules for drones under 250 g. The ${c.name} weighs ${c.grams.toLocaleString()} g, so real rules for it are stricter.`), rulesList(r), source(r)),
      h('details', null, h('summary', null, 'Controls'), controls(fpv))))], () => {},
    h('button.primary', { onclick: () => { closePanel(true); nav.fly(); } }, 'Start flying', icon('arrow')));
}
const batteryRow = () => row('Battery drain', slider('Battery drain', 0, 10, 0.25, () => settings.drain, (v) => { settings.drain = v; saveSettings(); }, (v) => (v === 0 ? 'Off' : v === 1 ? 'Real' : `${v}×`)), 'How fast the battery runs down');
const windRow = () => row('Wind', segmented([[0, 'None'], [3, 'Light'], [6, 'Fresh'], [9.5, 'Strong']], () => settings.wind, (v) => { settings.wind = v; saveSettings(); }));
const controls = (fpv: boolean) => {
  const m2 = settings.stickMode === 2, k = (a: string, b: string) => h('div.kv', null, h('span', null, a), h('kbd', null, b));
  return h('div.keys', null, k(m2 ? 'Up / down, turn' : 'Forward / back, turn', 'W S  A D'), k(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Arrow keys'), k(fpv ? 'Take off' : 'Take off / land', 'T'), fpv && k('Flip or roll', 'Shift + arrows'), fpv ? k('Assisted / Acro', 'F') : k('Return to home', 'H'), !fpv && k('Camera down / up', 'Q  E'), !fpv && k('Slow / Normal / Sport', '1  2  3'), k('First / third person', 'V'), k('Photo or record', 'Space'), k('Instant replay', 'P'), k('Pause', 'Esc'), k('Restart', 'R'));
};

export function settingsPanel(nav: Nav, inFlight: boolean, close: () => void, tab = 'Safety') {
  const save = (f: () => void) => { f(); saveSettings(); nav.changed(); }, u = () => distUnit(), m = (v: number) => `${dist(v)} ${u()}`, s = settings;
  const sw = (label: string, k: 'beginner' | 'training' | 'unbreakable' | 'imperial' | 'tips' | 'grid' | 'sound' | 'sticks' | 'shadows', note?: string) => row(label, toggle(label, () => s[k], (v) => save(() => (s[k] = v))), note);
  const num = (label: string, k: 'rth' | 'maxHeight' | 'maxDistance' | 'gimbalSpeed' | 'sensitivity', a: number, b: number, st: number, show: (v: number) => string, note?: string) => row(label, slider(label, a, b, st, () => s[k], (v) => save(() => (s[k] = v)), show), note);
  const pages: Record<string, () => (Node | false)[]> = {
    Safety: () => [h('h4', null, 'Flight'), sw('Beginner Mode', 'beginner', '30 m radius, 30 m height, Video Mode only'), h('h4', null, 'Return to Home'), num('Return height', 'rth', 20, 120, 5, m, 'Set this above the tallest obstacle'), h('h4', null, 'Virtual fence'), num('Max height', 'maxHeight', 20, 200, 5, m), num('Max distance', 'maxDistance', 50, 600, 10, m), h('h4', null, 'General'), sw('Imperial units', 'imperial'), sw('Flight safety tips', 'tips')],
    Control: () => [row('Stick mode', segmented([[2, 'Mode 2'], [1, 'Mode 1']], () => s.stickMode, (v) => save(() => (s.stickMode = v as 1 | 2))), 'Mode 2: height on the left stick. Mode 1: height on the right.'), num('Stick sensitivity', 'sensitivity', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`), num('Gimbal speed', 'gimbalSpeed', 10, 90, 5, (v) => `${v}°/s`), sw('On-screen sticks', 'sticks'), h('h4', null, 'Keyboard'), controls(craftOf(s.craft).kind === 'fpv'), h('p.fine', null, 'A gamepad works too: sticks to fly, triggers for the camera, bottom button to take off or land, right button to return home.')],
    Camera: () => [sw('Grid lines', 'grid')],
    Simulator: () => [!inFlight && sw('Training', 'training', 'Tasks to complete, and tips about obstacles'), sw('Unbreakable', 'unbreakable', 'Bounce off things instead of crashing. No medals while this is on'), windRow(), batteryRow(), sw('Sound', 'sound'), sw('Shadows', 'shadows', 'Turn off if flying is choppy, then reload the page')],
    About: () => [h('p', null, 'OpenDrone is an unofficial simulator. It is not made or approved by Potensic or DJI, and their names belong to them.'), h('p', null, 'Weights, flight times and top speeds of the Potensic and DJI drones come from the makers. Speeds in the slower modes are partly estimates, and so is all handling. The Freestyle, Racer and Tiny Whoop are generic drones.')],
  };
  panel('side', 'Settings', [h('div.tabs', null, h('nav', null, Object.keys(pages).map((t) => h('button', { 'aria-pressed': String(t === tab), onclick: () => settingsPanel(nav, inFlight, close, t) }, t))), h('div.page', null, pages[tab](), inFlight && h('div.ends', null, h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart flight'))))], close);
}
export function academy(nav: Nav, id: RegionId = settings.region ?? 'us') {
  const r = region(id);
  panel('wide', 'Academy', [h('div.cols', null,
    h('div', null, h('h3', null, 'Country rules'), segmented(REGIONS.map((q) => [q.id, q.code] as [RegionId, string]), () => id, (v) => academy(nav, v)), h('h4', null, r.name), rulesList(r), source(r)),
    h('div', null, h('h3', null, 'Camera drone basics'), h('ul.plain', null,
      ...['The Atom 2 flies at 6 m/s in Video Mode, 10 in Normal and 16 in Sport. The faster you go, the longer it takes to stop.', 'Let go of the sticks and the drone brakes and holds its position.', 'Return to home climbs to your return height, flies straight back and lands. It will not steer around obstacles.', 'With country rules on, the drone heads home by itself at 20% battery and lands wherever it is at 7%.', 'Watch the attitude indicator. Red means it is leaning hard, usually because of wind.'].map((t) => h('li', null, t))),
      h('h3', null, 'FPV basics'), h('ul.plain', null, ...['There is no GPS hold. Let go of the sticks and the drone keeps gliding. To stop, lean back the other way.', 'Flips and rolls: Shift and an arrow key, the flip buttons, or the gamepad D-pad. Press again near the end for a double.', 'In Acro the drone never levels itself. Push the right stick over and hold it to flip or roll. Cut the throttle while upside down.', 'Power loop: gain speed, throttle up and pull back all the way round.', 'Split-S: half roll, then pull back to dive out the other way.', 'Chain tricks within 4 seconds for up to 5x points. Rings, arches, footbridges, the concrete building and the containers all count as gaps. So do close calls.'].map((t) => h('li', null, t))), h('h3', null, 'Controls'), controls(craftOf(settings.craft).kind === 'fpv')))]);
}
let urls: string[] = [];
export async function albumPanel(close: () => void) {
  const shots = await album.list(); urls.forEach(URL.revokeObjectURL); urls = [];
  const url = (b: Blob) => { const q = URL.createObjectURL(b); urls.push(q); return q; };
  const open = (s: (typeof shots)[number], src: string) => {
    const ext = s.kind === 'photo' ? 'jpg' : s.blob.type.includes('mp4') ? 'mp4' : 'webm';
    panel('full', new Date(s.at).toLocaleString(), [s.kind === 'photo' ? h('img', { src, alt: 'Photo from the drone' }) : h('video', { src, controls: true, autoplay: true, loop: true, playsinline: true }),
      h('div.bar', null, h('a.wide', { href: src, download: `opendrone-${s.id}.${ext}` }, icon('download'), 'Save'), h('button.wide', { onclick: async () => { await album.remove(s.id); await albumPanel(close); } }, icon('trash'), 'Delete'), h('button.wide', { onclick: () => void albumPanel(close) }, 'Back to Album'))], close);
  };
  panel('wide', 'Album', [shots.length ? h('div.shots', null, shots.map((s) => { const src = url(s.blob); return h('button', { 'aria-label': `Open ${s.kind}`, onclick: () => open(s, src) }, s.kind === 'photo' ? h('img', { src, alt: '', loading: 'lazy' }) : h('video', { src, muted: true, preload: 'metadata' }), s.kind === 'video' && icon('video')); })) : h('p.empty', null, 'No photos or videos yet. Press the shutter while you fly and they will appear here.'), h('p.fine', null, 'Saved in this browser only.')], close);
}
const xpBar = () => { const l = level(), a = xpFor(l), b = xpFor(l + 1); return h('div.xp', null, h('b', null, `Level ${l}`), h('div.xpb', null, h('i', { style: `width:${((stats.xp - a) / (b - a)) * 100}%` })), h('span', null, `${(b - stats.xp).toLocaleString()} XP to level ${levelAt(b)}`)); };
export function mePanel() {
  const kv = (a: string, b: string) => h('div.stat', null, h('b', null, b), h('span', null, a));
  panel('mid', 'Flight records', [xpBar(), h('div.stats', null, kv('Gold', String(medalCount(3))), kv('Silver', String(medalCount(2))), kv('Bronze', String(medalCount(1))), kv('Daily challenges', String(stats.dailies)), kv('Tricks', String(stats.tricks)), kv('Best trick score', stats.best.toLocaleString()), kv('Flights', String(stats.flights)), kv('Time in the air', `${Math.floor(stats.seconds / 60)} min`), kv('Distance', settings.imperial ? `${(stats.metres / 1609).toFixed(1)} mi` : `${(stats.metres / 1000).toFixed(1)} km`), kv('Clean landings', String(stats.clean)), kv('Crashes', String(stats.crashes)))]);
}
export function endPanel(nav: Nav, end: End, g: Game, replay: () => void) {
  const q = end.result, mode = g.run?.mode ?? 'free';
  const t = `${Math.floor(g.flightTime / 60)}:${String(Math.floor(g.flightTime % 60)).padStart(2, '0')}`;
  panel(end.kind === 'finish' ? 'mid.won' : 'mid.over', end.kind === 'finish' ? end.title : 'Game over', [end.kind !== 'finish' && h('h3', null, end.title), end.kind !== 'finish' && h('p', null, end.detail),
    !!q && h('div.result', null, h('div.big', null, medalDot(q.medal), h('b', null, value(mode, q.value)), q.isBest ? h('span.new', null, 'New best') : q.best !== null && h('span', null, `Best ${value(mode, q.best)}`)),
      h('div.goals', null, [2, 1, 0].map((i) => h('span' + (q.medal > i ? '.got' : ''), null, medalDot(i + 1), value(mode, mode === 'race' ? Math.round(q.targets[i] * 10) / 10 : q.targets[i])))),
      q.daily && h('p.new', null, 'Daily challenge done! +200 XP'), q.counted ? h('p.fine0', null, `+${q.xp} XP`) : h('p.fine0', null, 'Unbreakable is on, so this run does not count.'), xpBar()),
    !!end.lesson && h('div.learn', null, h('b', null, end.kind === 'strikes' ? 'The rule' : 'Next time'), h('p', null, end.lesson)),
    end.strikes.length > 0 && h('div', null, h('h4', null, 'Your strikes'), h('ol.plain', null, end.strikes.map((s) => h('li', null, `${s.violation.title} (${s.reason})`)))),
    h('p.fine', null, `Flight time ${t}. Distance ${dist(g.travelled)} ${distUnit()}.${g.tasks.length ? ` Training ${g.tasks.filter((q) => q.done).length} of ${g.tasks.length}.` : ''}${g.isFpv && !q ? ` Trick score ${g.tricks.score.toLocaleString()}.` : ''}`),
    h('div.bar', null, h('button.primary', { onclick: () => { closePanel(true); nav.restart(); } }, end.kind === 'finish' ? 'Go again' : 'Restart'), h('button.wide', { onclick: () => { closePanel(true); replay(); } }, icon('replay'), 'Instant replay'), h('button.wide', { onclick: () => { closePanel(true); preflight(nav); } }, 'Change setup'), h('button.wide', { onclick: () => { closePanel(true); nav.home(); } }, 'Home screen'))], null);
}
export function pausePanel(nav: Nav, close: () => void, replay: () => void) {
  panel('mid', 'Paused', [h('div.bar', null, h('button.primary', { onclick: () => closePanel() }, 'Keep flying'), h('button.wide', { onclick: () => { closePanel(true); replay(); } }, icon('replay'), 'Instant replay'), h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart'), h('button.wide', { onclick: () => { closePanel(true); nav.home(); } }, 'Home screen')), h('h3', null, 'Controls'), controls(craftOf(settings.craft).kind === 'fpv')], close);
}
