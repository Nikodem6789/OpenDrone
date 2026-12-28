import type { RegionId } from './sim/rules';
import type { CraftId } from './sim/craft';
import type { MapId } from './sim/maps';
import type { Mode } from './sim/run';
import type { Level } from './quality';
import { RATES, type RateSet } from './sim/fpv';

/** auto follows the device. */
export type Theme = 'auto' | 'light' | 'dark';
export interface Settings {
  region: RegionId | null; craft: CraftId; map: MapId; mode: Mode; paint: number; unbreakable: boolean; replay: number; acro: boolean; /** How fast full sticks turn an FPV drone in Acro. */ rates: RateSet; camTilt: number; /** Width of the picture through an FPV camera, in degrees. */ fov: number; /** Flight data drawn into the goggles picture. */ osd: boolean; /** Flip an FPV drone back over after a light crash. */ turtle: boolean; training: boolean; rules: boolean;
  /** Games leave the workshop setup out, so that runs count. */ factory: boolean;
  /** How fast the other pilots race. auto follows how you fly. */ rivals: 'auto' | 'easy' | 'normal' | 'hard';
  /** What you are called in links that you send. */ name: string;
  beginner: boolean; rth: number; maxHeight: number; maxDistance: number;
  imperial: boolean; tips: boolean; wind: number; stickMode: 1 | 2; sensitivity: number;
  gimbalSpeed: number; grid: boolean; sound: boolean; /** 0 to 100. */ volume: number; /** Reads warnings aloud. */ voice: boolean; /** Satellites, radio link, cold and metal affect the drone in free flight. */ real: boolean; drain: number; sticks: boolean; /** Size of the on-screen sticks in percent. */ stickSize: number; /** Tilting the phone moves the drone. */ tilt: boolean; /** Middle of a controller stick that does nothing, and how gentle small movements are, both in percent. */ dead: number; soft: number; /** Controllers and phones shake along. */ rumble: boolean; /** auto follows the device. */ graphics: 'auto' | Level; fps: boolean; theme: Theme; sideways: boolean;
}
export interface Stats { flights: number; seconds: number; metres: number; crashes: number; clean: number; tricks: number; best: number; repairs: number; xp: number; daily: string; dailies: number }

/** Phones and tablets, where touch is the main way to steer. */
export const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const defaults: Settings = {
  region: null, craft: 'atom', map: 'valley', mode: 'free', paint: 0, unbreakable: false, replay: 10, acro: false, rates: RATES, camTilt: 20, fov: 112, osd: true, turtle: true, training: false, rules: true, factory: true, rivals: 'auto', name: '', beginner: false, rth: 60, maxHeight: 120, maxDistance: 500,
  imperial: false, tips: true, wind: 3, stickMode: 2, sensitivity: 1, gimbalSpeed: 40, grid: false, sound: true, volume: 80, voice: false, real: true, drain: 1, sticks: touch, stickSize: 100, tilt: false, dead: 8, soft: 20, rumble: true, graphics: 'auto', fps: false, theme: 'auto', sideways: false,
};
export function load<T extends object>(key: string, base: T): T {
  try { return { ...base, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return { ...base }; }
}
export const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private browsing: keep in memory */ } };

export const settings = load('opendrone.settings', defaults);
/** Any numbers will do, even from an old or edited save. */
const tidyRates = (r: Partial<RateSet> | undefined, max: number): RateSet => Object.fromEntries((['roll', 'pitch', 'yaw'] as const).map((k) => { const d = RATES[k], q = (r?.[k] ?? {}) as Partial<RateSet['roll']>, n = (v: unknown, or: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or); return [k, { center: n(q.center, d.center, 30, 500), max: n(q.max, d.max * max, 150, 1500), expo: n(q.expo, d.expo, 0, 1) }]; })) as unknown as RateSet;
settings.rates = tidyRates(settings.rates === RATES ? undefined : settings.rates, (((settings as { rate?: number }).rate ?? 600) || 600) / 600);
export const stats = load<Stats>('opendrone.stats', { flights: 0, seconds: 0, metres: 0, crashes: 0, clean: 0, tricks: 0, best: 0, repairs: 0, xp: 0, daily: '', dailies: 0 });
export const saveSettings = () => save('opendrone.settings', settings);
export const saveStats = () => save('opendrone.stats', stats);

export const dist = (m: number, digits = 0) => (settings.imperial ? (m * 3.28084).toFixed(digits) : m.toFixed(digits));
export const distUnit = () => (settings.imperial ? 'ft' : 'm');
export const speed = (v: number) => (settings.imperial ? (v * 2.23694).toFixed(1) : v.toFixed(1));
export const speedUnit = () => (settings.imperial ? 'mph' : 'm/s');
