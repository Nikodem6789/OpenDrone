import { settings } from './store';

let ctx: AudioContext | null = null, gain: GainNode, filter: BiquadFilterNode, osc: OscillatorNode[] = [];
/** Browsers only allow sound after a tap or key press. */
export function startAudio() {
  if (ctx) { void ctx.resume(); return; }
  try {
    ctx = new AudioContext(); gain = ctx.createGain(); gain.gain.value = 0;
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1500;
    osc = [1, 1.012, 0.985, 2.01].map((d) => { const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 180 * d; o.connect(filter); o.start(); return o; });
    filter.connect(gain).connect(ctx.destination);
  } catch { ctx = null; }
}
export function motors(level: number, fpv: boolean, distance: number) {
  if (!ctx) return;
  const t = ctx.currentTime, base = (fpv ? 230 : 165) * (0.75 + level * 0.5);
  [1, 1.012, 0.985, 2.01].forEach((d, i) => osc[i].frequency.setTargetAtTime(base * d, t, 0.05));
  gain.gain.setTargetAtTime(settings.sound && level > 0 ? 0.035 / (1 + distance / 12) : 0, t, 0.06);
}
export function beep(freq = 1400, ms = 90, times = 1, gap = 170) {
  if (!ctx || !settings.sound) return;
  for (let i = 0; i < times; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + (i * gap) / 1000;
    o.frequency.value = freq; g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0005, t + ms / 1000);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + ms / 1000);
  }
}
export function noiseBurst(ms: number, vol: number, freq: number) {
  if (!ctx || !settings.sound) return;
  const n = Math.floor((ctx.sampleRate * ms) / 1000), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(ctx.destination); s.start();
}
