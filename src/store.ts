import type { RegionId } from './sim/rules';
import type { CraftId } from './sim/craft';
import type { MapId } from './sim/maps';
import type { Mode } from './sim/run';
import type { Level } from './quality';

/** auto follows the device. */
export type Theme = 'auto' | 'light' | 'dark';
export interface Settings {
  region: RegionId | null; craft: CraftId; map: MapId; mode: Mode; paint: number; unbreakable: boolean; replay: number; acro: boolean; rate: number; camTilt: number; training: boolean; rules: boolean;
  /** Games leave the workshop setup out, so that runs count. */ factory: boolean;
  beginner: boolean; rth: number; maxHeight: number; maxDistance: number;
  imperial: boolean; tips: boolean; wind: number; stickMode: 1 | 2; sensitivity: number;
  gimbalSpeed: number; grid: boolean; sound: boolean; /** 0 to 100. */ volume: number; /** Reads warnings aloud. */ voice: boolean; /** Satellites, radio link, cold and metal affect the drone in free flight. */ real: boolean; drain: number; sticks: boolean; /** Size of the on-screen sticks in percent. */ stickSize: number; /** Tilting the phone moves the drone. */ tilt: boolean; /** Middle of a controller stick that does nothing, and how gentle small movements are, both in percent. */ dead: number; soft: number; /** Controllers and phones shake along. */ rumble: boolean; /** auto follows the device. */ graphics: 'auto' | Level; fps: boolean; theme: Theme; sideways: boolean;
}
export interface Stats { flights: number; seconds: number; metres: number; crashes: number; clean: number; tricks: number; best: number; repairs: number; xp: number; daily: string; dailies: number }

/** Phones and tablets, where touch is the main way to steer. */
export const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const defaults: Settings = {
  region: null, craft: 'atom', map: 'valley', mode: 'free', paint: 0, unbreakable: false, replay: 10, acro: false, rate: 600, camTilt: 20, training: false, rules: true, factory: true, beginner: false, rth: 60, maxHeight: 120, maxDistance: 500,
  imperial: false, tips: true, wind: 3, stickMode: 2, sensitivity: 1, gimbalSpeed: 40, grid: false, sound: true, volume: 80, voice: false, real: true, drain: 1, sticks: touch, stickSize: 100, tilt: false, dead: 8, soft: 20, rumble: true, graphics: 'auto', fps: false, theme: 'auto', sideways: false,
};
export function load<T extends object>(key: string, base: T): T {
  try { return { ...base, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return { ...base }; }
}
export const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private browsing: keep in memory */ } };

export const settings = load('opendrone.settings', defaults);
export const stats = load<Stats>('opendrone.stats', { flights: 0, seconds: 0, metres: 0, crashes: 0, clean: 0, tricks: 0, best: 0, repairs: 0, xp: 0, daily: '', dailies: 0 });
export const saveSettings = () => save('opendrone.settings', settings);
export const saveStats = () => save('opendrone.stats', stats);

export const dist = (m: number, digits = 0) => (settings.imperial ? (m * 3.28084).toFixed(digits) : m.toFixed(digits));
export const distUnit = () => (settings.imperial ? 'ft' : 'm');
export const speed = (v: number) => (settings.imperial ? (v * 2.23694).toFixed(1) : v.toFixed(1));
export const speedUnit = () => (settings.imperial ? 'mph' : 'm/s');
