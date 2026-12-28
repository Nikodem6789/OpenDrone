// The gap hunt: every opening worth flying through, and the ones you have found.
import { mapDef, type MapId } from './sim/maps';
import { load, save } from './store';

export interface Opening { name: string; x: number; z: number; /** Metres above the ground there. */ y: number }
const made = new Map<MapId, Opening[]>();
/** All openings of a map. Several ways through the same thing count once. */
export function openings(id: MapId): Opening[] {
  let l = made.get(id); if (l) return l; const m = mapDef(id), all = [...m.gates.map((g, i) => ({ name: `Ring ${i + 1}`, x: g.x, z: g.z, y: g.y })), ...m.frames.map((f) => ({ name: 'Concrete building', ...f, y: 7 })), ...m.tunnels.map((f) => ({ name: 'Container tunnel', ...f, y: 3 })), ...m.gaps.map((g) => ({ name: g.title ?? g.name, x: g.x, z: g.z, y: g.y0 }))];
  l = all.filter((o, i) => all.findIndex((q) => q.name === o.name) === i); made.set(id, l); return l;
}
const mine = load<Partial<Record<MapId, string[]>>>('opendrone.gaps', {});
export const isFound = (id: MapId, name: string) => !!mine[id]?.includes(name);
export const foundOn = (id: MapId) => openings(id).filter((o) => isFound(id, o.name)).length;
/** Writes down an opening. Returns how many are found now, or null when it was known already. */
export function found(id: MapId, name: string): { now: number; all: number } | null {
  if (isFound(id, name) || !openings(id).some((o) => o.name === name)) return null; (mine[id] ??= []).push(name); save('opendrone.gaps', mine); return { now: foundOn(id), all: openings(id).length };
}
export const GAP_XP = 25, ALL_XP = 150;
