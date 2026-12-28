// Party mode: whose turn it is, who has won, and the ghosts. And the list of the gap hunt.
import { describe, expect, it } from 'vitest';
import { found, foundOn, isFound, openings } from '../src/gaps';
import { Party } from '../src/party';
import type { Flown } from '../src/share';
import { MAPS } from '../src/sim/maps';
import { TRACKS } from '../src/sim/tracks';

const run = (time: number): Flown => ({ name: 'x', time, splits: [time], every: 1, path: [0, 0, 0] });
describe('A party', () => {
  it('goes round once, with the ghosts of everyone before', () => {
    const p = new Party(['Kim', '', 'Ben'], TRACKS[0], 'fpv'); expect(p.players.map((q) => q.name)).toEqual(['Kim', 'Player 2', 'Ben']); expect(p.now.name).toBe('Kim'); expect(p.event().ghosts).toEqual([]); expect(p.event().me).toBe('Kim');
    p.land(run(50)); expect(p.now.name).toBe('Player 2'); expect(p.event().ghosts.map((g) => g.name)).toEqual(['Kim']); p.land(run(41)); expect(p.now.name).toBe('Ben'); expect(p.event().ghosts.map((g) => g.name)).toEqual(['Kim', 'Player 2']); expect(p.over).toBe(false);
    p.land(run(47)); expect(p.over).toBe(true); expect(p.ranking.map((q) => q.name)).toEqual(['Player 2', 'Ben', 'Kim']); expect(p.players.map((q) => q.wins)).toEqual([0, 1, 0]);
  });
  it('lets somebody else begin the next round', () => { const p = new Party(['A', 'B'], TRACKS[0], 'fpv'); p.land(run(1)); p.land(run(2)); p.again(); expect(p.over).toBe(false); expect(p.now.name).toBe('B'); p.land(run(3)); expect(p.now.name).toBe('A'); p.land(run(2)); expect(p.ranking[0].name).toBe('A'); expect(p.players[0].wins).toBe(2); });
});
describe('The gap hunt', () => {
  it('has openings with their own names on every map', () => { for (const m of MAPS) { const l = openings(m.id); expect(l.length, m.id).toBeGreaterThan(1); expect(new Set(l.map((o) => o.name)).size).toBe(l.length); } expect(openings('house').length).toBeGreaterThan(18); expect(openings('works').length).toBeGreaterThan(12); });
  it('counts every opening once', () => { const [a, b] = openings('works'); expect(found('works', a.name)).toEqual({ now: 1, all: openings('works').length }); expect(found('works', a.name)).toBeNull(); expect(found('works', b.name)!.now).toBe(2); expect(isFound('works', a.name)).toBe(true); expect(foundOn('works')).toBe(2); expect(found('works', 'Something else')).toBeNull(); expect(foundOn('house')).toBe(0); });
});
