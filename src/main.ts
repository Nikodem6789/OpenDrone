import './style.css';
import { Game } from './game';
import { Input } from './input';
import { album } from './album';
import { motors, startAudio } from './audio';
import { saveSettings, settings } from './store';
import { region } from './sim/rules';
import { drawBackdrop } from './render/backdrop';
import { h, icon, view } from './ui/dom';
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

  /** Hide the browser bars, and turn sideways where the browser allows it. Phones also do this when a flight starts, unless you left full screen yourself. */
  let leftFull = false;
  const fullscreen = (auto = false) => {
    if (auto && (leftFull || !matchMedia('(pointer: coarse)').matches)) return;
    if (document.fullscreenElement) { if (!auto) void document.exitFullscreen(); return; }
    const refused = () => {
      if (auto) return;
      const fly = flying && !game.over; if (fly) pause();
      S.panel('mid', 'Full screen is not available here', [h('p', null, matchMedia('(pointer: coarse)').matches ? 'On an iPhone, open this page in Safari, tap Share, then Add to Home Screen. Opening it from there fills the whole screen.' : 'Open the page in its own browser tab and try again, or press F11.')], () => { if (fly) resume(); });
    };
    if (!document.fullscreenEnabled) { refused(); return; }
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape').catch(() => { /* this device cannot lock its rotation */ }), refused);
  };
  const resume = () => { game.paused = false; input.release(); input.enabled = flying && !game.over; };
  const pause = () => { game.paused = true; input.enabled = false; input.release(); hud.close(); };
  const nav: S.Nav = {
    fly() { flying = true; game.thirdPerson = false; game.reset(); map.setRegion(settings.rules ? game.region : null); game.running = true; app.dataset.screen = 'flight'; hud.begin(); resize(); resume(); startAudio(); fullscreen(true); },
    restart() { nav.fly(); },
    home() { flying = false; game.running = false; input.enabled = false; hud.leave(); motors(0, false, 1); app.dataset.screen = 'home'; label(); },
    changed() { label(); hud.sync(); },
  };
  const hud = new Hud(game, input, map, {
    back: () => { if (game.airborne) { pause(); S.pausePanel(nav, resume); } else nav.home(); },
    settings: () => { pause(); S.settingsPanel(nav, true, resume); },
    album: () => { pause(); void S.albumPanel(resume); },
    full: () => fullscreen(),
  });
  game.onEnd = (e) => { input.enabled = false; hud.close(); S.endPanel(nav, e, game); };
  input.onAction = (a) => {
    if (a === 'restart') { if (flying && game.over && !game.falling) { S.closePanel(true); nav.restart(); } return; }
    if (a !== 'pause') { hud.action(a); return; }
    if (S.isOpen()) { if (!game.over) S.closePanel(); } else if (flying && !game.over) { pause(); S.pausePanel(nav, resume); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && flying && !game.over && !S.isOpen()) { pause(); motors(0, false, 1); S.pausePanel(nav, resume); } });

  const regionL = h('span'), craft = h('div.pick', { role: 'group', 'aria-label': 'Drone' });
  const label = () => { regionL.textContent = !settings.rules ? 'Free flight, no rules' : settings.region ? `${region(settings.region).name} rules` : 'Choose a country'; craft.replaceChildren(...([['atom', 'Atom 2'], ['fpv', 'FPV']] as const).map(([k, n]) => h('button', { 'aria-pressed': String(settings.craft === k), onclick: () => { settings.craft = k; saveSettings(); label(); } }, n))); };
  const fullB = h('button.fullb', { onclick: () => fullscreen() });
  const fullLabel = () => { const on = !!document.fullscreenElement; fullB.replaceChildren(icon(on ? 'unfull' : 'full'), on ? 'Exit full screen' : 'Full screen'); hud.full(on); };
  document.addEventListener('fullscreenchange', () => { leftFull = !document.fullscreenElement; fullLabel(); }); fullLabel();
  // Already opened from the Home Screen as an app: there is nothing left to hide.
  if (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) app.classList.add('installed');
  const home = h('main.home', null,
    h('div.htop', null, h('div.brand', null, icon('drone'), h('h1', null, 'OpenDrone')), h('button', { onclick: () => S.regionPicker(nav) }, icon('globe'), regionL), fullB),
    h('div.hbot', null,
      h('nav', null, h('button', { onclick: () => S.academy(nav) }, icon('cap'), 'Academy'), h('button', { onclick: () => void S.albumPanel(() => {}) }, icon('album'), 'Album'), h('button', { onclick: () => S.mePanel() }, icon('person'), 'Me'), h('button', { onclick: () => S.settingsPanel(nav, false, () => {}) }, icon('more'), 'Settings')),
      h('div.go', null,
        h('div.link2', { 'aria-hidden': 'true' }, icon('phone'), h('i.dash'), icon('remote'), h('i.dash'), icon('drone'), h('span', null, 'Connected')), craft,
        h('button.flynow', { onclick: () => { startAudio(); S.preflight(nav); } }, 'Fly Now', icon('arrow')))),
    h('p.unofficial', null, 'Unofficial simulator. Not affiliated with Potensic.'));
  home.style.setProperty('--bg', `url(${drawBackdrop(game.renderer)})`);
  app.replaceChildren(home, hud.el, panels);
  app.dataset.screen = 'home'; label(); void album.list();

  const resize = () => game.resize(hud.feed.clientWidth, hud.feed.clientHeight);
  // An upright phone gets the same sideways layout, turned a quarter turn, so rotation lock is no problem.
  const arrange = () => {
    const w = innerWidth, t = innerHeight, turned = t > w && w <= 760, [W, H] = turned ? [t, w] : [w, t];
    view.turned = turned; app.classList.toggle('turned', turned); app.classList.toggle('compact', H <= 500); app.classList.toggle('narrow', W < 720);
    app.style.width = `${W}px`; app.style.height = `${H}px`; app.style.transform = turned ? `translateX(${w}px) rotate(90deg)` : '';
  };
  arrange(); addEventListener('resize', arrange);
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
