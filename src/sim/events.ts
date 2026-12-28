// Everything you can win stars in: races, jobs and lessons, and how they build on each other. No graphics.
import type { CraftId } from './craft';
import type { MapId } from './maps';
import type { Field } from './race';
import type { Flown } from '../share';
import type { JobSpec } from './jobs';
import { canyonX } from './maps';
import type { Track } from './track';
import { trackOf } from './tracks';

interface Base { id: string; name: string; text: string; map: MapId; craft: CraftId; /** Wind in m/s. */ wind?: number }
/** Laps against other pilots. rivals: numbers in PILOTS, the strongest first. tier: 0 for the first cup, more for later ones. */
export interface RaceEvent extends Base { kind: 'race'; track: Track; rivals: number[]; tier: number; /** Set just before the start. */ field?: Field }
/** A track flown alone, or against flights that were recorded. */
export interface TrialEvent extends Base { kind: 'trial'; track: Track; ghosts: { name: string; color: number; run: Flown }[]; /** Somebody sent this. */ from?: string }
/** Building a track. */
export interface BuildEvent extends Base { kind: 'build'; old: Track | null }
/** Work for a drone. need: stars you need before you get it. */
export interface JobEvent extends Base { kind: 'job'; spec: JobSpec; need: number }
export type Event = RaceEvent | TrialEvent | BuildEvent | JobEvent;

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

const job = (id: string, name: string, text: string, need: number, map: MapId, craft: CraftId, spec: JobSpec, wind = 2): JobEvent => ({ kind: 'job', id: `job.${id}`, name, text, need, map, craft, spec, wind }), S = Math.PI, bed = (z: number, y: number, side = 0): [number, number, number] => [canyonX(z) + side, z, y];
export const JOBS: JobEvent[] = [
  job('balloons', 'Loose balloons', 'They got away from a birthday party. Pop them all', 0, 'valley', 'avata2', { type: 'balloons', area: { x: 0, z: -58, r: 74 }, count: 28, gold: 4, goals: [26, 17, 9], limit: 80 }),
  job('post', 'Island post', 'Parcels for people that no road leads to', 2, 'island', 'mavic4', { type: 'parcel', depot: { x: 4, z: -14 }, drops: [{ x: 63, z: 105, r: 3, name: 'the beach huts' }, { x: 116, z: 120, r: 3, name: 'the lighthouse keeper' }, { x: 150, z: 231.6, r: 1.9, name: 'the fishing boat' }], goals: [135, 185, 250], limit: 320 }),
  job('rally', 'Rally film', 'A rally car, and you are the only camera', 4, 'valley', 'avata2', { type: 'chase', subject: 'car', way: [[-14, -12], [-26, -60], [-28, -118], [-8, -178], [46, -198], [92, -168], [122, -126], [137, -78], [126, -30], [146, 6], [124, 38], [98, 62], [76, 30], [80, -12], [62, -52], [56, -108], [26, -122], [20, -62], [22, -14], [-12, 26]], hand: { top: 17, grip: 9, push: 6 }, goals: [78, 60, 40], limit: 200 }),
  job('tour', 'The grand tour', 'Five things that somebody has to look at from the air', 7, 'valley', 'mini4', { type: 'inspect', start: { x: 0, z: -4, a: 0 }, spots: [{ x: -94, z: -60, y: 56, a: S / 2, name: 'Mast light', found: 'lamp is broken' }, { x: 92.25, z: -93.8, y: 44, a: -S / 2, name: 'Crane', found: 'cable is fine' }, { x: -70, z: -213.6, y: 23, a: S, name: 'Power pylon', found: 'a bird nest' }, { x: -45, z: -357.35, y: 48, a: 0, name: 'Turbine, from behind', found: 'oil is leaking' }, { x: 70, z: -374.35, y: 48, a: 0, name: 'Second turbine', found: 'all good' }], goals: [95, 135, 190], limit: 270 }),
  job('woods', 'Lost in the woods', 'Three hikers did not come back', 10, 'valley', 'mavic4', { type: 'search', area: { x: -118, z: 150, r: 66 }, people: 3, animals: 4, start: { x: -44, z: 96, a: -2.2 }, goals: [90, 135, 190], limit: 280 }),
  job('rogue', 'Rogue drones', 'Somebody flies over a concert. Catch all three', 13, 'valley', 'fpv', { type: 'catch', start: { x: 96, y: 14, z: -150, a: 1, hover: true }, loops: [[[120, -182, 13], [168, -178, 17], [194, -214, 15], [172, -254, 18], [124, -250, 15], [106, -214, 14]], [[60, -190, 14], [20, -224, 20], [-24, -186, 15], [-36, -130, 12], [30, -116, 18], [70, -148, 13]], [[118, -140, 12], [124, -84, 16], [104, -44, 10], [64, -60, 13], [58, -112, 17], [84, -146, 13]]], hand: { top: 13, grip: 9, push: 7 }, goals: [60, 90, 140], limit: 210 }),
  job('boat', 'Speedboat', 'Around half the island and through two stone arches', 16, 'island', 'fpv', { type: 'chase', subject: 'boat', way: [[134, 212], [104, 254], [60, 262], [10, 264], [-50, 254], [-86, 238], [-140, 224], [-190, 168], [-230, 112], [-250, 60], [-262, 10], [-290, -64], [-268, -132], [-206, -188], [-130, -232]], hand: { top: 19, grip: 9, push: 6 }, goals: [80, 62, 42], limit: 200 }),
  job('fire', 'Forest fire', 'The wood is burning, and the lake is close', 20, 'valley', 'mavic4', { type: 'fire', area: { x: -128, z: 136, r: 46 }, fires: 4, more: 3, start: { x: -200, z: 84, a: -1.6 }, goals: [115, 165, 225], limit: 280 }),
  job('bridges', 'Bridge check', 'Every footbridge in the city, from the side where the crack is', 24, 'city', 'mini4', { type: 'inspect', start: { x: 0, z: -46, a: 0 }, spots: [{ x: 60, z: -167.3, y: 20.8, a: S, name: 'East bridge', found: 'rust on the edge' }, { x: 120, z: -347.3, y: 19.8, a: S, name: 'North east bridge', found: 'a loose bolt' }, { x: 0, z: -352.7, y: 26.8, a: 0, name: 'North bridge, far side', found: 'a crack' }, { x: -60, z: -292.7, y: 17.8, a: 0, name: 'Middle bridge, far side', found: 'all good' }, { x: -120, z: -172.7, y: 33.8, a: 0, name: 'West bridge, top deck', found: 'pigeons' }], goals: [105, 150, 205], limit: 280 }),
  job('avalanche', 'Avalanche', 'Two skiers under fresh snow. Every minute counts', 28, 'peak', 'mavic4', { type: 'search', area: { x: 196, z: -150, r: 84 }, people: 2, animals: 3, start: { x: 84, z: -66, a: 2.2 }, goals: [55, 85, 125], limit: 180 }, 5),
  job('supplies', 'Supplies', 'Up the mountain with a load, in strong wind', 32, 'peak', 'mavic4', { type: 'parcel', depot: { x: 4, z: -500 }, drops: [{ x: 16, z: -300, r: 3.4, name: 'the ski patrol' }, { x: 176, z: -124, r: 3.4, name: 'the rescue team' }, { x: 16, z: 14, r: 3.4, name: 'the weather station' }], goals: [215, 285, 365], limit: 440 }, 7),
  job('skier', 'Downhill skier', 'From the summit to the village without losing her', 36, 'peak', 'fpv', { type: 'chase', subject: 'skier', way: [[0, -34], [22, -80], [-14, -128], [14, -178], [-4, -228], [22, -272], [5, -316], [0, -352], [-14, -398], [14, -440], [0, -486], [4, -520]], hand: { top: 19, grip: 8, push: 6 }, goals: [80, 64, 45], limit: 160 }),
  job('canyon', 'The canyon chase', 'One last rogue drone, and it knows the canyon well', 42, 'canyon', 'racer', { type: 'catch', start: { x: canyonX(-6), y: 6, z: -6, a: 0, hover: true }, loops: [[bed(-40, 6), bed(-95, 6), bed(-150, 6, -4), bed(-205, 6), bed(-262, 7, 8), bed(-330, 7), bed(-372, 9), bed(-404, 14, 6), bed(-376, 24, 8), bed(-330, 34, 2), bed(-262, 28, 4), bed(-150, 26, 3), bed(-60, 18, 14), bed(-20, 10, 22)]], hand: { top: 18, grip: 12, push: 9 }, goals: [30, 50, 85], limit: 150 }),
];
export const eventOf = (id: string): Event | undefined => RACES.find((e) => e.id === id) ?? JOBS.find((e) => e.id === id);
