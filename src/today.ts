// The track of the day: which one is on, how you did on which date, and how many days in a row. Everything stays in this browser.
import { dayTrack, numberOf } from './sim/days';
import type { RaceEvent } from './sim/events';
import { mapDef } from './sim/maps';
import { rng } from './sim/noise';
import { PILOTS } from './sim/race';
import type { Track } from './sim/track';
import { load, save } from './store';

export interface Flew { place: number; time: number; /** Flown on the day itself. */ fresh?: boolean }
const book = load<Record<string, Flew>>('opendrone.days', {}), two = (n: number) => String(n).padStart(2, '0'), write = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** A day is written like 2026-12-28. */
export const today = () => write(new Date());
export const partsOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return { y, m, d }; };
export const dayOn = (day: string, more: number) => { const { y, m, d } = partsOf(day); return write(new Date(y, m - 1, d + more)); };
export const flewOn = (day: string): Flew | null => book[day] ?? null;
export const daysFlown = () => Object.keys(book).length;
/** Days in a row. As long as today's track is still waiting, yesterday counts as the last one. */
export function streak(now = today()): number { let n = 0, d = book[now]?.fresh ? now : dayOn(now, -1); while (book[d]?.fresh) { n++; d = dayOn(d, -1); } return n; }
/** Writes down a finish. first: the first one on this track. */
export function keepDay(day: string, place: number, time: number): { first: boolean; before: Flew | null } {
  const old = book[day] ?? null, fresh = old?.fresh || day === today(); book[day] = { place: Math.min(place, old?.place ?? 9), time: Math.min(time, old?.time ?? Infinity), ...(fresh ? { fresh } : {}) }; save('opendrone.days', book); return { first: !old, before: old };
}
/** Extra XP for the first finish of the day. It grows with the days in a row. */
export const dayXp = (days: number) => 100 + 20 * Math.min(5, Math.max(0, days - 1));

/** Tunnels, bridges and windows that a track goes through, by name. */
export function sights(t: Track): string[] {
  const m = mapDef(t.map), tight = t.map === 'house', spots = [...m.gates.map((g) => ({ name: 'Ring', x: g.x, z: g.z, y: g.y, near: 2, high: 2 })), ...m.frames.map((f) => ({ name: 'Concrete building', ...f, y: 7, near: 7, high: 8 })), ...m.tunnels.map((f) => ({ name: 'Container tunnel', ...f, y: 3, near: 2.5, high: 2 })), ...m.gaps.map((g) => ({ name: g.title ?? g.name, x: g.x, z: g.z, y: g.y0 + (g.arch ? 6 : 0), near: tight ? 0.5 : g.arch ? 9 : Math.max(2.5, g.rx * 0.6), high: tight ? 0.5 : g.down ? 16 : g.arch ? 9 : Math.max(2, g.ry) }))], out = new Set<string>();
  const l = [...t.gates.map((g, i) => ({ x: g.x, z: g.z, y: g.y, at: i })), ...t.via.map((v) => ({ x: v.x, z: v.z, y: v.y, at: v.before - 0.5 }))].sort((a, b) => a.at - b.at);
  l.forEach((b, i) => { const a = l[i - 1] ?? (t.loop ? l[l.length - 1] : b), dx = b.x - a.x, dz = b.z - a.z, n = dx * dx + dz * dz; for (const s of spots) { const u = n ? Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / n)) : 0; if (Math.hypot(a.x + dx * u - s.x, a.z + dz * u - s.z) < s.near && Math.abs(a.y + (b.y - a.y) * u - s.y) < s.high) out.add(s.name); } }); return [...out];
}
const made = new Map<string, RaceEvent>();
/** The race of a day, against the same four pilots for everyone. */
export function dayEvent(day: string): RaceEvent {
  let e = made.get(day); if (e) return e; const { m, d } = partsOf(day), { track, craft } = dayTrack(m, d), r = rng(numberOf(m, d) * 31 + 7), l = PILOTS.map((_, i) => i); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  const see = sights(track); e = { kind: 'race', id: `day.${day}`, name: track.name, text: see.length ? `On the way: ${see.slice(0, 4).join(', ')}` : 'Out in the open', map: track.map, craft, track, rivals: l.slice(0, 4), tier: 2, day }; made.set(day, e); return e;
}
