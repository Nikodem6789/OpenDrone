// Best results, ghosts, XP and today's challenge. Everything stays in this browser.
import { CRAFTS, type CraftId } from './sim/craft';
import { MAPS, type MapId } from './sim/maps';
import { rng } from './sim/noise';
import { levelAt, type Medal, type Mode } from './sim/run';
import { load, save, saveStats, stats } from './store';

export interface Best { value: number; medal: Medal }
/** One best race: the time at each ring, and the drone's place and turn ten times a second. */
export interface Ghost { splits: number[]; path: number[] }
export const GHOST_STEP = 0.1, GHOST_SIZE = 7;
const bests = load<Record<string, Best>>('opendrone.bests', {});
const key = (m: Mode, map: MapId, c: CraftId) => `${m}.${map}.${c}`;
export const bestOf = (m: Mode, map: MapId, c: CraftId): Best | null => bests[key(m, map, c)] ?? null;
export const medalCount = (n: Medal) => Object.values(bests).filter((b) => b.medal === n).length;
/** Stores a result if it beats the old one. */
export function record(m: Mode, map: MapId, c: CraftId, value: number, medal: Medal): boolean {
  const old = bestOf(m, map, c); if (value <= 0 || (old && (m === 'race' ? value >= old.value : value <= old.value))) return false;
  bests[key(m, map, c)] = { value, medal }; save('opendrone.bests', bests); return true;
}
export const loadGhost = (map: MapId, c: CraftId): Ghost | null => { const g = load<Partial<Ghost>>(`opendrone.ghost.${map}.${c}`, {}); return g.path?.length && g.splits ? (g as Ghost) : null; };
export const saveGhost = (map: MapId, c: CraftId, g: Ghost) => save(`opendrone.ghost.${map}.${c}`, { splits: g.splits, path: g.path.map((v) => Math.round(v * 1000) / 1000) });

export const level = () => levelAt(stats.xp);
/** Adds XP and returns the new level if you went up. */
export function addXp(n: number): number | null { const was = level(); stats.xp += Math.round(n); saveStats(); return level() > was ? level() : null; }

export interface Daily { day: string; mode: Mode; map: MapId; craft: CraftId; done: boolean }
export const DAILY_XP = 200;
/** The same challenge for everyone on the same date. */
export function daily(now = new Date()): Daily {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, r = rng(+day.replaceAll('-', '')), pick = <V>(l: V[]) => l[Math.floor(r() * l.length)];
  const mode = pick<Mode>(['race', 'tricks', 'stars']), map = pick(MAPS).id, craft = pick(CRAFTS.filter((c) => (mode !== 'tricks' || c.kind === 'fpv') && (map !== 'house' || c.size < 0.7))).id;
  return { day, mode, map, craft, done: stats.daily === day };
}
