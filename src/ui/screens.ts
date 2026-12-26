import { REGIONS, SIGHT_RANGE, region, type Region, type RegionId } from '../sim/rules';
import { ZONES } from '../sim/layout';
import { GRACE, MAX_STRIKES } from '../sim/referee';
import { album } from '../album';
import type { End, Game } from '../game';
import { dist, distUnit, saveSettings, settings, stats } from '../store';
import { h, icon, row, segmented, slider, toggle } from './dom';

export interface Nav { fly(): void; home(): void; restart(): void; changed(): void }
let host: HTMLElement; let onClose: () => void = () => {};
let lastFocus: Element | null = null;
export const setHost = (e: HTMLElement) => (host = e);
export const isOpen = () => !!host.firstChild;
export function closePanel(silent = false) { if (!isOpen()) return; host.replaceChildren(); (lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true }); if (!silent) onClose(); }
export function panel(cls: string, title: string, body: (Node | false | null)[], close: (() => void) | null = () => {}, footer: Node | false = false) {
  if (!isOpen()) lastFocus = document.activeElement;
  onClose = close ?? (() => {});
  const p = h('section.panel.' + cls, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 }, h('header', null, h('h2', null, title), close && h('button.x', { 'aria-label': 'Close', onclick: () => closePanel() }, icon('close'))), h('div.body', null, body), footer && h('footer', null, footer));
  host.replaceChildren(h('div.shade', { onclick: () => close && closePanel() }), p); p.focus({ preventScroll: true }); return p;
}

function rulesList(r: Region) {
  const li = (kind: 'law' | 'advice' | 'cap', head: string, text: string) => h('li', null, h('span.tag.' + kind, null, kind === 'law' ? 'Law' : kind === 'cap' ? 'Limit' : 'Advice'), h('div', null, h('b', null, head), h('p', null, text)));
  return h('ul.rules', null,
    li('law', `Max ${r.maxHeight} m high`, r.height),
    li('law', 'Keep it in sight', `You must see the drone directly. The simulator counts it as out of sight past ${SIGHT_RANGE} m, or behind a hill or building.`),
    r.people ? li(r.people.basis, 'People', r.people.text) : li('law', 'People', 'A drone under 250 g may fly near or over single people, but never over a crowd.'),
    r.property && li('law', 'Buildings', r.property.text),
    ZONES.map((q) => { const z = r.zones[q.id]; return z && li(z.ceiling ? 'cap' : z.basis, q.name, z.text); }),
    li('law', 'Before you fly for real', r.paperwork));
}
const source = (r: Region) => h('p.fine', null, `A teaching summary for drones under 250 g, checked December 2026. Distances to the airfield are shrunk to fit the map. Read the current rules at `, h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.authority), ' before a real flight.');

export function regionPicker(nav: Nav, then?: () => void) {
  panel('mid', 'Whose rules do you want to fly by?', [
    h('div.regions', null, REGIONS.map((r) => h('button' + (settings.region === r.id ? '.on' : ''), { onclick: () => { settings.region = r.id as RegionId; saveSettings(); nav.changed(); closePanel(true); then?.(); } }, h('b.code', null, r.code), h('span', null, h('b', null, r.name), h('small', null, `${r.authority}, max ${r.maxHeight} m`))))),
  ]);
}
export function preflight(nav: Nav) {
  if (settings.rules && !settings.region) { regionPicker(nav, () => preflight(nav)); return; }
  const r = region(settings.region ?? 'us'), fpv = settings.craft === 'fpv';
  const flag = (k: 'training' | 'rules' | 'beginner') => toggle({ training: 'Training', rules: 'Country rules', beginner: 'Beginner Mode' }[k], () => settings[k], (v) => { settings[k] = v; saveSettings(); nav.changed(); if (k !== 'beginner') preflight(nav); });
  panel('wide', 'Before you fly', [h('div.cols', null,
    h('div', null,
      h('div.crafts', { role: 'group', 'aria-label': 'Drone' }, ([['atom', 'Atom 2', 'Steady camera drone with GPS'], ['fpv', 'FPV', 'Fast freestyle drone for flips and tricks']] as const).map(([k, n, d]) => h('button', { 'aria-pressed': String(settings.craft === k), onclick: () => { settings.craft = k; saveSettings(); nav.changed(); preflight(nav); } }, h('b', null, n), h('small', null, d)))),
      row('Training', flag('training'), 'Tasks to complete, and tips about obstacles'),
      row('Country rules', flag('rules'), 'No-fly zones, height limits and strikes'),
      fpv ? row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { settings.acro = v; saveSettings(); }), 'Assisted levels itself and has one-button flips. Acro is full manual.') : row('Beginner Mode', flag('beginner'), 'Keeps you slow and within 30 m'),
      windRow(), h('h3', null, 'Controls'), controls(fpv)),
    h('div', null, settings.rules
      ? [h('div.colhead', null, h('h3', null, `${r.name} rules`), h('button.link', { onclick: () => regionPicker(nav, () => preflight(nav)) }, 'Change')), h('p.fine0', null, `Break a rule and you have ${GRACE} seconds to fix it. Too long or too often costs a strike. ${MAX_STRIKES} strikes and you start again.`), rulesList(r), source(r)]
      : [h('h3', null, 'Free flight'), h('p', null, 'No zones, limits or strikes. Crashing or hitting a person still ends the flight.'), h('p.fine', null, 'Real flights always have rules. Turn country rules on to practise them.')]))], () => {},
    h('button.primary', { onclick: () => { closePanel(true); nav.fly(); } }, 'Start flying', icon('arrow')));
}
const windRow = () => row('Wind', segmented([[0, 'None'], [3, 'Light'], [6, 'Fresh'], [9.5, 'Strong']], () => settings.wind, (v) => { settings.wind = v; saveSettings(); }));
const controls = (fpv: boolean) => {
  const m2 = settings.stickMode === 2, k = (a: string, b: string) => h('div.kv', null, h('span', null, a), h('kbd', null, b));
  return h('div.keys', null, k(m2 ? 'Up / down, turn' : 'Forward / back, turn', 'W S  A D'), k(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Arrow keys'), k(fpv ? 'Take off' : 'Take off / land', 'T'), fpv && k('Flip or roll', 'Shift + arrows'), fpv ? k('Assisted / Acro', 'F') : k('Return to home', 'H'), !fpv && k('Camera down / up', 'Q  E'), !fpv && k('Video / Normal / Sport', '1  2  3'), k('First / third person', 'V'), k('Photo or record', 'Space'), k('Pause', 'Esc'), k('Restart after a crash', 'R'));
};

export function settingsPanel(nav: Nav, inFlight: boolean, close: () => void, tab = 'Safety') {
  const save = (f: () => void) => { f(); saveSettings(); nav.changed(); }, u = () => distUnit(), m = (v: number) => `${dist(v)} ${u()}`, s = settings;
  const sw = (label: string, k: 'beginner' | 'training' | 'rules' | 'imperial' | 'tips' | 'grid' | 'sound' | 'sticks' | 'shadows', note?: string) => row(label, toggle(label, () => s[k], (v) => save(() => (s[k] = v))), note);
  const num = (label: string, k: 'rth' | 'maxHeight' | 'maxDistance' | 'gimbalSpeed' | 'sensitivity', a: number, b: number, st: number, show: (v: number) => string, note?: string) => row(label, slider(label, a, b, st, () => s[k], (v) => save(() => (s[k] = v)), show), note);
  const pages: Record<string, () => (Node | false)[]> = {
    Safety: () => [h('h4', null, 'Flight'), sw('Beginner Mode', 'beginner', '30 m radius, 30 m height, Video Mode only'), h('h4', null, 'Return to Home'), num('Return height', 'rth', 20, 120, 5, m, 'Set this above the tallest obstacle'), h('h4', null, 'Virtual fence'), num('Max height', 'maxHeight', 20, 200, 5, m), num('Max distance', 'maxDistance', 50, 600, 10, m), h('h4', null, 'General'), sw('Imperial units', 'imperial'), sw('Flight safety tips', 'tips')],
    Control: () => [row('Stick mode', segmented([[2, 'Mode 2'], [1, 'Mode 1']], () => s.stickMode, (v) => save(() => (s.stickMode = v as 1 | 2))), 'Mode 2: height on the left stick. Mode 1: height on the right.'), num('Stick sensitivity', 'sensitivity', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`), num('Gimbal speed', 'gimbalSpeed', 10, 90, 5, (v) => `${v}°/s`), sw('On-screen sticks', 'sticks'), h('h4', null, 'Keyboard'), controls(s.craft === 'fpv'), h('p.fine', null, 'A gamepad works too: sticks to fly, triggers for the camera, bottom button to take off or land, right button to return home.')],
    Camera: () => [sw('Grid lines', 'grid')],
    Simulator: () => [!inFlight && sw('Training', 'training', 'Tasks to complete, and tips about obstacles'), !inFlight && sw('Country rules', 'rules', 'No-fly zones, height limits and strikes'), windRow(), row('Battery drain', segmented([[1, 'Real'], [4, '4x faster']], () => s.drain, (v) => save(() => (s.drain = v))), '4x is good for practising low-battery returns'), sw('Sound', 'sound'), sw('Shadows', 'shadows', 'Turn off if flying is choppy, then reload the page')],
    About: () => [h('p', null, 'OpenDrone is an unofficial simulator. It is not made or approved by Potensic. Speeds and limits for the Atom 2 come from its user manual. Acceleration and handling are estimates.'), h('p', null, 'The FPV drone is a generic one.')],
  };
  panel('side', 'Settings', [h('div.tabs', null, h('nav', null, Object.keys(pages).map((t) => h('button', { 'aria-pressed': String(t === tab), onclick: () => settingsPanel(nav, inFlight, close, t) }, t))), h('div.page', null, pages[tab](), inFlight && h('div.ends', null, h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart flight'))))], close);
}
export function academy(nav: Nav, id: RegionId = settings.region ?? 'us') {
  const r = region(id);
  panel('wide', 'Academy', [h('div.cols', null,
    h('div', null, h('h3', null, 'Country rules'), segmented(REGIONS.map((q) => [q.id, q.code] as [RegionId, string]), () => id, (v) => academy(nav, v)), h('h4', null, r.name), rulesList(r), source(r)),
    h('div', null, h('h3', null, 'Atom 2 basics'), h('ul.plain', null,
      ...['Video Mode flies at 6 m/s, Normal at 10 and Sport at 16. The faster you go, the longer it takes to stop.', 'Let go of the sticks and the drone brakes and holds its position.', 'Return to home climbs to your return height, flies straight back and lands. It will not steer around obstacles.', 'At 20% battery the drone heads home by itself. At 7% it lands wherever it is.', 'Watch the attitude indicator. Red means it is leaning hard, usually because of wind.'].map((t) => h('li', null, t))),
      h('h3', null, 'FPV basics'), h('ul.plain', null, ...['There is no GPS hold. Let go of the sticks and the drone keeps gliding. To stop, lean back the other way.', 'Flips and rolls: Shift and an arrow key, the flip buttons, or the gamepad D-pad. Press again near the end for a double.', 'In Acro the drone never levels itself. Push the right stick over and hold it to flip or roll. Cut the throttle while upside down.', 'Power loop: gain speed, throttle up and pull back all the way round.', 'Split-S: half roll, then pull back to dive out the other way.', 'Chain tricks within 4 seconds for up to 5x points. Rings, the concrete building and the containers all count as gaps.'].map((t) => h('li', null, t))), h('h3', null, 'Controls'), controls(settings.craft === 'fpv')))]);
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
export function mePanel() {
  const kv = (a: string, b: string) => h('div.stat', null, h('b', null, b), h('span', null, a));
  panel('mid', 'Flight records', [h('div.stats', null, kv('Flights', String(stats.flights)), kv('Time in the air', `${Math.floor(stats.seconds / 60)} min`), kv('Distance', settings.imperial ? `${(stats.metres / 1609).toFixed(1)} mi` : `${(stats.metres / 1000).toFixed(1)} km`), kv('Clean landings', String(stats.clean)), kv('Crashes', String(stats.crashes)), kv('Tricks', String(stats.tricks)), kv('Best trick score', stats.best.toLocaleString()))]);
}
export function endPanel(nav: Nav, end: End, g: Game) {
  const t = `${Math.floor(g.flightTime / 60)}:${String(Math.floor(g.flightTime % 60)).padStart(2, '0')}`;
  panel('mid.over', 'Game over', [h('h3', null, end.title), h('p', null, end.detail), h('div.learn', null, h('b', null, end.kind === 'strikes' ? 'The rule' : 'Next time'), h('p', null, end.lesson)),
    end.strikes.length > 0 && h('div', null, h('h4', null, 'Your strikes'), h('ol.plain', null, end.strikes.map((s) => h('li', null, `${s.violation.title} (${s.reason})`)))),
    h('p.fine', null, `Flight time ${t}. Distance ${dist(g.travelled)} ${distUnit()}.${g.tasks.length ? ` Training ${g.tasks.filter((q) => q.done).length} of ${g.tasks.length}.` : ''}${g.isFpv ? ` Trick score ${g.tricks.score.toLocaleString()}.` : ''}`),
    h('div.bar', null, h('button.primary', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart'), h('button.wide', { onclick: () => { closePanel(true); preflight(nav); } }, 'Change setup'), h('button.wide', { onclick: () => { closePanel(true); nav.home(); } }, 'Home screen'))], null);
}
export function pausePanel(nav: Nav, close: () => void) {
  panel('mid', 'Paused', [h('div.bar', null, h('button.primary', { onclick: () => closePanel() }, 'Keep flying'), h('button.wide', { onclick: () => { closePanel(true); nav.restart(); } }, 'Restart'), h('button.wide', { onclick: () => { closePanel(true); nav.home(); } }, 'Home screen')), h('h3', null, 'Controls'), controls(settings.craft === 'fpv')], close);
}
