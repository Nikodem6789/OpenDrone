// What an event is made of: something that starts, watches the drone, and ends with stars. Races, jobs and lessons all work this way. No graphics.
import type { Quaternion, Vector3 } from 'three';
import type { Sfx } from '../audio';
import type { Sticks } from './atom';

/** A place to start from. a is the heading. hover: it hangs in the air there instead of standing on the ground. */
export interface Spawn { x: number; y: number; z: number; a: number; hover: boolean }
/** What the drone is doing at this moment. */
export interface Flying { pos: Vector3; vel: Vector3; q: Quaternion; yaw: number; flying: boolean; /** Height above the ground or water. */ agl: number; sticks: Sticks; /** Where its camera looks. */ look: Vector3 }
/** Something the game should play or show right now. */
export interface Cue { sound?: Sfx; k?: number; /** A short note at the bottom. */ say?: string; /** Large, in the middle of the screen. */ big?: string; /** Small text next to the middle, green when good. */ split?: string; good?: boolean; /** Puts the drone back where it began. */ home?: boolean }
export type Stars = 0 | 1 | 2 | 3;
export interface Outcome {
  stars: Stars; title: string; text: string;
  /** What is kept as your best, and how it is written. */ value: number; better: 'low' | 'high'; show: (v: number) => string;
  /** Everyone who took part, best first. */ table?: { name: string; color: number; time: string; you: boolean }[];
}
/** A frame drawn around something on the screen. r is its size in metres, fill a ring from 0 to 1. */
export interface Mark { at: { x: number; y: number; z: number }; r: number; tone: 'go' | 'good' | 'bad' | 'calm'; text?: string; fill?: number }
/** What an event may ask about the world around it. */
export interface World {
  /** What a ball touches, or null. */ hit(p: Mark['at'], r: number): string | null; /** Highest thing below a point that can hold something. */ floor(x: number, y: number, z: number): number;
  /** Open air around a point, in metres. */ room(p: Mark['at']): number; /** Something solid is in between. */ blocked(a: Mark['at'], b: Mark['at']): boolean; wind: Vector3;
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
  /** Frames around things that matter. */
  readonly marks?: Mark[];
  /** The button for photos and other things was pressed. */
  act?(f: Flying): Cue[];
  /** What that button does here. */
  readonly button?: string;
  /** The drone has a thermal camera. */
  readonly thermal?: boolean;
  /** Where you have to search. */
  readonly area?: { x: number; z: number; r: number };
  /** Your drone waits in the air while something is shown. */
  readonly held?: boolean;
  /** Stick movements to follow. */
  readonly hands?: { sticks: Sticks; say: string } | null;
  /** The game has seen a trick. */
  trick?(t: { name: string; combo: number }): void;
  /** Rods to bump into. */
  readonly solids?: { a: Mark['at']; b: Mark['at']; r: number; label: string }[];
  /** Something that hangs from the drone pulls at it, in m/s². */
  readonly pull?: Vector3;
}
export const NOTHING: Cue[] = [];
export const clock = (s: number, digits = 2) => { const m = Math.floor(s / 60), r = (s - m * 60).toFixed(digits); return m ? `${m}:${r.padStart(digits ? 3 + digits : 2, '0')}` : r; };
