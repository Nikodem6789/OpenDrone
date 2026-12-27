import type { Sticks } from './sim/atom';
import type { Flip } from './sim/fpv';
import { local } from './ui/dom';
import { craftOf } from './sim/craft';
import { settings } from './store';

const fpv = () => craftOf(settings.craft).kind === 'fpv';

export type Action = 'takeoff' | 'rth' | 'view' | 'shutter' | 'V' | 'N' | 'S' | 'acro' | 'gimbal' | 'pause' | 'mapsize' | 'restart' | 'replay' | 'look' | `flip-${Flip}`;
const KEYS: Record<string, Action> = { KeyT: 'takeoff', KeyH: 'rth', KeyV: 'view', Space: 'shutter', Digit1: 'V', Digit2: 'N', Digit3: 'S', KeyF: 'acro', KeyC: 'gimbal', Escape: 'pause', KeyM: 'mapsize', KeyR: 'restart', KeyP: 'replay', KeyL: 'look' };
const FLIPS: Record<string, Action> = { ArrowUp: 'flip-front', ArrowDown: 'flip-back', ArrowLeft: 'flip-left', ArrowRight: 'flip-right' };
const PAD: Record<number, Action> = { 0: 'takeoff', 1: 'rth', 2: 'shutter', 3: 'view', 9: 'pause', 10: 'look', 11: 'gimbal', 12: 'flip-front', 13: 'flip-back', 14: 'flip-left', 15: 'flip-right' };
const FLIGHT = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'Space'];

export class Input {
  /** Raw stick positions, x right and y up, before Mode 1 or Mode 2 is applied. */
  private touch = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  private keys = new Set<string>();
  private ramp = [0, 0, 0, 0];
  private pad: boolean[] = [];
  gimbal = 0;
  /** Both sticks as they are held, whichever mode is chosen. x right, y up. */
  held = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  onAction: (a: Action) => void = () => {};
  /** Flight keys are ignored while a menu is open. */
  enabled = false;

  constructor() {
    addEventListener('keydown', (e) => {
      if (!this.enabled && !['Escape', 'KeyR', 'KeyP'].includes(e.code)) return;
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) e.target.blur();
      if (FLIGHT.includes(e.code)) e.preventDefault();
      if (e.shiftKey && fpv() && FLIPS[e.code]) { if (!e.repeat) this.onAction(FLIPS[e.code]); return; }
      this.keys.add(e.code);
      if (!e.repeat && KEYS[e.code]) this.onAction(KEYS[e.code]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
  }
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

  read(dt: number): Sticks {
    if (!this.enabled) { this.gimbal = 0; this.held = [{ x: 0, y: 0 }, { x: 0, y: 0 }]; return { throttle: 0, yaw: 0, pitch: 0, roll: 0 }; }
    const k = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0);
    const want = [k('KeyD', 'KeyA'), k('KeyW', 'KeyS'), k('ArrowRight', 'ArrowLeft'), k('ArrowUp', 'ArrowDown')];
    want.forEach((w, i) => { const d = w - this.ramp[i], s = dt * (w ? 3.5 : 7); this.ramp[i] += Math.max(-s, Math.min(s, d)); });
    this.gimbal = k('KeyE', 'KeyQ');
    const soft = fpv() && settings.acro ? 0.8 : 1; // keys are all or nothing, so calm them in Acro
    const axes = [0, 0, 0, 0], g = navigator.getGamepads?.().find((p) => p?.connected && p.axes.length >= 4);
    if (g) {
      [g.axes[0], -g.axes[1], g.axes[2], -g.axes[3]].forEach((v, i) => (axes[i] = Math.abs(v) < 0.09 ? 0 : v));
      this.gimbal += (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0);
      for (const [b, a] of Object.entries(PAD)) { const on = !!g.buttons[+b]?.pressed; if (on && !this.pad[+b]) this.onAction(a); this.pad[+b] = on; }
    }
    const [lx, ly, rx, ry] = [this.touch[0].x, this.touch[0].y, this.touch[1].x, this.touch[1].y].map((v, i) => Math.max(-1, Math.min(1, v + this.ramp[i] * soft + axes[i])));
    this.held = [{ x: lx, y: ly }, { x: rx, y: ry }];
    return settings.stickMode === 2 ? { yaw: lx, throttle: ly, roll: rx, pitch: ry } : { yaw: lx, pitch: ly, roll: rx, throttle: ry };
  }
}
