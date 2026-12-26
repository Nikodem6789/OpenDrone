import './style.css';
import { Game } from './game';
import { Input } from './input';
import { album } from './album';
import { motors, startAudio } from './audio';
import { saveSettings, settings, speed, speedUnit } from './store';
import { region } from './sim/rules';
import { CRAFTS, craftOf, topSpeed } from './sim/craft';
import { MAPS, mapDef } from './sim/maps';
import { pictures } from './ui/pictures';
import { MODE_INFO, type Mode } from './sim/run';
import { DAILY_XP, daily, level } from './progress';
import { h, icon, view } from './ui/dom';
import { Hud } from './ui/hud';
import { MiniMap } from './ui/minimap';
import * as S from './ui/screens';

const app = document.getElementById('app')!;
const loading = h('div.loading', null, 'Getting ready…'); app.append(loading);

function start() {
  const canvas = h<'canvas'>('canvas.view'), input = new Input();
  let game: Game;
  try { game = new Game(canvas, input); }
  catch (e) { console.error(e); loading.textContent = 'This browser cannot show 3D graphics. Turn on hardware acceleration (WebGL), or try another browser.'; return; }
  const map = new MiniMap(), panels = h('div.panels'); S.setHost(panels);
  map.build(game.buildings, game.trees); game.onMap = () => map.build(game.buildings, game.trees);
  /** stale: the home screen shows an older choice of drone or map. */
  let flying = false, stale = true;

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
  let closeEnd = false;
  /** Building another map takes a moment, so say so first. */
  const load = (then: () => void) => { loading.classList.add('soft'); loading.textContent = `Loading ${mapDef(settings.map).name}…`; app.append(loading); requestAnimationFrame(() => setTimeout(() => { then(); loading.remove(); }, 30)); };
  const begin = () => { hud.closeReplay(true); game.reset(); map.setRegion(game.rulesOn ? game.region : null); game.running = true; app.dataset.screen = 'flight'; hud.begin(); resize(); resume(); };
  const replay = () => { if (!flying || game.replay) return; if (!game.over) pause(); else input.enabled = false; S.closePanel(true); hud.replay(); };
  const replayed = () => { if (!flying) return; if (game.over) { if (closeEnd) S.endPanel(nav, game.over, game, replay); } else if (game.airborne) { pause(); S.pausePanel(nav, resume, replay); } else resume(); };
  const nav: S.Nav = {
    fly() {
      flying = true; fullscreen(true); startAudio(); closeEnd = false;
      if (!game.needsLoad()) { begin(); return; }
      game.running = false; load(begin);
    },
    restart() { nav.fly(); },
    home() { flying = false; stale = true; game.running = false; input.enabled = false; hud.leave(); motors(0, 165, 1); app.dataset.screen = 'home'; label(); },
    changed() { stale = true; label(); hud.sync(); },
  };
  const hud = new Hud(game, input, map, {
    back: () => { if (game.airborne) { pause(); S.pausePanel(nav, resume, replay); } else nav.home(); },
    settings: () => { pause(); S.settingsPanel(nav, true, resume); },
    album: () => { pause(); void S.albumPanel(resume); },
    full: () => fullscreen(), replay, replayed,
  });
  game.onEnd = (e) => { input.enabled = false; hud.stopRecording(); hud.close(); closeEnd = true; S.endPanel(nav, e, game, replay); };
  input.onAction = (a) => {
    if (a === 'restart') { if (flying && !game.replay && (game.over || (settings.mode !== 'free' && !game.paused))) { S.closePanel(true); nav.restart(); } return; }
    if (game.replay) { if (a === 'pause' || a === 'replay') hud.closeReplay(); return; }
    if (a === 'replay') { if (input.enabled || (flying && game.over && closeEnd)) replay(); return; }
    if (a !== 'pause') { hud.action(a); return; }
    if (S.isOpen()) { if (!flying || !game.over) S.closePanel(); } else if (flying && !game.over) { pause(); S.pausePanel(nav, resume, replay); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && flying && !game.over && !game.replay && !S.isOpen()) { pause(); motors(0, 165, 1); S.pausePanel(nav, resume, replay); } });

  const regionL = h('span'), challenge = h('button.daily'), meL = h('span'), count = h('span'), name = h('h2.name'), facts = h('div.facts'), modes = h('div.modes', { role: 'group', 'aria-label': 'Game' }), worldL = h('p'), worlds = h('div', { role: 'group', 'aria-label': 'Map' });
  const label = () => {
    const c = craftOf(settings.craft), fact = (b: string, t: string) => h('span', null, h('b', null, b), ` ${t}`);
    regionL.textContent = !settings.rules ? 'No rules' : settings.region ? `${region(settings.region).name} rules` : 'Rules'; meL.textContent = `Level ${level()}`;
    count.textContent = c.maker === 'FPV' ? 'FPV drone' : c.maker; name.textContent = c.name; facts.replaceChildren(fact(speed(topSpeed(c)).replace('.0', ''), speedUnit()), fact(String(c.minutes), 'min'), fact(c.grams.toLocaleString(), 'g'));
    modes.replaceChildren(...(Object.keys(MODE_INFO) as Mode[]).map((m) => h('button', { 'aria-pressed': String(settings.mode === m), title: MODE_INFO[m].text, onclick: () => pick(() => { settings.mode = m; if (m === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.craft = 'fpv'; }) }, MODE_INFO[m].name)));
    worldL.textContent = mapDef(settings.map).name; worlds.replaceChildren(...MAPS.map((m) => h('button', { 'aria-pressed': String(settings.map === m.id), 'aria-label': m.name, title: m.name, onclick: () => pick(() => (settings.map = m.id)) }, h('img', { src: pictures[m.id], alt: '' }))));
    const d = daily(); challenge.classList.toggle('done', d.done); challenge.replaceChildren(icon(d.done ? 'check' : d.mode === 'stars' ? 'star' : 'flag'), h('span', null, h('small', null, d.done ? 'Today\'s challenge done' : `Today's challenge, +${DAILY_XP} XP`), h('b', null, `${MODE_INFO[d.mode].name} in ${mapDef(d.map).name}`), h('small', null, `Win silver with the ${craftOf(d.craft).name}`)));
  };
  /** A choice made on the home screen. Focus stays on the same button after the redraw. */
  const pick = (f: () => void) => { const e = document.activeElement, box = e?.parentElement, i = box ? [...box.children].indexOf(e!) : -1; f(); saveSettings(); nav.changed(); if (box?.isConnected) (box.children[i] as HTMLElement | undefined)?.focus({ preventScroll: true }); };
  const turn = (n: number) => pick(() => { const i = CRAFTS.findIndex((c) => c.id === settings.craft); settings.craft = CRAFTS[(i + n + CRAFTS.length) % CRAFTS.length].id; if (settings.mode === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.mode = 'free'; });
  challenge.onclick = () => { const d = daily(); Object.assign(settings, { mode: d.mode, map: d.map, craft: d.craft, unbreakable: false }); saveSettings(); label(); startAudio(); nav.fly(); };
  const fly = () => { startAudio(); if (settings.rules && !settings.region && settings.mode === 'free') S.regionPicker(nav, () => nav.fly()); else nav.fly(); };
  const fullB = h('button.fullb', { onclick: () => fullscreen() });
  const fullLabel = () => { const on = !!document.fullscreenElement; fullB.replaceChildren(icon(on ? 'unfull' : 'full'), on ? 'Exit full screen' : 'Full screen'); hud.full(on); };
  document.addEventListener('fullscreenchange', () => { leftFull = !document.fullscreenElement; fullLabel(); }); fullLabel();
  // Already opened from the Home Screen as an app: there is nothing left to hide.
  if (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) app.classList.add('installed');
  const home = h('main.home', null,
    h('div.htop', null, h('div.brand', null, icon('logo'), h('h1', null, 'OpenDrone')), h('button', { onclick: () => S.regionPicker(nav) }, icon('globe'), regionL), fullB),
    challenge,
    h('div.stage', null,
      h('div.hero', null,
        h('div.swap2', null, h('button', { 'aria-label': 'Previous drone', onclick: () => turn(-1) }, icon('chevron')), h('button', { 'aria-label': 'Next drone', onclick: () => turn(1) }, icon('chevron')), count),
        name, facts, modes,
        h('div.golaunch', null, h('button.flynow', { onclick: fly }, icon('up'), 'Fly'), h('button.setup', { onclick: () => { startAudio(); S.preflight(nav); } }, icon('sliders'), 'Flight setup'))),
      h('div.worlds', null, worldL, worlds)),
    h('nav.hbot', null, h('button', { onclick: () => S.academy(nav) }, icon('cap'), 'Academy'), h('button', { onclick: () => void S.albumPanel(() => {}) }, icon('album'), 'Album'), h('button', { onclick: () => S.mePanel() }, icon('person'), meL), h('button', { onclick: () => S.settingsPanel(nav, false, () => {}) }, icon('more'), 'Settings'),
      h('p.unofficial', null, 'Unofficial simulator. Not affiliated with Potensic or DJI.')));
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
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let last = performance.now(), rest = 0;
  const showHome = () => { stale = false; game.showHome(); resize(); };
  const loop = (t: number) => {
    const dt = Math.max(0, (t - last) / 1000); last = t;
    if (flying) { game.frame(dt); hud.update(Math.min(dt, 0.1)); }
    // The home screen draws at half speed to save battery, and waits while a panel covers it.
    else if (stale && !S.isOpen()) { if (game.needsLoad()) { stale = false; load(() => { if (!flying) showHome(); }); } else showHome(); }
    else if (!S.isOpen() && !game.needsLoad() && (rest += dt) > 0.03) { game.home(Math.min(rest, 0.1), still.matches, 0.42); rest = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  if (location.hash === '#debug') Object.assign(window, { game, hud, settings });
}
// Let the loading message appear before the heavy setup starts.
requestAnimationFrame(() => setTimeout(start, 30));
