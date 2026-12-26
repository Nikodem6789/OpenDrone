// Remembers how the battery went down, and works out when it was last possible to fly home.
export interface PowerSample { t: number; battery: number; away: number; need: number }
export interface PowerReport { samples: PowerSample[]; /** The last moment you could still have made it home. */ last: PowerSample | null; /** Seconds in the air. */ time: number }

export class PowerLog {
  private log: { t: number; battery: number; away: number; high: number }[] = []; private gap = 0.5;
  add(t: number, battery: number, away: number, high: number) {
    const last = this.log[this.log.length - 1]; if (last && t - last.t < this.gap && battery > 0) return;
    this.log.push({ t, battery, away, high });
    // Long flights keep every other sample, so the list stays short.
    if (this.log.length > 400) { this.log = this.log.filter((_, i) => i % 2 === 0); this.gap *= 2; }
  }
  /** cruise: speed on the way home in m/s. minutes: how long a full battery lasts. */
  report(cruise: number, minutes: number, drain: number): PowerReport {
    const perSecond = (100 / (minutes * 60)) * drain * 1.3;
    const samples = this.log.map((s) => ({ t: s.t, battery: s.battery, away: s.away, need: Math.min(100, (s.away / cruise + s.high / 2.5 + 4) * perSecond) }));
    let last: PowerSample | null = null; for (const s of samples) if (s.battery >= s.need) last = s;
    return { samples, last, time: samples.length ? samples[samples.length - 1].t : 0 };
  }
}
