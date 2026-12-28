// Everything you can win stars in: races, jobs and lessons, and how they build on each other. No graphics.
import type { CraftId } from './craft';
import type { MapId } from './maps';
import type { Field } from './race';
import type { Flown } from '../share';
import type { Track } from './track';
import { trackOf } from './tracks';

interface Base { id: string; name: string; text: string; map: MapId; craft: CraftId; /** Wind in m/s. */ wind?: number }
/** Laps against other pilots. rivals: numbers in PILOTS, the strongest first. tier: 0 for the first cup, more for later ones. */
export interface RaceEvent extends Base { kind: 'race'; track: Track; rivals: number[]; tier: number; /** Set just before the start. */ field?: Field }
/** A track flown alone, or against flights that were recorded. */
export interface TrialEvent extends Base { kind: 'trial'; track: Track; ghosts: { name: string; color: number; run: Flown }[]; /** Somebody sent this. */ from?: string }
/** Building a track. */
export interface BuildEvent extends Base { kind: 'build'; old: Track | null }
export type Event = RaceEvent | TrialEvent | BuildEvent;

export interface Cup { id: string; name: string; text: string; map: MapId; /** Stars you need before it opens. */ need: number; events: RaceEvent[] }
const cup = (id: string, name: string, text: string, need: number, tier: number, craft: CraftId, races: [track: string, text: string, rivals: number[]][]): Cup => {
  const events = races.map(([t, about, rivals]): RaceEvent => { const q = trackOf(t)!; return { kind: 'race', id: `race.${t}`, name: q.name, text: about, map: q.map, craft, track: q, rivals, tier }; }); return { id, name, text, need, map: events[0].map, events };
};
export const CUPS: Cup[] = [
  cup('valley', 'Valley Cup', 'Wide gates over open fields', 0, 0, 'fpv', [['oval', 'Two easy laps to get to know the others', [0, 7, 5]], ['boxes', 'Through the concrete building and the container tunnel', [6, 0, 3, 7]], ['crane', 'Slalom, a climb around the crane, and your first dive', [2, 6, 5, 1]]]),
  cup('city', 'Sunset Cup', 'Between towers and over footbridges', 5, 1, 'avata2', [['block', 'Once around the block, twice', [4, 0, 7, 5]], ['neon', 'Tight corners under the neon signs', [6, 2, 3, 5]], ['bridges', 'Through the gap in every footbridge', [1, 6, 4, 0]]]),
  cup('canyon', 'Canyon Cup', 'Rock on both sides', 11, 2, 'fpv', [['bends', 'One long run through every bend and arch', [1, 4, 2, 3]], ['needles', 'Three laps of eights around the rock pillars', [2, 6, 0, 5]], ['arches', 'Up the canyon, turn, and back again', [4, 1, 6, 2]]]),
  cup('island', 'Island Cup', 'Fast and low over the water', 18, 3, 'racer', [['beach', 'Past the village and around the lighthouse', [6, 4, 0, 3]], ['volcano', 'Climb the volcano and dive into the crater', [2, 1, 5, 6]], ['sea', 'Three stone arches in the sea, flat out', [1, 4, 6, 2]]]),
  cup('peak', 'Peak Cup', 'Down the mountain with the fastest pilots', 26, 4, 'racer', [['downhill', 'From the summit to the ski village', [4, 1, 3, 2]], ['summit', 'Three laps around the top', [6, 2, 0, 4]], ['icefall', 'Down one side of the ice, up the other', [2, 1, 4, 6]]]),
];
export const RACES: RaceEvent[] = CUPS.flatMap((c) => c.events);
export const eventOf = (id: string): Event | undefined => RACES.find((e) => e.id === id);
