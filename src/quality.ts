// Works out how strong a device is, picks how much to draw, and keeps the picture smooth while you fly.

export type Level = 'low' | 'medium' | 'high' | 'ultra';
export const LEVELS: Level[] = ['low', 'medium', 'high', 'ultra'];

export interface Detail {
  name: string; blurb: string;
  /** Drawn pixels per screen point, and the most pixels to draw in total. */
  ratio: number; pixels: number;
  /** Edge smoothing: samples per pixel. */
  samples: 0 | 2 | 4;
  /** Sharp moving shadows around the drone: picture size and reach in metres. 0 means a simple round shadow. */
  shadow: number; reach: number;
  /** Shadows over the whole map: picture size, and whether their edges are softened. */
  world: number; soft: boolean;
  /** Grass tufts around the camera, share of the cloud puffs, and how far trees keep their full shape in metres. */
  grass: number; clouds: number; trees: number;
  /** Ground and water shading: 0 plain, 1 detailed, 2 everything. */
  surface: 0 | 1 | 2;
  /** Light effects: 0 none, 1 glow, 2 glow and soft shade in corners. */
  effects: 0 | 1 | 2;
  /** Loose snow, dust and pollen in the air. */
  flakes: number;
}

export const DETAIL: Record<Level, Detail> = {
  low: { name: 'Low', blurb: 'Older phones and laptops', ratio: 1.25, pixels: 0.75e6, samples: 0, shadow: 0, reach: 0, world: 2048, soft: false, grass: 700, clouds: 0.4, trees: 30, surface: 0, effects: 0, flakes: 150 },
  medium: { name: 'Medium', blurb: 'Most phones and laptops', ratio: 1.6, pixels: 1.5e6, samples: 4, shadow: 1024, reach: 45, world: 2048, soft: false, grass: 2200, clouds: 0.65, trees: 60, surface: 1, effects: 0, flakes: 400 },
  high: { name: 'High', blurb: 'Fast phones and good computers', ratio: 2, pixels: 2.8e6, samples: 4, shadow: 2048, reach: 70, world: 4096, soft: true, grass: 5000, clouds: 1, trees: 110, surface: 2, effects: 1, flakes: 900 },
  ultra: { name: 'Ultra', blurb: 'Gaming computers', ratio: 2, pixels: 6.5e6, samples: 4, shadow: 4096, reach: 95, world: 4096, soft: true, grass: 11000, clouds: 1, trees: 190, surface: 2, effects: 2, flakes: 1600 },
};

/** What is remembered about the device between visits. */
export interface Known {
  gpu: string; test: number;
  /** The highest level that worked, once a flight has shown that a higher one does not. */
  limit: Level | '';
  /** How many flights showed that. */
  slow: number;
  /** 1 once a long smooth flight has shown that a guess was too careful. */
  lift: number;
  /** The level that is on screen now. Empty again as soon as the page is left the normal way. */
  playing: Level | '';
  /** The limit is there because the page died, not because it was choppy. */
  died: boolean;
}
/** After a long smooth flight at the level `now`: Auto may draw one level more next time, up to its `first` guess. A device that was too slow twice is left alone. */
export function ease(k: Known, now: Level, first: Level): Known {
  if (!k.limit || k.died || k.slow > 1 || LEVELS.indexOf(k.limit) > LEVELS.indexOf(now)) return k;
  const up = LEVELS.indexOf(k.limit) + 1; return { ...k, limit: up >= LEVELS.indexOf(first) ? '' : LEVELS[up] };
}
/** Call at the start. If the last visit never ended the normal way, the page died, most likely because the level was too much for the device. Auto then draws less. */
export function wake(k: Known): Known {
  if (!k.playing) return k; const down = Math.max(0, LEVELS.indexOf(k.playing) - 1), was = k.limit ? LEVELS.indexOf(k.limit) : 9;
  return { ...k, playing: '', lift: 0, died: true, limit: LEVELS[Math.min(down, was)] };
}

/** What the browser tells about the device. */
export interface Device { gpu: string; cores: number; /** GB, 0 when the browser does not say. */ memory: number; touch: boolean; /** Shorter side of the screen in points. */ side: number }
export interface Guess { level: Level; score: number; /** The name to show, tidied up. */ gpu: string; /** False when the name says nothing about the speed, so a quick test should decide. */ sure: boolean }

const num = (s: string, r: RegExp) => { const m = r.exec(s); return m ? +m[1] : 0; };

/** Cores and strength per core of the Mali chips in phones. */
const MALI: Record<string, [number, number]> = {
  G31: [2, 1.5], G51: [4, 1.6], G52: [2, 2.8], G57: [2, 4.6], G68: [4, 4.6], G71: [8, 1.6], G72: [12, 1.8], G76: [10, 2.7], G77: [9, 3.7], G78: [14, 3.4],
  G310: [2, 4], G510: [4, 4.6], G610: [4, 5.6], G615: [4, 6], G710: [10, 4.9], G715: [8, 5.8], G720: [9, 6], G925: [12, 6.2],
};

/** Strength of a graphics chip from 0 to 100 by its name. -1 when the name does not tell. */
export function gpuScore(name: string): number {
  const s = name.replace(/\((TM|R)\)/gi, ' ').replace(/\s+/g, ' '), has = (r: RegExp) => r.test(s);
  if (has(/swiftshader|llvmpipe|softpipe|basic render|software/i)) return 0;
  if (has(/adreno/i)) {
    if (has(/adreno x\d/i)) return 58;
    const n = num(s, /adreno\D*(\d{3})/i), at: [number, number][] = [[840, 80], [830, 76], [825, 66], [810, 46], [750, 68], [740, 63], [735, 55], [730, 56], [725, 50], [720, 42], [710, 33], [702, 12], [690, 52], [680, 44], [660, 46], [650, 41], [640, 34], [642, 30], [630, 28], [620, 22], [619, 20], [618, 18], [616, 16], [610, 10], [540, 22], [530, 16]];
    if (!n) return -1; const hit = at.filter(([k]) => Math.floor(k / 100) === Math.floor(n / 100)).sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n))[0];
    return n < 530 ? 6 : hit ? hit[1] : n > 840 ? 82 : 6;
  }
  if (has(/mali|immortalis/i)) {
    const g = /(?:mali|immortalis)-?\s?(G\d+|T\d+)/i.exec(s)?.[1]?.toUpperCase() ?? ''; if (g.startsWith('T')) return g.startsWith('T8') ? 12 : 5;
    const [c, k] = MALI[g] ?? [0, 0]; return c ? Math.min(82, (num(s, /M[CP]\s?(\d+)/i) || c) * k) : has(/G\d{3,}/) ? 45 : 5;
  }
  if (has(/powervr/i)) return has(/dxt/i) ? 48 : has(/bxm|gm9/i) ? 12 : 5;
  if (has(/xclipse/i)) { const n = num(s, /xclipse\D*(\d+)/i); return n >= 950 ? 70 : n >= 940 ? 61 : n >= 920 ? 44 : 30; }
  if (has(/maleoon/i)) return 42;
  if (has(/apple/i)) {
    const m = num(s, /apple m(\d)/i); if (m) return Math.min(98, 58 + m * 4 + (has(/ultra/i) ? 30 : has(/max/i) ? 24 : has(/pro/i) ? 14 : 0));
    const a = num(s, /apple a(\d+)/i); if (a) return Math.max(5, Math.min(72, (a - 7) * 6 + 6)); return -1;
  }
  if (has(/nvidia|geforce|quadro|\brtx\b|\bgtx\b/i)) {
    const r = num(s, /rtx\D*(\d{4})/i); if (r >= 2000 && r % 100 >= 50) return Math.min(100, 44 + Math.floor(r / 1000) * 6 + ((r % 100) - 50) * 0.6); if (has(/rtx/i)) return 72;
    const mx = num(s, /\bmx\s?(\d{3})/i); if (mx) return mx >= 450 ? 40 : 26; const g = num(s, /gtx\D*(\d{3,4})/i);
    if (g >= 1000) return ({ 1050: 40, 1060: 56, 1070: 66, 1080: 74, 1650: 52, 1660: 62 } as Record<number, number>)[g] ?? 50;
    if (g) return g >= 980 ? 58 : g >= 970 ? 52 : g >= 950 ? 38 : g % 100 >= 80 ? 38 : 24; return has(/gt \d/i) ? 14 : has(/quadro|tesla/i) ? 48 : -1;
  }
  if (has(/intel/i)) {
    const a = num(s, /arc\D*[ab](\d{3})/i); if (a) return a >= 750 ? 70 : a >= 570 ? 74 : a >= 500 ? 60 : 44; if (has(/arc\D*1[34]0/i)) return 52; if (has(/arc/i)) return 45;
    if (has(/iris\s?xe/i)) return 34; if (has(/iris/i)) return 22; if (has(/uhd/i)) return num(s, /uhd graphics\D*(\d{3})/i) >= 700 || !has(/uhd graphics \d/i) ? 21 : 16;
    const h = num(s, /hd graphics\D*(\d{3,4})/i); return h >= 2000 || !h ? 6 : 13;
  }
  if (has(/radeon|\bamd\b|\bati\b/i)) {
    const rx = num(s, /rx\D*(\d{3,4})/i);
    if (rx >= 5000) { const t = Math.floor(rx / 100) % 10, g = Math.floor(rx / 1000); return Math.min(100, 20 + g * 3.2 + t * (g >= 9 ? 6 : 5)); } if (rx) return rx >= 570 ? 49 : 34;
    const m = num(s, /(\d{3})m\b/i); if (m) return m >= 890 ? 54 : m >= 780 ? 48 : m >= 680 ? 42 : 34; if (has(/vega (56|64)|radeon vii/i)) return 66; if (has(/radeon pro/i)) return 48; if (has(/vangogh|0405|steam/i)) return 40; return 28;
  }
  if (has(/tegra|nvidia sheild/i)) return 30;
  return -1;
}

/** Level for a strength from 0 to 100. */
export const levelFor = (score: number): Level => (score < 19 ? 'low' : score < 44 ? 'medium' : score < 68 ? 'high' : 'ultra');

/** Tidies the long names that browsers give. */
export function shortName(gpu: string): string {
  let s = gpu.replace(/\((TM|R)\)/gi, '').replace(/^ANGLE \((.*)\)$/i, '$1'); const parts = s.split(',').map((q) => q.trim()); if (parts.length > 1) s = parts[1];
  s = s.replace(/ANGLE Metal Renderer:\s*/i, '').replace(/\(0x[0-9a-f]+\)/gi, '').replace(/\s(Direct3D|OpenGL|D3D|Vulkan).*$/i, '').replace(/, or similar$/i, '').replace(/\s+/g, ' ').trim(); return s || 'Unknown graphics chip';
}

/** test: score from the quick speed test, used when the name says nothing. */
export function guess(d: Device, test?: number): Guess {
  let score = gpuScore(d.gpu); const sure = score >= 0; if (!sure) score = test ?? (d.touch ? 30 : 36);
  if (d.cores && d.cores <= 2) score = Math.min(score, 18); if (d.memory && d.memory <= 2) score = Math.min(score, 18); else if (d.memory && d.memory <= 3) score = Math.min(score, 40);
  if (d.touch && d.side < 900) score = Math.min(score, 67); // phones have small screens and get hot, so Ultra is wasted there
  return { level: levelFor(score), score: Math.round(score), gpu: shortName(d.gpu), sure };
}

const GOOD = 1000 / 60;
/** Watches how long frames take. It lowers the resolution when the device cannot keep up and raises it again when there is room. */
export class Pacer {
  /** Share of the full resolution, from floor to 1. */
  scale = 1;
  /** Frames per second over the last second or so. */
  fps = 60;
  /** True once the lowest resolution was still too slow: the level itself has to go down. */
  sink = false;
  /** Seconds in a row at full resolution without a slow stretch: a sign that the next level might fit. */
  calm = 0;
  /** The device is ready in time for 60 pictures per second, but fewer are shown: a battery saver or a slow screen. Drawing less would not help then. */
  held = false;
  private work: number[] = []; private asked = 0;
  private sum = 0; private n = 0; private late = 0; private rest = 1.5; private good = 0; private patience = 6; private raisedAt = -1e9; private time = 0; private slow = 0; private long = 0;
  constructor(readonly floor = 0.6) {}

  /** Would a battery saver or a slow screen explain this time between two pictures? Then it helps to know how long the device really worked on one. */
  curious(dt: number) { return dt > 0.0185 && dt < 0.037 && this.asked++ % 3 === 0; }
  /** The device worked this many ms on one picture. */
  worked(ms: number) { this.work.push(ms); }

  /** Give it every frame's length in seconds. Returns true when the resolution should change. */
  add(dt: number): boolean {
    if (dt <= 0 || dt > 3) return false; // the page was in the background
    // Long frames are a map that loads or shaders that compile (slow on Windows), unless they go on for seconds: then the device is far too slow.
    this.long = dt > 0.3 ? this.long + dt : 0; if (this.long && this.long < 4) return false;
    const ms = dt * 1000; this.time += dt; this.sum += ms; this.n++; if (ms > GOOD * 1.6) this.late++;
    if (this.sum < 900) return false;
    const mean = this.sum / this.n, late = this.late / this.n, span = this.sum / 1000; this.sum = this.n = this.late = 0; this.fps = 1000 / mean;
    const w = this.work.sort((a, b) => a - b), work = w.length > 1 ? w[w.length >> 1] : 99; this.work = []; this.held = work < 15.5 && mean > GOOD * 1.1 && mean < 36;
    if (this.rest > 0) { this.rest -= span; return false; } // let things settle after a change
    if (!this.held && (mean > GOOD * 1.17 || late > 0.22)) {
      this.good = this.calm = 0; if (++this.slow < 2 && mean < 30) return false; this.slow = 0; // one bad second can be a hiccup
      if (this.time - this.raisedAt < 8) this.patience = Math.min(180, this.patience * 2.5); // the last raise was too much, so wait longer before the next
      if (this.scale <= this.floor + 0.001 || (mean > 125 && this.scale < 1)) { this.sink = true; return false; } // under 8 pictures per second, resolution alone does not help
      this.scale = Math.max(this.floor, this.scale * (mean > 34 ? 0.72 : 0.86)); this.rest = 1.2; return true;
    }
    this.slow = 0; if (this.held ? work > 11.5 : late > 0.06) { this.good = 0; return false; }
    this.good += span; if (this.scale >= 1) { this.calm += span; return false; }
    if (this.good < this.patience) return false;
    this.scale = Math.min(1, this.scale * 1.1); this.good = 0; this.rest = 1; this.raisedAt = this.time; return true;
  }
  /** Start fresh after a level change. */
  reset(scale = 1) { this.scale = Math.max(this.floor, scale); this.sink = false; this.sum = this.n = this.late = this.good = this.calm = this.slow = 0; this.rest = 1.5; this.patience = 6; this.raisedAt = -1e9; }
}
