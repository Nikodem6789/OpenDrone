// What breaks, what it does to the flight, and what propeller guards can save.
// Corners: 0 front left, 1 front right, 2 back right, 3 back left. Health runs from 1 (new) to 0 (broken).
import { clamp01 } from './noise';

export interface Damage { props: number[]; motors: number[]; arms: number[]; guards: number[]; camera: number; battery: number; /** Water got in. */ wet: boolean }
export const CORNERS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
export const CORNER_NAMES = ['front left', 'front right', 'back right', 'back left'];
export const intact = (): Damage => ({ props: [1, 1, 1, 1], motors: [1, 1, 1, 1], arms: [1, 1, 1, 1], guards: [1, 1, 1, 1], camera: 1, battery: 1, wet: false });
/** Below this a part has to be replaced. */
export const WORN = 0.7;

/** How much of a hit each corner takes. side points from the drone to what it hit: x right, z back. */
export function share(x: number, z: number): number[] {
  const l = Math.hypot(x, z); if (l < 0.25) return [0.25, 0.25, 0.25, 0.25]; // hit from above or below
  const w = CORNERS.map(([a, b]) => Math.max(0, (a * x + b * z) / (l * Math.SQRT2)) ** 2), sum = w.reduce((a, b) => a + b, 0) || 1; return w.map((v) => v / sum);
}

export type Outcome = 'bounce' | 'nick' | 'guard' | 'crash';
/**
 * A touch in flight. into: speed straight at the obstacle in m/s. limit: what the guards take, 0 without any.
 * bounce: the guards held. guard: one of them broke but saved the drone. nick: the blades touched and got damaged. crash: too hard.
 */
export function touch(d: Damage, x: number, z: number, into: number, limit: number): Outcome {
  const w = share(x, z), main = w.indexOf(Math.max(...w)), cover = limit ? w.reduce((s, v, i) => s + v * d.guards[i], 0) : 0;
  if (cover > 0.25) {
    const e = into / limit; if (e > 1.6) return 'crash';
    w.forEach((v, i) => (d.guards[i] = clamp01(d.guards[i] - v * e * e * (e > 1 ? 0.6 : 0.16))));
    if (e <= 1) return 'bounce'; d.guards[main] = 0; d.props[main] = Math.max(0.3, d.props[main] - 0.35 * (e - 1) - 0.1); return 'guard';
  }
  if (into > 1.6) return 'crash';
  w.forEach((v, i) => (d.props[i] = clamp01(d.props[i] - v * (0.12 + into * 0.34)))); return d.props[main] < 0.15 ? 'crash' : 'nick';
}

/** A crash that a small FPV drone can survive. hard: 0 is a scrape, 1 is all it can take. Returns false when a propeller is gone or the camera or battery gave up, so it cannot fly on. */
export function scuff(d: Damage, x: number, z: number, hard: number, guarded: boolean, r: () => number): boolean {
  const w = share(x, z), main = w.indexOf(Math.max(...w)), k = (0.08 + 0.3 * hard ** 1.5) * (guarded ? 0.45 : 1);
  w.forEach((v, i) => (d.props[i] = clamp01(d.props[i] - v * k * (0.7 + r() * 0.6)))); if (hard > 0.6 && r() < 0.35) d.arms[main] = clamp01(d.arms[main] - 0.12 - r() * 0.2); if (hard > 0.5 && r() < 0.3) d.camera = clamp01(d.camera - 0.1 - r() * 0.2);
  return Math.min(...d.props) > 0.2 && Math.min(...d.arms) > 0.2 && d.camera > 0.15 && d.battery > 0.3;
}

/** What a crash leaves behind. speed in m/s, r gives random numbers from 0 to 1. At least one propeller always breaks. */
export function wreck(d: Damage, x: number, z: number, speed: number, guarded: boolean, wet: boolean, r: () => number): Damage {
  const w = share(x, z), main = w.indexOf(Math.max(...w)), out: Damage = { props: [...d.props], motors: [...d.motors], arms: [...d.arms], guards: [...d.guards], camera: d.camera, battery: d.battery, wet: d.wet || wet };
  const front = clamp01(-z), hurt = clamp01(speed / 18), hits = Math.min(3, 1 + Math.floor(speed / 8 + r())), order = [0, 1, 2, 3].sort((a, b) => w[b] - w[a]);
  for (let i = 0; i < hits; i++) out.props[order[i]] = r() * 0.15;
  if (guarded) for (let i = 0; i < Math.max(1, hits - 1); i++) out.guards[order[i]] = 0;
  if (speed > 6 && r() < 0.35 + hurt) out.arms[main] = 0.1 + r() * 0.3;
  if (speed > 8 && r() < 0.25 + hurt * 0.6) out.motors[main] = r() * 0.25;
  if (r() < 0.18 + front * 0.45 + hurt * 0.3) out.camera = r() * 0.45;
  if (speed > 13 && r() < 0.3 + hurt * 0.4) out.battery = 0.2 + r() * 0.3;
  if (wet) { out.battery = 0; out.camera = Math.min(out.camera, 0.3); const m = Math.floor(r() * 4); out.motors[m] = 0.2; }
  return out;
}

export interface Effect { /** Push left, compared with a new drone. */ push: number; /** 0 is smooth, 1 is awful. */ shake: number; /** Where it wants to lean: x right, z back. */ lean: [number, number]; turn: number; drain: number; /** 0 clear, 1 cracked and dirty. */ lens: number }
export function effects(d: Damage): Effect {
  const lack = CORNERS.map((_, i) => 1 - clamp01(d.props[i]) * (0.35 + 0.65 * clamp01(d.motors[i])) * (0.6 + 0.4 * clamp01(d.arms[i]))), sum = lack.reduce((a, b) => a + b, 0), worst = Math.max(...lack);
  const lean = CORNERS.reduce<[number, number]>((v, [x, z], i) => [v[0] + x * lack[i], v[1] + z * lack[i]], [0, 0]);
  // Opposite corners turn the same way, so uneven push also turns the drone.
  return { push: 1 - worst * 0.55, shake: clamp01(sum * 0.42), lean, turn: lack[0] + lack[2] - lack[1] - lack[3], drain: 1 + sum * 0.12 + (1 - clamp01(d.battery)) * 0.7, lens: clamp01(1 - d.camera) };
}
/** Anything worth a visit to the workbench. */
export const needsRepair = (d: Damage, guarded: boolean) => d.wet || d.camera < WORN || d.battery < WORN || [d.props, d.motors, d.arms, ...(guarded ? [d.guards] : [])].some((l) => l.some((v) => v < WORN));

export type Job = { kind: 'prop' | 'motor' | 'arm' | 'guard'; corner: number } | { kind: 'camera' | 'battery' | 'dry' };
/** Jobs on the workbench, in the order a mechanic would do them. */
export function jobs(d: Damage, guarded: boolean): Job[] {
  const out: Job[] = [], each = (kind: 'prop' | 'motor' | 'arm' | 'guard', l: number[]) => l.forEach((v, corner) => { if (v < WORN) out.push({ kind, corner }); });
  if (d.battery < WORN) out.push({ kind: 'battery' }); if (d.wet) out.push({ kind: 'dry' }); each('arm', d.arms); each('motor', d.motors); each('prop', d.props); if (guarded) each('guard', d.guards); if (d.camera < WORN) out.push({ kind: 'camera' }); return out;
}
