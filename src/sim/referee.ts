import type { Violation } from './rules';

export const MAX_STRIKES = 3;
export const GRACE = 6;          // seconds to fix a problem before the first strike
export const REPEAT = 10;        // seconds between strikes if you stay
export const ENTRIES_PER_STRIKE = 3; // breaking the same rule this many times also costs a strike

interface Track { timer: number; entries: number; active: boolean; clearFor: number; struck: boolean }
export interface Strike { violation: Violation; reason: 'too long' | 'too many times' | 'contact' }

/** Turns rule violations into warnings, strikes and finally a forced restart. */
export class Referee {
  strikes: Strike[] = [];
  warnings = 0;
  private tracks = new Map<string, Track>();
  private sinceStrike = Infinity;

  get out() { return this.strikes.length >= MAX_STRIKES; }

  /** Seconds left before this violation costs a strike. */
  remaining(id: string) {
    const t = this.tracks.get(id);
    return t ? Math.max(0, (t.struck ? REPEAT : GRACE) - t.timer) : GRACE;
  }

  update(violations: Violation[], dt: number): Strike[] {
    const fresh: Strike[] = [];
    const strike = (violation: Violation, reason: Strike['reason']) => {
      if (this.out || this.sinceStrike < GRACE) return;
      this.sinceStrike = 0;
      // One mistake can break several rules at once. It costs one strike, then every clock starts again.
      for (const t of this.tracks.values()) if (t.active) { t.timer = 0; t.struck = true; }
      const s = { violation, reason };
      this.strikes.push(s); fresh.push(s);
    };
    this.sinceStrike += dt;
    for (const v of violations) {
      let t = this.tracks.get(v.id);
      if (!t) this.tracks.set(v.id, (t = { timer: 0, entries: 0, active: false, clearFor: 0, struck: false }));
      if (!t.active) {
        t.active = true; t.entries++; this.warnings++;
        if (t.entries % ENTRIES_PER_STRIKE === 0) strike(v, 'too many times');
      }
      t.clearFor = 0;
      t.timer += dt;
      if (t.timer >= (t.struck ? REPEAT : GRACE)) { t.timer = 0; t.struck = true; strike(v, 'too long'); }
    }
    const now = new Set(violations.map((v) => v.id));
    for (const [id, t] of this.tracks) {
      if (now.has(id)) continue;
      t.clearFor += dt;
      t.timer = Math.max(0, t.timer - dt / 2); // hopping in and out does not wipe the clock
      if (t.clearFor > 1.5) { t.active = false; if (t.timer === 0) t.struck = false; }
    }
    return fresh;
  }
}
