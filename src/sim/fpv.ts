// A generic small FPV quad. No GPS and no position hold: it carries its speed until you stop it.
import { Euler, Quaternion, Vector3 } from 'three';
import type { Sticks } from './atom';

const G = 9.81, UP = new Vector3(0, 1, 0);
const expo = (v: number) => v * (0.35 + 0.65 * v * v);

export class Fpv {
  pos = new Vector3(); vel = new Vector3();
  q = new Quaternion();
  battery = 100;
  flying = false;
  /** Assisted levels itself and holds height at centre throttle. Acro does neither. */
  acro = false;
  private yaw = 0;
  private rates = new Vector3();

  reset(x: number, y: number, z: number) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.q.identity(); this.rates.set(0, 0, 0);
    this.yaw = 0; this.battery = 100; this.flying = false;
  }
  get heading() { const f = new Vector3(0, 0, -1).applyQuaternion(this.q); return Math.atan2(f.x, -f.z); }
  get tilt() { return UP.clone().applyQuaternion(this.q).angleTo(UP); }
  launch() { if (!this.flying && this.battery > 5) { this.flying = true; this.yaw = this.heading; this.q.setFromAxisAngle(UP, -this.yaw); this.vel.set(0, 2.2, 0); } }
  touchdown(y: number) { this.yaw = this.heading; this.pos.y = y; this.vel.set(0, 0, 0); this.q.setFromAxisAngle(UP, -this.yaw); this.rates.set(0, 0, 0); this.flying = false; }

  step(s: Sticks, dt: number, wind: Vector3, drain: number) {
    if (!this.flying) return;
    let thrust: number;
    if (this.acro) {
      const target = new Vector3(-expo(s.pitch) * 8.5, -expo(s.yaw) * 5, -expo(s.roll) * 9.5);
      this.rates.lerp(target, Math.min(1, dt * 14));
      const a = this.rates.length() * dt;
      if (a > 1e-7) this.q.multiply(new Quaternion().setFromAxisAngle(this.rates.clone().normalize(), a)).normalize();
      thrust = G * (s.throttle > 0 ? 1 + s.throttle * 3 : 1 + s.throttle);
      this.yaw = this.heading;
    } else {
      this.yaw += expo(s.yaw) * 2.8 * dt;
      const target = new Quaternion().setFromEuler(new Euler(-s.pitch * 0.8, -this.yaw, -s.roll * 0.8, 'YXZ'));
      this.q.slerp(target, Math.min(1, dt * 7));
      const climb = s.throttle * (s.throttle > 0 ? 9 : 6);
      thrust = Math.min(40, Math.max(0, (G + (climb - this.vel.y) * 4) / Math.max(0.5, Math.cos(this.tilt))));
    }
    if (this.battery <= 0) thrust = 0;
    const up = UP.clone().applyQuaternion(this.q), air = this.vel.clone().sub(wind);
    this.vel.addScaledVector(up, thrust * dt);
    this.vel.y -= G * dt;
    this.vel.addScaledVector(air, -(0.16 + 0.011 * air.length()) * dt);
    this.pos.addScaledVector(this.vel, dt);
    this.battery = Math.max(0, this.battery - (100 / 420) * (0.7 + 0.3 * (thrust / G) ** 1.3) * drain * dt); // about 7 minutes
  }
}
