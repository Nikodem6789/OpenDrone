// The workshop: parts and fine tuning. Everything is worked out from the factory drone, so a reset always brings it back.
import { levelSpeed, type Craft, type CraftId, type FlightMode, type ModeSpec, type Quad } from './craft';

export type MotorKit = 'stock' | 'light' | 'strong';
export type PropKit = 'stock' | 'quiet' | 'fast';
export type BatteryKit = 'stock' | 'small' | 'large';
/** Fine tuning, as a share of the factory value. */
export const DIALS = ['speed', 'climb', 'punch', 'turn', 'time'] as const;
export type Dial = (typeof DIALS)[number];
export interface Build { motors: MotorKit; props: PropKit; battery: BatteryKit; guards: boolean; dials: Record<Dial, number> }
export const DIAL_MIN = 0.5, DIAL_MAX = 2;
export const stock = (): Build => ({ motors: 'stock', props: 'stock', battery: 'stock', guards: false, dials: { speed: 1, climb: 1, punch: 1, turn: 1, time: 1 } });

interface Part { name: string; text: string; /** Push from the motors. */ push?: number; /** Power used. */ draw?: number; /** Share of the drone's weight added. */ weight?: number; top?: number; store?: number; /** Pitch and loudness of the sound. */ tone?: number; loud?: number }
export const MOTORS: Record<MotorKit, Part> = {
  stock: { name: 'Factory', text: 'What it came with' },
  light: { name: 'Light', text: 'Weigh less, push a little less', push: 0.93, draw: 0.94, weight: -0.06, tone: 1.08 },
  strong: { name: 'Strong', text: 'More push, more weight, shorter flights', push: 1.28, draw: 1.16, weight: 0.07, tone: 0.92, loud: 1.2 },
};
export const PROPS: Record<PropKit, Part> = {
  stock: { name: 'Factory', text: 'A bit of everything' },
  quiet: { name: 'Quiet', text: 'Softer sound and longer flights, but slower', push: 0.97, draw: 0.92, top: 0.92, tone: 0.84, loud: 0.55 },
  fast: { name: 'Fast', text: 'A steeper angle for a higher top speed', draw: 1.1, top: 1.13, tone: 1.1, loud: 1.15 },
};
export const BATTERIES: Record<BatteryKit, Part> = {
  stock: { name: 'Factory', text: 'The one in the box' },
  small: { name: 'Small', text: 'Light and lively, empty sooner', store: 0.6, weight: -0.14 },
  large: { name: 'Large', text: 'Longer flights, slower to react', store: 1.5, weight: 0.17 },
};
/** Guards that clip on. Some drones have them built in, which costs them nothing extra. */
const GUARD: Part = { name: 'Guards', text: '', weight: 0.1, top: 0.92, draw: 1.05 };

/** What guards can take, in metres per second straight into a wall, before they break. Built-in ducts are stiffer. */
export const guardLimit = (c: Craft) => (c.guards ? (c.ducts ? 6.5 : 5) : 0);
/** Tuned drones fly for fun: no medals or records. Guards and paint do not count as tuning. */
export const isTuned = (b: Build) => b.motors !== 'stock' || b.props !== 'stock' || b.battery !== 'stock' || DIALS.some((k) => Math.abs(b.dials[k] - 1) > 0.001);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Repairs anything odd in a stored build, so an old or edited save can never break a flight. */
export function tidy(b: Partial<Build> | undefined): Build {
  const s = stock(); if (!b || typeof b !== 'object') return s;
  const pick = <K extends string>(v: unknown, list: Record<K, unknown>): K => (typeof v === 'string' && v in list ? (v as K) : ('stock' as K)), d = (b.dials ?? {}) as Partial<Record<Dial, number>>;
  return { motors: pick(b.motors, MOTORS), props: pick(b.props, PROPS), battery: pick(b.battery, BATTERIES), guards: b.guards === true, dials: Object.fromEntries(DIALS.map((k) => [k, Number.isFinite(d[k]) ? clamp(d[k]!, DIAL_MIN, DIAL_MAX) : 1])) as Record<Dial, number> };
}

/** The drone as it flies with these parts. */
export function tuned(c: Craft, b: Build): Craft {
  const add = b.guards && !c.guards, parts = [MOTORS[b.motors], PROPS[b.props], BATTERIES[b.battery], ...(add ? [GUARD] : [])], mul = (k: 'push' | 'draw' | 'top' | 'store' | 'tone' | 'loud') => parts.reduce((v, p) => v * (p[k] ?? 1), 1);
  const mass = 1 + parts.reduce((v, p) => v + (p.weight ?? 0), 0), lively = mul('push') / mass, top = mul('top') * Math.sqrt(mul('push')) * Math.pow(mass, -0.25) * b.dials.speed, d = b.dials;
  const base = { ...c, grams: Math.round(c.grams * mass), minutes: Math.max(1, Math.round(c.minutes * (mul('store') / (mul('draw') * Math.pow(mass, 1.3))) * d.time * 10) / 10), guards: c.guards || b.guards, pitch: c.pitch * mul('tone'), loud: (c.loud ?? 1) * mul('loud'), wind: Math.round(c.wind * Math.sqrt(lively) * Math.sqrt(Math.max(0.6, d.speed)) * (add ? 0.86 : 1) * 10) / 10, pace: c.pace * top };
  if (c.kind === 'fpv') {
    const power = Math.max(0.35, (1 + c.power) * lively * d.punch - 1);
    // Air drag has to follow, so that full power still ends at the wanted top speed.
    const flow = c.flow * top, same = Math.abs(power - c.power) < 1e-9 && Math.abs(top - 1) < 1e-9;
    return { ...base, kind: 'fpv', power, flow, drag: same ? c.drag : dragFor({ power, flow }, levelSpeed(c) * top), climb: c.climb * lively * d.climb, turn: c.turn * d.turn * Math.pow(lively, 0.4), snap: c.snap * lively, mah: Math.round(c.mah * mul('store')) } as Craft;
  }
  const modes = Object.fromEntries((Object.entries(c.modes) as [FlightMode, ModeSpec][]).map(([k, m]) => [k, { ...m, speed: m.speed * top, up: m.up * lively * d.climb, down: m.down * (0.5 + 0.5 * d.climb), accel: m.accel * lively * d.punch, yaw: m.yaw * d.turn }])) as Record<FlightMode, ModeSpec>;
  return { ...base, kind: 'gps', modes } as Craft;
}
/** The air drag at which an FPV drone just reaches a top speed. */
export function dragFor(c: Pick<Quad, 'power' | 'flow'>, speed: number): number { let a = 0.01, b = 60; for (let i = 0; i < 30; i++) { const m = Math.sqrt(a * b); if (levelSpeed({ ...c, drag: m }) > speed) a = m; else b = m; } return a; }

/** The numbers shown in the workshop. More is better for all of them, apart from the weight. */
export interface Specs { speed: number; climb: number; punch: number; turn: number; time: number; weight: number; wind: number }
export function specs(c: Craft): Specs {
  if (c.kind === 'gps') return { speed: c.modes.S.speed, climb: c.modes.S.up, punch: c.modes.S.accel, turn: c.modes.S.yaw, time: c.minutes, weight: c.grams, wind: c.wind };
  return { speed: levelSpeed(c), climb: c.climb, punch: c.power * 9.81, turn: 600 * c.turn, time: c.minutes, weight: c.grams, wind: c.wind };
}
export type Builds = Partial<Record<CraftId, Build>>;
