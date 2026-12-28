// Controllers. Console pads work straight away. RC transmitters and unknown joysticks are set up once, and that is remembered for each device.
import { load, save, settings } from './store';

export type PadKind = 'xbox' | 'playstation' | 'switch' | 'radio' | 'pad' | 'other';
/** What a controller reports right now. Axes go from -1 to 1 and buttons from 0 to 1. */
export interface Raw { id: string; axes: readonly number[]; buttons: readonly number[]; /** Laid out like an Xbox pad. */ standard: boolean; shake?(strong: number, weak: number, ms: number): void }
/** Where one stick direction is found: which axis, and its value at both ends and in the middle. */
export interface Channel { i: number; lo: number; mid: number; hi: number }
export type Use = 'throttle' | 'yaw' | 'pitch' | 'roll';
/** A switch on a transmitter: an axis or a button, and the value that means on. */
export interface Switch { axis?: number; button?: number; on: number }
export interface Setup { ways: Record<Use, Channel>; /** The throttle stays down when you let go, as on most transmitters. */ low: boolean; arm?: Switch }

const RADIO = /edgetx|opentx|radiomaster|taranis|frsky|jumper|betafpv|flysky|futaba|spektrum|jeti|graupner|tbs|iflight|commando|literadio|turnigy|eachine|skydroid|transmitter|1209.{1,12}4f54|\btx(12|15|16)|\bt(8|12|16|18|20)(s|d|\b)|\bx(7|9|10|12)[ds]?\b|boxer|zorro|dji|fpv|realflight|interlink|\brc\b/i;
export function kindOf(id: string, standard: boolean): PadKind {
  if (/xbox|x-box|xinput|045e/i.test(id)) return 'xbox'; if (RADIO.test(id)) return 'radio';
  if (/dualsense|dualshock|playstation|054c|wireless controller/i.test(id)) return 'playstation'; if (/switch|joy-?con|nintendo|pro controller|057e/i.test(id)) return 'switch'; return standard ? 'pad' : 'other';
}
/** The part of a device name that people know: browsers add numbers around it. */
export const nameOf = (id: string) => id.replace(/\s*\([^)]*(?:STANDARD GAMEPAD|Vendor:)[^)]*\)/gi, '').replace(/^[0-9a-f]{3,4}-[0-9a-f]{3,4}-/i, '').trim() || 'Controller';
export const KIND: Record<PadKind, string> = { xbox: 'Xbox controller', playstation: 'PlayStation controller', switch: 'Switch controller', radio: 'RC transmitter', pad: 'Game controller', other: 'Joystick' };
const ARROWS = ['D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
/** What is printed on the buttons, in the order the standard layout numbers them. */
export const BUTTONS: Record<'xbox' | 'playstation' | 'switch' | 'pad', string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Press left stick', 'Press right stick', ...ARROWS],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', ...ARROWS],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'Press left stick', 'Press right stick', ...ARROWS],
  pad: ['Bottom button', 'Right button', 'Left button', 'Top button', 'Left shoulder', 'Right shoulder', 'Left trigger', 'Right trigger', 'Select', 'Start', 'Press left stick', 'Press right stick', ...ARROWS],
};
export const buttonName = (k: PadKind, i: number) => BUTTONS[k === 'radio' || k === 'other' ? 'pad' : k][i] ?? '';

const clamp = (v: number, a = -1, b = 1) => Math.min(b, Math.max(a, v));
/** Leaves out the wobble around the middle of a worn stick, and makes small movements gentler. dead and soft go from 0 to 1. */
export function shape(v: number, dead: number, soft: number) { const a = Math.abs(v); if (a <= dead || !Number.isFinite(v)) return 0; const k = Math.min(1, (a - dead) / Math.max(0.05, 0.98 - dead)); return Math.sign(v) * (k * (1 - soft) + k * k * k * soft); }
/** Turns the raw value of an axis into -1 to 1, whichever way round it runs and wherever its middle is. */
export function channel(c: Channel, v = c.mid) { const up = (v - c.mid) * Math.sign(c.hi - c.mid || 1) >= 0, span = up ? c.hi - c.mid : c.mid - c.lo, k = span ? clamp((v - c.mid) / span) : 0; return Math.abs(k) < 0.015 ? 0 : k; }
/** EdgeTX and OpenTX radios start out with roll, pitch, throttle and yaw on channels 1 to 4. */
export const radioSetup = (): Setup => { const c = (i: number): Channel => ({ i, lo: -1, mid: 0, hi: 1 }); return { ways: { roll: c(0), pitch: c(1), throttle: c(2), yaw: c(3) }, low: true }; };
/** Simple pads that do not follow the standard still have their sticks on the first four axes, with up negative. */
const plainSetup = (): Setup => { const c = (i: number, s = 1): Channel => ({ i, lo: -s, mid: 0, hi: s }), two = settings.stickMode === 2; return { ways: { yaw: c(0), throttle: c(two ? 1 : 3, -1), roll: c(2), pitch: c(two ? 3 : 1, -1) }, low: false }; };
export const isOn = (s: Switch | undefined, r: Raw) => !!s && (s.button !== undefined ? (r.buttons[s.button] ?? 0) > 0.5 === s.on > 0.5 : Math.abs((r.axes[s.axis!] ?? 0) - s.on) < 0.4);

/** Learns a transmitter: move everything, then push each stick one way, then let go. */
export class Wizard {
  step: 'sweep' | Use | 'rest' | 'switch' | 'done' = 'sweep'; lo: number[]; hi: number[]; private still = 0; private held = 0; private was: number[]; private found: Partial<Record<Use, { i: number; dir: number }>> = {}; private from: { axes: number[]; buttons: number[] } | null = null; setup: Setup | null = null;
  constructor(first: Raw) { this.lo = [...first.axes]; this.hi = [...first.axes]; this.was = [...first.axes]; }
  /** Axes that really moved: sticks, not empty channels. */
  get moving() { return this.lo.map((l, i) => this.hi[i] - l > 0.9); }
  private at(r: Raw, i: number) { return ((r.axes[i] - (this.lo[i] + this.hi[i]) / 2) * 2) / (this.hi[i] - this.lo[i]); }
  feed(r: Raw, dt: number) {
    const a = r.axes, calm = a.every((v, i) => Math.abs(v - (this.was[i] ?? v)) < 0.02); this.still = calm ? this.still + dt : 0; this.was = [...a];
    if (this.step === 'sweep') { let more = false; a.forEach((v, i) => { if (v < this.lo[i] - 0.01) { this.lo[i] = v; more = true; } if (v > this.hi[i] + 0.01) { this.hi[i] = v; more = true; } }); this.held = more ? 0 : this.held + dt; if (this.moving.filter(Boolean).length >= 4 && this.held > 1.2 && this.still > 0.5) this.go('throttle'); return; }
    if (this.step === 'rest') { if (this.still > 0.9) this.finish(r); return; }
    if (this.step === 'switch') {
      this.from ??= { axes: [...a], buttons: [...r.buttons] }; const used = Object.values(this.found).map((f) => f.i), f = this.from; const i = a.findIndex((v, k) => !used.includes(k) && Math.abs(v - f.axes[k]) > 0.6), b = r.buttons.findIndex((v, k) => Math.abs(v - (f.buttons[k] ?? 0)) > 0.5);
      if (i < 0 && b < 0) { this.held = 0; return; } if ((this.held += dt) > 0.25) { this.setup!.arm = b >= 0 ? { button: b, on: r.buttons[b] } : { axis: i, on: a[i] }; this.go('done'); } return;
    }
    if (this.step === 'done') return;
    // One stick pushed all the way, and the others left alone. A stick that was still moving when the step began counts again once it has been in the middle.
    this.start.forEach((s, i) => { if (Math.abs(s) > 0.3 && this.moving[i] && Math.abs(this.at(r, i)) < 0.25) this.start[i] = 0; });
    const used = Object.values(this.found).map((f) => f.i); let best = -1; for (let i = 0; i < a.length; i++) if (this.moving[i] && !used.includes(i) && (best < 0 || Math.abs(this.at(r, i)) > Math.abs(this.at(r, best)))) best = i;
    const v = best < 0 ? 0 : this.at(r, best), alone = a.every((_, i) => i === best || !this.moving[i] || used.includes(i) || this.settled(i, r)); this.held = Math.abs(v) > 0.8 && alone && this.ready(best, r) ? this.held + dt : 0;
    if (this.held > 0.5) { this.found[this.step] = { i: best, dir: Math.sign(v) }; this.go(({ throttle: 'yaw', yaw: 'pitch', pitch: 'roll', roll: 'rest' } as const)[this.step]); }
  }
  /** Where every axis was when this step began. A throttle that rests at the bottom does not count as pushed. */
  private start: number[] = [];
  private settled(i: number, r: Raw) { return Math.abs(this.at(r, i)) < 0.5 || Math.abs(this.at(r, i) - (this.start[i] ?? 9)) < 0.3; }
  private ready(i: number, r: Raw) { return Math.abs(this.at(r, i) - (this.start[i] ?? 0)) > 0.5; }
  go(s: Wizard['step']) { this.step = s; this.held = 0; this.still = 0; this.from = null; this.start = this.was.map((v, i) => { const w = this.hi[i] - this.lo[i]; return w > 0 ? ((v - (this.lo[i] + this.hi[i]) / 2) * 2) / w : 0; }); }
  private finish(r: Raw) {
    const ways = {} as Record<Use, Channel>; let low = false;
    for (const u of ['throttle', 'yaw', 'pitch', 'roll'] as const) { const { i, dir } = this.found[u]!, middle = (this.lo[i] + this.hi[i]) / 2, rest = this.at(r, i); if (u === 'throttle' && Math.abs(rest) > 0.5) low = true; ways[u] = { i, lo: dir > 0 ? this.lo[i] : this.hi[i], hi: dir > 0 ? this.hi[i] : this.lo[i], mid: Math.abs(rest) < 0.3 ? r.axes[i] : middle }; }
    this.setup = { ways, low }; this.go('switch');
  }
}

/** Android reports sticks and keys with its own numbers. The app passes them on, because the browser part of Android leaves out the axes of transmitters. */
export interface AndroidPad { id: string; axes: Record<string, number>; keys: number[]; pad: boolean }
const ORDER = [0, 1, 11, 12, 13, 14, 19, 20, 21, 22, 23, 15, 16, 17, 18, 32, 33, 34, 35, 36, 37, 38, 39];
export function fromAndroid(d: AndroidPad): Raw {
  const a = (k: number) => d.axes[k] ?? 0, K = (c: number, more = false) => (d.keys.includes(c) || more ? 1 : 0);
  if (d.pad && kindOf(d.id, true) !== 'radio' && '11' in d.axes && '14' in d.axes) return { id: d.id, standard: true, axes: [a(0), a(1), a(11), a(14)], buttons: [K(96), K(97), K(99), K(100), K(102), K(103), Math.max(K(104), a(17), a(23)), Math.max(K(105), a(18), a(22)), K(109, d.keys.includes(4)), K(108), K(106), K(107), K(19, a(16) < -0.5), K(20, a(16) > 0.5), K(21, a(15) < -0.5), K(22, a(15) > 0.5)] };
  return { id: d.id, standard: false, axes: ORDER.filter((k) => k in d.axes).map(a), buttons: [...Array.from({ length: 16 }, (_, i) => 188 + i), ...Array.from({ length: 15 }, (_, i) => 96 + i)].map((c) => K(c)) };
}
interface Bridge { read(): string; shake(strong: number, ms: number): void }
const bridge = () => (window as unknown as { AndroidPads?: Bridge }).AndroidPads;

/** Every controller that is connected, and the one you touched last. */
export class Pads {
  active: Raw | null = null; private was = new Map<string, readonly number[]>(); private setups = load<Record<string, Setup>>('opendrone.pads', {});
  /** A remote that is read over USB serial instead of as a joystick. */
  extra: Raw | null = null;
  private all(): Raw[] {
    const b = bridge(), out: Raw[] = []; if (this.extra) out.push(this.extra);
    if (b) { try { for (const d of JSON.parse(b.read()) as AndroidPad[]) out.push({ ...fromAndroid(d), shake: (s, w, ms) => b.shake(Math.max(s, w), ms) }); } catch { /* an older app */ } return out; }
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g?.connected || g.axes.length < 2) continue; const v = (g as Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }).vibrationActuator;
      out.push({ id: g.id, axes: g.axes, buttons: g.buttons.map((q) => q.value || (q.pressed ? 1 : 0)), standard: g.mapping === 'standard' && kindOf(g.id, true) !== 'radio', shake: v && ((s, w, ms) => void v.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: w }).catch(() => {})) });
    } return out;
  }
  /** Reads everything once. True when a controller was touched since the last time. */
  poll(): boolean {
    const l = this.all(); let used = false;
    for (const r of l) { const now = [...r.axes, ...r.buttons], b = this.was.get(r.id); if (b && now.some((v, i) => Math.abs(v - (b[i] ?? 0)) > 0.3)) { this.was.set(r.id, now); this.active = r; used = true; } else if (!b) this.was.set(r.id, now); }
    this.active = l.find((r) => r.id === this.active?.id) ?? l.find((r) => r.standard) ?? l.find((r) => r.axes.length >= 4) ?? null; return used;
  }
  get kind(): PadKind | null { return this.active && kindOf(this.active.id, this.active.standard); }
  /** null for a standard pad, which needs no setup. */
  get setup(): Setup | null { const r = this.active; return !r || r.standard ? null : (this.setups[r.id] ?? (r === this.extra ? { ...radioSetup(), low: false } : this.kind === 'radio' ? radioSetup() : plainSetup())); }
  get known() { return !!this.active && !!this.setups[this.active.id]; }
  learn(s: Setup | null) { if (!this.active) return; if (s) this.setups[this.active.id] = s; else delete this.setups[this.active.id]; save('opendrone.pads', this.setups); }
  /** Left x and y, right x and y, with right and up positive. */
  sticks(): [number, number, number, number] {
    const r = this.active, s = this.setup; if (!r) return [0, 0, 0, 0];
    if (!s) { const d = settings.dead / 100, k = settings.soft / 100; return [shape(r.axes[0], d, k), shape(-r.axes[1], d, k), shape(r.axes[2], d, k), shape(-r.axes[3], d, k)]; }
    const v = (u: Use) => channel(s.ways[u], r.axes[s.ways[u].i]), t = v('throttle'), p = v('pitch'); return settings.stickMode === 2 ? [v('yaw'), t, v('roll'), p] : [v('yaw'), p, v('roll'), t];
  }
}
