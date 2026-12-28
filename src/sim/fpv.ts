// FPV drones: four motors that need a moment to follow, real inertia, no GPS and no position hold. It carries its speed until you stop it.
import { Euler, Quaternion, Vector3 } from 'three';
import type { Sticks } from './atom';
import { craftOf, type Craft } from './craft';
import type { Effect } from './damage';

export type FpvCraft = Extract<Craft, { kind: 'fpv' }>;

const G = 9.81, UP = new Vector3(0, 1, 0), TURN = Math.PI * 2, RAD = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
export type Flip = 'front' | 'back' | 'left' | 'right';
// Body axes: +x turns the nose up, +y turns left, +z rolls left.
const FLIPS: Record<Flip, Vector3> = { front: new Vector3(-1, 0, 0), back: new Vector3(1, 0, 0), left: new Vector3(0, 0, 1), right: new Vector3(0, 0, -1) };

/** How the sticks turn the drone in Acro, in degrees per second: around the middle, at full stick, and how long it stays gentle in between (0 to 1). The same three numbers as "Actual" rates in Betaflight. */
export interface Rates { center: number; max: number; expo: number }
export interface RateSet { roll: Rates; pitch: Rates; yaw: Rates }
export const RATES: RateSet = { roll: { center: 150, max: 600, expo: 0.4 }, pitch: { center: 150, max: 600, expo: 0.4 }, yaw: { center: 110, max: 420, expo: 0.3 } };
/** Turn rate for a stick from -1 to 1. */
export function actual(s: number, r: Rates): number { const a = Math.abs(s), bent = a * (s ** 5 * r.expo + s * (1 - r.expo)); return s * r.center + Math.max(0, r.max - r.center) * bent; }

/** Volts in each cell when nothing is running, for a charge from 0 to 100. */
export const cellVolts = (charge: number) => { const c = clamp(charge, 0, 100) / 100; return 3.3 + 0.9 * c - 0.28 * Math.sin(Math.PI * c) * (1 - c * 0.45) + 0.22 * (1 - Math.exp(-c * 9)) * (1 - c); };

export class Fpv {
  pos = new Vector3(); vel = new Vector3();
  q = new Quaternion();
  /** Measured turn rate around the body axes, in radians per second. */
  rates = new Vector3();
  battery = 100; /** Push of all motors together, in m/s². */ thrust = 0;
  flying = false;
  /** Assisted levels itself and holds height at centre throttle. Acro does neither, like a real FPV drone. */
  acro = false;
  /** The throttle works like on a real drone: no power at the bottom, and hovering somewhere below the middle. For transmitters whose throttle stays where you leave it. */
  real = false;
  stick: RateSet = RATES;
  /** Motor speed from 0 to 1. */
  spin = 0;
  /** How much it shakes in its own rough air, from 0 to 1. */
  wash = 0;
  /** Volts in each cell right now. They sag under load. */
  cell = 4.2;
  /** What the throttle asks for, from 0 to 1. */
  gas = 0;
  private yaw = 0;
  private turn = new Vector3(); private push = new Vector3(); private noise = new Vector3(); private age = 0;
  private flipping: { axis: Vector3; left: number } | null = null;

  constructor(readonly craft: FpvCraft = craftOf('fpv') as FpvCraft) {}
  get autoFlip() { return !!this.flipping; }
  get heading() {
    const f = new Vector3(0, 0, -1).applyQuaternion(this.q);
    // Nose straight up or down has no heading, so keep the last one.
    return Math.hypot(f.x, f.z) < 0.15 ? this.yaw : Math.atan2(f.x, -f.z);
  }
  get upright() { return UP.clone().applyQuaternion(this.q).y; }
  get tilt() { return Math.acos(clamp(this.upright, -1, 1)); }
  /** Volts of the whole battery, and charge used in milliampere hours. */
  get volts() { return this.cell * this.craft.cells; }
  get used() { return Math.round(((100 - this.battery) / 100) * this.craft.mah); }

  reset(x: number, y: number, z: number) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.q.identity(); this.still();
    this.yaw = 0; this.battery = 100; this.cell = cellVolts(100); this.flying = false; this.thrust = this.spin = 0;
  }
  private still() { this.rates.set(0, 0, 0); this.turn.set(0, 0, 0); this.push.set(0, 0, 0); this.noise.set(0, 0, 0); this.flipping = null; this.wash = 0; }
  /** Leaves the ground. With a real throttle the stick does that, so it gets no hop. */
  launch() {
    if (this.flying || this.battery <= 5) return;
    this.flying = true; this.yaw = this.heading; this.q.setFromAxisAngle(UP, -this.yaw); this.still(); this.vel.set(0, this.real ? 0.4 : 4, 0); this.hover();
  }
  /** Motors at the speed that carries it. */
  hover() { this.thrust = G; this.spin = Math.sqrt(1 / (1 + this.craft.power)); }
  touchdown(y: number) {
    this.yaw = this.heading; this.pos.y = y; this.vel.set(0, 0, 0); this.q.setFromAxisAngle(UP, -this.yaw);
    this.still(); this.flying = false; this.thrust = this.spin = this.gas = 0;
  }
  /** Turns it to a heading, level. */
  face(a: number) { this.yaw = a; this.q.setFromAxisAngle(UP, -a); this.still(); }
  /** Puts the drone the right way up, keeping its heading. */
  level() { this.yaw = this.heading; this.q.setFromAxisAngle(UP, -this.yaw); this.turn.set(0, 0, 0); this.push.set(0, 0, 0); this.flipping = null; }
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
  /** Push in m/s² that a throttle position asks for in Acro, on a full battery. */
  wanted(throttle: number) {
    const most = G * (1 + this.craft.power); if (this.real) return most * clamp((1 + throttle) / 2, 0, 1) ** 1.4;
    return throttle > 0 ? G + (most - G) * throttle ** 1.6 : G * (1 + throttle) ** 1.2; // the middle of the stick hovers
  }

  step(s: Sticks, dt: number, wind: Vector3, drain: number, hurt?: Effect, agl = 99) {
    if (!this.flying) return; const before = this.q.clone(), n = Math.max(1, Math.round(dt * 250)); for (let i = 0; i < n; i++) this.sub(s, dt / n, wind, hurt, agl);
    const d = before.invert().multiply(this.q), sign = d.w < 0 ? -1 : 1; this.rates.set(d.x, d.y, d.z).multiplyScalar((2 * sign) / dt); if (this.acro || this.flipping) this.yaw = this.heading;
    this.battery = Math.max(0, this.battery - (100 / (this.craft.minutes * 60)) * (0.7 + 0.3 * (this.thrust / G) ** 1.2) * drain * (hurt?.drain ?? 1) * dt);
  }
  private sub(s: Sticks, dt: number, wind: Vector3, hurt: Effect | undefined, agl: number) {
    const c = this.craft, up = UP.clone().applyQuaternion(this.q), air = this.vel.clone().sub(wind), along = air.dot(up), side = Math.sqrt(Math.max(0, air.lengthSq() - along * along)); this.age += dt;
    // The battery: volts fall with the charge and sag while the motors pull hard. Push goes with the square of the volts.
    const empty = 1 - this.battery / 100; this.cell += (cellVolts(this.battery) - 0.27 * this.spin ** 2.4 * (1 + 0.6 * empty) - this.cell) * ease(dt, 0.08); const most = G * (1 + c.power) * Math.min(1, this.cell / 3.86) ** 2;

    // What the sticks ask for: a turn rate around each axis, and a push.
    const want = new Vector3(); let goal: number;
    if (this.flipping) {
      const f = this.flipping; f.left -= this.turn.dot(f.axis) * dt; want.copy(f.axis).multiplyScalar(Math.min(13.5, 3.6 + Math.max(0, f.left) * 6)); goal = 1.2; if (f.left < 0.22) this.flipping = null;
    } else if (this.acro) {
      want.set(-actual(s.pitch, this.stick.pitch), -actual(s.yaw, this.stick.yaw), -actual(s.roll, this.stick.roll)).multiplyScalar(RAD * c.turn); goal = this.wanted(s.throttle);
    } else {
      const bend = (v: number) => v * (0.3 + 0.7 * v * v), spin = bend(s.yaw) * 3 * c.turn; this.yaw += spin * dt;
      const to = this.q.clone().invert().multiply(new Quaternion().setFromEuler(new Euler(-s.pitch * c.lean, -this.yaw, -s.roll * c.lean, 'YXZ'))); if (to.w < 0) to.set(-to.x, -to.y, -to.z, -to.w);
      const half = Math.hypot(to.x, to.y, to.z), a = 2 * Math.atan2(half, to.w); if (half > 1e-6) want.set(to.x, to.y, to.z).multiplyScalar((Math.min(9.5, a * 9) / half)); want.y -= spin * Math.max(0, up.y);
      const climb = s.throttle * (s.throttle > 0 ? c.climb : 7); goal = up.y > 0.25 ? clamp((G + (climb - this.vel.y) * 4) / Math.max(0.5, up.y), 0, G * (1 + c.power)) : 1.5;
    }

    // Motors: they need a moment to follow, and push less the faster the air already moves through them.
    if (this.battery <= 0) goal = 0; const k = along / c.flow, ratio = clamp(goal / most, 0, 1), holds = !this.acro && !this.flipping, gas = holds ? (k + Math.sqrt(k * k + 4 * ratio)) / 2 : Math.sqrt(ratio); this.gas = clamp(holds || this.flipping ? gas ** 2 : ratio ** (1 / 1.4), 0, 1);
    this.spin += (clamp(gas, 0, 1) - this.spin) * ease(dt, c.lag);
    // Sinking into the air it has just pushed down makes it shake and lose push. Moving sideways gets it out of there.
    const rough = clamp((-along - 1.8) / 5, 0, 1) * clamp(1 - side / 11, 0, 1) * clamp((this.spin - 0.2) * 3, 0, 1); this.wash += (rough - this.wash) * ease(dt, 0.09);
    let push = most * Math.max(0, this.spin * (this.spin - k)) * (1 - 0.22 * this.wash) * (1 + 0.16 * Math.exp(-Math.max(0, agl) / 0.28)); if (hurt && !this.flipping) push *= hurt.push; this.thrust = push;

    // Turning: the motors on one side speed up. That push is limited, comes a little late, and has to get the mass moving first.
    const late = Math.max(0.008, c.lag * 0.6), hard = c.snap * (0.45 + 0.55 * Math.min(1, this.spin * 1.7)), gain = 0.45 / late, ask = want.sub(this.turn).multiplyScalar(gain); ask.set(clamp(ask.x, -hard, hard), clamp(ask.y, -hard * 0.34, hard * 0.34), clamp(ask.z, -hard, hard));
    this.push.lerp(ask, ease(dt, late)); this.turn.addScaledVector(this.push, dt);
    if (this.wash > 0.01) { const a = this.age * TURN; this.noise.set(Math.sin(a * 9.1) + Math.sin(a * 13.7 + 1), 0.4 * Math.sin(a * 7.3 + 2), Math.sin(a * 11.3 + 4) + Math.sin(a * 15.9 + 3)); this.turn.addScaledVector(this.noise, this.wash * c.snap * (this.acro ? 0.21 : 0.1) * dt); }
    const spin = this.turn.clone();
    // A damaged propeller pushes less: the drone dips towards that corner and turns by itself.
    if (hurt && !this.flipping) { const w = this.acro ? 1.1 : 2.6; spin.x += hurt.lean[1] * w; spin.y -= hurt.turn * 0.5; spin.z -= hurt.lean[0] * w; }
    const a = spin.length() * dt; if (a > 1e-7) this.q.multiply(new Quaternion().setFromAxisAngle(spin.normalize(), a)).normalize();

    this.vel.addScaledVector(up, push * dt); this.vel.y -= G * dt;
    this.vel.addScaledVector(air, -(0.14 + 0.012 * air.length()) * c.drag * dt);
    this.pos.addScaledVector(this.vel, dt);
  }
}
