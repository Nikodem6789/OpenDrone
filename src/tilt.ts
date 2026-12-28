// Steering by tilting the phone: the way you hold it when a flight starts is the middle.
import { view } from './ui/dom';

const clamp = (v: number) => Math.min(1, Math.max(-1, v)), DEG = Math.PI / 180;
/** Which way is up, seen from the screen: right, top and out of the glass. angle is how far the picture is turned on the device. */
export function up(beta: number, gamma: number, angle: number): [number, number, number] {
  const b = beta * DEG, g = gamma * DEG, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), a = angle * DEG; return [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, Math.cos(b) * Math.cos(g)];
}
/** Lean to the right and forwards, in radians. */
export const lean = ([x, y, z]: [number, number, number]): [number, number] => [-Math.asin(clamp(x)), -Math.atan2(y, z)];
/** How far to tilt for full stick, and the part in the middle that does nothing. */
const FULL = 26 * DEG, DEAD = 2.5 * DEG;
const steer = (v: number) => { while (v > Math.PI) v -= 2 * Math.PI; while (v < -Math.PI) v += 2 * Math.PI; const a = Math.max(0, Math.abs(v) - DEAD) / (FULL - DEAD); return clamp(Math.sign(v) * a); };

export class Tilt {
  /** Right and forward, -1 to 1. */
  x = 0; y = 0; private zero: [number, number] | null = null; private on = false; /** The device really reports how it is held. */ works = false;
  private move = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return; this.works = true; const l = lean(up(e.beta, e.gamma, (screen.orientation?.angle ?? 0) + (view.turned ? 90 : 0))); this.zero ??= l; this.x = steer(l[0] - this.zero[0]); this.y = steer(l[1] - this.zero[1]);
  };
  /** Call this from a tap: iPhones ask first. False if it is not allowed. */
  async start(): Promise<boolean> {
    const E = (globalThis as { DeviceOrientationEvent?: { requestPermission?(): Promise<string> } }).DeviceOrientationEvent; if (!E) return false;
    if (E.requestPermission) try { if ((await E.requestPermission()) !== 'granted') return false; } catch { return false; }
    if (!this.on) { this.on = true; addEventListener('deviceorientation', this.move); } return true;
  }
  stop() { this.on = false; this.x = this.y = 0; this.zero = null; removeEventListener('deviceorientation', this.move); }
  /** The way the phone is held now becomes the middle. */
  center() { this.zero = null; this.x = this.y = 0; }
}
