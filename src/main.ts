import './style.css';
import { Game } from './game';
import { Input } from './input';
import { album } from './album';
import { onSfx, quiet, sfx, startAudio } from './audio';
import { saveSettings, settings, speed, speedUnit, stats } from './store';
import { region } from './sim/rules';
import { CRAFTS, craftOf, topSpeed } from './sim/craft';
import { MAPS, mapDef } from './sim/maps';
import { pictures } from './ui/pictures';
import { applyTheme, isDark, onDeviceTheme } from './ui/theme';
import { MODE_INFO, type Mode } from './sim/run';
import { DAILY_XP, daily, level } from './progress';
import { h, icon, view } from './ui/dom';
import { Focus } from './ui/focus';
import { Hud } from './ui/hud';
import { MiniMap } from './ui/minimap';
import * as S from './ui/screens';
import { workshop } from './ui/workshop';
import { Repair } from './ui/repair';
import { myCraft } from './garage';
import { plan } from './plan';
import { careerPanel } from './ui/career';
import { built, challenge as dare } from './ui/mytracks';
import { Builder } from './sim/build';
import { unpack } from './share';
import { LESSONS, eventOf } from './sim/events';
import { lessonPage } from './ui/school';
import { installed, keepCopy } from './install';
import { gapPanel } from './ui/gaps';
import { dayPage, inRow, sketch } from './ui/today';
import { dayEvent, flewOn, streak, today } from './today';
import { foundOn, openings } from './gaps';
import { starsTotal } from './career';

const app = document.getElementById('app')!;
const loading = h('div.loading', null, 'Getting ready…'); app.append(loading);
const stop = (why: string) => loading.replaceChildren(h('p', null, why), h('button', { onclick: () => location.reload() }, 'Load the game again'));

function start() {
  const canvas = h<'canvas'>('canvas.view'), input = new Input();
  let game: Game;
  try { game = new Game(canvas, input); }
  catch (e) { console.error(e); stop('This browser is not showing 3D graphics. Turn on hardware acceleration (WebGL) in its settings, or wait two minutes if it just stopped.'); return; }
  const map = new MiniMap(), panels = h('div.panels'), drawMap = () => map.build(game.buildings, game.trees); S.setHost(panels);
  drawMap(); game.onMap = drawMap;
  /** stale: the home screen shows an older choice of drone or map. */
  let flying = false, stale = true;

  /** Hide the browser bars, and turn sideways if that setting is on and the browser allows it. Phones also do this when a flight starts, unless you left full screen yourself. */
  let leftFull = false;
  const rotation = () => {
    const o = screen.orientation as unknown as { lock?(o: string): Promise<void>; unlock?(): void } | undefined; if (!document.fullscreenElement) return;
    if (settings.sideways) void o?.lock?.('landscape').catch(() => { /* this device cannot lock its rotation */ }); else o?.unlock?.();
  };
  const fullscreen = (auto = false) => {
    if (auto && (leftFull || !matchMedia('(pointer: coarse)').matches)) return;
    if (document.fullscreenElement) { if (!auto) void document.exitFullscreen(); return; }
    const refused = () => {
      if (auto) return;
      const fly = flying && !game.over; if (fly) pause();
      S.panel('mid', 'Full screen is not available here', [h('p', null, matchMedia('(pointer: coarse)').matches ? 'On an iPhone, open this page in Safari, tap Share, then Add to Home Screen. Opening it from there fills the whole screen.' : 'Open the page in its own browser tab and try again, or press F11.')], () => { if (fly) resume(); });
    };
    if (!document.fullscreenEnabled) { refused(); return; }
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(rotation, refused);
  };
  const resume = () => { game.paused = false; input.tilt.center(); input.release(); input.enabled = flying && !game.over; };
  const pause = () => { game.paused = true; input.enabled = false; input.release(); hud.close(); };
  let closeEnd = false;
  /** Building another map takes a moment, so say so first. */
  const load = (then: () => void) => { loading.classList.add('soft'); loading.textContent = `Loading ${mapDef(plan.map).name}…`; app.append(loading); requestAnimationFrame(() => setTimeout(() => { then(); loading.remove(); }, 30)); };
  const zones = () => map.setRegion(game.rulesOn ? game.region : null);
  const begin = () => { hud.closeReplay(true); game.reset(); zones(); game.running = true; app.dataset.screen = 'flight'; hud.begin(); resize(); resume(); sfx('plug'); };
  const replay = () => { if (!flying || game.replay) return; if (!game.over) pause(); else input.enabled = false; S.closePanel(true); hud.replay(); };
  const replayed = () => { if (!flying) return; if (game.over) { if (closeEnd) S.endPanel(nav, game.over, game, replay); } else if (game.airborne) { pause(); S.pausePanel(nav, resume, replay); } else resume(); };
  /** The workbench takes over the picture until the drone is mended or you walk away. */
  let bench: Repair | null = null;
  const openBench = (landed: boolean) => {
    if (bench) return; input.enabled = false; input.release(); hud.close(); quiet(); game.paused = true; app.dataset.screen = 'bench'; const shut = () => { bench?.close(); bench = null; app.dataset.screen = 'flight'; resize(); }, leave = () => { shut(); if (landed) resume(); else if (game.over) S.endPanel(nav, game.over, game, replay); };
    try { bench = new Repair(game, landed, {
      fly(d) { shut(); if (landed) { game.mend(d); resume(); return; } hud.closeReplay(true); closeEnd = false; game.reset(d); game.running = true; hud.begin(); resume(); sfx('plug'); },
      leave,
    }); } catch (e) { console.error(e); leave(); hud.toast('The workbench did not open'); return; }
    app.append(bench.el); resize();
  };
  const leaveBench = () => bench?.el.querySelector<HTMLElement>('.back')?.click();
  const nav: S.Nav = {
    input,
    fly() {
      if (settings.tilt) void input.tilt.start(); flying = true; fullscreen(true); startAudio(); closeEnd = false;
      if (!game.needsLoad()) { begin(); return; }
      game.running = false; load(begin);
    },
    restart() { nav.fly(); },
    repair() { openBench(false); },
    workshop() { if (flying) nav.home(); workshop(nav); },
    closed() { if (flying && game.over && closeEnd) S.endPanel(nav, game.over, game, replay); },
    career(e) { if (e?.kind === 'race' && e.day) dayPage(nav, e.day); else careerPanel(nav); },
    home() { plan.event = null; flying = false; stale = true; game.running = false; input.enabled = false; hud.leave(); quiet(); app.dataset.screen = 'home'; label(); },
    changed() { stale = true; theme(); arrange(); rotation(); label(); hud.sync(); },
  };
  const hud = new Hud(game, input, map, {
    back: () => { if (game.mission instanceof Builder) { pause(); built(nav, game.mission, resume); } else if (game.airborne || game.mission) { pause(); S.pausePanel(nav, resume, replay); } else nav.home(); },
    settings: (tab) => { pause(); S.settingsPanel(nav, true, resume, tab); },
    album: () => { pause(); void S.albumPanel(resume); },
    full: () => fullscreen(), replay, replayed, repair: () => openBench(true),
    built: () => { if (!(game.mission instanceof Builder)) return; pause(); built(nav, game.mission, resume); },
  });
  game.onEnd = (e) => { input.enabled = false; hud.stopRecording(); hud.close(); closeEnd = true; S.endPanel(nav, e, game, replay); };
  input.onAction = (a) => {
    if (bench) { if (a === 'pause') leaveBench(); return; }
    if (a === 'restart') { if (flying && !game.replay && (game.over || (plan.mode !== 'free' && !game.paused))) { if (game.mission && !game.over) { game.retry(); return; } S.closePanel(true); nav.restart(); } return; }
    if (game.replay) { if (a === 'pause' || a === 'replay') hud.closeReplay(); return; }
    if (a === 'replay') { if (input.enabled || (flying && game.over && closeEnd)) replay(); return; }
    if (a !== 'pause') { hud.action(a); return; }
    if (S.isOpen()) panels.querySelector<HTMLElement>('.panel header .x')?.click(); else if (flying && !game.over) { pause(); S.pausePanel(nav, resume, replay); }
  };
  // Menus with a controller or the arrow keys: the focus moves over whatever is on top.
  const focus = new Focus(() => bench?.el ?? panels.querySelector<HTMLElement>('.panel') ?? (game.replay ? hud.el.querySelector<HTMLElement>('.rbar') : flying ? null : home)), open = () => panels.querySelector<HTMLElement>('.panel');
  input.onMenu = (m, keys) => {
    if (m === 'press' || m === 'release') { if (m === 'press') startAudio(); focus.press(m === 'press'); }
    else if (m === 'back') { if (bench) leaveBench(); else if (open()) open()!.querySelector<HTMLElement>('header .x')?.click(); else if (game.replay) hud.closeReplay(); }
    else if (m === 'start') { if (open() && game.paused && !bench) open()!.querySelector<HTMLElement>('header .x')?.click(); }
    else { focus.move(m); if (!keys) sfx('tick'); }
  };
  input.onSticks = (l, r, dt) => {
    const rub = !!focus.now?.matches('[data-stick]'), v = rub ? l : r; if (bench) bench.el.dispatchEvent(new CustomEvent('stick', { detail: v })); else { const b = open()?.querySelector('.body'); if (b && Math.abs(r.y) > 0.1) b.scrollTop -= r.y * 1100 * dt; } return rub;
  };
  input.onSource = () => { app.classList.toggle('pad', input.source === 'pad'); hud.sync(); };
  onSfx((n, k) => input.feel(n, k));
  const away = (why?: string) => { if (flying && !bench && !game.over && !game.replay && !S.isOpen()) { pause(); quiet(); S.pausePanel(nav, resume, replay, why); } };
  input.onGone = () => away('Your controller has disconnected. Connect it again, or go on without it.');
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  // Phones empty the graphics chip when they need its memory, mostly while another app is in front. The browser brings it back, usually within a second.
  let stuck = 0;
  game.onChip = (gone) => {
    clearTimeout(stuck); if (!gone) { loading.remove(); drawMap(); zones(); bench?.bake(); return; }
    away(); loading.classList.add('soft'); loading.textContent = 'Getting the picture back…'; app.append(loading);
    stuck = window.setTimeout(stop, 8000, 'The graphics chip has stopped.');
  };

  const regionL = h('span'), challenge = h('button.daily'), meL = h('span'), count = h('span'), name = h('h2.name'), facts = h('div.facts'), modes = h('div.modes', { role: 'group', 'aria-label': 'Game' }), worldL = h('p'), worlds = h('div', { role: 'group', 'aria-label': 'Map' });
  const label = () => {
    const c = settings.mode === 'free' || !settings.factory ? myCraft(settings.craft) : craftOf(settings.craft), fact = (b: string, t: string) => h('span', null, h('b', null, b), ` ${t}`);
    careerL.replaceChildren(icon('star'), String(starsTotal())); regionL.textContent = !settings.rules ? 'No rules' : settings.region ? `${region(settings.region).name} rules` : 'Rules'; meL.textContent = `Level ${level()}`;
    count.textContent = c.maker === 'FPV' ? 'FPV drone' : c.maker; name.textContent = c.name; facts.replaceChildren(fact(speed(topSpeed(c)).replace('.0', ''), speedUnit()), fact(String(c.minutes), 'min'), fact(c.grams.toLocaleString(), 'g'));
    modes.replaceChildren(...(Object.keys(MODE_INFO) as Mode[]).map((m) => h('button', { 'aria-pressed': String(settings.mode === m), title: MODE_INFO[m].text, onclick: () => pick(() => { settings.mode = m; if (m === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.craft = 'fpv'; }) }, MODE_INFO[m].name)));
    worldL.replaceChildren(mapDef(settings.map).name, h('button.gapb', { title: 'Gap hunt', onclick: () => { startAudio(); gapPanel(nav); } }, icon('view'), `${foundOn(settings.map)}/${openings(settings.map).length}`, h('span', null, 'gaps'))); worlds.replaceChildren(...MAPS.map((m) => h('button', { 'aria-pressed': String(settings.map === m.id), 'aria-label': m.name, title: m.name, onclick: () => pick(() => (settings.map = m.id)) }, h('img', { src: pictures[m.id], alt: '' }))));
    const d = daily(), fresh1 = !stats.flights && !starsTotal(); challenge.classList.toggle('done', d.done); challenge.dataset.first = fresh1 ? '1' : ''; if (fresh1) { challenge.replaceChildren(icon('cap'), h('span', null, h('small', null, 'New here?'), h('b', null, 'Learn to fly in two minutes'), h('small', null, 'Your first lesson, one stick at a time'))); return; }
    // The track of the day comes first, then the smaller challenge, and in the end what you have done.
    const e = dayEvent(today()), flew = !!flewOn(today())?.fresh, n = streak(); challenge.dataset.day = !flew || d.done ? '1' : ''; if (challenge.dataset.day) { challenge.classList.toggle('done', flew); challenge.replaceChildren(h('span.shape', { html: sketch(e.track) }), h('span', null, h('small', null, flew ? 'All done for today' : 'Track of the day'), h('b', null, flew ? inRow(n) : mapDef(e.map).name), h('small', null, flew ? 'There is a new track tomorrow' : n ? `Fly it for ${n + 1} days in a row` : `With the ${craftOf(e.craft).name}`))); return; }
    challenge.replaceChildren(icon(d.done ? 'check' : d.mode === 'stars' ? 'star' : 'flag'), h('span', null, h('small', null, d.done ? 'Today\'s challenge done' : `Today's challenge, +${DAILY_XP} XP`), h('b', null, `${MODE_INFO[d.mode].name} in ${mapDef(d.map).name}`), h('small', null, `Win silver with the ${craftOf(d.craft).name}`)));
  };
  /** A choice made on the home screen. Focus stays on the same button after the redraw. */
  const pick = (f: () => void) => { const e = document.activeElement, box = e?.parentElement, i = box ? [...box.children].indexOf(e!) : -1; f(); saveSettings(); nav.changed(); if (box?.isConnected) (box.children[i] as HTMLElement | undefined)?.focus({ preventScroll: true }); };
  const turn = (n: number) => pick(() => { const i = CRAFTS.findIndex((c) => c.id === settings.craft); settings.craft = CRAFTS[(i + n + CRAFTS.length) % CRAFTS.length].id; if (settings.mode === 'tricks' && craftOf(settings.craft).kind !== 'fpv') settings.mode = 'free'; });
  challenge.onclick = () => { if (challenge.dataset.first) { startAudio(); lessonPage(nav, LESSONS[0]); return; } if (challenge.dataset.day) { dayPage(nav); return; } const d = daily(); Object.assign(settings, { mode: d.mode, map: d.map, craft: d.craft, unbreakable: false, factory: true }); saveSettings(); label(); startAudio(); nav.fly(); };
  const careerL = h('span');
  const fly = () => { startAudio(); if (settings.rules && !settings.region && settings.mode === 'free') S.regionPicker(nav, () => nav.fly()); else nav.fly(); };
  const themeB = h('button.theme', { onclick: () => { settings.theme = isDark() ? 'light' : 'dark'; saveSettings(); theme(); } });
  const theme = () => { applyTheme(); const t = isDark() ? 'Light mode' : 'Dark mode'; themeB.replaceChildren(icon(isDark() ? 'sun' : 'moon'), t); themeB.title = t; themeB.setAttribute('aria-label', t); };
  theme(); onDeviceTheme(theme);
  const fullB = h('button.fullb', { onclick: () => fullscreen() });
  const fullLabel = () => { const on = !!document.fullscreenElement; fullB.replaceChildren(icon(on ? 'unfull' : 'full'), on ? 'Exit full screen' : 'Full screen'); fullB.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); hud.full(on); };
  // In full screen, Escape should pause the game. Without the lock it would close full screen instead; holding it still does.
  document.addEventListener('fullscreenchange', () => { leftFull = !document.fullscreenElement; fullLabel(); if (!leftFull) void (navigator as unknown as { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape']).catch(() => {}); }); fullLabel();
  // Already opened from the Home Screen or in the Android app: there is nothing left to hide.
  if (installed()) app.classList.add('installed');
  keepCopy();
  const home = h('main.home', null,
    h('div.htop', null, h('div.brand', null, icon('logo'), h('h1', null, 'OpenDrone')), h('button', { onclick: () => S.regionPicker(nav) }, icon('globe'), regionL), themeB, fullB),
    challenge,
    h('div.stage', null,
      h('div.hero', null,
        h('div.swap2', null, h('button', { 'aria-label': 'Previous drone', onclick: () => turn(-1) }, icon('chevron')), h('button', { 'aria-label': 'Next drone', onclick: () => turn(1) }, icon('chevron')), count),
        name, facts, modes,
        h('div.golaunch', null, h('button.flynow', { onclick: fly }, icon('up'), 'Fly'), h('button.setup.career1', { onclick: () => nav.career() }, icon('flag'), h('span', null, 'Career'), careerL), h('button.setup.presets', { 'aria-label': 'Flight setup', title: 'Flight setup', onclick: () => { startAudio(); S.preflight(nav); } }, icon('sliders'), h('span', null, 'Flight setup')))),
      h('div.worlds', null, worldL, worlds)),
    h('nav.hbot', null, h('button', { onclick: () => { startAudio(); nav.workshop(); } }, icon('tool'), 'Workshop'), h('button', { onclick: () => S.academy(nav) }, icon('cap'), 'Handbook'), h('button', { onclick: () => void S.albumPanel(() => {}) }, icon('album'), 'Album'), h('button', { onclick: () => S.mePanel() }, icon('person'), meL), h('button', { onclick: () => S.settingsPanel(nav, false, () => {}) }, icon('more'), 'Settings'),
      h('p.unofficial', null, 'Unofficial simulator. Not affiliated with Potensic or DJI.')));
  app.replaceChildren(home, hud.el, panels, loading);
  app.dataset.screen = 'home'; label(); void album.list();
  /** A link from a friend: the address holds the track and the flight. */
  const guest = () => { if (!location.hash.startsWith('#go=')) return; const s = unpack(location.hash); history.replaceState(null, '', location.pathname + location.search); if (flying) nav.home(); if (s) dare(nav, s); else S.panel('mid', 'This link does not work', [h('p', null, 'Part of it is missing. Ask your friend to send it again, and copy all of it.')], () => {}); };
  addEventListener('hashchange', guest); guest();

  const resize = () => { const w = hud.feed.clientWidth, t = hud.feed.clientHeight; game.resize(w, t); bench?.size(w, t, w < t * 1.05); };
  // The layout follows the shape of the window: tall, compact (a phone on its side) or full.
  // Below the smallest size a layout fits in, the whole app is drawn smaller instead of overlapping.
  let tall = false;
  const arrange = () => {
    const iw = Math.max(1, innerWidth), ih = Math.max(1, innerHeight), turned = settings.sideways && ih > iw && iw <= 760, [w, t] = turned ? [ih, iw] : [iw, ih]; tall = w < t * 1.05 && w < 1000;
    const k = Math.min(1, tall ? w / 340 : w / 640, tall ? t / 600 : t / 340), W = w / k, H = t / k;
    view.turned = turned; app.classList.toggle('turned', turned); app.classList.toggle('tall', tall); app.classList.toggle('compact', !tall && (H <= 580 || W < 1000)); app.classList.toggle('narrow', W < 720);
    app.style.width = `${W}px`; app.style.height = `${H}px`; app.style.transform = `${turned ? `translateX(${iw}px) rotate(90deg) ` : ''}${k < 1 ? `scale(${k})` : ''}`;
  };
  arrange(); addEventListener('resize', arrange);
  new ResizeObserver(resize).observe(hud.feed);
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let last = performance.now(), rest = 0;
  /** The workshop leaves half of the screen free, so the drone keeps turning there. */
  const shop = () => !!panels.querySelector('.shop');
  const showHome = () => { stale = false; game.showHome(); resize(); };
  /** The first picture takes the longest, because the graphics chip prepares everything for it. The loading screen stays until it is there. */
  let fresh = true;
  const reveal = () => {
    fresh = false; const gl = game.renderer.getContext() as WebGL2RenderingContext, sent = S.isOpen() ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), end = performance.now() + 8000; gl.flush();
    const look = () => { if (gl.isContextLost()) return; if (sent && performance.now() < end && gl.getSyncParameter(sent, gl.SYNC_STATUS) !== gl.SIGNALED) { requestAnimationFrame(look); return; } gl.deleteSync(sent); loading.remove(); }; requestAnimationFrame(look);
  };
  const loop = (t: number) => {
    const dt = Math.max(0, (t - last) / 1000); last = t; input.poll(Math.min(dt, 0.1));
    if (bench) bench.frame(Math.min(dt, 0.05));
    else if (flying) { game.frame(dt); hud.update(Math.min(dt, 0.1)); }
    // The home screen draws at half speed to save battery, and waits while a panel covers it.
    else if (stale && (!S.isOpen() || shop())) { if (game.needsLoad()) { stale = false; load(() => { if (!flying) showHome(); }); } else showHome(); }
    else if ((!S.isOpen() || shop()) && !game.needsLoad() && (rest += dt) > 0.03) { game.home(Math.min(rest, 0.1), still.matches, tall ? 0 : shop() ? -0.5 : 0.42, shop()); rest = 0; if (fresh) reveal(); }
    if (fresh && (flying || S.isOpen())) reveal();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  if (location.hash === '#debug') Object.defineProperty(Object.assign(window, { game, hud, settings, input, plan, eventOf, dayEvent }), 'bench', { get: () => bench });
}
// Let the loading message appear before the heavy setup starts.
requestAnimationFrame(() => setTimeout(start, 30));
