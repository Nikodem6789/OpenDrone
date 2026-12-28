import type { Sticks } from './sim/atom';
import type { Flip } from './sim/fpv';
import { local } from './ui/dom';
import { craftOf } from './sim/craft';
import { settings, touch as touchScreen } from './store';
import { plan } from './plan';
import { Pads, isOn } from './pads';
import { Tilt } from './tilt';
import type { Sfx } from './audio';
import type { Way } from './ui/focus';

const fpv = () => craftOf(plan.craft).kind === 'fpv';
/** What a device has without any controller. */
const REST = touchScreen ? 'touch' : 'keys';

export type Action = 'takeoff' | 'rth' | 'view' | 'shutter' | 'V' | 'N' | 'S' | 'slower' | 'faster' | 'acro' | 'gimbal' | 'pause' | 'mapsize' | 'zoomin' | 'zoomout' | 'restart' | 'replay' | 'look' | 'arm' | 'disarm' | 'undo' | 'kind' | 'thermal' | `flip-${Flip}`;
/** What a controller does while a menu is open. */
export type Menu = Way | 'press' | 'release' | 'back' | 'start';
const KEYS: Record<string, Action> = { KeyT: 'takeoff', KeyH: 'rth', KeyV: 'view', Space: 'shutter', Digit1: 'V', Digit2: 'N', Digit3: 'S', KeyF: 'acro', KeyC: 'gimbal', Escape: 'pause', KeyM: 'mapsize', KeyR: 'restart', KeyP: 'replay', KeyL: 'look', KeyZ: 'undo', Backspace: 'undo', KeyG: 'kind' };
const FLIPS: Record<string, Action> = { ArrowUp: 'flip-front', ArrowDown: 'flip-back', ArrowLeft: 'flip-left', ArrowRight: 'flip-right' }, WAYS: Record<string, Way> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
/** Buttons of a console controller while flying, numbered as in the standard layout. The triggers tilt the camera. */
export const PAD: Record<'gps' | 'fpv', Partial<Record<number, Action>>> = {
  gps: { 0: 'takeoff', 1: 'rth', 2: 'shutter', 3: 'view', 4: 'slower', 5: 'faster', 8: 'mapsize', 9: 'pause', 10: 'look', 11: 'gimbal', 12: 'zoomin', 13: 'zoomout', 14: 'replay', 15: 'restart' },
  fpv: { 0: 'takeoff', 1: 'restart', 2: 'shutter', 3: 'view', 4: 'acro', 5: 'replay', 8: 'mapsize', 9: 'pause', 10: 'look', 12: 'flip-front', 13: 'flip-back', 14: 'flip-left', 15: 'flip-right' },
};
const FLIGHT = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'Space'];
/** How things feel in your hands: strong motor, weak motor, and for how many milliseconds. */
const FEEL: Partial<Record<Sfx, [number, number, number]>> = {
  bump: [0.45, 0.5, 90], nick: [0.15, 0.7, 70], crack: [0.7, 0.9, 200], crash: [1, 1, 480], splash: [0.8, 0.3, 400], thud: [1, 0.6, 320], land: [0.35, 0.3, 90], strike: [0.5, 0.5, 200], danger: [0.55, 0.2, 240], care: [0.25, 0.15, 130], empty: [0.6, 0.3, 300],
  arm: [0.2, 0.4, 90], ring: [0, 0.5, 60], star: [0, 0.4, 50], trick: [0.1, 0.5, 80], medal: [0.3, 0.6, 260], tight: [0.4, 0.5, 80], snap: [0.4, 0.4, 60], slip: [0.6, 0.2, 150], bad: [0.5, 0.2, 150],
};
const zero = () => [{ x: 0, y: 0 }, { x: 0, y: 0 }];

export class Input {
  readonly pads = new Pads(); readonly tilt = new Tilt();
  /** Raw stick positions, x right and y up, before Mode 1 or Mode 2 is applied. */
  private touch = zero();
  private keys = new Set<string>(); private ramp = [0, 0, 0, 0];
  private down = new Set<number>(); private armed = false; private way: Way | null = null; private wait = 0; private calm = false; private nod = 0;
  gimbal = 0;
  /** Both sticks as they are held, whichever mode is chosen. x right, y up. */
  held = zero();
  /** What you used last. */
  source: 'keys' | 'touch' | 'pad' = REST; onSource: () => void = () => {};
  /** The controller you were using has disconnected. */
  onGone: () => void = () => {};
  onAction: (a: Action) => void = () => {};
  /** keys: it came from the arrow keys. */
  onMenu: (m: Menu, keys?: boolean) => void = () => {};
  /** Both sticks while a menu is open, x right and y up. Return true to use the left one for something else than moving the focus. */
  onSticks: (left: { x: number; y: number }, right: { x: number; y: number }, dt: number) => boolean = () => false;
  /** The setup of a controller is watching the sticks, so they must not move the menu. */
  learning = false;
  private on = false;
  /** Flight controls are ignored while a menu is open. */
  get enabled() { return this.on; }
  set enabled(v: boolean) { if (v !== this.on) { this.on = v; this.calm = false; this.way = null; } }
  /** The throttle of this transmitter rests at the bottom, so the bottom means no power. */
  get low() { return this.source === 'pad' && !!this.pads.setup?.low; }

  constructor() {
    addEventListener('keydown', (e) => {
      this.use('keys'); const t = e.target; if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!this.on && WAYS[e.code] && !(t instanceof HTMLSelectElement) && !(t instanceof HTMLInputElement && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))) { if (document.querySelector('.bench')) return; e.preventDefault(); this.onMenu(WAYS[e.code], true); return; }
      if (!this.on && !['Escape', 'KeyR', 'KeyP'].includes(e.code)) return;
      if (t instanceof HTMLInputElement && e.code !== 'Escape') return;
      if (e.code === 'Space' && t instanceof HTMLButtonElement) t.blur();
      if (FLIGHT.includes(e.code)) e.preventDefault();
      if (e.shiftKey && fpv() && FLIPS[e.code]) { if (!e.repeat) this.onAction(FLIPS[e.code]); return; }
      this.keys.add(e.code);
      if (!e.repeat && KEYS[e.code]) this.onAction(KEYS[e.code]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('pointerdown', (e) => { if (e.isTrusted) this.use(e.pointerType === 'mouse' ? 'keys' : 'touch'); }, true);
    addEventListener('blur', () => this.release());
  }
  private use(s: Input['source']) { if (s !== this.source) { this.source = s; this.onSource(); } }
  release() { this.keys.clear(); this.ramp = [0, 0, 0, 0]; this.touch.forEach((t) => (t.x = t.y = 0)); }

  bindStick(el: HTMLElement, i: 0 | 1) {
    const knob = el.querySelector<HTMLElement>('.knob')!;
    let id = -1;
    const move = (e: PointerEvent) => {
      const q = local(e, el), R = el.offsetWidth / 2;
      let x = (q.x - R) / (R * 0.72), y = -(q.y - R) / (R * 0.72);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      const dead = (v: number) => (Math.abs(v) < 0.08 ? 0 : v);
      this.touch[i] = { x: dead(x), y: dead(y) };
      knob.style.transform = `translate(${x * R * 0.6}px,${-y * R * 0.6}px)`;
    };
    el.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; el.setPointerCapture(id); move(e); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; this.touch[i] = { x: 0, y: 0 }; knob.style.transform = ''; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }

  /** Reads the controllers. Runs once per frame, also while menus are open. */
  poll(dt: number) {
    if (this.pads.poll()) this.use('pad'); const r = this.pads.active; if (!r) { this.down.clear(); if (this.source === 'pad') { this.use(REST); this.onGone(); } return; }
    const radio = this.pads.kind === 'radio', map = PAD[fpv() ? 'fpv' : 'gps'], hit: number[] = [];
    if (!radio) for (let i = 0; i < 16; i++) { const on = (r.buttons[i] ?? 0) > 0.5; if (on === this.down.has(i)) continue; if (on) { this.down.add(i); hit.push(i); } else { this.down.delete(i); if (i === 0) this.onMenu('release'); } }
    const arm = isOn(this.pads.setup?.arm, r); if (arm !== this.armed) { this.armed = arm; if (this.on) this.onAction(arm ? 'arm' : 'disarm'); }
    if (this.on) { for (const i of hit) { const a = map[i]; if (a && this.on) this.onAction(a); } return; }
    if (this.source !== 'pad' || this.learning) return; const [lx, ly, rx, ry] = this.pads.sticks(), left = { x: lx, y: ly }, right = { x: rx, y: ry };
    for (const i of hit) if (i === 0) this.onMenu('press'); else if (i === 1) this.onMenu('back'); else if (i === 9) this.onMenu('start');
    // A stick still pushed over from flying must come back to the middle first.
    const go = radio ? right : left; if (!this.calm) this.calm = Math.hypot(go.x, go.y) < 0.35 && Math.abs(lx) < 0.35; const taken = this.calm && !radio && this.onSticks(left, right, dt);
    // Transmitters have no buttons to speak of: the turn axis picks and goes back, as in the menu of an FPV drone.
    if (radio && this.calm) { const n = lx > 0.7 ? 1 : lx < -0.7 ? -1 : Math.abs(lx) < 0.3 ? 0 : this.nod; if (n !== this.nod) { this.onMenu(n > 0 ? 'press' : n < 0 ? 'back' : 'release'); this.nod = n; } }
    const pad = ([[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']] as [number, Way][]).find(([i]) => !radio && this.down.has(i))?.[1], push: Way | null = this.calm && !taken && Math.hypot(go.x, go.y) > 0.6 ? (Math.abs(go.x) > Math.abs(go.y) ? (go.x > 0 ? 'right' : 'left') : go.y > 0 ? 'up' : 'down') : null, w = pad ?? push;
    if (w !== this.way) { this.way = w; this.wait = 0.42; if (w) this.onMenu(w); } else if (w && (this.wait -= dt) <= 0) { this.wait = 0.11; this.onMenu(w); }
  }

  /** Lets the controller or the phone shake along with a sound. */
  feel(name: Sfx, k = 1) {
    const f = FEEL[name]; if (!f || !settings.rumble) return; const p = 0.45 + 0.55 * Math.min(1, k);
    if (this.source === 'pad') this.pads.active?.shake?.(f[0] * p, f[1] * p, f[2]); else if (this.source === 'touch') navigator.vibrate?.(Math.round(f[2] * 0.4 * p));
  }

  read(dt: number): Sticks {
    if (!this.on) { this.gimbal = 0; this.held = zero(); return { throttle: 0, yaw: 0, pitch: 0, roll: 0 }; }
    const k = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0);
    const want = [k('KeyD', 'KeyA'), k('KeyW', 'KeyS'), k('ArrowRight', 'ArrowLeft'), k('ArrowUp', 'ArrowDown')];
    want.forEach((w, i) => { const d = w - this.ramp[i], s = dt * (w ? 3.5 : 7); this.ramp[i] += Math.max(-s, Math.min(s, d)); });
    this.gimbal = k('KeyE', 'KeyQ');
    const soft = fpv() && settings.acro ? 0.8 : 1, two = settings.stickMode === 2; // keys are all or nothing, so calm them in Acro
    // A transmitter that lies on the desk with its throttle down must not pull the drone down while you fly with something else.
    const r = this.pads.active, axes = r && (this.source === 'pad' || !this.pads.setup) ? this.pads.sticks() : [0, 0, 0, 0]; if (r && this.pads.kind !== 'radio') this.gimbal += (r.buttons[7] ?? 0) - (r.buttons[6] ?? 0);
    if (settings.tilt && this.source === 'touch') { axes[2] += this.tilt.x; axes[two ? 3 : 1] += this.tilt.y; }
    const [lx, ly, rx, ry] = [this.touch[0].x, this.touch[0].y, this.touch[1].x, this.touch[1].y].map((v, i) => Math.max(-1, Math.min(1, v + this.ramp[i] * soft + axes[i])));
    this.held = [{ x: lx, y: ly }, { x: rx, y: ry }];
    return two ? { yaw: lx, throttle: ly, roll: rx, pitch: ry } : { yaw: lx, pitch: ly, roll: rx, throttle: ry };
  }
}
