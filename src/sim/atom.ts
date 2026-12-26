// GPS camera drone, using the Atom 2 manual's speeds. Acceleration and tilt are tuned by feel.
// Yaw is a compass heading in radians: 0 is north (-z), and it grows clockwise.
import { Vector3 } from 'three';

export type FlightMode = 'V' | 'N' | 'S';
export const MODES: Record<FlightMode, { name: string; speed: number; up: number; down: number; accel: number; yaw: number }> = {
  V: { name: 'Video', speed: 6, up: 2, down: 2, accel: 2.5, yaw: 50 },
  N: { name: 'Normal', speed: 10, up: 4, down: 3, accel: 4, yaw: 80 },
  S: { name: 'Sport', speed: 16, up: 5, down: 4, accel: 4.5, yaw: 110 },
};
export type Phase = 'ground' | 'idle' | 'takeoff' | 'fly' | 'landing' | 'rth';
/** Each stick axis runs from -1 to 1. */
export interface Sticks { throttle: number; yaw: number; pitch: number; roll: number }
export interface AtomEnv {
  ground: number; wind: Vector3; gust: Vector3;
  maxHeight: number; maxDistance: number; rthHeight: number; drain: number; sensitivity: number;
}

const G = 9.81, DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const expo = (v: number) => v * (0.45 + 0.55 * v * v);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Atom {
  pos = new Vector3(); vel = new Vector3(); acc = new Vector3();
  yaw = 0; yawRate = 0; pitch = 0; roll = 0;
  phase: Phase = 'ground';
  mode: FlightMode = 'N';
  battery = 100;
  gimbal = 0; // degrees: +20 up, -90 straight down
  home = new Vector3();
  notice = '';

  get airborne() { return this.phase !== 'ground' && this.phase !== 'idle'; }
  get height() { return this.pos.y - this.home.y; }
  get homeDistance() { return Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z); }

  canSport(): string | null {
    if (this.battery <= 30) return 'Sport Mode needs more than 30% battery';
    if (this.height <= 8) return 'Sport Mode needs a height above 8 m';
    return null;
  }
  setMode(m: FlightMode): string | null {
    const why = m === 'S' ? this.canSport() : null;
    if (!why) this.mode = m;
    return why;
  }
  takeoff() { if (!this.airborne && this.battery > 5) this.phase = 'takeoff'; }
  land() { if (this.airborne) this.phase = 'landing'; }
  returnHome() { if (this.airborne) this.phase = this.homeDistance < 20 ? 'landing' : 'rth'; }
  cancel() { if (this.phase === 'rth' || this.phase === 'landing') this.phase = 'fly'; }
  touchdown(y: number) {
    this.pos.y = y; this.vel.set(0, 0, 0); this.acc.set(0, 0, 0);
    this.pitch = this.roll = this.yawRate = 0; this.phase = 'ground';
  }

  step(s: Sticks, dt: number, env: AtomEnv) {
    if (this.phase === 'ground') return;
    if (this.phase === 'idle') { this.battery -= 0.01 * dt * env.drain; if (s.throttle > 0.3) this.phase = 'fly'; else return; }
    if (this.mode === 'S' && (this.battery <= 30 || this.height < 4)) { this.mode = 'N'; this.notice = 'Left Sport Mode: battery or height too low'; }

    const m = MODES[this.mode], agl = this.pos.y - env.ground, k = env.sensitivity;
    let fwd = expo(clamp(s.pitch * k, -1, 1)) * m.speed, side = expo(clamp(s.roll * k, -1, 1)) * m.speed;
    const over = Math.hypot(fwd, side) / m.speed;
    if (over > 1) { fwd /= over; side /= over; }
    let up = s.throttle > 0 ? expo(s.throttle) * m.up : expo(s.throttle) * m.down;
    let turn = expo(clamp(s.yaw * k, -1, 1)) * m.yaw * DEG;
    let accel = m.accel;

    if (this.phase === 'takeoff') {
      fwd = side = 0; up = clamp((1.25 - agl) * 2, 0.15, 1);
      if (agl >= 1.18) { this.phase = 'fly'; up = 0; }
    } else if (this.phase === 'landing') {
      fwd *= 0.3; side *= 0.3; up = agl > 6 ? -2 : agl > 1.5 ? -1 : -0.45;
    } else if (this.phase === 'rth') {
      const dx = this.home.x - this.pos.x, dz = this.home.z - this.pos.z, d = Math.hypot(dx, dz);
      const target = Math.atan2(dx, -dz);
      fwd = side = up = 0; accel = 4;
      const low = env.rthHeight - this.height;
      if (d < 1) this.phase = 'landing';
      else if (low > 0.5 && d > 3) up = 4 * clamp(low, 0.2, 1); // climb first, then travel
      else {
        const err = wrap(target - this.yaw);
        turn = clamp(err * 2, -1.2, 1.2);
        if (Math.abs(err) < 0.2 || d < 3) {
          const v = Math.min(10, Math.sqrt(2 * 2.2 * Math.max(d - 0.3, 0)) + 0.2), rel = target - this.yaw;
          fwd = Math.cos(rel) * v; side = Math.sin(rel) * v;
          if (d < 3) turn = 0;
        }
      }
    }
    if (up < 0 && this.phase !== 'landing') up = Math.max(up, agl < 0.8 ? -0.5 : agl < 3 ? -1.2 : up);
    if (up > 0) up = Math.min(up, Math.max(0, (env.maxHeight - this.height) * 1.5)); // height fence

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let tx = sy * fwd + cy * side, tz = -cy * fwd + sy * side;
    // Distance fence: allow only the outward speed the drone can still brake from.
    const ox = this.pos.x - this.home.x, oz = this.pos.z - this.home.z, od = Math.hypot(ox, oz) || 1;
    const outward = (tx * ox + tz * oz) / od, allowed = Math.sqrt(2 * accel * 0.7 * Math.max(0, env.maxDistance - od));
    if (outward > allowed) { tx -= ((outward - allowed) * ox) / od; tz -= ((outward - allowed) * oz) / od; }
    // The motors can only push so hard against moving air.
    const ax = tx - env.wind.x, az = tz - env.wind.z, air = Math.hypot(ax, az);
    if (air > 17) { tx = env.wind.x + (ax * 17) / air; tz = env.wind.z + (az * 17) / air; }

    let dx = (tx - this.vel.x) * 2.2, dz = (tz - this.vel.z) * 2.2;
    const dl = Math.hypot(dx, dz);
    if (dl > accel) { dx *= accel / dl; dz *= accel / dl; }
    const q = Math.min(1, dt * 9);
    this.acc.x += (dx - this.acc.x) * q; this.acc.z += (dz - this.acc.z) * q;
    this.acc.y += (clamp((up - this.vel.y) * 5, -7, 7) - this.acc.y) * Math.min(1, dt * 14);
    this.vel.addScaledVector(this.acc, dt);
    this.pos.addScaledVector(this.vel, dt);
    this.pos.x += env.gust.x * 0.05 * dt; this.pos.z += env.gust.z * 0.05 * dt; // GPS hold is not perfect in gusts

    this.yawRate += (turn - this.yawRate) * Math.min(1, dt * 6);
    this.yaw = wrap(this.yaw + this.yawRate * dt);

    const lx = this.acc.x + 0.27 * (this.vel.x - env.wind.x - env.gust.x), lz = this.acc.z + 0.27 * (this.vel.z - env.wind.z - env.gust.z);
    const tq = Math.min(1, dt * 7);
    this.pitch += (Math.atan((sy * lx - cy * lz) / G) - this.pitch) * tq;
    this.roll += (Math.atan((cy * lx + sy * lz) / G) - this.roll) * tq;

    const airspeed = Math.hypot(this.vel.x - env.wind.x, this.vel.z - env.wind.z);
    this.battery = Math.max(0, this.battery - (100 / 1920) * (0.94 + 0.6 * (airspeed / 16) ** 2 + Math.max(0, this.vel.y) * 0.07) * env.drain * dt);
  }
  /** Flight time left in seconds at a gentle cruise. */
  secondsLeft(drain: number) { return (this.battery / 100) * 1920 / drain; }
}
