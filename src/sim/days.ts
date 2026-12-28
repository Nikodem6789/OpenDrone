// A race track for every day of the year, the same for everyone. tools/draw-days.test.ts drew them, and the autopilot flew every one. No graphics.
import type { CraftId } from './craft';
import { DAYS } from './daytracks';
import type { MapId } from './maps';
import type { GateKind, Track, TrackGate } from './track';

/** The order of these lists is part of how the tracks are written down. */
export const DAY = { abc: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', maps: ['valley', 'city', 'canyon', 'island', 'peak', 'works', 'house'] as MapId[], crafts: ['fpv', 'avata2', 'racer', 'whoop'] as CraftId[], kinds: ['square', 'ring', 'dive', 'flag', 'via'] as (GateKind | 'via')[], head: 7, gate: 8 };
/** Steps of a place, a height and a size, and the smallest size. The house needs finer ones. */
export const stepsOf = (m: MapId) => (m === 'house' ? { at: 1 / 64, up: 1 / 32, r: 0.03, r0: 0.2 } : { at: 1 / 4, up: 1 / 4, r: 0.15, r0: 1.6 });
/** Takes numbers out of a few letters, one after the other. */
const reader = (s: string) => { let v = 0; for (const c of s) v = v * 64 + DAY.abc.indexOf(c); return (n: number) => { const q = v % n; v = Math.floor(v / n); return q; }; };
export function readDay(code: string, id: string, name: string): { track: Track; craft: CraftId } {
  const q = reader(code.slice(0, DAY.head)), sx = q(4096) - 2048, sz = q(4096) - 2048, turn = Math.PI / 32, a = q(64) * turn, map = DAY.maps[q(7)], craft = DAY.crafts[q(4)], laps = q(4) + 1, loop = q(2) > 0, k = stepsOf(map), gates: TrackGate[] = [], via: Track['via'] = [];
  for (let i = DAY.head; i < code.length; i += DAY.gate) {
    const g = reader(code.slice(i, i + DAY.gate)), x = (g(4096) - 2048) * k.at, z = (g(4096) - 2048) * k.at, y = g(256) * k.up, a = g(64) * turn, kind = DAY.kinds[g(5)], side = g(2) ? 1 : -1, bare = g(2) > 0, r = k.r0 + g(16) * k.r;
    if (kind === 'via') via.push({ before: gates.length, x, y, z }); else gates.push({ kind, x, y, z, r, a, turn: side, ...(bare ? { bare } : {}) });
  }
  return { track: { id, name, map, laps, loop, start: { x: sx * k.at, z: sz * k.at, a }, gates, via }, craft };
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], LONG = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], made = new Map<number, { track: Track; craft: CraftId }>();
export const monthName = (m: number) => MONTHS[m - 1];
/** Which of the 366 tracks belongs to a month and a day. */
export const numberOf = (m: number, d: number) => LONG.slice(0, m - 1).reduce((s, n) => s + n, 0) + d - 1;
/** The track of a day. m and d count from 1. */
export function dayTrack(m: number, d: number): { track: Track; craft: CraftId } {
  const n = numberOf(m, d), old = made.get(n); if (old) return old; const t = readDay(DAYS[n % DAYS.length], `day.${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`, `${d} ${MONTHS[m - 1]}`); made.set(n, t); return t;
}
/** Finds a track of the day by its id, such as day.1228. */
export function dayOf(id: string): Track | undefined { const q = /^day\.(\d\d)(\d\d)$/.exec(id), m = q ? +q[1] : 0, d = q ? +q[2] : 0; return m >= 1 && m <= 12 && d >= 1 && d <= LONG[m - 1] ? dayTrack(m, d).track : undefined; }
