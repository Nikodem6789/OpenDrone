// The hangar. Weights, speeds and flight times of the named drones come from their makers' published figures.
// How the FPV drones feel (power, drag, turning) is tuned by hand.
export type CraftId = 'atom' | 'mini4' | 'mavic4' | 'neo' | 'avata2' | 'fpv' | 'racer' | 'whoop';
export type FlightMode = 'V' | 'N' | 'S';
export interface ModeSpec { name: string; speed: number; up: number; down: number; accel: number; yaw: number }
interface Base {
  id: CraftId; name: string; maker: string; blurb: string; grams: number; minutes: number;
  /** Seen from the chase camera, compared with the Atom 2. */
  size: number;
  /** Propeller guards let it bounce off things at low speed. */
  guards: boolean;
  /** Metres per second that earns a gold medal in a race. */
  pace: number; pitch: number; lens: number;
  /** Strongest wind it can hold its place in, in metres per second. */
  wind: number;
  /** Which way it can see obstacles by itself. Around: in every direction. Down: only for landing and hovering. */
  sees: 'around' | 'down' | 'none';
  /** Its sensors also work in the dark. */
  night?: boolean;
  /** The guards are ducts that are part of the body. */
  ducts?: boolean;
  /** Radio range in open country, in metres. The maps are small, so it is much shorter than the real one. */
  range: number;
  loud?: number;
}
export type Craft = Base & ({ kind: 'gps'; modes: Record<FlightMode, ModeSpec> } | Quad);
/** What makes an FPV drone fly the way it does. */
export interface Quad {
  kind: 'fpv'; /** Push beyond what it needs to hover: 5 means six times its weight. */ power: number; drag: number;
  /** Speed of the air through the propellers, in m/s, at which they stop pushing. */ flow: number;
  /** Furthest lean and fastest climb in Assisted. */ lean: number; climb: number;
  /** Share of the chosen turn rates. */ turn: number; /** Strongest turning push, in rad/s². */ snap: number; /** Seconds the motors need to follow. */ lag: number;
  cells: number; mah: number; /** How hard it can hit something, in m/s, and still fly on. */ tough: number;
}
const modes = (names: [string, string, string], speed: number[], up: number[], down: number[], accel: number[]): Record<FlightMode, ModeSpec> =>
  Object.fromEntries((['V', 'N', 'S'] as const).map((k, i) => [k, { name: names[i], speed: speed[i], up: up[i], down: down[i], accel: accel[i], yaw: [50, 80, 110][i] }])) as Record<FlightMode, ModeSpec>;
const CNS: [string, string, string] = ['Cine', 'Normal', 'Sport'];

export const CRAFTS: Craft[] = [
  { id: 'atom', wind: 10.7, sees: 'down', range: 1500, name: 'Atom 2', maker: 'Potensic', blurb: 'Steady, light and easy to fly', kind: 'gps', grams: 249, minutes: 32, size: 1, guards: false, pace: 9.5, pitch: 1, lens: 79.4, modes: modes(['Video', 'Normal', 'Sport'], [6, 10, 16], [2, 4, 5], [2, 3, 4], [2.5, 4, 4.5]) },
  { id: 'mini4', wind: 10.7, sees: 'around', range: 1800, name: 'Mini 4 Pro', maker: 'DJI', blurb: 'Pocket sized, quick to climb', kind: 'gps', grams: 249, minutes: 34, size: 1, guards: false, pace: 9.8, pitch: 1.06, lens: 82.1, modes: modes(CNS, [12, 12, 16], [3, 5, 5], [3, 5, 5], [2.5, 4.5, 5.5]) },
  { id: 'mavic4', wind: 12, sees: 'around', night: true, range: 2400, loud: 1.25, name: 'Mavic 4 Pro', maker: 'DJI', blurb: 'Big, powerful and very fast', kind: 'gps', grams: 1063, minutes: 51, size: 1.5, guards: false, pace: 14, pitch: 0.72, lens: 72, modes: modes(CNS, [15, 15, 25], [6, 6, 10], [6, 6, 10], [3, 5.5, 8]) },
  { id: 'neo', wind: 8, sees: 'down', ducts: true, range: 1000, loud: 0.8, name: 'Neo', maker: 'DJI', blurb: 'Tiny, with guards that shrug off bumps', kind: 'gps', grams: 135, minutes: 18, size: 0.65, guards: true, pace: 5.4, pitch: 1.45, lens: 117.6, modes: modes(CNS, [4, 6, 8], [0.5, 2, 3], [0.5, 2, 2], [2.5, 4, 5]) },
  { id: 'avata2', wind: 10.7, sees: 'down', ducts: true, range: 1600, name: 'Avata 2', maker: 'DJI', blurb: 'Smooth FPV with guards', kind: 'fpv', grams: 377, minutes: 23, size: 0.95, guards: true, pace: 13, pitch: 0.95, lens: 155, power: 2.1, drag: 0.988, flow: 44, lean: 0.62, climb: 8, turn: 0.75, snap: 130, lag: 0.045, cells: 4, mah: 2150, tough: 8 },
  { id: 'fpv', wind: 14, sees: 'none', range: 1300, loud: 1.3, name: 'Freestyle 5"', maker: 'FPV', blurb: 'The all-rounder for flips and tricks', kind: 'fpv', grams: 680, minutes: 7, size: 1, guards: false, pace: 16, pitch: 1, lens: 150, power: 5.6, drag: 0.94, flow: 64, lean: 0.85, climb: 10, turn: 1, snap: 270, lag: 0.03, cells: 6, mah: 1300, tough: 8.5 },
  { id: 'racer', wind: 15, sees: 'none', range: 1100, loud: 1.35, name: 'Racer 5"', maker: 'FPV', blurb: 'Stripped down and brutally fast', kind: 'fpv', grams: 480, minutes: 4, size: 0.9, guards: false, pace: 20, pitch: 1.18, lens: 150, power: 8, drag: 0.677, flow: 78, lean: 1.05, climb: 15, turn: 1.2, snap: 400, lag: 0.022, cells: 6, mah: 1100, tough: 7.5 },
  { id: 'whoop', wind: 5, sees: 'none', ducts: true, range: 420, loud: 0.6, name: 'Tiny Whoop', maker: 'FPV', blurb: 'Palm sized. Fits through anything', kind: 'fpv', grams: 28, minutes: 4, size: 0.42, guards: true, pace: 9, pitch: 1.9, lens: 145, power: 2.6, drag: 3.467, flow: 26, lean: 0.75, climb: 6, turn: 1.1, snap: 230, lag: 0.035, cells: 1, mah: 300, tough: 13 },
];
export const craftOf = (id: string): Craft => CRAFTS.find((c) => c.id === id) ?? CRAFTS[0];
/** Air drag in m/s² at a speed. */
export const airDrag = (drag: number, v: number) => (0.14 + 0.012 * v) * drag * v;
/** Fastest level flight of an FPV drone: full power, leaning just so far that it neither climbs nor sinks. */
export function levelSpeed(c: Pick<Quad, 'power' | 'drag' | 'flow'>): number {
  const G = 9.81, spare = (v: number) => { let s = 0.9, push = 0; for (let i = 0; i < 24; i++) { push = G * (1 + c.power) * Math.max(0, 1 - (v * s) / c.flow); s = (s + Math.sqrt(1 - Math.min(1, G / Math.max(1e-6, push)) ** 2)) / 2; } return push < G ? -1 : push * s - airDrag(c.drag, v); };
  let a = 0, b = c.flow * 1.5; for (let i = 0; i < 32; i++) { const m = (a + b) / 2; if (spare(m) > 0) a = m; else b = m; } return a;
}
/** Top level speed. */
export const topSpeed = (c: Craft) => (c.kind === 'gps' ? Math.round(c.modes.S.speed * 10) / 10 : Math.round(levelSpeed(c)));
/** Paint colours and the level that unlocks each one. */
export const PAINTS: { name: string; color: number | null; level: number }[] = [
  { name: 'Factory', color: null, level: 1 }, { name: 'Sunset', color: 0xff6a2b, level: 2 }, { name: 'Ocean', color: 0x1687ff, level: 3 }, { name: 'Lime', color: 0x8fdc1f, level: 4 },
  { name: 'Magenta', color: 0xe82b8a, level: 6 }, { name: 'Violet', color: 0x7a4dff, level: 8 }, { name: 'Gold', color: 0xe0a92e, level: 11 }, { name: 'Midnight', color: 0x16181d, level: 15 },
];
