// Stars, best results and how good you are. Everything stays in this browser.
import { CUPS, type Event, type RaceEvent } from './sim/events';
import { craftOf, type Quad } from './sim/craft';
import type { Outcome, Stars } from './sim/mission';
import { par, type Field } from './sim/race';
import { load, save, settings, touch } from './store';
import { dayXp, keepDay, streak, today } from './today';
import { runOf } from './tracks';
import type { Flown } from './share';

interface Kept { stars: Stars; best: number }
interface Career { done: Record<string, Kept>; /** 1 flies as fast as a very good pilot, 0.5 needs twice as long. */ skill: number; races: number }
const mine = load<Career>('opendrone.career', { done: {}, skill: touch ? 0.28 : 0.34, races: 0 }); if (typeof mine.done !== 'object' || !mine.done) mine.done = {}; if (!(mine.skill > 0 && mine.skill < 3)) mine.skill = 0.3;
const keep = () => save('opendrone.career', mine), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const starsOf = (id: string): Stars => mine.done[id]?.stars ?? 0;
export const bestIn = (id: string): number | null => mine.done[id]?.best ?? null;
export const flown = (id: string) => id in mine.done;
/** All stars together, or only those of some events. */
export const starsTotal = (list?: Event[]) => (list ? list.reduce((s, e) => s + starsOf(e.id), 0) : Object.values(mine.done).reduce((s, d) => s + (d.stars || 0), 0));
export const cupOpen = (i: number) => starsTotal() >= CUPS[i].need;

export interface Won extends Outcome { /** Stars you had before. */ had: Stars; best: number | null; isBest: boolean; xp: number; /** Days in a row, when this was the first finish of today. */ days?: number; /** The flight itself, after a race. */ run?: Flown }
/** Writes down how an event went. */
export function settle(e: Event, o: Outcome): Won {
  if (e.kind === 'trial' && e.party) return { ...o, had: 0, best: null, isBest: false, xp: 5 };
  if (e.kind === 'race' && e.day) {
    const place = (o.table?.findIndex((q) => q.you) ?? 0) + 1, { first, before } = keepDay(e.day, place, o.value), days = first && e.day === today() ? streak() : 0;
    return { ...o, had: before ? (Math.max(0, 4 - before.place) as Stars) : 0, best: before?.time ?? null, isBest: !before || o.value < before.time, xp: [10, 40, 70, 120][o.stars] + (days ? dayXp(days) : 0), days };
  }
  if (e.kind !== 'race') { const run = o.value > 0 ? runOf(e.id, e.craft) : null; return { ...o, had: 0, best: run?.time ?? null, isBest: o.value > 0 && (!run || o.value < run.time), xp: 15 }; }
  const old = mine.done[e.id], had = old?.stars ?? 0, fair = o.stars > 0 || o.value > 0, isBest = fair && (!old || (o.better === 'low' ? o.value < old.best : o.value > old.best)); if (fair) { mine.done[e.id] = { stars: Math.max(had, o.stars) as Stars, best: isBest ? o.value : old!.best }; keep(); }
  return { ...o, had, best: old?.best ?? null, isBest, xp: [10, 40, 70, 120][o.stars] + Math.max(0, o.stars - had) * 40 + (isBest && old ? 15 : 0) };
}
/** Who races, how fast they are, and how much they wait for each other. */
export function fieldFor(e: RaceEvent, seed = Math.floor(Math.random() * 1e9)): Field {
  const auto = settings.rivals === 'auto', top = auto ? clamp(mine.skill * (0.98 + e.tier * 0.02), 0.2, 1.02) : { easy: 0.42, normal: 0.6, hard: 0.85 }[settings.rivals as 'easy' | 'normal' | 'hard'] * (1 + e.tier * 0.02);
  return { pilots: e.rivals, marks: e.rivals.map((_, i) => top * [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.66][i]), band: auto ? (mine.races < 2 ? 0.3 : 0.14) : 0.04, seed };
}
/** Learns from a finished race how fast you are, so that the next one is close. */
export function learn(e: RaceEvent, time: number) { const now = clamp(par(e.track, craftOf(e.craft) as unknown as Quad) / time, 0.15, 1.1); mine.skill = mine.races ? mine.skill + clamp(now - mine.skill, -0.25, 0.25) * 0.4 : now; mine.races++; keep(); }
export const skill = () => mine.skill;
