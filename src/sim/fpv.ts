// FPV drones. No GPS and no position hold: it carries its speed until you stop it.
import { Euler, Quaternion, Vector3 } from 'three';
import type { Sticks } from './atom';
import { craftOf, type Craft } from './craft';
import type { Effect } from './damage';

export type FpvCraft = Extract<Craft, { kind: 'fpv' }>;

const G = 9.81, UP = new Vector3(0, 1, 0), TURN = Math.PI * 2;
const expo = (v: number) => v * (0.3 + 0.7 * v * v);
export type Flip = 'front' | 'back' | 'left' | 'right';
// Body axes: +x turns the nose up, +z rolls left.
const FLIPS: Record<Flip, Vector3> = { front: new Vector3(-1, 0, 0), back: new Vector3(1, 0, 0), left: new Vector3(0, 0, 1), right: new Vector3(0, 0, -1) };

export class Fpv {
  pos = new Vector3(); vel = new Vector3();
  q = new Quaternion();
  /** Measured turn rate around the body axes, in radians per second. */
  rates = new Vector3();
  battery = 100; thrust = 0;
  flying = false;
  /** Assisted levels itself and holds height at centre throttle. Acro does neither, like a real FPV drone. */
  acro = false;
  /** The throttle works like on a real drone: no power at the bottom, and hovering somewhere below the middle. For transmitters whose throttle stays where you leave it. */
  real = false;
  /** Full-stick turn rate in Acro, in degrees per second. */
  rate = 600;
  private yaw = 0;
  private want = new Vector3();
  private flipping: { axis: Vector3; left: number } | null = null;

  constructor(readonly craft: FpvCraft = craftOf('fpv') as FpvCraft) {}
  get autoFlip() { return !!this.flipping; }
  get heading() {
    const f = new Vector3(0, 0, -1).applyQuaternion(this.q);
    // Nose straight up or down has no heading, so keep the last one.
    return Math.hypot(f.x, f.z) < 0.15 ? this.yaw : Math.atan2(f.x, -f.z);
  }
  get upright() { return UP.clone().applyQuaternion(this.q).y; }
  get tilt() { return Math.acos(Math.max(-1, Math.min(1, this.upright))); }

  reset(x: number, y: number, z: number) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.q.identity(); this.rates.set(0, 0, 0); this.want.set(0, 0, 0);
    this.yaw = 0; this.battery = 100; this.flying = false; this.flipping = null; this.thrust = 0;
  }
  launch() {
    if (this.flying || this.battery <= 5) return;
    this.flying = true; this.yaw = this.heading; this.q.setFromAxisAngle(UP, -this.yaw); this.vel.set(0, 5, 0); this.thrust = G;
  }
  touchdown(y: number) {
    this.yaw = this.heading; this.pos.y = y; this.vel.set(0, 0, 0); this.q.setFromAxisAngle(UP, -this.yaw);
    this.rates.set(0, 0, 0); this.want.set(0, 0, 0); this.flying = false; this.flipping = null; this.thrust = 0;
  }
  /** Puts the drone the right way up, keeping its heading. */
  level() { this.yaw = this.heading; this.q.setFromAxisAngle(UP, -this.yaw); this.want.set(0, 0, 0); this.flipping = null; }
  /** One-button flip: a hop, a full turn, then the drone is yours again. Press again near the end for a double. */
  flip(kind: Flip): boolean {
    if (!this.flying) return false;
    if (this.flipping) {
      if (this.flipping.left > 2.5 || this.flipping.axis !== FLIPS[kind]) return false;
      this.flipping.left += TURN;
    } else this.flipping = { axis: FLIPS[kind], left: TURN };
    this.vel.y = Math.max(this.vel.y, 4.5);
    return true;
  }

  step(s: Sticks, dt: number, wind: Vector3, drain: number, hurt?: Effect) {
    if (!this.flying) return;
    const before = this.q.clone();
    let thrust: number;
    if (this.flipping) {
      const f = this.flipping, a = Math.min(f.left, Math.min(13.5, 5 + f.left * 6) * dt);
      this.q.multiply(new Quaternion().setFromAxisAngle(f.axis, a)).normalize();
      f.left -= a; thrust = 1.2;
      if (f.left <= 1e-6) this.flipping = null;
      this.want.set(0, 0, 0);
    } else if (this.acro) {
      const r = (this.rate * this.craft.turn * Math.PI) / 180;
      this.want.lerp(new Vector3(-expo(s.pitch) * r, -expo(s.yaw) * r * 0.65, -expo(s.roll) * r), Math.min(1, dt * 22));
      const a = this.want.length() * dt;
      if (a > 1e-7) this.q.multiply(new Quaternion().setFromAxisAngle(this.want.clone().normalize(), a)).normalize();
      // Centre stick is about hover power; the bottom of the stick cuts the motors for drops and flips.
      thrust = this.real ? G * (1 + this.craft.power) * ((1 + s.throttle) / 2) ** 1.35 : G * (s.throttle > 0 ? 1 + s.throttle * this.craft.power : 1 + s.throttle);
      this.yaw = this.heading;
    } else {
      this.yaw += expo(s.yaw) * 3 * this.craft.turn * dt;
      const target = new Quaternion().setFromEuler(new Euler(-s.pitch * this.craft.lean, -this.yaw, -s.roll * this.craft.lean, 'YXZ'));
      this.q.slerp(target, Math.min(1, dt * 8));
      const climb = s.throttle * (s.throttle > 0 ? this.craft.climb : 7);
      thrust = this.upright > 0.25 ? Math.min(G * (1 + this.craft.power), Math.max(0, (G + (climb - this.vel.y) * 4) / Math.max(0.5, this.upright))) : 1.5;
    }
    if (this.battery <= 0) thrust = 0; else if (this.battery < 10) thrust *= 0.8 + this.battery * 0.02; // the voltage sags at the end
    // A damaged propeller pushes less: the drone dips towards that corner and turns by itself.
    if (hurt && !this.flipping) { thrust *= hurt.push; const k = this.acro ? 1.1 : 2.6, x = hurt.lean[1] * k, y = -hurt.turn * 0.5, z = -hurt.lean[0] * k, a = Math.hypot(x, y, z) * dt; if (a > 1e-7) this.q.multiply(new Quaternion().setFromAxisAngle(new Vector3(x, y, z).normalize(), a)).normalize(); }
    this.thrust += (thrust - this.thrust) * Math.min(1, dt * 28); // motors take a moment to spin up

    const d = before.invert().multiply(this.q), sign = d.w < 0 ? -1 : 1;
    this.rates.set(d.x, d.y, d.z).multiplyScalar((2 * sign) / dt);

    const air = this.vel.clone().sub(wind);
    this.vel.addScaledVector(UP.clone().applyQuaternion(this.q), this.thrust * dt);
    this.vel.y -= G * dt;
    this.vel.addScaledVector(air, -(0.14 + 0.012 * air.length()) * this.craft.drag * dt);
    this.pos.addScaledVector(this.vel, dt);
    this.battery = Math.max(0, this.battery - (100 / (this.craft.minutes * 60)) * (0.7 + 0.3 * (this.thrust / G) ** 1.3) * drain * (hurt?.drain ?? 1) * dt);
  }
}
