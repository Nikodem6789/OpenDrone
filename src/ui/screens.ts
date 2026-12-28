import { DETAIL, LEVELS, type Level } from '../quality';
import { cap, device, forgetLimit, limited, pickLevel } from '../device';
import { REGIONS, SIGHT_RANGE, region, type Region, type RegionId } from '../sim/rules';
import { mapDef, MAPS } from '../sim/maps';
import { CRAFTS, craftOf, topSpeed } from '../sim/craft';
import { CORNER_NAMES, jobs } from '../sim/damage';
import { isTuned } from '../sim/tune';
import { buildOf, myCraft } from '../garage';
import { canSpeak, sfx, startAudio } from '../audio';
import { paints } from './workshop';
import { ratesPage } from './rates';
import { MEDALS, MODE_INFO, levelAt, xpFor, type Mode } from '../sim/run';
import { bestOf, level, medalCount } from '../progress';
import { pictures } from './pictures';
import { GRACE, MAX_STRIKES } from '../sim/referee';
import { album } from '../album';
import type { End, Game } from '../game';
import type { PowerReport } from '../sim/power';
import { dist, distUnit, speed, speedUnit, saveSettings, settings, stats, touch, type Theme } from '../store';
import type { Input } from '../input';
import { howTo } from '../install';
import { plan } from '../plan';
import type { Event } from '../sim/events';
import { wonPanel } from './career';
import { controls, keyList, padPage, tiltRow, touchList } from './controls';
import { h, icon, row, segmented, slider, toggle } from './dom';

export interface Nav { readonly input: Input; fly(): void; home(): void; restart(): void; changed(): void; /** The workbench, for the drone you just crashed. */ repair(): void; workshop(): void; /** e: the event that was just left. */ career(e?: Event | null): void; /** A panel was closed that may have covered the crash panel. */ closed(): void }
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
  host.replaceChildren(h('div.shade', { onclick: () => close && closePanel() }), p); ((host.closest('.pad') && (p.querySelector<HTMLElement>('[data-main]') ?? p.querySelector<HTMLElement>('.primary'))) || p).focus({ preventScroll: true }); p.querySelector('.body')!.scrollTop = keep; return p;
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

export function regionPicker(nav: Nav, then?: () => void, back = () => nav.closed()) {
  const pick = (f: () => void) => () => { f(); saveSettings(); nav.changed(); closePanel(true); then?.(); };
  panel('mid', 'Rules', [
    h('button.norule' + (settings.rules ? '' : '.on'), { onclick: pick(() => (settings.rules = false)) }, h('b', null, 'No rules'), h('small', null, 'Fly anywhere, as high and as far as you like. No zones and no strikes.')),
    h('h4', null, 'Or fly by the real rules of a country'),
    h('div.regions', null, REGIONS.map((r) => h('button' + (settings.rules && settings.region === r.id ? '.on' : ''), { onclick: pick(() => { settings.region = r.id as RegionId; settings.rules = true; }) }, h('b.code', null, r.code), h('span', null, h('b', null, r.name), h('small', null, `${r.authority}, max ${r.maxHeight} m`))))),
  ], back);
}
const value = (m: Mode, v: number) => (m === 'race' ? `${v.toFixed(2)} s` : m === 'stars' ? `${v} star${v === 1 ? '' : 's'}` : `${v.toLocaleString()} pts`);
const medalDot = (n: number) => h('i.medal.m' + n, { title: MEDALS[n] });

export function preflight(nav: Nav) {
  if (settings.rules && !settings.region && settings.mode === 'free') { regionPicker(nav, () => preflight(nav)); return; }
  const own = isTuned(buildOf(settings.craft)), c = own && (settings.mode === 'free' || !settings.factory) ? myCraft(settings.craft) : craftOf(settings.craft), fpv = c.kind === 'fpv', free = settings.mode === 'free', rules = free && settings.rules, r = region(settings.region ?? 'us');
  const set = (f: () => void) => () => { f(); saveSettings(); nav.changed(); preflight(nav); };
  const flag = (k: 'training' | 'beginner' | 'unbreakable', label: string) => toggle(label, () => settings[k], (v) => { settings[k] = v; saveSettings(); nav.changed(); });
  panel('large', 'Flight setup', [h('div.cols', null,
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
      paints(() => { nav.changed(); preflight(nav); }),
      h('button.wide.toshop', { onclick: () => { closePanel(true); nav.workshop(); } }, icon('tool'), own ? 'Change parts and tuning' : 'Parts, tuning and guards'),
      !free && own && row('Factory setup', toggle('Factory setup', () => settings.factory, (v) => { settings.factory = v; saveSettings(); nav.changed(); preflight(nav); }), settings.factory ? 'Leaves your tuning out, so medals count' : 'Your tuning is on. No medals'),
      free && h('h3', null, 'Rules'),
      free && h('div.games.two', { role: 'group', 'aria-label': 'Rules' }, h('button', { 'aria-pressed': String(!settings.rules), onclick: set(() => (settings.rules = false)) }, h('b', null, 'No rules'), h('small', null, 'Fly anywhere, any height')), h('button', { 'aria-pressed': String(settings.rules), onclick: () => { settings.rules = true; saveSettings(); nav.changed(); preflight(nav); } }, h('b', null, 'Country rules'), h('small', null, settings.region ? r.name : 'Pick a country'))),
      !free && h('p.fine0', null, 'Games have no rules, zones or strikes. Win medals to earn XP and unlock paint.'),
      free && row('Training', flag('training', 'Training'), 'Tasks to complete, and tips about obstacles'),
      row('Unbreakable', flag('unbreakable', 'Unbreakable'), free ? 'Bounce off things instead of crashing' : 'Bounce off things. No medals while this is on'),
      fpv ? row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); }), 'Assisted levels itself and has one-button flips. Acro is full manual.') : free && row('Beginner Mode', flag('beginner', 'Beginner Mode'), 'Keeps you slow and within 30 m'),
      batteryRow(), windRow(),
      rules && h('details', null, h('summary', null, `${r.name} rules`), h('button.link', { onclick: () => regionPicker(nav, () => preflight(nav), () => preflight(nav)) }, 'Change country'), h('p.fine0', null, `Break a rule and you have ${GRACE} seconds to fix it. Too long or too often costs a strike. ${MAX_STRIKES} strikes and you start again.`), c.grams >= 250 && h('p.fine0', null, `These are the rules for drones under 250 g. The ${c.name} weighs ${c.grams.toLocaleString()} g, so real rules for it are stricter.`), rulesList(r), source(r)),
      h('details', null, h('summary', null, 'Controls'), controls(nav.input, fpv))))], () => nav.closed(),
    h('button.primary', { onclick: () => { closePanel(true); nav.fly(); } }, 'Fly', icon('up')));
}
const batteryRow = () => row('Battery drain', slider('Battery drain', 0, 10, 0.25, () => settings.drain, (v) => { settings.drain = v; saveSettings(); }, (v) => (v === 0 ? 'Off' : v === 1 ? 'Real' : `${v}×`)), 'How fast the battery runs down');
const windRow = () => row('Wind', segmented([[0, 'None'], [3, 'Light'], [6, 'Fresh'], [9.5, 'Strong']], () => settings.wind, (v) => { settings.wind = v; saveSettings(); }));

/** Picture quality: what was found, what Auto chose, and a way to choose yourself. */
function graphicsPage(save: (f: () => void) => void): (Node | false)[] {
  const { device: d, guess: g } = device(), auto = DETAIL[pickLevel('auto')], note = h('p.fine'), now = h('p');
  const say = () => {
    const on = settings.graphics === 'auto'; now.replaceChildren(h('b', null, g.gpu), [d.cores && `${d.cores} processor cores`, d.memory && `${d.memory} GB memory or more`].filter(Boolean).map((t) => `, ${t}`).join(''));
    note.textContent = on ? `Auto picked ${auto.name}. ${{ '': '', slow: 'An earlier flight was choppy at a higher level. After a smooth flight it tries that level again. ', stays: 'Earlier flights were choppy at a higher level, so it stays here. ', died: 'The game stopped by itself at a higher level, so it stays here. ' }[limited()]}While you fly it also lowers the resolution when frames take too long, and raises it again when there is room.` : `${DETAIL[settings.graphics as Level].blurb}. The level loads with your next flight.`;
    if (cap.fps) note.textContent += ` Your device is fast enough for 60 pictures per second but shows only ${cap.fps}. A battery saver or the screen limits it.`;
  }; say();
  return [h('h4', null, 'Your device'), now, row('Quality', segmented([['auto', 'Auto'], ...LEVELS.map((l) => [l, DETAIL[l].name])] as ['auto' | Level, string][], () => settings.graphics, (v) => { if (v === 'auto') forgetLimit(); save(() => (settings.graphics = v)); say(); })), note, row('Frames per second', toggle('Frames per second', () => settings.fps, (v) => save(() => (settings.fps = v))), 'Shows the speed of the picture while you fly')];
}
/** Installing the website, where that is possible. */
function installRow(): Node[] { const q = howTo(); return q ? [h('h4', null, 'As an app'), row('Install OpenDrone', q.ask ? h('button.wide', { onclick: q.ask }, 'Install') : h('span'), q.text)] : []; }
export function settingsPanel(nav: Nav, inFlight: boolean, close: () => void, tab = 'Safety') {
  const save = (f: () => void) => { f(); saveSettings(); nav.changed(); }, u = () => distUnit(), m = (v: number) => `${dist(v)} ${u()}`, s = settings;
  const sw = (label: string, k: 'beginner' | 'training' | 'unbreakable' | 'imperial' | 'tips' | 'sideways' | 'grid' | 'sound' | 'voice' | 'real' | 'sticks' | 'fps' | 'turtle' | 'osd', note?: string) => row(label, toggle(label, () => s[k], (v) => save(() => (s[k] = v))), note);
  const num = (label: string, k: 'rth' | 'maxHeight' | 'maxDistance' | 'gimbalSpeed' | 'sensitivity' | 'stickSize', a: number, b: number, st: number, show: (v: number) => string, note?: string) => row(label, slider(label, a, b, st, () => s[k], (v) => save(() => (s[k] = v)), show), note);
  const pages: Record<string, () => (Node | false)[]> = {
    Safety: () => [h('h4', null, 'Flight'), sw('Beginner Mode', 'beginner', '30 m radius, 30 m height, Video Mode only'), h('h4', null, 'Return to Home'), num('Return height', 'rth', 20, 120, 5, m, 'Set this above the tallest obstacle'), h('h4', null, 'Virtual fence'), num('Max height', 'maxHeight', 20, 200, 5, m), num('Max distance', 'maxDistance', 50, 600, 10, m), h('h4', null, 'General'), sw('Imperial units', 'imperial'), sw('Flight safety tips', 'tips')],
    Control: () => [...padPage(nav.input, craftOf(plan.craft).kind === 'fpv', () => settingsPanel(nav, inFlight, close, 'Control')), h('h4', null, 'Sticks'), row('Stick mode', segmented([[2, 'Mode 2'], [1, 'Mode 1']], () => s.stickMode, (v) => save(() => (s.stickMode = v as 1 | 2))), 'Mode 2: height on the left stick. Mode 1: height on the right.'), num('Stick sensitivity', 'sensitivity', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`), num('Gimbal speed', 'gimbalSpeed', 10, 90, 5, (v) => `${v}°/s`), navigator.maxTouchPoints > 0 && h('h4', null, 'Touch screen'), sw('On-screen sticks', 'sticks'), s.sticks && num('Stick size', 'stickSize', 80, 120, 5, (v) => `${v}%`), navigator.maxTouchPoints > 0 && tiltRow(nav.input), touch && h('details', null, h('summary', null, 'What is on the screen'), touchList(craftOf(plan.craft).kind === 'fpv')), h('h4', null, 'Keyboard'), touch ? h('details', null, h('summary', null, 'All keys'), keyList(craftOf(plan.craft).kind === 'fpv')) : keyList(craftOf(plan.craft).kind === 'fpv')],
    Rates: () => ratesPage(save),
    Simulator: () => [!inFlight && sw('Training', 'training', 'Tasks to complete, and tips about obstacles'), sw('Unbreakable', 'unbreakable', 'Bounce off things instead of crashing. No medals while this is on'), sw('Turtle mode', 'turtle', 'After a light crash, flip an FPV drone back over and fly on'), sw('Real sensors', 'real', 'In free flight, walls block satellites and the radio, metal disturbs the compass and cold weakens the battery'), windRow(), batteryRow()],
    Sound: () => [sw('Sound', 'sound'), row('Volume', slider('Volume', 0, 100, 5, () => s.volume, (v) => save(() => (s.volume = v)), (v) => `${v}%`)), row('Test', h('button.wide', { onclick: () => { startAudio(); sfx('care'); } }, 'Play a warning')), canSpeak() && sw('Spoken warnings', 'voice', 'Reads warnings aloud, like a real drone app')],
    Graphics: () => graphicsPage(save),
    Display: () => [row('Theme', segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']] as [Theme, string][], () => s.theme, (v) => save(() => (s.theme = v))), 'Auto follows your device'), sw('Turn sideways', 'sideways', 'On an upright phone, turn the screen on its side for a wider view'), sw('Grid lines', 'grid', 'Thirds, for better pictures'), h('h4', null, 'FPV'), sw('Goggles display', 'osd', 'Flight data in the picture, as real FPV pilots see it'), row('View width', slider('View width', 80, 140, 2, () => s.fov, (v) => save(() => (s.fov = v)), (v) => `${v}°`), 'Wider feels faster'), ...installRow()],
    About: () => [h('p', null, 'OpenDrone is an unofficial simulator with its own design. It is not made or approved by Potensic or DJI, and their names belong to them.'), h('p', null, 'Weights, flight times and top speeds of the Potensic and DJI drones come from the makers. Speeds in the slower modes are partly estimates, and so is all handling. The Freestyle, Racer and Tiny Whoop are generic drones.')],
  };
  panel('drawer', 'Settings', [h('div.tabs', null, h('nav', null, Object.keys(pages).map((t) => h('button', { 'aria-pressed': String(t === tab), onclick: () => settingsPanel(nav, inFlight, close, t) }, t))), h('div.page', null, pages[tab](), inFlight && h('div.ends', null, h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart flight'))))], close);
}
export function academy(nav: Nav, id: RegionId = settings.region ?? 'us') {
  const r = region(id);
  panel('large', 'Handbook', [h('div.cols', null,
    h('div', null, h('h3', null, 'Country rules'), segmented(REGIONS.map((q) => [q.id, q.code] as [RegionId, string]), () => id, (v) => academy(nav, v)), h('h4', null, r.name), rulesList(r), source(r)),
    h('div', null, h('h3', null, 'Camera drone basics'), h('ul.plain', null,
      ...['The Atom 2 flies at 6 m/s in Video Mode, 10 in Normal and 16 in Sport. The faster you go, the longer it takes to stop.', 'Let go of the sticks and the drone brakes and holds its position.', 'Return to home climbs to your return height, flies straight back and lands. It will not steer around obstacles.', 'With country rules on, the drone heads home by itself at 20% battery and lands wherever it is at 7%.', 'Watch the attitude indicator. Red means it is leaning hard, usually because of wind.'].map((t) => h('li', null, t))),
      h('h3', null, 'FPV basics'), h('ul.plain', null, ...['There is no GPS hold. Let go of the sticks and the drone keeps gliding. To stop, lean back the other way.', 'Flips and rolls: Shift and an arrow key, the flip buttons, or the D-pad of a controller. Press again near the end for a double.', 'In Acro the drone never levels itself. Push the right stick over and hold it to flip or roll. Cut the throttle while upside down.', 'Power loop: gain speed, throttle up and pull back all the way round.', 'Split-S: half roll, then pull back to dive out the other way.', 'Chain tricks within 4 seconds for up to 5x points. Rings, arches, footbridges, the concrete building and the containers all count as gaps. So do close calls.'].map((t) => h('li', null, t))), h('h3', null, 'Controls'), controls(nav.input, craftOf(settings.craft).kind === 'fpv')))]);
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
  panel('large', 'Album', [shots.length ? h('div.shots', null, shots.map((s) => { const src = url(s.blob); return h('button', { 'aria-label': `Open ${s.kind}`, onclick: () => open(s, src) }, s.kind === 'photo' ? h('img', { src, alt: '', loading: 'lazy' }) : h('video', { src, muted: true, preload: 'metadata' }), s.kind === 'video' && icon('video')); })) : h('p.empty', null, 'No photos or videos yet. Press the shutter while you fly and they will appear here.'), h('p.fine', null, 'Saved in this browser only.')], close);
}
export const xpBar = () => { const l = level(), a = xpFor(l), b = xpFor(l + 1); return h('div.xp', null, h('b', null, `Level ${l}`), h('div.xpb', null, h('i', { style: `width:${((stats.xp - a) / (b - a)) * 100}%` })), h('span', null, `${(b - stats.xp).toLocaleString()} XP to level ${levelAt(b)}`)); };
export function mePanel() {
  const kv = (a: string, b: string) => h('div.stat', null, h('b', null, b), h('span', null, a));
  panel('mid', 'Flight records', [xpBar(), h('div.stats', null, kv('Gold', String(medalCount(3))), kv('Silver', String(medalCount(2))), kv('Bronze', String(medalCount(1))), kv('Daily challenges', String(stats.dailies)), kv('Tricks', String(stats.tricks)), kv('Best trick score', stats.best.toLocaleString()), kv('Flights', String(stats.flights)), kv('Time in the air', `${Math.floor(stats.seconds / 60)} min`), kv('Distance', settings.imperial ? `${(stats.metres / 1609).toFixed(1)} mi` : `${(stats.metres / 1000).toFixed(1)} km`), kv('Clean landings', String(stats.clean)), kv('Crashes', String(stats.crashes)), kv('Repairs', String(stats.repairs)))]);
}
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Battery left against battery needed to fly home, over the whole flight. */
function powerPlot(p: PowerReport) {
  const W = 460, H = 230, L = 40, R = 14, T = 16, B = 30, end = Math.max(1, p.time), x = (t: number) => L + (t / end) * (W - L - R), y = (v: number) => T + (1 - v / 100) * (H - T - B), at = (k: 'battery' | 'need') => p.samples.map((s) => `${x(s.t).toFixed(1)} ${y(s[k]).toFixed(1)}`).join('L');
  const m = p.last, short = m && p.time - m.t > 2 ? p.samples.filter((s) => s.t >= m.t) : [], gap = short.length > 1 ? `<path d="M${short.map((s) => `${x(s.t).toFixed(1)} ${y(s.need).toFixed(1)}`).join('L')}L${[...short].reverse().map((s) => `${x(s.t).toFixed(1)} ${y(s.battery).toFixed(1)}`).join('L')}Z" fill="var(--bad)" opacity=".14"/>` : '';
  const grid = [0, 50, 100].map((v) => `<path d="M${L} ${y(v)}H${W - R}" stroke="var(--line)"/><text x="${L - 7}" y="${y(v) + 4.5}" text-anchor="end">${v}%</text>`).join(''), mx = m ? x(m.t) : 0;
  const mark = short.length > 1 && m ? `<path d="M${mx} ${T}V${H - B}" stroke="var(--text)" stroke-dasharray="3 4"/><circle cx="${mx}" cy="${y(m.battery)}" r="5.5" fill="#ffc928" stroke="var(--text)" stroke-width="2.500"/><text class="t-b" x="${mx + (mx > W * 0.6 ? -9 : 9)}" y="${T + 9}" text-anchor="${mx > W * 0.6 ? 'end' : 'start'}">Last chance, ${mmss(m.t)}</text>` : '';
  return h('div.plot', null, h('h4', null, 'Could you have made it home?'), h('div', { role: 'img', 'aria-label': m && short.length > 1 ? `Until ${mmss(m.t)} there was enough battery to fly home.` : 'There was enough battery to get home until the very end.', html: `<svg viewBox="0 0 ${W} ${H + 24}">${grid}${gap}<path d="M${at('need')}" fill="none" stroke="var(--bad)" stroke-width="2.500" stroke-linejoin="round"/><path d="M${at('battery')}" fill="none" stroke="var(--text)" stroke-width="3.500" stroke-linejoin="round"/>${mark}<text x="${L}" y="${H - B + 19}">0:00</text><text x="${W - R}" y="${H - B + 19}" text-anchor="end">${mmss(p.time)}</text><path d="M${L} ${H + 13}h18" stroke="var(--text)" stroke-width="3.500"/><text class="t-b" x="${L + 25}" y="${H + 18}">Battery left</text><path d="M${L + 130} ${H + 13}h18" stroke="var(--bad)" stroke-width="2.500"/><text class="t-n" x="${L + 155}" y="${H + 18}">Needed to fly home</text></svg>` }));
}
function powerAdvice(p: PowerReport): string {
  const m = p.last, end = p.samples[p.samples.length - 1]; if (!m || !end) return 'Watch the ring around the map. It is your battery.';
  if (p.time - m.t > 2) return `You could still have flown home at ${mmss(m.t)}, with ${Math.ceil(m.battery)}% left and ${dist(m.away)} ${distUnit()} to go. From that far out, turn back at ${Math.min(95, Math.ceil((m.battery + 5) / 5) * 5)}%.`;
  return end.away < 30 ? 'You were right by home, so there was time to land. Start landing when the battery turns red at 20%.' : 'You nearly made it. Turn back a little sooner next time.';
}
/** The damage in words, corner by corner. */
function brokenList(g: Game) {
  const names = { prop: 'propeller', motor: 'motor', arm: 'arm', guard: 'guard' }, at = new Map<string, string[]>(), rest: string[] = [];
  for (const j of jobs(g.damage, g.craft.guards)) if ('corner' in j) { const k = CORNER_NAMES[j.corner]; at.set(k, [...(at.get(k) ?? []), names[j.kind]]); } else rest.push({ camera: 'camera', battery: 'battery', dry: 'water in the electronics' }[j.kind]);
  const list = [...[...at].map(([k, l]) => `${k} ${l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]}`), ...rest]; return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] ?? 'only scratches';
}
export function endPanel(nav: Nav, end: End, g: Game, replay: () => void) {
  if (end.won) { wonPanel(nav, end, replay); return; }
  const q = end.result, mode = g.run?.mode ?? 'free', won = end.kind === 'finish', p = end.power, fix = !!end.repair && mode === 'free', go = (f: () => void) => () => { closePanel(true); f(); };
  const broken = fix && h('p.fine0', null, `Broken: ${brokenList(g)}.`), facts = h('p.fine', null, `Flight time ${mmss(g.flightTime)}. Distance ${dist(g.travelled)} ${distUnit()}.${g.tasks.length ? ` Training ${g.tasks.filter((q) => q.done).length} of ${g.tasks.length}.` : ''}${g.isFpv && !q ? ` Trick score ${g.tricks.score.toLocaleString()}.` : ''}`);
  const bar = h('div.bar', null, fix && h('button.primary', { onclick: go(nav.repair) }, icon('tool'), 'Repair the drone'), h(fix ? 'button.wide' : 'button.primary', { onclick: go(nav.restart) }, won ? 'Go again' : fix ? 'Take a new drone' : p ? 'New battery' : 'Restart'), h('button.wide', { onclick: go(replay) }, icon('replay'), 'Instant replay'), h('button.wide', { onclick: go(() => preflight(nav)) }, 'Flight setup'), h('button.wide', { onclick: go(nav.home) }, 'Home'));
  const result = !!q && h('div.result', null, h('div.big', null, medalDot(q.medal), h('b', null, value(mode, q.value)), q.isBest ? h('span.new', null, 'New best') : q.best !== null && h('span', null, `Best ${value(mode, q.best)}`)),
    h('div.goals', null, [2, 1, 0].map((i) => h('span' + (q.medal > i ? '.got' : ''), null, medalDot(i + 1), value(mode, mode === 'race' ? Math.round(q.targets[i] * 10) / 10 : q.targets[i])))),
    q.daily && h('p.new', null, 'Daily challenge done! +200 XP'), h('p.fine0', null, q.counted ? `+${q.xp} XP` : `${settings.unbreakable ? 'Unbreakable is on' : 'This drone is tuned'}, so this run does not count.`), !p && xpBar());
  if (p) { panel('flat', 'Game over, battery empty', [h('div', null, h('div.cell', null, h('div.ring'), '0%'), h('h3', null, end.title), h('p', null, end.detail), h('p.late', null, powerAdvice(p)), broken, result, facts, bar), powerPlot(p)], null); return; }
  panel(won ? 'mid.won' : 'mid.over', won ? end.title : { crash: end.title || 'You crashed', person: 'You hit someone', water: 'Lost in the water', battery: 'Battery empty', strikes: 'Three strikes', finish: '' }[end.kind], [!won && h('p', null, end.detail), broken, result,
    !!end.lesson && h('div.learn', null, h('b', null, end.kind === 'strikes' ? 'The rule' : 'Next time'), h('p', null, end.lesson)),
    end.strikes.length > 0 && h('div', null, h('h4', null, 'Your strikes'), h('ol.plain', null, end.strikes.map((s) => h('li', null, `${s.violation.title} (${s.reason})`)))), facts, bar], null);
}
export function pausePanel(nav: Nav, close: () => void, replay: () => void, why = '') {
  panel('mid', 'Paused', [!!why && h('p', null, why), h('div.bar', null, h('button.primary', { onclick: () => closePanel() }, 'Keep flying'), h('button.wide', { onclick: () => { closePanel(true); replay(); } }, icon('replay'), 'Instant replay'), h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart'), h('button.wide', { onclick: () => { const e = plan.event; closePanel(true); nav.home(); if (e) nav.career(e); } }, plan.event ? 'Leave' : 'Home screen')), h('h3', null, 'Controls'), controls(nav.input, craftOf(plan.craft).kind === 'fpv')], close);
}
