import './style.css';
import { Game } from './game';
import { Input } from './input';
import { album } from './album';
import { motors, startAudio } from './audio';
import { saveSettings, settings } from './store';
import { region } from './sim/rules';
import { drawBackdrop } from './render/backdrop';
import { h, icon } from './ui/dom';
import { Hud } from './ui/hud';
import { MiniMap } from './ui/minimap';
import * as S from './ui/screens';

const app = document.getElementById('app')!;
const loading = h('div.loading', null, 'Preparing the training area…'); app.append(loading);

function start() {
  const canvas = h<'canvas'>('canvas.view'), input = new Input();
  let game: Game;
  try { game = new Game(canvas, input); }
  catch (e) { console.error(e); loading.textContent = 'This browser cannot show 3D graphics. Turn on hardware acceleration (WebGL), or try another browser.'; return; }
  const map = new MiniMap(game.buildings, game.trees), panels = h('div.panels'); S.setHost(panels);
  let flying = false;

  const resume = () => { game.paused = false; input.release(); input.enabled = flying && !game.over; };
  const pause = () => { game.paused = true; input.enabled = false; input.release(); hud.close(); };
  const nav: S.Nav = {
    fly() { flying = true; game.thirdPerson = false; game.reset(); map.setRegion(game.region); game.running = true; app.dataset.screen = 'flight'; hud.begin(); resize(); resume(); startAudio(); },
    restart() { nav.fly(); },
    home() { flying = false; game.running = false; input.enabled = false; hud.leave(); motors(0, false, 1); app.dataset.screen = 'home'; label(); },
    changed() { label(); hud.sync(); },
  };
  const hud = new Hud(game, input, map, {
    back: () => { if (game.airborne) { pause(); S.pausePanel(nav, resume); } else nav.home(); },
    settings: () => { pause(); S.settingsPanel(nav, true, resume); },
    album: () => { pause(); void S.albumPanel(resume); },
  });
  game.onEnd = (e) => { input.enabled = false; hud.close(); S.endPanel(nav, e, game); };
  input.onAction = (a) => {
    if (a !== 'pause') { hud.action(a); return; }
    if (S.isOpen()) { if (!game.over) S.closePanel(); } else if (flying && !game.over) { pause(); S.pausePanel(nav, resume); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && flying && !game.over && !S.isOpen()) { pause(); motors(0, false, 1); S.pausePanel(nav, resume); } });

  const regionL = h('span'), craftL = h('span');
  const label = () => { regionL.textContent = settings.region ? `${region(settings.region).name} rules` : 'Choose a country'; craftL.textContent = settings.craft === 'fpv' ? 'FPV drone' : 'Atom 2'; };
  const home = h('main.home', null,
    h('div.htop', null, h('div.brand', null, icon('drone'), h('h1', null, 'OpenDrone')), h('button', { onclick: () => S.regionPicker(nav) }, icon('globe'), regionL)),
    h('div.hbot', null,
      h('nav', null, h('button', { onclick: () => S.academy(nav) }, icon('cap'), 'Academy'), h('button', { onclick: () => void S.albumPanel(() => {}) }, icon('album'), 'Album'), h('button', { onclick: () => S.mePanel() }, icon('person'), 'Me'), h('button', { onclick: () => S.settingsPanel(nav, false, () => {}) }, icon('more'), 'Settings')),
      h('div.go', null,
        h('button.link2', { title: 'Switch drone', onclick: () => { settings.craft = settings.craft === 'atom' ? 'fpv' : 'atom'; saveSettings(); label(); } }, icon('phone'), h('i.dash'), icon('remote'), h('i.dash'), icon('drone'), craftL, icon('chevron')),
        h('button.flynow', { onclick: () => { startAudio(); S.preflight(nav); } }, 'Fly Now', icon('arrow')))),
    h('p.unofficial', null, 'Unofficial simulator. Not affiliated with Potensic.'));
  home.style.setProperty('--bg', `url(${drawBackdrop(game.renderer)})`);
  app.replaceChildren(home, hud.el, panels, h('div.rotate', null, icon('phone'), h('p', null, 'Turn your phone sideways to fly')));
  app.dataset.screen = 'home'; label(); void album.list();

  const resize = () => game.resize(hud.feed.clientWidth, hud.feed.clientHeight);
  new ResizeObserver(resize).observe(hud.feed);
  let last = performance.now();
  const loop = (t: number) => {
    const dt = Math.max(0, (t - last) / 1000); last = t;
    if (flying) { game.frame(dt); hud.update(Math.min(dt, 0.1)); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  if (location.hash === '#debug') Object.assign(window, { game, hud, settings });
}
// Let the loading message appear before the heavy setup starts.
requestAnimationFrame(() => setTimeout(start, 30));
