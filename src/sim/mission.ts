// What an event is made of: something that starts, watches the drone, and ends with stars. Races, jobs and lessons all work this way. No graphics.
import type { Quaternion, Vector3 } from 'three';
import type { Sfx } from '../audio';
import type { Sticks } from './atom';

/** A place to start from. a is the heading. hover: it hangs in the air there instead of standing on the ground. */
export interface Spawn { x: number; y: number; z: number; a: number; hover: boolean }
/** What the drone is doing at this moment. */
export interface Flying { pos: Vector3; vel: Vector3; q: Quaternion; yaw: number; flying: boolean; /** Height above the ground or water. */ agl: number; sticks: Sticks; /** Where its camera looks. */ look: Vector3 }
/** Something the game should play or show right now. */
export interface Cue { sound?: Sfx; k?: number; /** A short note at the bottom. */ say?: string; /** Large, in the middle of the screen. */ big?: string; /** Small text next to the middle, green when good. */ split?: string; good?: boolean }
export type Stars = 0 | 1 | 2 | 3;
export interface Outcome {
  stars: Stars; title: string; text: string;
  /** What is kept as your best, and how it is written. */ value: number; better: 'low' | 'high'; show: (v: number) => string;
  /** Everyone who took part, best first. */ table?: { name: string; color: number; time: string; you: boolean }[];
}
/** Numbers that say all there is to draw. They are also written down for replays. */
export const STATE = 40;

export interface Mission {
  readonly state: Float32Array;
  readonly start: Spawn;
  /** Seconds until you may fly. The clock waits as well. */
  wait: number;
  /** Seconds since the start. */
  time: number;
  outcome: Outcome | null;
  /** Shown before the start. */
  readonly brief: string;
  step(from: Vector3, f: Flying, dt: number): Cue[];
  /** Where a crashed drone goes on, or null when a crash ends it. */
  back(): Spawn | null;
  /** Where to go next. */
  readonly target: { x: number; y: number; z: number } | null;
  /** The line at the top of the screen. */
  readonly line: string;
  /** A second line below it, for example what is close by. */
  readonly note?: string;
  /** Push of something that hangs from the drone or pulls at it, in m/s². */
  pull?(f: Flying, dt: number): Vector3 | null;
}
export const NOTHING: Cue[] = [];
export const clock = (s: number, digits = 2) => { const m = Math.floor(s / 60), r = (s - m * 60).toFixed(digits); return m ? `${m}:${r.padStart(digits ? 3 + digits : 2, '0')}` : r; };
