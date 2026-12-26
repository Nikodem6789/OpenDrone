import type { Game } from '../game';
import type { Input, Action } from '../input';
import { MODES, type FlightMode } from '../sim/atom';
import { MAX_STRIKES } from '../sim/referee';
import { album } from '../album';
import { beep, noiseBurst, startAudio } from '../audio';
import { dist, distUnit, saveSettings, settings, speed, speedUnit } from '../store';
import { h, icon, icons, local, row, segmented, slider, swipe } from './dom';
import type { Flip } from '../sim/fpv';
import type { MiniMap } from './minimap';

type Shoot = 'photo' | 'burst' | 'timer' | 'video';
const FTIPS = ['Chain tricks within 4 seconds to build a combo.', 'Fly through the concrete building or the containers for gap points.', 'Going too fast? Lean back the other way to brake.', 'Try Acro for loops and rolls by hand. Climb high first.', 'Power loop: throttle up and pull back until you are level again.'];
const TIPS = ['Keep your drone in sight at all times.', 'Let go of both sticks to stop and hover.', 'Red walls are no-fly zones. Yellow walls have a height cap.', 'Check your return height is above the tallest obstacle.', 'DO NOT fly the drone near airports.', 'Head home while you still have 30% battery.', 'Sport Mode needs about 30 m to stop.'];
const clock = (s: number) => `${Math.floor(s / 60)}'${String(Math.floor(s % 60)).padStart(2, '0')}"`;

export class Hud {
  readonly el: HTMLElement;
  readonly feed: HTMLElement;
  private $: Record<string, HTMLElement> = {};
  private pop: HTMLElement | null = null; private popKey = '';
  private shoot: Shoot = 'photo'; private rec: { m: MediaRecorder; at: number } | null = null; private timer = 0;
  private manual = false; private ev = 0; private iso = 100; private shutter = 500;
  private showAtt = false; private mapState: 'small' | 'big' | 'min' = 'small';
  private toastT = 0; private lessonT = 0; private trickT = 0; private slow = 0;

  constructor(private game: Game, input: Input, private map: MiniMap, private go: { back(): void; settings(): void; album(): void; full(): void }) {
    const r = (k: string, e: HTMLElement) => (this.$[k] = e);
    const btn = (k: string, label: string, on: (e: Event) => void, ...kids: (Node | string)[]) => r(k, h('button.' + k, { 'aria-label': label, title: label, onclick: (e: Event) => { e.stopPropagation(); on(e); } }, ...kids));
    const mapC = h<'canvas'>('canvas.mapc'), attC = h<'canvas'>('canvas.attc'); this.$.mapC = mapC; this.$.attC = attC;
    this.feed = h('div.feed', null, game.canvas, r('grid', h('div.grid')), r('noise', h('div.noise')),
      h('div.top', null,
        btn('back', 'Back to home screen', () => this.go.back(), icon('back')),
        btn('status', 'Flight mode and quick settings', () => this.quick(), r('mode', h('b')), r('phase', h('span'))),
        btn('strikes', 'Strikes', () => this.info('strikes'), icon('alert'), r('strikeV', h('span'))),
        btn('train', 'Training tasks', () => this.training()),
        r('score', h('div.score', { role: 'status' })),
        h('div.grow'),
        btn('gim', 'Gimbal angle', () => this.info('gim'), icon('gimbal'), r('gimV', h('span'))),
        btn('sat', 'Satellites', () => this.info('sat'), icon('sat'), r('satV', h('span'))),
        btn('rc', 'Video signal', () => this.info('rc'), h('span', null, 'RC'), r('bars', h('span.bars', null, h('i'), h('i'), h('i'), h('i')))),
        btn('bat', 'Battery', () => this.info('bat'), r('batV', h('span')))),
      r('tele', h('div.tele')),
      r('alert', h('div.alert', { role: 'alert' })),
      h('div.side', null,
        btn('fullb', 'Full screen', () => this.go.full(), icon('full')),
        btn('homeb', 'Take off, land or return home', () => this.homeMenu(), icon('home')),
        btn('acrob', 'Switch between Assisted and Acro', () => this.action('acro'), icon('spin'), r('acroL', h('small'))),
        btn('viewb', 'Switch between first and third person', () => this.action('view'), icon('view'), r('viewL', h('small')))),
      r('mapbox', h('div.mapbox', null, mapC, attC,
        btn('swap', 'Switch map and attitude indicator', () => { this.showAtt = !this.showAtt; this.sync(); }, h('span.swapi')),
        btn('shrink', 'Shrink map', () => { this.mapState = 'min'; this.sync(); }, icon('shrink')),
        r('windw', h('div.windw', null, 'Strong wind')))),
      btn('mapmin', 'Show map', () => { this.mapState = 'small'; this.sync(); }, icon('map')),
      r('sl', h('div.stick.left', { 'aria-hidden': 'true' }, h('div.knob'))), r('sr', h('div.stick.right', { 'aria-hidden': 'true' }, h('div.knob'))),
      r('tilt', h('div.tilt', null, h('div.tiltk'))),
      r('tip', h('div.tip')), btn('params', 'Camera settings', () => this.camera()),
      btn('zoom', 'Zoom', () => this.setZoom(this.game.zoom >= this.maxZoom ? 1 : Math.floor(this.game.zoom) + 1)),
      r('flips', h('div.flips', { role: 'group', 'aria-label': 'Flips' }, ...(['front', 'left', 'right', 'back'] as const).map((k) => h('button.f-' + k, { 'aria-label': `${k} flip`, title: `${k} flip`, onpointerdown: (e: Event) => { e.preventDefault(); this.action(`flip-${k}`); }, onclick: (e: MouseEvent) => { if (!e.detail) this.action(`flip-${k}`); } }, icon('up'))), h('span', null, 'Flip'))),
      r('cross', h('div.cross')), r('trick', h('div.trick', { role: 'status' })),
      r('launch', h('div.launch', null, r('hint', h('p')), h('button.primary', { onclick: () => { this.close(); startAudio(); this.game.takeoff(); } }, icon('up'), 'Take off'))),
      r('lesson', h('div.lesson', { role: 'status' })), r('toast', h('div.toast', { role: 'status' })));
    this.el = h('div.flight', null, h('div.strip'), this.feed, h('div.rail', null,
      btn('more', 'Settings', () => this.go.settings(), icon('more')),
      btn('shootm', 'Shooting mode', () => this.modes(), r('shootI', h('span'))),
      btn('shutter', 'Shutter', () => this.action('shutter'), h('i')),
      btn('albumb', 'Album', () => this.go.album(), icon('album')),
      btn('cam', 'Auto or manual camera', () => { this.manual = !this.manual; this.expose(); this.toast(this.manual ? 'Manual camera' : 'Auto camera'); }, icon('camera'), r('camL', h('b')))));

    input.bindStick(this.$.sl, 0); input.bindStick(this.$.sr, 1);
    mapC.addEventListener('click', () => { this.mapState = this.mapState === 'big' ? 'small' : 'big'; this.sync(); });
    let hold = 0;
    const stop = () => clearTimeout(hold);
    game.canvas.addEventListener('pointerdown', () => { startAudio(); this.close(); hold = window.setTimeout(() => { if (!game.airborne && !game.over && !game.isFpv) this.homeMenu(); }, 550); });
    for (const e of ['pointerup', 'pointercancel', 'pointerleave']) game.canvas.addEventListener(e, stop);
    game.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.feed.addEventListener('wheel', (e) => { if (!game.isFpv && !(e.target as Element).closest('.pop')) this.setZoom(game.zoom * (e.deltaY < 0 ? 1.08 : 0.93)); }, { passive: true });
    // Camera tilt slider: works like the controller's left dial.
    const dial = this.$.tilt; let id = -1;
    const set = (e: PointerEvent) => { game.atom.gimbal = 20 - Math.max(0, Math.min(1, (local(e, dial).y - 10) / (dial.offsetHeight - 20))) * 110; };
    dial.addEventListener('pointerdown', (e) => { id = e.pointerId; dial.setPointerCapture(id); set(e); });
    dial.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    for (const e of ['pointerup', 'pointercancel'] as const) dial.addEventListener(e, () => (id = -1));

    game.onToast = (t) => this.toast(t);
    game.onLesson = (l) => { this.$.lesson.replaceChildren(h('b', null, l.title), h('span', null, l.text)); this.$.lesson.classList.add('on'); this.lessonT = 9; };
    game.onStrike = (s, n) => { this.toast(`Strike ${n} of ${MAX_STRIKES}: ${s.reason}`); this.$.strikes.classList.remove('hit'); void this.$.strikes.offsetWidth; this.$.strikes.classList.add('hit'); };
    game.onTrick = (t) => { this.$.trick.replaceChildren(h('b', null, t.name), h('span', null, `+${t.points}${t.combo > 1 ? `  combo x${t.combo}` : ''}`)); this.$.trick.classList.remove('on'); void this.$.trick.offsetWidth; this.$.trick.classList.add('on'); this.trickT = 1.8; };
    game.onLanded = () => this.toast('Landed');
    this.sync();
  }
  private get maxZoom() { return this.shoot === 'video' ? 4 : 2; }
  private setZoom(z: number) { this.game.zoom = Math.max(1, Math.min(this.maxZoom, z)); }
  private expose() { this.game.exposure = this.manual ? (this.iso / 100) * (500 / this.shutter) : 2 ** (this.ev * 0.6); }
  toast(t: string) { this.$.toast.textContent = t; this.$.toast.classList.add('on'); this.toastT = 3; }

  close() { this.pop?.remove(); this.pop = null; this.popKey = ''; }
  private popup(key: string, cls: string, ...kids: (Node | string)[]) {
    if (this.popKey === key) { this.close(); return; }
    this.close(); this.popKey = key; this.pop = h('div.pop.' + cls, { onpointerdown: (e: Event) => e.stopPropagation() }, ...kids); this.feed.append(this.pop);
  }

  homeMenu() {
    const g = this.game; if (g.over) return;
    const x = h('button.x', { 'aria-label': 'Close', onclick: () => this.close() }, icon('close'));
    const run = (f: () => void) => () => { startAudio(); this.close(); f(); };
    if (!g.airborne) this.popup('home', 'center', x, h('h3', null, 'Take off'), h('p', null, `Check the area is clear. The drone will climb to ${dist(1.2, 1)} ${distUnit()} and hover.`), swipe('Swipe to take off', run(() => g.takeoff())));
    else if (g.isFpv) this.popup('home', 'center', x, h('h3', null, 'Land by hand'), h('p', null, 'This FPV drone has no GPS and no return to home. Slow down, then lower the left stick to touch down gently.'));
    else if (g.atom.phase === 'rth' || g.atom.phase === 'landing') g.rth();
    else this.popup('home', 'center', x, h('h3', null, 'Select the landing method'), swipe('Swipe to land here', run(() => g.land())), swipe('Swipe to return to home', run(() => g.rth())), h('p', null, `Return height is ${dist(Math.min(settings.rth, g.limits.height))} ${distUnit()}. The drone flies straight back and does not avoid obstacles.`));
  }
  private quick() {
    const g = this.game;
    if (g.isFpv) { this.popup('quick', 'left', h('h3', null, 'FPV drone'), row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { g.setAcro(v); saveSettings(); }), 'Assisted levels itself. Acro is full manual.'), row('Turn rate', slider('Turn rate', 300, 900, 50, () => settings.rate, (v) => { settings.rate = g.fpv.rate = v; saveSettings(); }, (v) => `${v}°/s`), 'Acro only'), row('Camera angle', slider('Camera angle', 0, 50, 5, () => settings.camTilt, (v) => { settings.camTilt = v; saveSettings(); }, (v) => `${v}°`), 'Tilt it up to fly faster')); return; }
    const u = distUnit(), show = (v: number) => `${dist(v)} ${u}`;
    this.popup('quick', 'left', h('h3', null, 'Quick settings'),
      settings.beginner ? h('p', null, 'Beginner Mode is on: 30 m limits, Video Mode only.') : row('Flight mode', segmented<FlightMode>([['V', 'Video'], ['N', 'Normal'], ['S', 'Sport']], () => g.atom.mode, (m) => g.setMode(m)), 'Sport needs over 30% battery and 8 m height'),
      ...(settings.beginner ? [] : [row('Return height', slider('Return height', 20, 120, 5, () => settings.rth, (v) => { settings.rth = v; saveSettings(); }, show)), row('Max height', slider('Max height', 20, 200, 5, () => settings.maxHeight, (v) => { settings.maxHeight = v; saveSettings(); }, show)), row('Max distance', slider('Max distance', 50, 600, 10, () => settings.maxDistance, (v) => { settings.maxDistance = v; saveSettings(); }, show))]),
      h('button.wide', { onclick: () => { g.atom.home.x = g.pos.x; g.atom.home.z = g.pos.z; this.close(); this.toast('HOME point updated to the drone\'s position'); } }, 'Set HOME point here'));
  }
  private training() { this.popup('train', 'left', h('h3', null, 'Training'), h('ul.tasks', null, this.game.tasks.map((t) => h('li' + (t.done ? '.done' : ''), null, h('span.tick', { html: t.done ? icons.check : '' }), t.label)))); }
  private info(k: 'gim' | 'sat' | 'rc' | 'bat' | 'strikes') {
    const g = this.game, line = (a: string, b: string) => h('div.kv', null, h('span', null, a), h('b', null, b));
    if (k === 'strikes') this.popup(k, 'left', h('h3', null, `${g.region.name} rules`), h('p', null, `Three strikes and you start again. You have ${g.referee.strikes.length}.`), ...g.referee.strikes.map((s, i) => line(`${i + 1}. ${s.violation.title}`, s.reason)));
    if (k === 'gim') this.popup(k, 'rightp', h('h3', null, 'Gimbal'), line('Tilt', `${Math.round(g.atom.gimbal)}°`), line('Range', '+20° to -90°'), h('button.wide', { onclick: () => { this.action('gimbal'); this.close(); } }, 'Switch 0° / -90°'));
    if (k === 'sat') this.popup(k, 'rightp', h('h3', null, 'GNSS'), line('Satellites', g.isFpv ? 'None' : String(this.sats())), line('Position hold', g.isFpv ? 'Off' : 'On'));
    if (k === 'rc') this.popup(k, 'rightp', h('h3', null, 'Video signal'), line('Strength', ['Lost', 'Weak', 'Fair', 'Good', 'Strong'][this.signal()]), line('Line of sight', g.violations.some((v) => v.title === 'Drone hidden from view') ? 'Blocked' : 'Clear'));
    if (k === 'bat') this.popup(k, 'rightp', h('h3', null, 'Battery'), line('Level', `${Math.ceil(g.battery)}%`), line('Flight time left', clock(this.left())), ...(g.isFpv ? [] : [line('Until auto return', clock(Math.max(0, this.left() * (1 - 20 / Math.max(20, g.battery))))), line('Until forced landing', clock(Math.max(0, this.left() * (1 - 7 / Math.max(7, g.battery)))))]));
  }
  private modes() {
    const opt = (m: Shoot, l: string, n: string) => h('button.opt' + (this.shoot === m ? '.on' : ''), { onclick: () => { if (this.rec) return; this.shoot = m; this.timer = 0; this.setZoom(this.game.zoom); this.close(); } }, h('b', null, l), h('span', null, n));
    this.popup('modes', 'railp', h('h3', null, 'Shooting mode'), opt('photo', 'Photo', 'One picture'), opt('burst', 'Burst', '3 pictures'), opt('timer', 'Interval', 'Every 5 s'), opt('video', 'Video', 'Tap to start and stop'));
  }
  private camera() {
    if (!this.manual) this.popup('cam', 'railp', h('h3', null, 'Camera: auto'), row('EV', slider('EV', -3, 3, 0.5, () => this.ev, (v) => { this.ev = v; this.expose(); }, (v) => (v > 0 ? '+' : '') + v)));
    else {
      const S = [2000, 1000, 500, 250, 125, 60], O = [100, 200, 400, 800, 1600];
      this.popup('cam', 'railp', h('h3', null, 'Camera: manual'), row('ISO', slider('ISO', 0, O.length - 1, 1, () => O.indexOf(this.iso), (v) => { this.iso = O[v]; this.expose(); }, (v) => String(O[v]))), row('Shutter', slider('Shutter', 0, S.length - 1, 1, () => S.indexOf(this.shutter), (v) => { this.shutter = S[v]; this.expose(); }, (v) => `1/${S[v]}`)));
    }
  }

  action(a: Action) {
    const g = this.game; startAudio();
    if (a.startsWith('flip-')) { if (g.isFpv && !g.airborne) this.toast('Take off first, then flip'); else g.flip(a.slice(5) as Flip); return; }
    if (a === 'takeoff') { if (!g.airborne) { this.close(); g.takeoff(); } else g.land(); }
    if (a === 'rth') g.rth();
    if (a === 'view') { g.thirdPerson = !g.thirdPerson; this.toast(g.thirdPerson ? 'Third person' : 'First person'); }
    if (a === 'V' || a === 'N' || a === 'S') g.setMode(a);
    if (a === 'acro' && g.isFpv) { g.setAcro(!settings.acro); saveSettings(); this.toast(settings.acro ? 'Acro: the drone will not level itself' : 'Assisted: the drone levels itself'); }
    if (a === 'gimbal' && !g.isFpv) g.atom.gimbal = g.atom.gimbal < -45 ? 0 : -90;
    if (a === 'mapsize') { this.mapState = this.mapState === 'big' ? 'small' : 'big'; this.sync(); }
    if (a === 'shutter' && !g.over) {
      if (this.shoot === 'video') this.record(); else if (this.shoot === 'timer') { this.timer = this.timer ? 0 : 0.001; if (this.timer) this.snap(); } else for (let i = 0; i < (this.shoot === 'burst' ? 3 : 1); i++) setTimeout(() => this.snap(), i * 220);
    }
  }
  private snap() {
    const g = this.game; g.render(); g.canvas.toBlob((b) => { if (b) void album.add('photo', b); }, 'image/jpeg', 0.92);
    g.photographed(); noiseBurst(60, 0.25, 5000); this.feed.classList.add('flash'); setTimeout(() => this.feed.classList.remove('flash'), 110);
  }
  private record() {
    if (this.rec) { this.stopRecording(); return; }
    try {
      const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
      const m = new MediaRecorder(this.game.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 }), parts: Blob[] = [];
      m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      m.onstop = () => { if (parts.length) void album.add('video', new Blob(parts, { type: m.mimeType })); };
      m.start(1000); this.rec = { m, at: performance.now() }; this.game.keepSize = true; beep(1500, 100);
    } catch { this.toast('This browser cannot record video'); }
  }
  stopRecording() { if (!this.rec) return; this.rec.m.stop(); this.rec = null; this.game.keepSize = false; beep(1100, 100, 2); this.toast('Video saved to Album'); }
  leave() { this.stopRecording(); this.timer = 0; this.close(); }
  begin() { this.leave(); this.lessonT = this.toastT = this.trickT = 0; this.$.trick.classList.remove('on'); this.manual = false; this.ev = 0; this.expose(); this.sync(); }

  /** Things that change on a tap, not on every frame. */
  sync() {
    const s = settings;
    this.feed.classList.toggle('sticks', s.sticks); this.feed.classList.toggle('fpv', s.craft === 'fpv'); this.feed.classList.toggle('norules', !s.rules); this.feed.classList.toggle('notrain', !s.training); this.$.grid.classList.toggle('on', s.grid);
    this.$.mapbox.dataset.state = this.mapState; this.$.mapmin.classList.toggle('on', this.mapState === 'min');
    this.$.mapbox.classList.toggle('att', this.showAtt); this.slow = 1;
  }
  full(on: boolean) { const b = this.$.fullb, t = on ? 'Exit full screen' : 'Full screen'; b.replaceChildren(icon(on ? 'unfull' : 'full')); b.title = t; b.setAttribute('aria-label', t); }
  private tipText() { const t = this.game.isFpv ? FTIPS : settings.rules ? TIPS : TIPS.filter((q) => !q.startsWith('Red')); return t[Math.floor(this.game.time / 12) % t.length]; }
  private sats() { return 27 + Math.round(Math.sin(this.game.time * 0.13) * 2); }
  private signal() { const g = this.game, d = Math.hypot(g.pos.x, g.pos.z); return Math.max(1, (d < 260 ? 4 : 3) - (g.violations.some((v) => v.title === 'Drone hidden from view') ? 2 : 0)); }
  private left() { const g = this.game; return g.isFpv ? (g.battery / 100) * 420 / settings.drain : g.atom.secondsLeft(settings.drain); }

  update(dt: number) {
    const g = this.game, $ = this.$, set = (k: string, t: string) => { if ($[k].textContent !== t) $[k].textContent = t; };
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $.toast.classList.remove('on');
    if (this.lessonT > 0 && (this.lessonT -= dt) <= 0) $.lesson.classList.remove('on');
    if (this.toastT <= 0) $.toast.classList.remove('on'); if (this.lessonT <= 0) $.lesson.classList.remove('on');
    if (this.trickT > 0 && (this.trickT -= dt) <= 0) $.trick.classList.remove('on');
    if (this.timer && !g.paused && (this.timer += dt) > 5) { this.timer = 0.001; this.snap(); }
    if (g.over) this.stopRecording();
    $.noise.classList.toggle('on', !!g.over && g.over.kind !== 'strikes' && !g.falling);
    ($.tilt.firstChild as HTMLElement).style.top = `${((20 - g.atom.gimbal) / 110) * 100}%`;

    this.slow += dt; if (this.slow < 0.08) return; this.slow = 0;
    set('mode', g.isFpv ? (settings.acro ? 'ACRO' : 'FPV') : g.atom.mode); $.mode.title = g.isFpv ? '' : MODES[g.atom.mode].name;
    const ph = g.isFpv ? (g.fpv.flying ? 'In-flight' : 'Ready to go') : { ground: 'Ready to go', idle: 'Motors on', takeoff: 'Taking off', fly: 'In-flight', landing: 'Landing', rth: 'Returning home' }[g.atom.phase];
    set('phase', ph); $.homeb.classList.toggle('active', !g.isFpv && (g.atom.phase === 'rth' || g.atom.phase === 'landing'));
    set('gimV', `${Math.round(g.atom.gimbal)}°`); set('satV', g.isFpv ? '0' : String(this.sats()));
    const sig = this.signal(); [...$.bars.children].forEach((b, i) => b.classList.toggle('on', i < sig));
    const b = Math.ceil(g.battery); set('batV', `${b}% ${clock(this.left())}`); $.bat.style.setProperty('--b', `${b}%`); $.bat.style.setProperty('--c', b > 30 ? '#4cc23a' : b > 15 ? '#f08a24' : '#ec3b32');
    const v = g.vel, hd = Math.hypot(g.pos.x - g.atom.home.x, g.pos.z - g.atom.home.z), u = distUnit(), su = speedUnit();
    const hh = g.pos.y - g.atom.home.y, tele = `<span>D <b>${dist(hd)}</b><i>${u}</i></span><span>H <b>${dist(Math.abs(hh) < 0.3 ? 0 : hh, Math.abs(hh) < 10 ? 1 : 0)}</b><i>${u}</i></span><span>V<sub>D</sub> <b>${speed(Math.hypot(v.x, v.z))}</b><i>${su}</i></span><span>V<sub>H</sub> <b>${speed(Math.abs(v.y))}</b><i>${su}</i></span>`;
    if ($.tele.innerHTML !== tele) $.tele.innerHTML = tele;

    const n = g.referee.strikes.length;
    if ($.strikes.dataset.n !== String(n)) { $.strikes.dataset.n = String(n); $.strikes.setAttribute('aria-label', `${n} of ${MAX_STRIKES} strikes`); $.strikes.classList.toggle('bad', n > 0); set('strikeV', `${n}/${MAX_STRIKES}`); }
    set('train', `Training ${g.tasks.filter((t) => t.done).length}/${g.tasks.length}`);
    set('score', `${g.tricks.score.toLocaleString()} pts${g.tricks.combo > 1 ? ` x${g.tricks.combo}` : ''}`); set('acroL', settings.acro ? 'Acro' : 'Assist');
    $.cross.hidden = g.thirdPerson || !!g.over;
    const ready = !g.airborne && !g.over && g.atom.phase !== 'idle'; $.launch.classList.toggle('on', ready);
    if (ready) set('hint', settings.sticks ? 'Left: height and turn. Right: move.' : g.isFpv ? 'W A S D: height and turn. Arrows: move. Shift + arrows: flips.' : 'W A S D: height and turn. Arrows: move. H: return home.');
    const w = [...g.violations].sort((a, c) => g.referee.remaining(a.id) - g.referee.remaining(c.id))[0];
    let alert = '', left = '', cls = '';
    if (w && !g.over) { alert = w.title; left = `Strike in ${Math.ceil(g.referee.remaining(w.id))}`; cls = 'red'; if (w.basis === 'advice') alert += ' (safety advice)'; }
    else if (!g.over && g.airborne && g.battery <= 20) { alert = 'Low battery. Return and land as soon as possible.'; cls = 'red'; }
    else if (!g.over && g.airborne && g.strong && g.agl > 8) { alert = 'Strong wind. Fly low and keep the drone close.'; cls = 'amber'; }
    else if (!g.airborne && !g.over && g.flightTime === 0 && settings.rules) { alert = `${g.region.name} rules apply`; cls = 'blue'; }
    const key = alert + left; if ($.alert.dataset.k !== key) { $.alert.dataset.k = key; $.alert.className = `alert ${cls}`; $.alert.replaceChildren(...(alert ? [icon('alert'), h('span', null, alert), ...(left ? [h('b', null, left)] : [])] : [])); }

    set('tip', settings.tips ? this.tipText() : '');
    set('viewL', g.thirdPerson ? '3rd' : '1st'); set('zoom', `${g.zoom % 1 < 0.05 ? Math.round(g.zoom) : g.zoom.toFixed(1)}x`);
    const res = `${g.canvas.width}×${g.canvas.height}`, ex = this.manual ? `ISO ${this.iso} | 1/${this.shutter}` : `EV ${this.ev > 0 ? '+' : ''}${this.ev}`;
    set('params', `${this.shoot === 'video' ? 'Video' : 'JPG'} ${res} | ${ex} | ${this.rec ? '● ' + new Date(performance.now() - this.rec.at).toISOString().slice(14, 19) : `${album.count} saved`}`);
    const si = this.shoot === 'video' ? 'video' : 'photo'; if ($.shootI.dataset.k !== this.shoot) { $.shootI.dataset.k = this.shoot; $.shootI.innerHTML = icons[si] + (this.shoot === 'burst' ? '<small>3</small>' : this.shoot === 'timer' ? '<small>5s</small>' : ''); }
    $.shutter.className = `shutter ${si} ${this.rec || this.timer ? 'busy' : ''}`; set('camL', this.manual ? 'M' : 'A');
    $.windw.classList.toggle('on', settings.wind >= 5.5);

    const home = g.atom.home, d = { x: g.pos.x, z: g.pos.z, yaw: g.yaw, home };
    if (this.mapState !== 'min') { if (this.showAtt) this.map.attitude(this.$.attC as HTMLCanvasElement, { ...d, ...g.attitude }); else this.map.draw(this.$.mapC as HTMLCanvasElement, { ...d, people: g.people, next: g.nextGate, big: this.mapState === 'big' }); }
  }
}
