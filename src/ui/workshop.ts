// The workshop: change parts and fine tuning while the drone itself turns beside the panel.
import { buildOf, saveBuild } from '../garage';
import { level } from '../progress';
import { CRAFTS, PAINTS, craftOf, type Craft } from '../sim/craft';
import { BATTERIES, DIALS, DIAL_MAX, DIAL_MIN, MOTORS, PROPS, isTuned, specs, stock, tuned, type Build, type Dial, type Specs } from '../sim/tune';
import { saveSettings, settings, speed, speedUnit } from '../store';
import { sfx } from '../audio';
import { h, icon, row, segmented, slider, toggle } from './dom';
import { closePanel, panel, type Nav } from './screens';

const DIAL_NAMES: Record<Dial, [string, string]> = { speed: ['Top speed', 'How fast it goes flat out'], climb: ['Climb', 'How fast it goes up and down'], punch: ['Acceleration', 'How hard it pulls away and brakes'], turn: ['Turning', 'How fast it spins around'], time: ['Flight time', 'How long a full battery lasts'] };
const SPECS: [keyof Specs, string, (v: number) => string][] = [
  ['speed', 'Top speed', (v) => `${speed(v).replace('.0', '')} ${speedUnit()}`], ['climb', 'Climb', (v) => `${speed(v).replace('.0', '')} ${speedUnit()}`], ['punch', 'Acceleration', (v) => `${v.toFixed(1)} m/s²`], ['turn', 'Turning', (v) => `${Math.round(v)}°/s`],
  ['time', 'Flight time', (v) => `${v < 10 ? v.toFixed(1).replace('.0', '') : Math.round(v)} min`], ['wind', 'Wind limit', (v) => `${speed(v).replace('.0', '')} ${speedUnit()}`], ['weight', 'Weight', (v) => `${Math.round(v).toLocaleString()} g`],
];
/** Swatches to paint the drone. */
export const paints = (done: () => void) => h('div.paints', { role: 'group', 'aria-label': 'Paint' }, PAINTS.map((q, i) => {
  const locked = q.level > level(); return h('button', { 'aria-pressed': String(settings.paint === i), disabled: locked, title: locked ? `${q.name}: reach level ${q.level}` : q.name, 'aria-label': locked ? `${q.name}, unlocks at level ${q.level}` : q.name, style: `--p:${q.color === null ? 'linear-gradient(135deg,#d4d7da 50%,#5a5e63 50%)' : '#' + q.color.toString(16).padStart(6, '0')}`, onclick: () => { settings.paint = i; saveSettings(); done(); } }, locked ? String(q.level) : '');
}));

/** Every number against the factory one. The bar grows to the right for more and to the left for less. */
function compare(base: Craft, b: Build) {
  const from = specs(base), to = specs(tuned(base, b));
  return h('div.versus', null, SPECS.map(([k, name, show]) => {
    const r = to[k] / from[k], x = Math.sign(r - 1) * Math.min(1, Math.abs(Math.log(r)) / Math.log(3)) ** 0.7 * 100, same = Math.abs(r - 1) < 0.005, good = k === 'weight' ? '' : r > 1 ? '.up' : '.down';
    return h('div.vs' + (same ? '' : good), null, h('span', null, name), h('div.vsb', null, h('i', { style: `left:${x < 0 ? 50 + x / 2 : 50}%;width:${same ? 0 : Math.abs(x) / 2}%` })), h('b', null, show(to[k])), h('small', null, same ? '' : `${r > 1 ? '+' : '-'}${Math.round(Math.abs(r - 1) * 100)}%`));
  }));
}

export function workshop(nav: Nav) {
  const id = settings.craft, base = craftOf(id), b = buildOf(id), numbers = h('div'), advice = h('p.fine0');
  const facts = () => {
    numbers.replaceChildren(compare(base, b)); const w = tuned(base, b).grams;
    advice.replaceChildren(base.grams < 250 && w >= 250 ? 'With these parts it weighs 250 g or more. Real rules are stricter for drones like that.' : isTuned(b) ? 'Tuned drones do not win medals. Games use the factory setup, unless you change that in Flight setup.' : '');
  };
  /** look: something you can see on the drone changed. */
  const change = (f: () => void, look = false, sound: 'snap' | 'tick' | null = 'snap') => { f(); saveBuild(id, b); facts(); if (sound) sfx(sound); if (look) nav.changed(); };
  const part = <K extends string>(name: string, list: Record<K, { name: string; text: string }>, get: () => K, set: (k: K) => void) => {
    const note = h('div.row-n', null, list[get()].text); return h('div.row.part', null, h('div', null, h('div.row-t', null, name), note), segmented((Object.keys(list) as K[]).map((k) => [k, list[k].name] as [K, string]), get, (k) => { change(() => set(k)); note.textContent = list[k].text; }));
  };
  const turn = (n: number) => () => { const i = CRAFTS.findIndex((c) => c.id === id); settings.craft = CRAFTS[(i + n + CRAFTS.length) % CRAFTS.length].id; if (settings.mode === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.mode = 'free'; saveSettings(); nav.changed(); workshop(nav); };
  facts();
  panel('drawer.shop', 'Workshop', [
    h('div.shoph', null, h('button', { 'aria-label': 'Previous drone', onclick: turn(-1) }, icon('chevron')), h('b', null, base.name), h('button', { 'aria-label': 'Next drone', onclick: turn(1) }, icon('chevron'))),
    numbers, advice,
    h('h3', null, 'Parts'),
    part('Motors', MOTORS, () => b.motors, (k) => (b.motors = k)), part('Propellers', PROPS, () => b.props, (k) => (b.props = k)), part('Battery', BATTERIES, () => b.battery, (k) => (b.battery = k)),
    base.guards ? row('Propeller guards', h('b', null, 'Built in'), 'It bounces off walls up to about 6 m/s') : row('Propeller guards', toggle('Propeller guards', () => b.guards, (v) => change(() => (b.guards = v), true)), 'Bounce off walls up to about 5 m/s. A little heavier and slower'),
    h('h3', null, 'Fine tuning'),
    ...DIALS.map((k) => row(DIAL_NAMES[k][0], slider(DIAL_NAMES[k][0], DIAL_MIN * 100, DIAL_MAX * 100, 5, () => Math.round(b.dials[k] * 100), (v) => change(() => (b.dials[k] = v / 100), false, null), (v) => `${v}%`), DIAL_NAMES[k][1])),
    h('h3', null, 'Paint'), paints(() => { nav.changed(); workshop(nav); }),
  ], () => {}, h('div.bar', null, h('button.wide', { onclick: () => { const g = stock(); Object.assign(b, g); change(() => {}, true); workshop(nav); } }, 'Factory setup'), h('button.primary', { onclick: () => { closePanel(true); nav.fly(); } }, icon('up'), 'Fly')));
}
