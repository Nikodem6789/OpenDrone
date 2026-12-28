import type { Game } from '../game';
import type { Input, Action } from '../input';
import type { FlightMode } from '../sim/atom';
import { Vector3 } from 'three';
import { VideoExport } from '../video';
import type { Seat } from '../game';
import { REPLAY_MAX, type ReplayCam } from '../replay';
import { MAX_STRIKES } from '../sim/referee';
import { needsRepair } from '../sim/damage';
import { buttonName } from '../pads';
import { CRACKS } from './cracks';
import { Osd } from './osd';
import { album } from '../album';
import { sfx, startAudio } from '../audio';
import { dist, distUnit, saveSettings, settings, speed, speedUnit, touch } from '../store';
import { h, icon, icons, local, row, segmented, slider, toggle } from './dom';
import { plan } from '../plan';
import { Race } from '../sim/race';
import { Builder, KIND_NAMES, SIZE_NAMES } from '../sim/build';
import type { GateKind } from '../sim/track';
import { Job } from '../sim/jobs';
import type { Mission } from '../sim/mission';
import { School } from '../sim/school';
import { pair } from './hands';
import type { Flip } from '../sim/fpv';
import type { MiniMap } from './minimap';
import { isFound, openings } from '../gaps';

type Shoot = 'photo' | 'burst' | 'timer' | 'video';
const FTIPS = ['Chain tricks within 4 seconds to build a combo.', 'Fly through the concrete building or the containers for gap points.', 'Going too fast? Lean back the other way to brake.', 'Try Acro for loops and rolls by hand. Climb high first.', 'Power loop: throttle up and pull back until you are level again.'];
const TIPS = ['Keep your drone in sight at all times.', 'Let go of both sticks to stop and hover.', 'Red walls are no-fly zones. Yellow walls have a height cap.', 'Check your return height is above the tallest obstacle.', 'DO NOT fly the drone near airports.', 'Head home while you still have 30% battery.', 'Sport Mode needs about 30 m to stop.'];
const clock = (s: number) => !Number.isFinite(s) ? '∞' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  readonly el: HTMLElement;
  readonly feed: HTMLElement;
  private $: Record<string, HTMLElement> = {};
  private pop: HTMLElement | null = null; private popKey = '';
  private shoot: Shoot = 'photo'; private rec: { m: MediaRecorder; at: number } | null = null; private timer = 0;
  readonly osd = new Osd(); private idle = 0;
  private tools: () => void = () => {};
  private manual = false; private ev = 0; private iso = 100; private shutter = 500;
  /** When each warning started, was last there, and how serious it was. */
  private shown = new Map<string, { from: number; at: number; level: number }>(); private listed = ''; private fuzz = 0;
  private showAtt = false; private mapState: 'small' | 'big' | 'min' = 'small';
  private toastT = 0; private lessonT = 0; private trickT = 0; private slow = 0; private coolT = 0; private camera3: ReplayCam = 'chase'; private replaySpeed = 0.5; private saving = false; private making: VideoExport | null = null; private asked = 0;

  constructor(private game: Game, private input: Input, private map: MiniMap, private go: { back(): void; settings(tab?: string): void; album(): void; full(): void; replay(): void; replayed(): void; repair(): void; built(): void }) {
    const r = (k: string, e: HTMLElement) => (this.$[k] = e);
    const btn = (k: string, label: string, on: (e: Event) => void, ...kids: (Node | string)[]) => r(k, h('button.' + k, { 'aria-label': label, title: label, onclick: (e: Event) => { e.stopPropagation(); on(e); } }, ...kids));
    const mapC = h<'canvas'>('canvas.mapc'), attC = h<'canvas'>('canvas.attc'); this.$.mapC = mapC; this.$.attC = attC;
    this.feed = h('div.feed', null, game.canvas, r('grid', h('div.grid')), r('lens', h('div.lens', { 'aria-hidden': 'true', html: CRACKS })), r('static', h('canvas.static', { width: 320, height: 180, 'aria-hidden': 'true' })), r('noise', h('div.noise')), this.osd.el, h('div.gone', { role: 'alert' }, h('b', null, 'Battery empty'), h('span', null, 'The motors have stopped')),
      h('div.top', null,
        btn('back', 'Back', () => this.go.back(), icon('back')),
        btn('status', 'Flight mode and quick settings', () => this.quick(), r('mode', h('b')), r('phase', h('span'))),
        btn('strikes', 'Strikes', () => this.info('strikes'), icon('alert'), r('strikeV', h('span'))),
        btn('train', 'Training tasks', () => this.training()),
        r('run', h('div.run', { role: 'status' })),
        r('score', h('div.score', { role: 'status' })),
        h('div.grow'), r('fps', h('div.fpsv')), btn('fullb', 'Full screen', () => this.go.full(), icon('full')),
        btn('gim', 'Gimbal angle', () => this.info('gim'), icon('gimbal'), r('gimV', h('span'))),
        btn('sat', 'Satellites and position', () => this.info('sat'), icon('sat'), r('satV', h('span'))),
        btn('rc', 'Radio signal', () => this.info('rc'), r('bars', h('span.bars', null, h('i'), h('i'), h('i'), h('i')))),
        btn('more', 'Settings', () => this.go.settings(), icon('more'))),
      r('tele', h('div.tele')),
      r('alert', h('button.alert', { 'aria-live': 'assertive', title: 'Show all warnings', onclick: (e: Event) => { e.stopPropagation(); this.warnings(); } })),
      r('near', h('div.near', { 'aria-hidden': 'true' }, h('i', { html: '<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M60 17a92 92 0 0180 0" stroke-width="5"/><path d="M66 30a78 78 0 0168 0" stroke-width="4"/><path d="M72 43a64 64 0 0156 0" stroke-width="3"/></svg>' }), h('span'))),
      h('div.acts', null,
        btn('homeb', 'Take off, land or return home', () => this.homeMenu(), icon('home'), r('homeL', h('small'))),
        btn('acrob', 'Switch between Assisted and Acro', () => this.action('acro'), icon('spin'), r('acroL', h('small'))),
        btn('replayb', 'Instant replay', () => this.go.replay(), icon('replay'), h('small', null, 'Replay')),
        btn('viewb', 'Switch between first, second and third person', () => this.action('view'), icon('view'), r('viewL', h('small'))),
        btn('thermb', 'Switch the thermal camera on or off', () => this.action('thermal'), icon('heat'), h('small', null, 'Thermal')),
        btn('againb', 'Back to the last gate', () => this.game.retry(), icon('flag'), h('small', null, 'Last gate')),
        btn('lookb', 'Look down at the controller', () => this.action('look'), icon('remote'), r('lookL', h('small')))),
      r('mapbox', h('div.mapbox', null, h('div.ring'), h('div.disc', null, mapC, attC),
        btn('swap', 'Switch map and attitude indicator', () => { this.showAtt = !this.showAtt; this.sync(); }, icon('tilt')),
        btn('shrink', 'Shrink map', () => { this.mapState = 'min'; this.sync(); }, icon('shrink')),
        r('windw', h('div.windw', null, 'Strong wind')))),
      btn('mapmin', 'Show map', () => { this.mapState = 'small'; this.sync(); }, icon('map')),
      btn('bat', 'Battery', () => this.info('bat'), r('batV', h('b')), r('batT', h('span'))),
      r('sl', h('div.stick.left', { 'aria-hidden': 'true' }, h('div.knob'))), r('sr', h('div.stick.right', { 'aria-hidden': 'true' }, h('div.knob'))),
      r('tilt', h('div.tilt', null, h('div.tiltk'))),
      btn('params', 'Camera settings', () => this.camera()),
      btn('zoom', 'Zoom', () => this.setZoom(this.game.zoom >= this.maxZoom ? 1 : Math.floor(this.game.zoom) + 1)),
      r('flips', h('div.flips', { role: 'group', 'aria-label': 'Flips' }, ...(['front', 'left', 'right', 'back'] as const).map((k) => h('button.f-' + k, { 'aria-label': `${k} flip`, title: `${k} flip`, onpointerdown: (e: Event) => { e.preventDefault(); this.action(`flip-${k}`); }, onclick: (e: MouseEvent) => { if (!e.detail) this.action(`flip-${k}`); } }, icon('up'))), h('span', null, 'Flip'))),
      r('cross', h('div.cross')), r('trick', h('div.trick', { role: 'status' })), r('split', h('div.split', { role: 'status' })), r('frames', h('div.frames', { 'aria-hidden': 'true' })), r('bigt', h('div.bigt', { role: 'status' })), r('coach', h('p.coach')), r('hands', h('div.hands', { 'aria-hidden': 'true' }, h('u', null, h('i.me'), h('i.you')), h('u', null, h('i.me'), h('i.you')))), r('build', h('div.build')), r('board', h('ol.board', { 'aria-hidden': 'true' })), r('mark', h('div.mark', { 'aria-hidden': 'true' }, h('i'), h('span'))), r('spot', h('div.spot', { 'aria-hidden': 'true' }, h('i'), h('span'))),
      btn('cool', 'Watch the replay', () => this.go.replay(), icon('replay'), 'Watch replay'), r('rbar', h('div.rbar')),
      r('turtle', h('div.lock.turtle', { role: 'status', hidden: true }, h('div.tortoise', { 'aria-hidden': 'true' }, icon('spin')), h('span', null, h('b', null, 'On its back'), r('turtleh', h('span'))))),
      r('launch', h('div.launch', null, r('tip', h('p.tip')), r('hint', h('p')),
        r('lock', h('div.lock', { role: 'status' }, r('lockd', h('div.lockd', { 'aria-hidden': 'true' }, h('u', null, h('i')), h('u', null, h('i')))), h('span', null, h('b', null, 'Unlock the motors'), r('lockh', h('span'))))),
        r('mend', h('button.wide', { hidden: true, onclick: () => { startAudio(); this.go.repair(); } }, icon('tool'), 'Repair the drone')),
        h('button.primary', { onclick: () => { this.close(); startAudio(); this.game.takeoff(); } }, icon('up'), 'Take off'))),
      r('lesson', h('div.lesson', { role: 'status' })), r('toast', h('div.toast', { role: 'status' })));
    this.feed.append(h('div.rail', null,
      btn('shootm', 'Shooting mode', () => this.modes(), r('shootI', h('span'))),
      btn('shutter', 'Shutter', () => this.action('shutter'), h('i')),
      btn('albumb', 'Album', () => this.go.album(), icon('album')),
      btn('cam', 'Auto or manual camera', () => { this.manual = !this.manual; this.expose(); this.toast(this.manual ? 'Manual camera' : 'Auto camera'); }, icon('camera'), r('camL', h('b')))));
    this.el = h('div.flight', null, this.feed);

    input.bindStick(this.$.sl, 0); input.bindStick(this.$.sr, 1);
    mapC.addEventListener('click', () => { this.mapState = this.mapState === 'big' ? 'small' : 'big'; this.sync(); });
    game.canvas.addEventListener('pointerdown', () => { startAudio(); this.close(); });
    // Second person: drag the picture to look around.
    let drag = -1, at = { x: 0, y: 0 };
    game.canvas.addEventListener('pointerdown', (e) => { if (game.seat !== 'second' || drag >= 0) return; drag = e.pointerId; at = local(e, game.canvas); game.canvas.setPointerCapture(drag); });
    game.canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== drag) return; const q = local(e, game.canvas); game.look((q.x - at.x) * 0.005, (at.y - q.y) * 0.005); at = q; });
    // The buttons step back while you look through the goggles, and come when the mouse moves.
    this.feed.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.idle = 0; });
    const drop = (e: PointerEvent) => { if (e.pointerId === drag) { drag = -1; game.lookEnd(); } }; game.canvas.addEventListener('pointerup', drop); game.canvas.addEventListener('pointercancel', drop);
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
    game.onTrick = (t, more) => { this.$.trick.replaceChildren(h('b', null, more?.title ?? t.name), h('span', null, `+${t.points}${t.combo > 1 ? `  combo x${t.combo}` : ''}`), ...(more ? [h('em', null, more.text)] : [])); this.$.trick.classList.toggle('quiet', !!game.mission && plan.event?.kind !== 'lesson'); this.$.trick.classList.remove('on'); void this.$.trick.offsetWidth; this.$.trick.classList.add('on'); this.trickT = more ? 2.6 : 1.8; };
    game.onCool = () => { this.coolT = 8; this.$.cool.classList.add('on'); };
    const B = () => (game.mission instanceof Builder ? game.mission : null);
    this.tools = () => { const b = B(); if (!b) return; this.$.build.replaceChildren(h('div', null, segmented((Object.keys(KIND_NAMES) as GateKind[]).map((k) => [k, KIND_NAMES[k]] as [GateKind, string]), () => b.kind, (k) => b.change({ kind: k })), segmented(SIZE_NAMES.map((n, i) => [i, n[0]] as [number, string]), () => b.size, (n) => b.change({ size: n }))), h('div', null, h('button.wide', { onclick: () => this.action('undo') }, icon('trash'), 'Remove'), h('button.primary', { onclick: () => this.action('shutter') }, 'Place gate'), h('button.wide', { onclick: () => this.go.built() }, icon('check'), 'Done'))); };
    game.onSplit = (t, ahead) => { this.$.split.textContent = t; this.$.split.className = `split ${ahead ? 'ahead' : 'behind'}`; void this.$.split.offsetWidth; this.$.split.classList.add('on'); };
    game.onCue = (c) => { if (c.split) game.onSplit(c.split, !!c.good); if (c.big) { const e = this.$.bigt; e.textContent = c.big; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); } };
    game.onLanded = () => this.toast('Landed');
    this.sync();
  }
  private get maxZoom() { return this.shoot === 'video' ? 4 : 2; }
  private setZoom(z: number) { this.game.zoom = Math.max(1, Math.min(this.maxZoom, z)); }
  private expose() { this.game.exposure = this.manual ? (this.iso / 100) * (500 / this.shutter) : 2 ** (this.ev * 0.6); }
  toast(t: string) { this.$.toast.textContent = t; this.$.toast.classList.add('on'); this.toastT = 3; }

  /** The warning to show right now. Serious ones stay, the others come back now and then. */
  private pick(now: number) {
    let out = null as (typeof this.game.senses.alerts)[number] | null;
    for (const a of this.game.senses.alerts) {
      let e = this.shown.get(a.id); if (!e || now - e.at > 4 || a.level > e.level) this.shown.set(a.id, (e = { from: now, at: now, level: a.level })); e.at = now; e.level = a.level; const t = now - e.from;
      if (!out && (a.level === 3 || (a.level === 2 ? t % 40 < 8 : t < 5))) out = a;
    }
    return out;
  }
  /** Everything that is wrong right now, and what to do about it. */
  private warnings() { this.listed = ''; this.popup('warn', 'left', h('h3', null, 'Warnings'), h('div.warns')); this.list(); }
  private list() {
    const g = this.game, box = this.popKey === 'warn' && this.pop?.querySelector('.warns'); if (!box) return; const key = [...g.violations.map((v) => v.id), ...g.senses.alerts.map((a) => a.text)].join('|') || '-'; if (key === this.listed) return; this.listed = key;
    const item = (level: number, title: string, text: string) => h('div.warn.w' + level, null, h('i'), h('div', null, h('b', null, title), h('p', null, text)));
    box.replaceChildren(...g.violations.map((v) => item(3, v.title, v.text)), ...g.senses.alerts.map((a) => item(a.level, a.text, a.tip))); if (!box.firstChild) box.append(h('p', null, 'Nothing to worry about right now.'));
  }
  /** A weak link. Analog FPV video fills with snow and torn lines, a digital picture loses blocks. */
  private snow(dt: number, q: number) {
    const c = this.$.static as HTMLCanvasElement, bad = 1 - q, analog = this.game.analog, on = analog ? q < 0.98 : q < 0.72 && q > 0; c.classList.toggle('on', on); if (!on || (this.fuzz -= dt) > 0) return; const x = c.getContext('2d')!, W = c.width, H = c.height;
    if (!analog) { // Lost blocks show an older or a neighbouring piece of the picture.
      if (!this.game.fresh) return; this.fuzz = 0.1 + Math.random() * 0.14; x.clearRect(0, 0, W, H); const v = this.game.canvas, k = v.width / W, m = v.height / H;
      for (let n = Math.round((0.3 + Math.random()) * bad * bad * 34); n > 0; n--) { const w = 16 * (1 + Math.floor(Math.random() ** 2 * 7)), sx = Math.floor(Math.random() * 20) * 16, sy = Math.floor(Math.random() * 11) * 16, dx = sx + 16 * Math.round(Math.random() * 4 - 2), dy = sy + 16 * Math.round(Math.random() * 1.6 - 0.8); if (Math.random() < 0.3) x.drawImage(v, sx * k, sy * m, 5 * k, 5 * m, dx, dy, w, 16); else x.drawImage(v, sx * k, sy * m, w * k, 16 * m, dx, dy, w, 16); } return;
    }
    this.fuzz = 0.04; const d = x.createImageData(W, H), roll = (this.game.time * 0.37) % 1; let tear = 0, left = 0;
    for (let j = 0; j < H; j++) {
      if (left-- <= 0) { left = 1 + Math.random() * 9; tear = Math.random() < bad * 0.4 ? Math.random() * bad : 0; } const bar = Math.max(0, 1 - Math.abs(((j / H - roll + 1.5) % 1) - 0.5) * 9) * bad * 0.25, a = Math.min(1, bad * bad * 0.62 + tear * 0.8 + bar); let v = 0, run = 0, o = j * W * 4;
      for (let i = 0; i < W; i++, o += 4) { if (run-- <= 0) { run = Math.random() * 3; v = Math.random() < bad * 0.05 ? 255 : Math.random() * 200; } d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255 * a * (0.35 + Math.random() * 0.65); }
    } x.putImageData(d, 0, 0);
  }

  close() { this.pop?.remove(); this.pop = null; this.popKey = ''; }
  private popup(key: string, cls: string, ...kids: (Node | string | false)[]) {
    if (this.popKey === key) { this.close(); return; }
    this.close(); this.popKey = key; this.pop = h('div.pop.' + cls, { onpointerdown: (e: Event) => e.stopPropagation() }, ...kids); this.feed.append(this.pop);
  }

  /** Instant replay: pick how much to watch, from where and how fast, and save it as a video. */
  replay() {
    const g = this.game; if (g.replay) return; if (g.tape.length < 1.5) { this.toast('Fly a little first, then watch the replay'); this.go.replayed(); return; }
    this.stopRecording(); this.close(); this.feed.classList.remove('dead'); this.coolT = 0; this.$.cool.classList.remove('on'); this.feed.classList.add('replaying');
    const start = () => g.startReplay(settings.replay, this.camera3, this.replaySpeed), most = Math.max(3, Math.min(REPLAY_MAX, Math.floor(g.tape.length))); settings.replay = Math.min(Math.max(3, settings.replay), REPLAY_MAX); start();
    const play = h('button.rplay', { 'aria-label': 'Play or pause', onclick: () => { const R = g.replay; if (R && !this.saving) { R.playing = !R.playing; if (R.playing && R.t >= R.to) R.t = R.from; } } });
    const seek = h<'input'>('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Position', oninput: () => { const R = g.replay; if (R && !this.saving) { R.playing = false; R.t = R.from + (+seek.value / 1000) * (R.to - R.from); } } });
    const time = h('output'); this.$.rplay = play; this.$.rseek = seek; this.$.rtime = time;
    const save = h('button.primary', { 'aria-label': 'Save video', title: 'Save video', onclick: () => void this.saveReplay() }, icon('download'), h('span', null, 'Save video')); this.$.rsave = save;
    this.$.rbar.replaceChildren(
      h('div.rline', null, play, seek, time, h('button.x', { 'aria-label': 'Close replay', title: 'Close replay', onclick: () => this.closeReplay() }, icon('close'))),
      h('div.rline.ropts', null,
        h('label', null, h('span', null, 'Last'), slider('Replay length', 3, most, 1, () => Math.min(settings.replay, most), (v) => { if (this.saving) return; settings.replay = v; saveSettings(); start(); }, (v) => `${v} s`)),
        segmented<ReplayCam>([['chase', 'Chase'], ['orbit', 'Circle'], ['ground', 'Ground'], ['flown', 'As flown']], () => this.camera3, (v) => { this.camera3 = v; if (g.replay) g.replay.cam = v; }),
        segmented([[0.25, '¼×'], [0.5, '½×'], [1, '1×']], () => this.replaySpeed, (v) => { this.replaySpeed = v; if (g.replay) g.replay.speed = v; }), save));
  }
  /** Makes the video straight away while the replay stays usable. Saves what is chosen at this moment. */
  private async saveReplay() {
    const g = this.game, R = g.replay, b = this.$.rsave; if (!R || this.saving || b.classList.contains('busy')) return;
    const say = (t: string) => { b.lastChild!.textContent = t; }, ask = ++this.asked, copy = g.copyReplay(), done = () => { b.classList.remove('busy'); say('Save video'); };
    b.classList.add('busy'); say('Saving 0%'); g.setSharp(g.filmSize);
    const made = await VideoExport.open(g.canvas, copy.seconds).catch(() => null); if (ask !== this.asked || !g.replay) { made?.cancel(); return; }
    if (!made) { g.setSharp(0); done(); this.filmReplay(); return; }
    this.making = made;
    g.exporter = () => {
      const last = made.work(copy.draw); say(`Saving ${Math.min(99, Math.floor(made.progress * 100))}%`); if (!last) return made.slow;
      g.exporter = null; g.setSharp(0);
      made.finish().then(async (blob) => { if (ask !== this.asked) return; this.making = null; await album.add('video', blob); done(); sfx('cut'); this.toast('Video saved to Album'); })
        .catch(() => { if (ask !== this.asked) return; this.making = null; made.cancel(); done(); this.filmReplay(); });
      return false;
    };
  }
  /** For browsers that cannot make a video directly: record the replay while it plays. */
  private filmReplay() {
    const g = this.game, R = g.replay; if (!R || this.saving) return;
    R.t = R.from; R.playing = true; this.record(); if (!this.rec) return;
    this.saving = true; this.$.rbar.classList.add('saving'); this.$.rsave.lastChild!.textContent = 'Saving…';
    R.onEnd = () => { this.saving = false; this.$.rbar.classList.remove('saving'); this.$.rsave.lastChild!.textContent = 'Save video'; this.stopRecording(); };
  }
  closeReplay(silent = false) {
    if (!this.feed.classList.contains('replaying')) return; this.asked++; if (this.making) { this.making.cancel(); this.making = null; this.toast('Video not saved, the replay was closed'); }
    this.saving = false; this.$.rbar.classList.remove('saving'); this.stopRecording(); this.game.endReplay(); this.feed.classList.remove('replaying'); this.$.rbar.replaceChildren(); if (!silent) this.go.replayed();
  }

  homeMenu() {
    const g = this.game; if (g.over || g.dead) return;
    const x = h('button.x', { 'aria-label': 'Close', onclick: () => this.close() }, icon('close'));
    const run = (f: () => void) => () => { startAudio(); this.close(); f(); };
    if (!g.airborne) run(() => g.takeoff())();
    else if (g.atom.phase === 'rth' || g.atom.phase === 'landing') g.rth();
    else this.popup('home', 'center', x, h('h3', null, 'Bring it down'), h('button.primary', { onclick: run(() => g.rth()) }, icon('home'), 'Fly home and land'), h('button.wide', { onclick: run(() => g.land()) }, 'Land right here'), h('p', null, `It climbs to ${dist(Math.min(settings.rth, g.limits.height))} ${distUnit()}, then flies straight back. It does not steer around obstacles.`));
  }
  private quick() {
    const g = this.game;
    if (g.isFpv) { this.popup('quick', 'left', h('h3', null, g.craft.name), row('Control', segmented([[false, 'Assisted'], [true, 'Acro']], () => settings.acro, (v) => { g.setAcro(v); saveSettings(); }), 'Assisted levels itself. Acro is full manual.'), row('Camera angle', slider('Camera angle', 0, 60, 5, () => settings.camTilt, (v) => { settings.camTilt = v; saveSettings(); }, (v) => `${v}°`), 'Tilt it up to fly faster'), row('View width', slider('View width', 80, 140, 2, () => settings.fov, (v) => { settings.fov = v; saveSettings(); }, (v) => `${v}°`)), g.analog && row('Goggles display', toggle('Goggles display', () => settings.osd, (v) => { settings.osd = v; saveSettings(); this.sync(); }), 'Flight data in the picture'), h('button.wide', { onclick: () => { this.close(); this.go.settings('Rates'); } }, 'Change the rates')); return; }
    const u = distUnit(), show = (v: number) => `${dist(v)} ${u}`;
    this.popup('quick', 'left', h('h3', null, 'Quick settings'),
      g.beginner ? h('p', null, 'Beginner Mode is on: 30 m limits, Video Mode only.') : row('Flight mode', segmented<FlightMode>((['V', 'N', 'S'] as const).map((k) => [k, g.atom.craft.modes[k].name] as [FlightMode, string]), () => g.atom.mode, (m) => g.setMode(m)), g.rulesOn ? 'Sport needs over 30% battery and 8 m height' : undefined),
      ...(g.beginner || !g.rulesOn ? [] : [row('Return height', slider('Return height', 20, 120, 5, () => settings.rth, (v) => { settings.rth = v; saveSettings(); }, show)), row('Max height', slider('Max height', 20, 200, 5, () => settings.maxHeight, (v) => { settings.maxHeight = v; saveSettings(); }, show)), row('Max distance', slider('Max distance', 50, 600, 10, () => settings.maxDistance, (v) => { settings.maxDistance = v; saveSettings(); }, show))]),
      h('button.wide', { onclick: () => { g.atom.home.x = g.pos.x; g.atom.home.z = g.pos.z; this.close(); this.toast('Home point moved to the drone'); } }, 'Make this the home point'));
  }
  private training() { this.popup('train', 'left', h('h3', null, 'Training'), h('ul.tasks', null, this.game.tasks.map((t) => h('li' + (t.done ? '.done' : ''), null, h('span.tick', { html: t.done ? icons.check : '' }), t.label)))); }
  private info(k: 'gim' | 'sat' | 'rc' | 'bat' | 'strikes') {
    const g = this.game, S = g.senses, line = (a: string, b: string) => h('div.kv', null, h('span', null, a), h('b', null, b));
    if (k === 'strikes') this.popup(k, 'left', h('h3', null, `${g.region.name} rules`), h('p', null, `Three strikes and you start again. You have ${g.referee.strikes.length}.`), ...g.referee.strikes.map((s, i) => line(`${i + 1}. ${s.violation.title}`, s.reason)));
    if (k === 'gim') this.popup(k, 'rightp', h('h3', null, 'Gimbal'), line('Tilt', `${Math.round(g.atom.gimbal)}°`), line('Range', '+20° to -90°'), h('button.wide', { onclick: () => { this.action('gimbal'); this.close(); } }, 'Switch 0° / -90°'));
    if (k === 'sat') this.popup(k, 'rightp', h('h3', null, 'Position'), ...(g.isFpv ? [h('p', null, g.craft.maker === 'FPV' ? 'This drone has no satellite receiver. It goes where you steer it.' : 'Holding its position is not simulated for this drone. It goes where you steer it.')] : [line('Satellites', String(S.sats)), line('GNSS', { good: 'Good', low: 'Low', none: 'None' }[S.gnss]), line('Held by', S.gnss === 'good' ? 'Satellites' : S.vision ? 'Downward cameras' : S.gnss === 'low' ? 'Few satellites' : 'Nothing'), line('Compass', S.compass > 0.3 ? 'Disturbed' : 'Good'), line('Obstacle cameras', { around: 'On all sides', down: 'Below only', none: 'None' }[g.craft.sees])]));
    if (k === 'rc') this.popup(k, 'rightp', h('h3', null, 'Radio signal'), line('Strength', S.lost ? 'Lost' : `${Math.round(S.signal * 100)}%, ${['lost', 'weak', 'fair', 'good', 'strong'][S.bars]}`), line('Between you and it', S.wall > 1 ? 'Hill or walls' : 'Open air'), line('Range in the open', `${dist(g.craft.range)} ${distUnit()}`));
    if (k === 'bat') this.popup(k, 'batp', h('h3', null, 'Battery'), line('Level', `${Math.ceil(g.battery)}%`), line('Flight time left', clock(this.left())), line('Temperature', `${Math.round(S.temp)} °C`), ...(g.isFpv ? [] : [...(g.airborne ? [line('Needed to fly home', `${Math.max(1, Math.ceil(g.need))}%`)] : []), line('Until auto return', clock(Math.max(0, this.left() * (1 - 20 / Math.max(20, g.battery))))), line('Until forced landing', clock(Math.max(0, this.left() * (1 - 7 / Math.max(7, g.battery)))))]));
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
    const g = this.game; startAudio(); if (g.mission?.thermal && (a === 'look' || a === 'thermal')) { g.thermal = !g.thermal; if (g.thermal && g.seat !== 'first') g.seat = 'first'; sfx('mode'); return; } if (a === 'thermal') return; if (a === 'shutter' && g.act()) return; const b = g.mission instanceof Builder ? g.mission : null;
    if (g.mission && !b && (a === 'rth' || a === 'takeoff')) { if (a === 'takeoff' && !g.airborne) g.takeoff(); return; }
    if (b && ['shutter', 'takeoff', 'undo', 'rth', 'kind'].includes(a)) {
      if (a === 'shutter' || a === 'takeoff') { const no = b.place(); if (no) { this.toast(no); sfx('miss'); } else { sfx('snap'); this.toast(`Gate ${b.gates.length}`); } } else if (a === 'kind') { const k = Object.keys(KIND_NAMES) as GateKind[]; b.change({ kind: k[(k.indexOf(b.kind) + 1) % k.length] }); this.tools(); sfx('tick'); } else if (b.remove()) { sfx('drop'); this.toast('Gate removed'); } return;
    }
    if (a.startsWith('flip-')) { if (g.isFpv && !g.airborne) this.toast('Take off first, then flip'); else g.flip(a.slice(5) as Flip); return; }
    if (a === 'replay') { this.go.replay(); return; }
    if (a === 'takeoff') { if (!g.airborne) { this.close(); g.takeoff(); } else g.land(); }
    if (a === 'rth') g.rth();
    if (a === 'view') { const next: Record<Seat, [Seat, string]> = { first: ['second', 'Second person: what the pilot sees. Drag to look around'], second: ['third', 'Third person'], third: ['first', 'First person'] }; const [seat, say] = next[g.seat]; g.seat = seat; g.setLook(false); this.toast(say); }
    if (a === 'look') { if (g.seat !== 'second') { g.seat = 'second'; g.setLook(true); } else g.setLook(!g.lookDown); }
    if (a === 'V' || a === 'N' || a === 'S') g.setMode(a);
    if ((a === 'slower' || a === 'faster') && !g.isFpv) { const l = ['V', 'N', 'S'] as const, m = l[l.indexOf(g.atom.mode) + (a === 'faster' ? 1 : -1)]; if (m) g.setMode(m); }
    if (a === 'arm') g.arm(); if (a === 'disarm') g.disarm(); if ((a === 'zoomin' || a === 'zoomout') && !g.isFpv) this.setZoom(g.zoom * (a === 'zoomin' ? 1.25 : 0.8));
    if (a === 'acro' && plan.event?.kind === 'lesson') { this.toast(plan.acro ? 'This lesson is flown in Acro' : 'This lesson is flown with help'); return; }
    if (a === 'acro' && g.isFpv) { g.setAcro(!settings.acro); saveSettings(); this.toast(settings.acro ? 'Acro: the drone will not level itself' : 'Assisted: the drone levels itself'); }
    if (a === 'gimbal' && !g.isFpv) g.atom.gimbal = g.atom.gimbal < -45 ? 0 : -90;
    if (a === 'mapsize') { this.mapState = this.mapState === 'big' ? 'small' : 'big'; this.sync(); }
    if (a === 'shutter' && !g.over) {
      if (this.shoot === 'video') this.record(); else if (this.shoot === 'timer') { this.timer = this.timer ? 0 : 0.001; if (this.timer) this.snap(); } else for (let i = 0; i < (this.shoot === 'burst' ? 3 : 1); i++) setTimeout(() => this.snap(), i * 220);
    }
  }
  private snap() {
    const g = this.game; void g.photo().catch(() => null).then((b) => { if (b) void album.add('photo', b); else this.toast('The photo did not work'); });
    g.photographed(); sfx('shutter'); this.feed.classList.add('flash'); setTimeout(() => this.feed.classList.remove('flash'), 110);
  }
  private record() {
    if (this.rec) { this.stopRecording(); return; }
    try {
      const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
      const m = new MediaRecorder(this.game.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 }), parts: Blob[] = [];
      m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      m.onstop = () => { if (parts.length) void album.add('video', new Blob(parts, { type: m.mimeType })); this.toast(parts.length ? 'Video saved to Album' : 'The video did not work'); };
      m.start(1000); this.rec = { m, at: performance.now() }; this.game.keepSize = true; sfx('film');
    } catch { this.toast('This browser cannot record video'); }
  }
  /** Ends a recording at the end of the crash scene, so the video shows all of it. */
  stopRecording() { if (!this.rec) return; this.rec.m.stop(); this.rec = null; this.game.keepSize = false; sfx('cut'); }
  leave() { this.closeReplay(true); this.stopRecording(); this.coolT = 0; this.$.cool.classList.remove('on'); this.$.split.classList.remove('on'); this.$.bigt.classList.remove('on'); this.timer = 0; this.close(); }
  begin() { this.leave(); this.lessonT = this.toastT = this.trickT = 0; this.$.trick.classList.remove('on'); this.manual = false; this.ev = 0; this.shown.clear(); this.expose(); this.sync(); }

  /** Things that change on a tap, not on every frame. */
  sync() {
    const s = settings;
    // A laptop with a touch screen gets the sticks while it is touched, and loses them with the next key.
    this.feed.classList.toggle('sticks', this.input.source !== 'pad' && (s.sticks || (!touch && this.input.source === 'touch'))); this.feed.style.setProperty('--ss', String(s.stickSize / 100)); this.slow = 1; this.feed.classList.toggle('fpv', this.game.isFpv); this.feed.classList.toggle('norules', !this.game.rulesOn); this.feed.classList.toggle('notrain', !this.game.training); this.feed.classList.toggle('event', !!this.game.mission); this.feed.classList.toggle('racing', this.game.mission instanceof Race); this.feed.classList.toggle('building', this.game.mission instanceof Builder); this.feed.classList.toggle('working', !!this.game.mission?.act); this.feed.classList.toggle('jobbing', this.game.mission instanceof Job || this.game.mission instanceof School); this.feed.classList.toggle('learning', this.game.mission instanceof School); this.feed.classList.toggle('warm', !!this.game.mission?.thermal); this.tools(); this.$.grid.classList.toggle('on', s.grid);
    this.$.mapbox.dataset.state = this.mapState; this.$.mapmin.classList.toggle('on', this.mapState === 'min');
    this.$.mapbox.classList.toggle('att', this.showAtt); this.slow = 1;
  }
  full(on: boolean) { const b = this.$.fullb, t = on ? 'Exit full screen' : 'Full screen'; b.replaceChildren(icon(on ? 'unfull' : 'full')); b.title = t; b.setAttribute('aria-label', t); }
  /** You are looking through the goggles of an analog FPV drone. */
  get goggles() { const g = this.game; return settings.osd && g.analog && g.seat === 'first' && !g.over && !g.dead && !g.replay && g.running; }
  private tipText() { const t = this.game.isFpv ? FTIPS : this.game.rulesOn ? TIPS : ['No rules here. Fly where you like.', TIPS[1], TIPS[6], 'Press P to watch an instant replay.']; return t[Math.floor(this.game.time / 12) % t.length]; }
  private left() { const g = this.game; return g.isFpv ? (g.battery / 100) * g.craft.minutes * 60 / plan.drain : g.atom.secondsLeft(plan.drain); }

  /** From the ground a drone soon looks tiny, so ring it. */
  private point2() {
    const g = this.game, e = this.$.spot, d = g.pos.distanceTo(g.eyes), on = g.seat === 'second' && !g.over && !g.dead && d > 22 && !g.lookDown; e.classList.toggle('on', on); if (!on) return;
    const v = g.pos.clone().project(g.camera); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) { e.classList.remove('on'); return; }
    e.style.left = `${(v.x + 1) * 50}%`; e.style.top = `${(1 - v.y) * 50}%`; e.lastChild!.textContent = `${dist(d)} ${distUnit()}`;
  }
  /** The sticks of the teacher, and yours next to them. */
  private sticks2() {
    const M = this.game.mission, on = M instanceof School && !this.game.over && !this.game.replay; this.$.hands.hidden = !on; for (const e of [this.$.sl, this.$.sr]) e.classList.toggle('led', on && !!M.hands); if (!on) return; const t = M.hands ? pair(M.hands.sticks) : null, held = this.input.held, me = [held[0].x, held[0].y, held[1].x, held[1].y];
    [this.$.hands.children[0], this.$.hands.children[1]].forEach((u, k) => { const [a, b] = u.children as unknown as HTMLElement[]; a.style.transform = `translate(${me[k * 2] * 26}px,${-me[k * 2 + 1] * 26}px)`; b.hidden = !t; if (t) { b.style.transform = `translate(${t[k * 2] * 26}px,${-t[k * 2 + 1] * 26}px)`; const s = [this.$.sl, this.$.sr][k]; s.style.setProperty('--tx', `${t[k * 2] * 60}%`); s.style.setProperty('--ty', `${-t[k * 2 + 1] * 60}%`); } });
  }
  /** Frames around the things a job is about. */
  private frame() {
    const g = this.game, box = this.$.frames, list = g.replay || g.over || !g.mission ? [] : (g.mission.marks ?? []).slice(0, 12), near = list.reduce((a, m) => Math.min(a, g.pos.distanceTo(m.at as Vector3)), 1e9); while (box.children.length < list.length) box.append(h('div', null, h('i'), h('span'))); [...box.children].forEach((e, i) => {
      const m = list[i], s = (e as HTMLElement).style; if (!m) { s.display = 'none'; return; } const v = new Vector3(m.at.x, m.at.y, m.at.z), d = v.distanceTo(g.camera.position), eye = v.clone().applyMatrix4(g.camera.matrixWorldInverse), p = v.project(g.camera); let x = p.x, y = p.y; if (eye.z > 0) { x = -x; y = -y; } const out = eye.z > 0 || Math.abs(x) > 0.94 || Math.abs(y) > 0.9; if (out) { const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-3); x /= k; y /= k; }
      const px = out ? 26 : Math.max(26, Math.min(300, (m.r / Math.max(0.5, d) / Math.tan((g.camera.fov * Math.PI) / 360)) * this.feed.clientHeight * 0.5)); s.display = ''; s.left = `${(x + 1) * 50}%`; s.top = `${(1 - y) * 50}%`; s.setProperty('--w', `${px}px`); s.setProperty('--f', `${Math.round((m.fill ?? 0) * 100)}%`); const cls = `${m.tone}${out ? ` out${g.pos.distanceTo(m.at as Vector3) <= near + 0.01 ? '' : ' far'}${x < -0.7 ? ' l' : x > 0.7 ? ' r' : ''}` : ''}${m.fill !== undefined && !out ? ' ring1' : ''}`; if (e.className !== cls) e.className = cls; const t = `${m.text ? `${m.text}, ` : ''}${dist(d)} ${distUnit()}`; if (e.lastChild!.textContent !== t) e.lastChild!.textContent = t;
    });
  }
  /** Points at the next ring or star, or at the edge of the screen when it is out of view. */
  private point() {
    const g = this.game, t = g.replay || g.mission?.marks?.length ? null : g.target, m = this.$.mark; m.classList.toggle('on', !!t && g.running); if (!t) return;
    const v = new Vector3(t.x, t.y, t.z), local3 = v.clone().applyMatrix4(g.camera.matrixWorldInverse), p = v.project(g.camera); let x = p.x, y = p.y; if (local3.z > 0) { x = -x; y = -y; }
    const out = local3.z > 0 || Math.abs(x) > 0.86 || Math.abs(y) > 0.7; if (out) { const k = Math.max(Math.abs(x) / 0.86, y < 0 ? -y / (this.goggles ? 0.5 : 0.7) : y / 0.7, 1e-3); x /= k; y /= k; }
    m.classList.toggle('out', out); m.style.left = `${(x + 1) * 50}%`; m.style.top = `${(1 - y) * 50}%`; (m.firstChild as HTMLElement).style.transform = out ? `rotate(${Math.atan2(x * g.camera.aspect, y)}rad)` : '';
    const d = `${dist(g.pos.distanceTo(t as Vector3))} ${distUnit()}`; if (m.lastChild!.textContent !== d) m.lastChild!.textContent = d;
  }

  /** An arc on the side where something solid is close. */
  private sides() {
    const g = this.game, n = g.senses.near, e = this.$.near, on = !!n && n.d < 8 && !g.over && !g.dead && g.seat !== 'second'; e.classList.toggle('on', on); if (!on) return; const [x, y, z] = n!.away, tall = Math.abs(y) > 0.8, a = tall ? (y < 0 ? 0 : Math.PI) : Math.atan2(-x, z) - g.yaw;
    e.className = `near on ${n!.d < 2.6 ? 'red' : n!.d < 5 ? 'amber' : ''}`; (e.firstChild as HTMLElement).style.transform = `rotate(${a}rad)`; const s = e.lastChild as HTMLElement; s.style.left = `${50 + Math.sin(a) * 60}%`; s.style.top = `${50 - Math.cos(a) * 58}%`; const t = `${dist(n!.d, 1)} ${distUnit()}${tall ? (y < 0 ? ' above' : ' below') : ''}`; if (s.textContent !== t) s.textContent = t;
  }

  update(dt: number) {
    const g = this.game, $ = this.$, set = (k: string, t: string) => { if ($[k].textContent !== t) $[k].textContent = t; };
    this.point(); this.frame(); this.sticks2(); if (this.coolT > 0 && (this.coolT -= dt) <= 0) $.cool.classList.remove('on');
    if (this.toastT > 0 && g.replay) { if ((this.toastT -= dt) <= 0) $.toast.classList.remove('on'); }
    if (g.replay) {
      const R = g.replay; if ($.rplay.dataset.k !== String(R.playing)) { $.rplay.dataset.k = String(R.playing); $.rplay.replaceChildren(icon(R.playing ? 'pause' : 'play')); }
      ($.rseek as HTMLInputElement).value = String(((R.t - R.from) / (R.to - R.from || 1)) * 1000); set('rtime', `${(R.t - R.from).toFixed(1)} / ${(R.to - R.from).toFixed(1)} s`); $.noise.classList.remove('on'); return;
    }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $.toast.classList.remove('on');
    if (this.lessonT > 0 && (this.lessonT -= dt) <= 0) $.lesson.classList.remove('on');
    if (this.toastT <= 0) $.toast.classList.remove('on'); if (this.lessonT <= 0) $.lesson.classList.remove('on');
    if (this.trickT > 0 && (this.trickT -= dt) <= 0) $.trick.classList.remove('on');
    if (this.timer && !g.paused && (this.timer += dt) > 5) { this.timer = 0.001; this.snap(); }
    this.feed.classList.toggle('dead', g.dead && !g.over);
    $.noise.classList.toggle('on', (g.crashed && !g.falling) || (g.jolt > 0 && g.seat === 'first')); const q = g.picture; this.snow(dt, q); this.feed.classList.toggle('lost', q <= 0 && !g.analog);
    const dirt = g.seat === 'first' && !g.over && !g.dead ? g.hurt.lens : 0; $.lens.style.opacity = dirt > 0.3 ? String(Math.min(1, dirt * 1.1)) : '0';
    ($.tilt.firstChild as HTMLElement).style.top = `${((20 - g.atom.gimbal) / 110) * 100}%`;

    const see = this.goggles; this.idle += dt; this.feed.classList.toggle('goggles', see); this.feed.classList.toggle('quiet', see && this.idle > 2.5 && this.input.source !== 'touch' && g.airborne && !this.pop); if (see) this.osd.draw(g, dt, this.feed.classList.contains('sticks'), '');
    this.slow += dt; if (this.slow < 0.08) return; this.slow = 0;
    const M = g.mission;
    set('mode', g.isFpv ? (plan.acro ? 'Acro' : 'Assisted') : g.atom.craft.modes[g.atom.mode].name);
    const ph = g.isFpv ? (g.fpv.flying ? 'Flying' : g.armed ? 'Motors on' : 'Locked') : { ground: 'Locked', idle: 'Motors on', takeoff: 'Taking off', fly: 'Flying', landing: 'Landing', rth: 'Going home' }[g.atom.phase];
    set('phase', ph); set('homeL', !g.airborne ? (g.armed ? 'Take off' : 'Locked') : g.atom.phase === 'rth' || g.atom.phase === 'landing' ? 'Cancel' : 'Land'); $.homeb.classList.toggle('active', !g.isFpv && (g.atom.phase === 'rth' || g.atom.phase === 'landing'));
    set('gimV', `${Math.round(g.atom.gimbal)}°`); const S = g.senses; set('satV', g.isFpv ? '0' : String(S.sats)); $.sat.className = `sat ${g.airborne && S.gnss !== 'good' ? S.gnss : ''}`;
    const sig = S.bars; [...$.bars.children].forEach((b, i) => b.classList.toggle('on', i < sig)); $.rc.className = `rc ${sig === 0 ? 'none' : sig === 1 ? 'low' : ''}`; $.fps.hidden = !settings.fps; if (settings.fps) set('fps', `${Math.round(g.pacer.fps)} fps`); this.sides(); this.list();
    const b = Math.ceil(g.battery); set('batV', `${b}%`); set('batT', `${clock(this.left())} left`); $.bat.classList.toggle('low', b <= 20); $.mapbox.style.setProperty('--b', `${b}%`); $.mapbox.style.setProperty('--c', b > 40 ? '#fff' : b > 20 ? '#ffc928' : '#ff3d7f');
    const v = g.vel, hd = Math.hypot(g.pos.x - g.atom.home.x, g.pos.z - g.atom.home.z), u = distUnit(), su = speedUnit();
    const hh = g.pos.y - g.atom.home.y, cell = (v: string | number, unit: string, name: string) => `<span><b>${v}</b> <i>${unit}</i><em>${name}</em></span>`;
    const tele = cell(dist(Math.abs(hh) < 0.3 ? 0 : hh, Math.abs(hh) < 10 ? 1 : 0), u, 'height') + cell(speed(Math.hypot(v.x, v.z)), su, 'speed') + cell(speed(Math.abs(v.y)), su, v.y < -0.1 ? 'sinking' : 'climb') + cell(dist(hd), u, 'from home');
    if ($.tele.innerHTML !== tele) $.tele.innerHTML = tele;

    $.coach.hidden = true; const order = M instanceof Race && M.pilots.length && !g.over ? M.order : null; $.board.hidden = !order; if (order) { const k = order.map((q) => q.name).join(); if ($.board.dataset.k !== k) { $.board.dataset.k = k; $.board.replaceChildren(...order.map((q) => h('li' + (q.you ? '.you' : ''), null, h('i', { style: `background:#${q.color.toString(16).padStart(6, '0')}` }), q.name))); } }
    const n = g.referee.strikes.length;
    if ($.strikes.dataset.n !== String(n)) { $.strikes.dataset.n = String(n); $.strikes.setAttribute('aria-label', `${n} of ${MAX_STRIKES} strikes`); $.strikes.classList.toggle('bad', n > 0); set('strikeV', `${n}/${MAX_STRIKES}`); }
    set('train', `Training ${g.tasks.filter((t) => t.done).length}/${g.tasks.length}`);
    set('score', `${g.tricks.score.toLocaleString()} pts${g.tricks.combo > 1 ? ` x${g.tricks.combo}` : ''}`); set('acroL', plan.acro ? 'Acro' : 'Assist');
    const run = g.run; $.run.hidden = !run && !M; if (M) set('run', M.line); if (run) set('run', run.mode === 'race' ? `Ring ${Math.min(run.next + 1, run.course.length)}/${run.course.length}   ${run.time.toFixed(1)} s` : run.mode === 'stars' ? `★ ${run.count}   ${Math.ceil(run.left)} s` : `${Math.ceil(run.left)} s left`); $.run.classList.toggle('hurry', !!run && run.mode !== 'race' && run.started && run.left < 10);
    $.cross.hidden = g.seat !== 'first' || !!g.over;
    const ready = !g.airborne && !g.over && !g.fallen && !M, back = g.fallen?.state === 'rest' && !g.over; $.turtle.hidden = !back; if (back) set('turtleh', this.input.source === 'keys' ? 'Press an arrow key to flip it back over' : 'Push the right stick to flip it back over'); $.launch.classList.toggle('on', ready); $.launch.classList.toggle('locked', !g.armed); this.feed.classList.toggle('locked', ready && !g.armed); $.mend.hidden = !ready || g.armed || plan.unbreakable || !needsRepair(g.damage, g.craft.guards); set('lockh', this.input.source === 'pad' || (settings.sticks && navigator.maxTouchPoints > 0) ? 'Hold both sticks down and inwards' : 'Hold S + D and ↓ + ← together');
    $.lockd.style.setProperty('--u', `${Math.round(g.unlock * 100)}%`); this.point2();
    const pad = this.input.source === 'pad' ? this.input.pads.kind : null; if (ready && pad) set('hint', pad === 'radio' ? (g.isFpv ? 'Raise the throttle to take off' : 'Push the throttle up to take off') : `${buttonName(pad, 0)}: take off. ${g.isFpv ? 'D-pad: flips' : `${buttonName(pad, 1)}: return home`}. ${buttonName(pad, 9)}: pause`); else if (ready) set('hint', settings.sticks ? 'Left: height and turn. Right: move.' : g.isFpv ? 'W A S D: height and turn. Arrows: move. Shift + arrows: flips.' : 'W A S D: height and turn. Arrows: move. H: return home.');
    const w = [...g.violations].sort((a, c) => g.referee.remaining(a.id) - g.referee.remaining(c.id))[0];
    let alert = '', left = '', cls = ''; const a = g.over || g.dead || (M && !S.alerts.some((q) => q.level === 3)) ? null : this.pick(g.time), rest = g.over || g.dead || M ? 0 : S.alerts.length + g.violations.length - (w || a ? 1 : 0);
    if (w && !g.over) { alert = w.title; left = `Strike in ${Math.ceil(g.referee.remaining(w.id))}`; cls = 'red'; if (w.basis === 'advice') alert += ' (safety advice)'; }
    else if (a) { alert = a.text; cls = a.level === 3 ? 'red' : a.level === 2 ? 'amber' : 'blue'; if (rest) left = `+${rest}`; }
    else if (rest) { alert = ' '; left = String(rest); cls = 'amber mini'; }
    else if (M) { const pad = this.input.source === 'pad'; const les = M instanceof School; $.coach.classList.toggle('loud', les); set('coach', les ? (M as Mission).note ?? '' : M instanceof Builder ? '' : M instanceof Job ? (M.button ? (pad ? `X: ${M.button.toLowerCase()}` : settings.sticks ? `White button: ${M.button.toLowerCase()}` : `Space: ${M.button.toLowerCase()}${M.thermal ? '. L: thermal camera' : ''}`) : pad || settings.sticks ? 'Left stick: height and turn. Right stick: move.' : 'W A S D: height and turn. Arrows: move.') : pad ? 'Left stick: height and turn. Right stick: move. B: back to the last gate.' : settings.sticks ? 'Left: height and turn. Right: move.' : 'W A S D: height and turn. Arrows: move. R: back to the last gate.'); $.coach.hidden = !$.coach.textContent || g.over !== null || !(M.wait > 0 || les); alert = g.over || les ? '' : M.wait > 0 ? M.brief : M.note ?? ''; cls = alert ? 'blue' : ''; }
    else if (!g.airborne && !g.over && g.flightTime === 0 && g.rulesOn) { alert = `${g.region.name} rules apply`; cls = 'blue'; }
    else if (!g.airborne && !g.over && g.flightTime === 0) { alert = run ? { race: 'Fly through every ring. The clock starts at the first one.', tricks: '90 seconds of tricks. The clock starts when you take off.', stars: 'Collect stars. Each one adds time.', free: '' }[run.mode] : 'No rules. Fly anywhere'; cls = 'blue'; }
    const key = alert + left; if ($.alert.dataset.k !== key) { $.alert.dataset.k = key; $.alert.className = `alert ${cls}`; $.alert.replaceChildren(...(alert ? [icon('alert'), ...(alert.trim() ? [h('span', null, alert)] : []), ...(left ? [h('b', null, left)] : [])] : [])); if (cls.endsWith('mini')) $.alert.setAttribute('aria-label', `${left} warnings`); else $.alert.removeAttribute('aria-label'); }

    set('tip', settings.tips ? this.tipText() : '');
    set('viewL', { first: '1st', second: '2nd', third: '3rd' }[g.seat]); this.feed.classList.toggle('second', g.seat === 'second'); set('lookL', g.lookDown ? 'Drone' : 'Controller'); set('zoom', `${g.zoom % 1 < 0.05 ? Math.round(g.zoom) : g.zoom.toFixed(1)}x`);
    const ex = this.manual ? `ISO ${this.iso} 1/${this.shutter}` : `EV ${this.ev > 0 ? '+' : ''}${this.ev}`;
    set('params', this.rec ? `● ${new Date(performance.now() - this.rec.at).toISOString().slice(14, 19)}` : `${{ photo: 'Photo', burst: 'Burst', timer: 'Interval', video: 'Video' }[this.shoot]}  ${ex}`);
    const si = this.shoot === 'video' ? 'video' : 'photo'; if ($.shootI.dataset.k !== this.shoot) { $.shootI.dataset.k = this.shoot; $.shootI.innerHTML = icons[si] + (this.shoot === 'burst' ? '<small>3</small>' : this.shoot === 'timer' ? '<small>5s</small>' : ''); }
    const tag = M?.button ?? 'Shutter'; if ($.shutter.title !== tag) { $.shutter.title = tag; $.shutter.setAttribute('aria-label', tag); } $.thermb.classList.toggle('active', g.thermal); $.shutter.className = `shutter ${si} ${this.rec || this.timer ? 'busy' : ''}`; set('camL', this.manual ? 'M' : 'A');
    $.windw.classList.toggle('on', plan.wind >= 5.5);

    const home = g.atom.home, d = { x: g.pos.x, z: g.pos.z, y: g.pos.y, yaw: g.yaw, home };
    if (this.mapState !== 'min') { if (this.showAtt) this.map.attitude(this.$.attC as HTMLCanvasElement, { ...d, ...g.attitude }); else this.map.draw(this.$.mapC as HTMLCanvasElement, { ...d, people: g.people, next: g.target, big: this.mapState === 'big', planes: g.view.planes.list, ...(M instanceof Job ? { others: ((M as Mission).marks ?? []).map((q) => ({ ...q.at, color: { go: 0xffc928, good: 0x35c46a, bad: 0xff3d5a, calm: 0xffffff }[q.tone] })), area: M.area } : M instanceof Builder ? { course: M.gates, loop: M.laps > 1 } : M instanceof Race ? { course: M.track.gates, loop: M.track.loop, others: M.pilots.map((q, i) => ({ ...M.spot(i), color: q.color })) } : !M && !g.run && g.isFpv ? { gaps: openings(plan.map).filter((q) => !isFound(plan.map, q.name)) } : {}) }); }
  }
}
