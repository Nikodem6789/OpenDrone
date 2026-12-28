import type { Vector3 } from 'three';

export interface Trick { name: string; points: number; combo: number }
const POINTS: Record<string, number> = {
  'Front flip': 100, 'Back flip': 100, 'Left roll': 100, 'Right roll': 100, '360 spin': 80,
  'Power loop': 300, 'Split-S': 250, 'Immelmann': 250, 'Inverted flight': 150, 'Ring gap': 200, 'Building gap': 300, 'Container gap': 300, 'Arch gap': 250, 'Bridge gap': 300,
  'Hall gate': 120, 'Window gap': 300, 'Conveyor gap': 450, 'Walkway gap': 350, 'Pipe gap': 350, 'Wagon gap': 350, 'Silo gap': 200, 'Tower dive': 600,
  'Under the table': 300, 'Secret passage': 500, 'Attic window': 400, 'Up the stairs': 200, 'Swing gap': 250, 'Hoop gap': 350, 'Castle gap': 450, 'Play tunnel': 400, 'Shelf gap': 400, 'Goal!': 200, 'Close call': 60,
};
const NEARLY = 5.6;  // radians, a touch short of a full turn
export const COMBO_TIME = 4;

/** Watches how the drone turns and names the tricks it sees. */
export class TrickTracker {
  score = 0; combo = 0;
  private since = 99; private a = [0, 0, 0]; private calm = 0; private inverted = 0;
  private low = 0; private high = 0; private start = 0; private fresh = true;

  /** A crash ends the combo. */
  drop() { this.combo = 0; this.since = 99; this.a = [0, 0, 0]; this.calm = this.inverted = 0; this.fresh = true; }
  /** Adds a trick. Automatic flips are worth half. */
  award(name: string, auto = false): Trick {
    this.combo = this.since < COMBO_TIME ? Math.min(5, this.combo + 1) : 1; this.since = 0;
    const points = Math.round((POINTS[name] ?? 100) * (auto ? 0.5 : 1)) * this.combo;
    this.score += points;
    return { name, points, combo: this.combo };
  }

  update(rates: Vector3, upright: number, y: number, auto: boolean, dt: number): Trick[] {
    const out: Trick[] = [], a = this.a;
    this.since += dt; if (this.since >= COMBO_TIME) this.combo = 0;
    if (this.fresh) { this.low = this.high = this.start = y; this.fresh = false; }
    this.low = Math.min(this.low, y); this.high = Math.max(this.high, y);
    a[0] += rates.x * dt; a[2] += rates.z * dt;
    a[1] = Math.abs(rates.y) > 2.4 && upright > 0.4 ? a[1] + rates.y * dt : 0;

    const turn = (i: number, plus: string, minus: string) => {
      if (Math.abs(a[i]) < NEARLY) return;
      const up = a[i] > 0;
      out.push(this.award(i === 0 && up && this.high - this.low > 5 ? 'Power loop' : up ? plus : minus, auto));
      a[i] -= Math.sign(a[i]) * Math.PI * 2; a[i === 0 ? 2 : 0] = 0; this.low = this.high = this.start = y;
    };
    turn(0, 'Back flip', 'Front flip'); turn(2, 'Left roll', 'Right roll'); turn(1, '360 spin', '360 spin');

    const was = this.inverted; this.inverted = upright < -0.6 ? was + dt : 0;
    if (was < 1.2 && this.inverted >= 1.2) out.push(this.award('Inverted flight', auto));

    this.calm = rates.length() < 1.2 && upright > 0.7 ? this.calm + dt : 0;
    if (this.calm > 0.25) {
      const half = (v: number) => Math.abs(v) > 2.4 && Math.abs(v) < 4;
      if (half(a[0]) && a[0] > 0 && half(a[2])) out.push(this.award(y < this.start ? 'Split-S' : 'Immelmann', auto));
      a[0] = a[1] = a[2] = 0; this.low = this.high = this.start = y;
    }
    return out;
  }
}
