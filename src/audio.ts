// Every sound is made here from oscillators and noise. Nothing is downloaded, so it all works offline.
import type { MapId } from './sim/maps';
import type { PlaneKind } from './sim/traffic';
import { settings } from './store';

let ctx: AudioContext | null = null, out: GainNode, hissing: AudioBuffer;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Motor { o: OscillatorNode; whine: OscillatorNode; g: GainNode; w: GainNode; off: number }
interface Hiss { f: BiquadFilterNode; g: GainNode }
interface Engine { saw: OscillatorNode; low: OscillatorNode; tone: GainNode; air: Hiss; f: BiquadFilterNode; g: GainNode }
let rotors: Motor[] = [], body: BiquadFilterNode, drone: GainNode, bed: GainNode, wash: Hiss, rush: Hiss, breeze: Hiss, place: Hiss, scratch: Hiss, engines: Engine[] = [], buzz: { o: OscillatorNode; two: OscillatorNode; f: BiquadFilterNode; g: GainNode }[] = [], nextCall = 0;

const loop = (type: BiquadFilterType, freq: number, q: number, to: AudioNode): Hiss => { const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = hissing; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(to); s.start(0, Math.random() * 3); return { f, g }; };
/** Phones silence a page during a call or while another app is in front, and do not always bring the sound back. The next touch or key does. */
const wake = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {}); };
/** Browsers only allow sound after a tap or key press. */
export function startAudio() {
  if (ctx) { wake(); return; }
  try {
    ctx = new AudioContext(); for (const n of ['pointerup', 'keydown']) addEventListener(n, wake, true); const c = ctx, squash = c.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.004; squash.release.value = 0.18;
    out = c.createGain(); out.gain.value = 0; out.connect(squash).connect(c.destination);
    hissing = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = hissing.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // A propeller sounds like its blades passing by: one low note with many overtones. Four of them, never quite in tune, make the buzz.
    const parts = [0, 1, 0.72, 0.5, 0.42, 0.3, 0.2, 0.17, 0.12, 0.09, 0.07, 0.05, 0.04, 0.03], wave = c.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts));
    bed = c.createGain(); bed.connect(out); drone = c.createGain(); drone.gain.value = 0; body = c.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 5000; body.connect(drone).connect(bed);
    rotors = [1, 1.013, 0.986, 1.006].map((off) => { const o = c.createOscillator(), whine = c.createOscillator(), g = c.createGain(), w = c.createGain(); o.setPeriodicWave(wave); whine.type = 'triangle'; o.frequency.value = 160; whine.frequency.value = 1900; g.gain.value = 0; w.gain.value = 0; o.connect(g).connect(body); whine.connect(w).connect(body); o.start(); whine.start(); return { o, whine, g, w, off }; });
    wash = loop('bandpass', 1400, 0.5, body); rush = loop('bandpass', 500, 0.6, bed); breeze = loop('lowpass', 320, 0.4, out); place = loop('lowpass', 300, 0.4, out); scratch = loop('bandpass', 2600, 0.9, out);
    engines = [0, 1].map(() => { const saw = c.createOscillator(), low = c.createOscillator(), tone = c.createGain(), f = c.createBiquadFilter(), g = c.createGain(); saw.type = 'sawtooth'; low.type = 'square'; saw.frequency.value = 90; low.frequency.value = 45; tone.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0; saw.connect(tone); low.connect(tone); tone.connect(f); f.connect(g).connect(out); saw.start(); low.start(); return { saw, low, tone, air: loop('lowpass', 700, 0.3, f), f, g }; });
    buzz = [1, 1.03].map((off) => { const o = c.createOscillator(), two = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.setPeriodicWave(wave); two.setPeriodicWave(wave); o.frequency.value = 300 * off; two.frequency.value = 306 * off; f.type = 'lowpass'; f.frequency.value = 3000; g.gain.value = 0; o.connect(f); two.connect(f); f.connect(g).connect(out); o.start(); two.start(); return { o, two, f, g }; });
  } catch { ctx = null; }
}

export interface Sound {
  /** How hard each motor works: 0 is off, 1 is hovering. */ motors: [number, number, number, number];
  pitch: number; loud: number; fpv: boolean;
  /** Metres from the drone to your ears, and how its movement shifts the pitch. */ far: number; shift: number;
  /** Air rushing past the camera, in m/s. */ air: number; wind: number; agl: number; map: MapId;
  /** Guards sliding along a wall, 0 to 1. */ scrape: number; /** Drones of other pilots, the closest first. */ others?: { far: number; shift: number; load: number }[]; planes: { kind: PlaneKind; far: number; shift: number; power: number }[];
}
/** Sets everything that sounds all the time. null fades it all out. */
export function mix(s: Sound | null) {
  if (!ctx) return; const t = ctx.currentTime, set = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k);
  set(out.gain, settings.sound ? 0.9 * (settings.volume / 100) ** 1.6 : 0, 0.03);
  if (!s) { for (const g of [drone, rush.g, breeze.g, place.g, scratch.g, ...engines.map((e) => e.g), ...buzz.map((b) => b.g)]) set(g.gain, 0, 0.08); return; }
  const near = 1 / (1 + (s.far / 7) ** 1.2), load = s.motors.reduce((a, b) => a + b, 0) / 4, base = (s.fpv ? 250 : 178) * s.pitch * s.shift;
  s.motors.forEach((m, i) => { const r = rotors[i], f = base * r.off * (0.45 + 0.55 * Math.sqrt(Math.max(0, m))) * (1 + Math.random() * 0.004); set(r.o.frequency, f, 0.035); set(r.whine.frequency, f * (s.fpv ? 7.02 : 10.5), 0.035); const l = m > 1 ? m ** 0.72 : m; set(r.g.gain, m > 0.02 ? 0.034 + l * 0.051 : 0, 0.05); set(r.w.gain, m > 0.02 ? (s.fpv ? 0.006 : 0.0035) * (0.5 + l) : 0, 0.05); });
  set(wash.f.frequency, 700 + load * 900 * s.pitch, 0.08); set(wash.g.gain, load > 0.02 ? 0.05 * load ** (load > 1 ? 1 : 1.4) * (s.fpv ? 1.4 : 1) : 0, 0.07);
  set(body.frequency, clamp(11000 / (1 + s.far / 16), 420, 9000), 0.1); set(drone.gain, near * s.loud * 0.85, 0.06);
  set(rush.f.frequency, 260 + s.air * 32, 0.12); set(rush.g.gain, clamp((s.air - 2) / 26) ** 1.6 * 0.34, 0.12);
  const gusty = 1 + Math.sin(t * 0.7) * 0.25 + Math.sin(t * 1.9 + 1) * 0.2, low = clamp(1 - s.agl / 90); set(breeze.f.frequency, (s.map === 'peak' ? 420 : 260) + s.wind * 30 * gusty, 0.4); set(breeze.g.gain, clamp(s.wind / 14) ** 1.25 * 0.3 * gusty, 0.4);
  // What the place itself sounds like. It fades as you climb.
  const swell = 0.45 + 0.55 * Math.max(0, Math.sin(t * 0.72)) ** 1.5, hum = { valley: [1200, 0.004], city: [170, 0.21], canyon: [900, 0.006], island: [620 + swell * 500, 0.13 * swell], peak: [380, 0.03 * gusty], works: [240, 0.03 * gusty], house: [1300, 0.003] }[s.map]; set(place.f.frequency, hum[0], 0.3); set(place.g.gain, hum[1] * (0.25 + 0.75 * low), 0.35);
  set(scratch.g.gain, s.scrape * 0.22, 0.03); set(scratch.f.frequency, 1900 + s.scrape * 1700 + Math.random() * 400, 0.03);
  if (t > nextCall && low > 0.15) { nextCall = t + rnd(2.5, 9); call(s.map, low); }
  buzz.forEach((b, i) => { const q = s.others?.[i], k = q ? (q.load / (1 + (q.far / 5) ** 1.35)) * 0.2 : 0; set(b.g.gain, k, 0.05); if (!q) return; const f = 255 * q.shift * (0.55 + 0.5 * q.load) * (i ? 1.05 : 1); set(b.o.frequency, f, 0.04); set(b.two.frequency, f * 1.021, 0.04); set(b.f.frequency, clamp(9000 / (1 + q.far / 9), 420, 7000), 0.08); });
  engines.forEach((e, i) => {
    const p = s.planes[i], k = p ? (0.25 + 0.75 * p.power) / (1 + (p.far / { airliner: 210, turboprop: 120, light: 80 }[p.kind]) ** 1.5) : 0; set(e.g.gain, k * 0.62, 0.15); if (!p) return;
    const f = { airliner: 210, turboprop: 102, light: 81 }[p.kind] * p.shift * (0.82 + p.power * 0.2); set(e.saw.frequency, f, 0.12); set(e.low.frequency, f / 2, 0.12); set(e.tone.gain, { airliner: 0.03, turboprop: 0.13, light: 0.2 }[p.kind], 0.2); set(e.air.g.gain, { airliner: 0.75, turboprop: 0.24, light: 0.08 }[p.kind], 0.2); set(e.f.frequency, clamp(5200 / (1 + p.far / 110), 170, 4200), 0.2);
  });
}
/** Silence, for menus. */
export const quiet = () => mix(null);

/** How much louder the sound being started is than written below. */
let boost = 1;
interface Note { to?: number; vol?: number; at?: number; type?: OscillatorType; attack?: number }
/** One note, sliding to another pitch if asked. Times in seconds. */
function tone(freq: number, long: number, { to, vol = 0.1, at = 0, type = 'sine', attack = 0.004 }: Note = {}) {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * boost, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + long); o.connect(g).connect(out); o.start(t); o.stop(t + long + 0.02);
}
/** A short piece of filtered noise. */
function puff(long: number, freq: number, { to, vol = 0.2, at = 0, q = 0.7, kind = 'bandpass' as BiquadFilterType, attack = 0.002 }: { to?: number; vol?: number; at?: number; q?: number; kind?: BiquadFilterType; attack?: number } = {}) {
  if (!ctx) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = hissing; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * boost, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + long); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 3); s.stop(t + long + 0.02);
}
/** Birds, gulls, insects, a far-off horn. */
function call(map: MapId, k: number) {
  if (!settings.sound) return;
  if (map === 'valley') { const f = rnd(2600, 4600), n = 2 + Math.floor(Math.random() * 5), gap = rnd(0.09, 0.19); for (let i = 0; i < n; i++) tone(f * rnd(0.9, 1.1), 0.07, { to: f * rnd(0.72, 1.3), vol: 0.012 * k, at: i * gap }); }
  if (map === 'island') for (let i = 0; i < 3; i++) tone(rnd(1250, 1500), 0.24, { to: 830, vol: 0.017 * k, at: i * 0.3, type: 'triangle', attack: 0.05 });
  if (map === 'city') { if (Math.random() < 0.5) { const f = rnd(330, 440); for (const m of [1, 1.26]) tone(f * m, rnd(0.25, 0.7), { vol: 0.012 * k, type: 'sawtooth', attack: 0.03 }); } else for (let i = 0; i < 4; i++) tone(i % 2 ? 640 : 480, 0.42, { vol: 0.006 * k, at: i * 0.44, type: 'triangle', attack: 0.05 }); }
  if (map === 'canyon') { if (Math.random() < 0.6) for (let i = 0; i < 22; i++) puff(0.02, 5200, { vol: 0.016 * k, at: i * 0.042, q: 6 }); else tone(2300, 0.9, { to: 1500, vol: 0.02 * k, type: 'sawtooth', attack: 0.12 }); }
  if (map === 'house') { if (Math.random() < 0.7) { const f = rnd(2900, 4400), n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) tone(f * rnd(0.92, 1.08), 0.06, { to: f * rnd(0.8, 1.25), vol: 0.009 * k, at: i * 0.13 }); } else for (let i = 0; i < 2; i++) { tone(rnd(420, 470), 0.12, { to: 240, vol: 0.012 * k, at: i * 0.32, type: 'sawtooth', attack: 0.01 }); puff(0.1, 900, { vol: 0.012 * k, at: i * 0.32 }); } }
  if (map === 'works') { if (Math.random() < 0.55) { tone(rnd(170, 260), rnd(0.7, 1.5), { to: rnd(150, 330), vol: 0.011 * k, type: 'sawtooth', attack: 0.25 }); puff(0.5, 700, { vol: 0.01 * k, q: 4, attack: 0.2 }); } else { tone(rnd(300, 520), 1.6, { vol: 0.012 * k, type: 'triangle' }); tone(rnd(900, 1400), 0.8, { vol: 0.006 * k }); puff(0.05, 2400, { vol: 0.02 * k, q: 2 }); } }
  if (map === 'peak') tone(rnd(420, 560), 2.6, { to: rnd(300, 640), vol: 0.018 * k, attack: 1.1 });
}

const chord = (notes: number[], gap: number, long: number, vol: number, type: OscillatorType = 'triangle') => notes.forEach((f, i) => tone(f, long, { vol, at: i * gap, type }));
/** Short sounds. k is how strong, or which step of a scale. */
const SOUNDS = {
  tick: () => tone(1900, 0.03, { to: 1300, vol: 0.05, type: 'triangle' }),
  /** The speed controllers sing through the motors when the battery goes in. */
  plug: () => { chord([523, 659, 784], 0.15, 0.13, 0.05, 'square'); chord([988, 1319], 0.1, 0.09, 0.04, 'square'); },
  arm: () => { tone(988, 0.09, { vol: 0.08, type: 'triangle' }); tone(1480, 0.14, { vol: 0.09, at: 0.11, type: 'triangle' }); puff(0.35, 500, { to: 1400, vol: 0.05, at: 0.1 }); },
  disarm: () => { tone(1320, 0.09, { vol: 0.07, type: 'triangle' }); tone(880, 0.16, { vol: 0.07, at: 0.1, type: 'triangle' }); puff(0.5, 1200, { to: 260, vol: 0.05 }); },
  go: () => { tone(1175, 0.08, { vol: 0.08, type: 'triangle' }); tone(1568, 0.1, { vol: 0.08, at: 0.13, type: 'triangle' }); },
  mode: () => tone(1500, 0.06, { vol: 0.07, type: 'triangle' }),
  land: (k = 1) => { tone(105, 0.14, { to: 48, vol: 0.28 * k }); puff(0.09, 700, { vol: 0.16 * k, kind: 'lowpass' }); for (const s of [0.03, 0.055]) puff(0.03, 2100, { vol: 0.07 * k, at: s }); },
  bump: (k = 1) => { tone(260, 0.08, { to: 120, vol: 0.12 + 0.2 * k, type: 'triangle' }); puff(0.06, 1700, { vol: 0.1 + 0.22 * k, q: 1.2 }); puff(0.05, 3400, { vol: 0.06 * k, at: 0.035 }); },
  nick: (k = 1) => { for (let i = 0; i < 6; i++) puff(0.014, rnd(3200, 5200), { vol: 0.16 + 0.12 * k, at: i * 0.013, q: 2 }); tone(620, 0.12, { to: 190, vol: 0.1, type: 'sawtooth' }); },
  crack: () => { puff(0.05, 3400, { vol: 0.42, q: 1.4 }); puff(0.12, 1300, { vol: 0.22, at: 0.02 }); tone(720, 0.09, { to: 150, vol: 0.16, type: 'square' }); for (let i = 0; i < 4; i++) puff(0.02, rnd(2200, 4600), { vol: 0.09, at: 0.12 + i * rnd(0.05, 0.1), q: 3 }); },
  crash: (k = 1) => {
    tone(135, 0.4, { to: 36, vol: 0.55 * k }); puff(0.5, 3000, { to: 240, vol: 0.5 * k, kind: 'lowpass' }); puff(0.07, 3800, { vol: 0.4 * k, q: 1.1 }); tone(2480, 0.5, { vol: 0.03, at: 0.02 }); tone(3310, 0.35, { vol: 0.02, at: 0.05 });
    tone(330, 0.85, { to: 42, vol: 0.09, type: 'sawtooth' }); for (let i = 0; i < 9; i++) puff(0.028, rnd(1500, 5200), { vol: rnd(0.05, 0.2) * k, at: 0.1 + Math.random() ** 1.6 * 1.1, q: 3 });
  },
  splash: () => { puff(0.8, 1500, { to: 260, vol: 0.5, kind: 'lowpass' }); puff(0.3, 3600, { vol: 0.2 }); tone(90, 0.25, { to: 40, vol: 0.35 }); for (let i = 0; i < 9; i++) { const f = rnd(280, 620); tone(f, 0.08, { to: f * 2.1, vol: 0.05, at: 0.35 + i * rnd(0.06, 0.13) }); } },
  thud: () => { tone(95, 0.2, { to: 42, vol: 0.5 }); puff(0.12, 420, { vol: 0.35, kind: 'lowpass' }); },
  empty: () => { tone(700, 0.17, { vol: 0.09, type: 'square' }); tone(520, 0.19, { vol: 0.09, at: 0.19, type: 'square' }); tone(340, 0.9, { to: 60, vol: 0.12, at: 0.4, type: 'sawtooth' }); },
  over: () => chord([392, 330, 262], 0.17, 0.4, 0.09),
  shutter: () => { puff(0.018, 4600, { vol: 0.24, q: 1.6 }); puff(0.03, 2700, { vol: 0.2, at: 0.065, q: 1.4 }); tone(1300, 0.03, { vol: 0.03, at: 0.065, type: 'square' }); },
  focus: () => chord([2093, 2093], 0.09, 0.045, 0.04, 'sine'),
  film: () => tone(1568, 0.12, { vol: 0.08, type: 'triangle' }),
  cut: () => chord([1568, 1047], 0.13, 0.12, 0.08),
  ring: (k = 0) => { puff(0.28, 700, { to: 2600, vol: 0.12 }); const f = 660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][Math.min(9, k % 10)] / 12); tone(f, 0.24, { vol: 0.1, type: 'triangle' }); tone(f * 1.5, 0.3, { vol: 0.06, at: 0.05, type: 'triangle' }); },
  star: (k = 0) => { const f = 1047 * 2 ** ([0, 2, 4, 7, 9][k % 5] / 12); chord([f, f * 1.26, f * 1.5], 0.05, 0.22, 0.07); },
  trick: (k = 1) => { const f = 700 * 2 ** (Math.min(8, k) / 6); chord([f, f * 1.5], 0.06, 0.18, 0.09); },
  flip: () => puff(0.34, 500, { to: 2600, vol: 0.12, attack: 0.12 }),
  // Races and jobs
  beep: () => { tone(440, 0.2, { vol: 0.13, type: 'square' }); tone(880, 0.2, { vol: 0.05 }); },
  gogo: () => { tone(880, 0.55, { vol: 0.14, type: 'square' }); tone(1760, 0.5, { vol: 0.05 }); },
  lap: () => chord([784, 1047, 1319], 0.08, 0.24, 0.08),
  pop: (k = 0) => { puff(0.05, 1900, { vol: 0.5, q: 0.6 }); tone(520 + k * 260, 0.09, { to: 180, vol: 0.16, type: 'triangle' }); if (k) chord([1319, 1760], 0.06, 0.18, 0.08); },
  gulp: () => { const f = rnd(210, 300); tone(f, 0.14, { to: f * 1.9, vol: 0.12 }); puff(0.18, 700, { vol: 0.07, kind: 'lowpass' }); },
  pour: () => { puff(0.7, 2300, { to: 700, vol: 0.2, attack: 0.05 }); },
  steam: (k = 1) => { puff(1.5, 4200, { to: 1500, vol: 0.34 * k, attack: 0.03, q: 0.4 }); puff(0.4, 600, { vol: 0.24 * k, kind: 'lowpass' }); },
  miss: () => { tone(330, 0.16, { vol: 0.12, type: 'square' }); tone(262, 0.28, { vol: 0.12, at: 0.17, type: 'square' }); },
  strike: () => { for (const at of [0, 0.26]) { tone(196, 0.2, { vol: 0.13, at, type: 'square' }); tone(185, 0.2, { vol: 0.1, at, type: 'sawtooth' }); } },
  note: () => tone(1175, 0.16, { vol: 0.06, type: 'triangle' }),
  care: () => chord([1047, 1047], 0.17, 0.1, 0.1, 'square'),
  danger: () => { for (let i = 0; i < 3; i++) { tone(1568, 0.09, { vol: 0.12, at: i * 0.15, type: 'square' }); tone(1175, 0.05, { vol: 0.09, at: i * 0.15 + 0.085, type: 'square' }); } },
  home: () => chord([784, 988, 784, 988], 0.24, 0.17, 0.08),
  level: () => chord([523, 659, 784, 1047, 1319], 0.09, 0.3, 0.09),
  medal: (k = 1) => chord([523, 659, 784, 1047].slice(0, 1 + k), 0.13, 0.5, 0.1),
  done: () => chord([659, 880], 0.09, 0.22, 0.08),
  // The workbench
  grab: () => { puff(0.03, 2400, { vol: 0.1 }); tone(420, 0.05, { vol: 0.05, type: 'triangle' }); },
  drop: () => { tone(170, 0.09, { to: 90, vol: 0.16 }); puff(0.05, 900, { vol: 0.12 }); },
  snap: () => { puff(0.016, 3600, { vol: 0.32, q: 1.5 }); tone(880, 0.05, { to: 420, vol: 0.12, type: 'triangle' }); puff(0.02, 2000, { vol: 0.18, at: 0.03 }); },
  turn: () => puff(0.012, 3000, { vol: 0.12, q: 4 }),
  tight: () => { puff(0.02, 2600, { vol: 0.3, q: 2 }); tone(1760, 0.16, { vol: 0.07, at: 0.02 }); },
  slip: () => { puff(0.16, 1500, { to: 3600, vol: 0.2, q: 2 }); tone(240, 0.2, { to: 130, vol: 0.12, type: 'sawtooth' }); },
  solder: () => { puff(0.5, 5200, { vol: 0.12, q: 0.5, attack: 0.03 }); for (let i = 0; i < 8; i++) puff(0.02, rnd(3000, 7000), { vol: 0.07, at: Math.random() * 0.4, q: 3 }); },
  wipe: () => { puff(0.13, 1900, { to: 2900, vol: 0.05, q: 3, attack: 0.04 }); if (Math.random() < 0.3) tone(rnd(900, 1300), 0.12, { to: 1700, vol: 0.02 }); },
  spin: (k = 0) => { tone(150 + k * 40, 0.9, { to: 420 + k * 60, vol: 0.09, type: 'sawtooth', attack: 0.12 }); puff(0.9, 500, { to: 1500, vol: 0.08, attack: 0.15 }); },
  good: () => chord([784, 1175], 0.07, 0.2, 0.09),
  bad: () => { tone(208, 0.16, { vol: 0.11, type: 'square' }); tone(156, 0.24, { vol: 0.11, at: 0.13, type: 'square' }); },
};
export type Sfx = keyof typeof SOUNDS;
/** Balanced against the motors, which are always there. Everything else is 1.7. */
const LEVEL: Partial<Record<Sfx, number>> = { land: 1, bump: 1.1, crack: 1.3, crash: 1, splash: 1, thud: 1, strike: 1.2, drop: 1.2, tick: 1.4, nick: 2, flip: 2.4, shutter: 2.2, grab: 2, turn: 3, wipe: 3, care: 2, danger: 2 };
/** The motors step back for a moment, so that a warning gets through. */
const DUCK: Partial<Record<Sfx, number>> = { care: 0.5, danger: 0.6, strike: 0.6, empty: 1.2 };
const last = new Map<Sfx, number>();
/** Told about every sound, so that a controller can shake along even when the sound is off. */
let feel: (name: Sfx, k?: number) => void = () => {};
export const onSfx = (f: typeof feel) => (feel = f);
export function sfx(name: Sfx, k?: number) {
  feel(name, k);
  if (!ctx || !settings.sound || ctx.state !== 'running') return; const t = ctx.currentTime; if (t - (last.get(name) ?? -1) < 0.03) return; last.set(name, t); boost = LEVEL[name] ?? 1.7; (SOUNDS[name] as (k?: number) => void)(k); boost = 1;
  const hush = DUCK[name]; if (hush) { bed.gain.cancelScheduledValues(t); bed.gain.setTargetAtTime(0.4, t, 0.025); bed.gain.setTargetAtTime(1, t + hush, 0.14); }
}
/** Reads a warning aloud, if that is switched on and the device has a voice. */
export const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
export function speak(text: string) {
  if (!settings.voice || !settings.sound || !canSpeak()) return; const u = new SpeechSynthesisUtterance(text.replace('GNSS', 'G N S S')); u.lang = 'en-US'; u.rate = 1.08; u.volume = settings.volume / 100; speechSynthesis.cancel(); speechSynthesis.speak(u);
}
