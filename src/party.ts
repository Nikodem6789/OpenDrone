// Party mode: two to six people on one device, one after the other on the same track. Everyone flies against the ghosts of those before.
import type { Flown } from './share';
import type { CraftId } from './sim/craft';
import type { TrialEvent } from './sim/events';
import type { Track } from './sim/track';
import { load, save } from './store';

export const COLORS = [0xff3d9a, 0x18c8ff, 0x3ddc6a, 0xff7a2a, 0x9a6bff, 0xe8eeff], MOST = COLORS.length;
export interface Player { name: string; color: number; run: Flown | null; /** Rounds won. */ wins: number }
const kept = load<{ names: string[] }>('opendrone.crew', { names: [] });
export const crew = (): string[] => { const l = (Array.isArray(kept.names) ? kept.names : []).filter((n) => typeof n === 'string').slice(0, MOST); while (l.length < 2) l.push(''); return l; };

export class Party {
  readonly players: Player[]; turn = 0; round = 1;
  constructor(names: string[], public track: Track, public craft: CraftId) { kept.names = names; save('opendrone.crew', kept); this.players = names.slice(0, MOST).map((n, i) => ({ name: n.trim() || `Player ${i + 1}`, color: COLORS[i], run: null, wins: 0 })); }
  /** Who flies now. The order moves on by one every round, so that everybody starts once. */
  get now(): Player { return this.players[(this.turn + this.round - 1) % this.players.length]; }
  get over() { return this.players.every((p) => p.run); }
  /** The next flight, with everyone who has flown already as a ghost. */
  event(): TrialEvent { const t = this.track, me = this.now; return { kind: 'trial', id: 'party', name: t.name, text: '', map: t.map, craft: this.craft, wind: 0, track: t, me: me.name, party: true, ghosts: this.players.filter((p) => p !== me && p.run).map((p) => ({ name: p.name, color: p.color, run: p.run! })) }; }
  /** Somebody reached the finish. */
  land(run: Flown) { this.now.run = run; if (this.over) this.ranking[0].wins++; else this.turn++; }
  /** The fastest first, then those who still have to fly. */
  get ranking(): Player[] { return [...this.players].sort((a, b) => (a.run?.time ?? 1e9) - (b.run?.time ?? 1e9)); }
  again(track = this.track, craft = this.craft) { this.track = track; this.craft = craft; this.round++; this.turn = 0; for (const p of this.players) p.run = null; }
}
export const party = { now: null as Party | null };
