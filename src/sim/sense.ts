// What the drone's sensors can tell (satellites, radio link, compass, cameras, battery warmth), and the warnings that follow from it.
import type { ColliderWorld } from './colliders';
import type { Craft, FlightMode } from './craft';
import type { Effect } from './damage';
import * as L from './layout';
import { rng } from './noise';
import type { Plane } from './traffic';

type V3 = [number, number, number];
/** level: 1 is a note, 2 means take care, 3 means act now. */
export interface Alert { id: string; level: 1 | 2 | 3; text: string; tip: string }
/** Satellites for a good fix, and the fewest that still give any. */
export const GOOD = 14, SOME = 8;
const TOP = 32, SKY: V3[] = (() => { const r = rng(4242); return Array.from({ length: TOP }, (_, i) => { const a = (i / TOP) * 6.2832 * 5 + r() * 0.9, up = 0.14 + ((i * 0.618) % 1) * 0.84, flat = Math.sqrt(1 - up * up); return [Math.cos(a) * flat, up, Math.sin(a) * flat] as V3; }); })();
const METAL = /pylon|power line|crane|mast|container|turbine|car|vehicle/;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export interface State {
  time: number; pos: V3; vel: V3; agl: number; airborne: boolean; water: boolean; battery: number; mode: FlightMode; phase: string;
  /** Wind and the worst gusts, in m/s. */ wind: number; planes: Plane[]; drain: number; limits: { height: number; distance: number }; height: number; away: number; hurt: Effect; damage: { props: number[]; guards: number[] }; guards: boolean;
  /** Percent of battery needed to fly home from here. */ need: number; inCloud: boolean; free: boolean; rough: number;
}

export class Senses {
  /** Satellites in view, and how well the drone can hold its place: 1 is firm, 0 drifts with the wind. */
  sats = TOP; hold = 1; vision = true;
  /** Radio link from 0 to 1, and how long it has been gone. */
  signal = 1; gone = 0; /** Metres of hill or wall in the way of the radio link. */ wall = 0;
  /** 0 is a clean compass, 1 is useless. */
  compass = 0; near: { d: number; away: V3; label: string } | null = null; aircraft = Infinity;
  /** Battery temperature in degrees Celsius. */
  temp: number; alerts: Alert[] = [];
  private seen = SKY.map(() => true); private turn = 0;

  /** real: off in games and in simple mode, where nothing ever interferes. */
  constructor(private world: ColliderWorld, private craft: Craft, readonly real: boolean) { this.temp = L.MAP.air >= 15 ? Math.max(20, L.MAP.air) : L.MAP.air + 9; }

  get gnss(): 'good' | 'low' | 'none' { return this.sats >= GOOD ? 'good' : this.sats >= SOME ? 'low' : 'none'; }
  get lost() { return this.gone > 1.2; }
  get bars() { return this.lost ? 0 : this.signal > 0.68 ? 4 : this.signal > 0.45 ? 3 : this.signal > 0.24 ? 2 : 1; }
  /** A cold battery gives less and empties sooner. */
  get chill() { return this.real ? clamp((13 - this.temp) / 22, 0, 0.6) : 0; }

  /** Runs ten times a second. */
  update(dt: number, s: State) {
    const p = s.pos, M = L.MAP; if (this.real) {
      // A few satellites at a time, so that looking for them costs next to nothing.
      for (let i = 0; i < 6; i++) { const k = this.turn++ % TOP; this.seen[k] = !this.world.shaded(p, SKY[k], 170); }
      this.sats = this.seen.reduce((n, v) => n + (v ? 1 : 0), 0);
      this.vision = s.agl < 10 && !s.water && !M.snow && (!M.dark || !!this.craft.night);
      const eyes: V3 = [L.PILOT.x, L.terrain(L.PILOT.x, L.PILOT.z) + 1.7, L.PILOT.z], d = Math.hypot(p[0] - eyes[0], p[1] - eyes[1], p[2] - eyes[2]), wall = this.wall = d > 4 ? this.world.covered(eyes, p) : 0;
      let want = 1 - Math.pow(d / this.craft.range, 1.5) - (wall > 0 ? Math.min(0.74, 0.12 + wall / 110) : 0) - (M.dark ? 0.07 : 0);
      for (const m of L.MASTS) { const q = Math.hypot(p[0] - m.x, p[2] - m.z); if (q < 60) want -= 0.42 * (1 - q / 60); }
      this.signal += (clamp(want) - this.signal) * Math.min(1, dt * 1.6); this.gone = this.signal < 0.09 || (this.gone > 1.2 && this.signal < 0.2) ? this.gone + dt : 0;
      const n = this.world.nearest(p); this.compass += ((n && METAL.test(n.label) ? clamp(1.15 - n.d / 4.5) : 0) - this.compass) * Math.min(1, dt * 2.5);
      if (s.airborne) this.temp += (M.air + 27 - this.temp) * Math.min(1, dt / 95);
    }
    const eye = this.real && this.craft.sees === 'around' && s.mode !== 'S' && (!M.dark || !!this.craft.night); this.near = eye && s.airborne ? this.world.sees(p, 10) : null;
    const hold = !this.real || this.gnss === 'good' || this.vision ? 1 : this.gnss === 'low' ? 0.72 : 0; this.hold += (hold - this.hold) * Math.min(1, dt * 1.5);
    this.aircraft = Infinity; for (const q of s.planes) if (q.speed > 18 && q.y - p[1] > -150) this.aircraft = Math.min(this.aircraft, Math.hypot(q.x - p[0], q.y - p[1], q.z - p[2]));
    this.alerts = s.airborne ? this.warn(s) : [];
  }

  private warn(s: State): Alert[] {
    const out: Alert[] = [], gps = this.craft.kind === 'gps', say = (id: string, level: 1 | 2 | 3, text: string, tip: string) => out.push({ id, level, text, tip }), M = L.MAP;
    if (gps && this.aircraft < 420) say('aircraft', this.aircraft < 230 ? 3 : 2, `Aircraft nearby: ${this.aircraft < 230 ? 'descend and give way' : 'stay low and keep clear'}`, 'Crewed aircraft always have priority. Go down, move away from their path and wait until they have gone.');
    if (this.real) {
      if (this.lost) say('lost', 3, gps ? (this.gnss === 'none' ? 'Signal lost: landing' : 'Signal lost: returning home') : 'Video signal lost', 'Something blocks the radio link, or you are too far away. A camera drone flies home by itself until the signal is back.');
      else if (this.signal < 0.26) say('signal', 2, 'Weak signal: fly with caution', 'Climb, or come back to where you can see the drone. Hills and buildings block the radio link.');
      if (gps && this.gnss === 'none' && !this.vision) say('gnss', 3, 'No GNSS: position hold is off', 'The drone drifts with the wind and cannot fly home by itself. Steer against the drift and move into open sky.');
      else if (gps && this.gnss !== 'good') say('gnss', 2, 'Low GNSS: fly with caution', this.vision ? 'Walls hide the satellites. The downward cameras hold the drone in place, but only while you stay low.' : 'Walls or hills hide the satellites, so the drone holds its place less well. Move into open sky.');
      if (gps && this.compass > 0.3) say('compass', 2, 'Compass interference: move away from metal', 'Steel and power lines confuse the compass, so the drone may turn or drift by itself.');
      if (gps && s.water && s.agl < 4) say('water', 2, 'Low over water: downward sensors unreliable', 'Water gives the downward sensors nothing to hold on to. Stay above 5 m.');
      if (gps && this.chill > 0.05) say('cold', 2, 'Battery cold: fly gently', 'A cold battery gives less power and empties sooner. Hover for a minute to warm it up before you fly off.');
      if (gps && M.dark && !this.craft.night && s.agl < 10) say('dark', 1, 'Too dark for the vision sensors', 'The drone relies on satellites alone here. Land by hand, slowly.');
      if (this.near && this.near.d < 6) say('near', this.near.d < 2.6 ? 3 : 2, `Obstacle ${Math.max(1, Math.round(this.near.d))} m away: braking`, 'The cameras around the drone stop it before it hits something. They cannot see thin wires, and they are off in Sport.');
      if (this.craft.sees === 'around' && s.mode === 'S') say('sport', 1, 'Sport: obstacle sensing is off', 'The drone will not brake for obstacles in Sport.');
    }
    if (s.wind > this.craft.wind) say('wind', 3, 'Wind too strong: land as soon as possible', 'The wind is stronger than this drone is built for. It may not make it back against the wind.');
    else if (s.wind > this.craft.wind * 0.62 && s.agl > 6) say('wind', 2, 'Strong wind: fly with caution', 'Fly low and keep the drone close. Going home against the wind takes longer and uses more battery.');
    if (s.rough > 0.35) say('wake', 2, 'Rough air behind an aircraft', 'Planes leave spinning air behind them. Keep well clear of their path.');
    if (s.inCloud) say('cloud', 3, 'In cloud: descend', 'You cannot see your drone in cloud, and neither can anyone else. Moisture also harms it.');
    const p = Math.min(...s.damage.props); if (p < 0.72) say('prop', p < 0.45 ? 3 : 2, p < 0.45 ? 'Propeller broken: land now' : 'Propeller damaged: land and check it', 'A bent or chipped blade shakes the drone and can come off. Land and repair it.');
    if (s.guards && Math.min(...s.damage.guards) < 0.35) say('guard', 2, 'Propeller guard broken', 'One corner has no protection left. Land and replace the guard.');
    if (s.battery <= 7) say('battery', 3, 'Battery critical: land now', 'The motors stop when the battery is empty.');
    else if (gps && s.battery < s.need + 2.5 && s.away > 25) say('home', 3, 'Battery only just enough to fly home', 'Start the return now. Flying against the wind needs even more.');
    else if (s.battery <= 20) say('battery', 3, s.free ? 'Low battery: land soon' : 'Low battery: return home', 'Land with some power left. Batteries drop quickly at the end.');
    if (gps && s.phase === 'fly') {
      if (s.height > s.limits.height - 0.6) say('height', 1, 'Maximum height reached', 'You set this limit in the flight settings.');
      if (s.away > s.limits.distance - 3) say('distance', 1, 'Maximum distance reached', 'You set this limit in the flight settings.');
    }
    return out.sort((a, b) => b.level - a.level);
  }
}

/** Percent of battery to get home and land: climb to the return height, fly back against the wind, and come down. */
export function homeNeed(c: { speed: number; minutes: number }, away: number, below: number, high: number, against: number, drain: number): number {
  const ground = Math.max(1.5, c.speed - Math.max(0, against)); return (away / ground + below / 3 + high / 2.2 + 4) * (100 / (c.minutes * 60)) * drain * 1.3;
}
