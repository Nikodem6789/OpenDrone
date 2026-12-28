// The gap hunt: what you have found on every map, and what is still out there.
import { GAP_XP, foundOn, isFound, openings } from '../gaps';
import { MAPS } from '../sim/maps';
import { settings } from '../store';
import { h, icon } from './dom';
import { pictures } from './pictures';
import { panel, type Nav } from './screens';

export function gapPanel(nav: Nav) {
  const maps = [...MAPS].sort((a, b) => Number(b.id === settings.map) - Number(a.id === settings.map));
  panel('large', 'Gap hunt', [h('p', null, `Every map has openings to fly through: windows, tunnels, arches and stranger things. Find them with any FPV drone. Each new one gives ${GAP_XP} XP, and the map shows the ones you have not found yet.`), ...maps.map((m) => { const l = openings(m.id), n = foundOn(m.id); return h('section.hunt', null, h('img', { src: pictures[m.id], alt: '' }), h('div', null, h('h3', null, m.name, h('b', null, n === l.length ? 'All found' : `${n} of ${l.length}`)), h('ul', null, l.map((o) => h('li' + (isFound(m.id, o.name) ? '.on' : ''), null, isFound(m.id, o.name) && icon('check'), o.name))))); })], () => nav.closed());
}
