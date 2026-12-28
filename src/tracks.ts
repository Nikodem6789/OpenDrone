// Tracks you built and your best flights on every track. Everything stays in this browser.
import type { CraftId } from './sim/craft';
import { TRACE } from './sim/race';
import type { Track } from './sim/track';
import { pack, paceOf, unpack, type Flown } from './share';
import { load, save, settings } from './store';

const own = load<Record<string, string>>('opendrone.tracks', {}), runs = load<Record<string, string>>('opendrone.runs', {});
export interface Mine { track: Track; craft: CraftId }
export const myTracks = (): Mine[] => Object.entries(own).flatMap(([id, code]) => { const s = unpack(code); return s?.track ? [{ track: { ...s.track, id }, craft: s.craft }] : []; }).reverse();
export const isMine = (id: string) => id in own;
/** Names it so that two tracks never share a best time. */
export const newId = () => `own.${Date.now().toString(36)}`;
export function keepTrack(t: Track, craft: CraftId) { own[t.id] = pack({ craft, id: null, track: t, run: null }); save('opendrone.tracks', own); }
export function dropTrack(id: string) { delete own[id]; save('opendrone.tracks', own); for (const k of Object.keys(runs)) if (k.startsWith(`${id}/`)) delete runs[k]; save('opendrone.runs', runs); }
/** Changed gates make old times worthless. */
export function dropRuns(id: string) { for (const k of Object.keys(runs)) if (k.startsWith(`${id}/`)) delete runs[k]; save('opendrone.runs', runs); }

export const runOf = (id: string, craft: CraftId): Flown | null => { const c = runs[`${id}/${craft}`]; return c ? unpack(c)?.run ?? null : null; };
/** Keeps a flight if it is the fastest so far. Of the tracks of the day only the last ten stay. */
export function keepRun(id: string, craft: CraftId, run: Flown): boolean { const old = runOf(id, craft); if (old && old.time <= run.time) return false; runs[`${id}/${craft}`] = pack({ craft, id, track: null, run }); const days = Object.keys(runs).filter((k) => k.startsWith('day.')); for (const k of days.slice(0, -10)) delete runs[k]; save('opendrone.runs', runs); return true; }
/** A finished race as something to send or to fly against. */
export function flownOf(time: number, splits: number[], trace: number[]): Flown {
  const every = paceOf(time), n = Math.floor(time / every) + 1, last = trace.length / 3 - 1, path: number[] = []; for (let i = 0; i < n; i++) { const u = Math.min(last, (i * every) / TRACE), a = Math.floor(u), b = Math.min(last, a + 1); for (let k = 0; k < 3; k++) path.push(trace[a * 3 + k] + (trace[b * 3 + k] - trace[a * 3 + k]) * (u - a)); } return { name: settings.name || 'You', time, splits: [...splits], every, path };
}
