// Looks at the device once, runs a short speed test if its name says nothing, and remembers what it could handle.
import { LEVELS, ease, guess, wake, type Device, type Guess, type Known, type Level } from './quality';
import { load, save } from './store';

const known = wake(load<Known>('opendrone.device', { gpu: '', test: -1, limit: '', slow: 0, lift: 0, playing: '', died: false })), keep = () => save('opendrone.device', known);

/** Draws the same heavy picture a few times on a small hidden canvas and returns a strength from 0 to 100. */
function speedTest(gl: WebGL2RenderingContext): number {
  const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; }, p = gl.createProgram()!;
  gl.attachShader(p, make(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0.,1.); }'));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 c; uniform float k; void main(){ vec3 v=vec3(gl_FragCoord.xy*.01,k); for(int i=0;i<48;i++) v=fract(v.yzx*v.zxy*1.31+v*1.07+vec3(.13,.37,.71)); c=vec4(v,1.); }'));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return -1; gl.useProgram(p); gl.viewport(0, 0, 512, 512); const k = gl.getUniformLocation(p, 'k'), px = new Uint8Array(4);
  const run = (n: number) => { const t = performance.now(); for (let i = 0; i < n; i++) { gl.uniform1f(k, i * 0.1); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
  run(2); let n = 4, ms = run(n); while (ms < 14 && n < 2000) { n *= 2; ms = run(n); } ms = Math.min(ms, run(n)); // keep doubling until the clock can measure it
  const billions = (n * 512 * 512 * 48 * 12) / ms / 1e6; // rough sums per second, in billions
  return Math.max(4, Math.min(90, 15 * Math.log2(billions / 70)));
}

function look(): { device: Device; guess: Guess } {
  const c = document.createElement('canvas'); c.width = c.height = 512; const gl = c.getContext('webgl2', { powerPreference: 'high-performance' }), nav = navigator as Navigator & { deviceMemory?: number }; let gpu = '';
  if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); }
  const d: Device = { gpu, cores: nav.hardwareConcurrency || 0, memory: nav.deviceMemory ?? 0, touch: matchMedia('(pointer: coarse)').matches, side: Math.min(screen.width, screen.height) }; let g = guess(d);
  if (known.gpu !== gpu) Object.assign(known, { gpu, test: -1, limit: '', slow: 0, lift: 0, died: false });
  if (!g.sure && gl) { if (known.test < 0) { try { known.test = Math.round(speedTest(gl)); } catch { known.test = -1; } } g = guess(d, known.test < 0 ? undefined : known.test); }
  keep(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return { device: d, guess: g };
}
let seen: ReturnType<typeof look> | null = null;
export const device = () => (seen ??= look());

/** What Auto draws as long as no flight was choppy. */
function first(): Level { const { device: d, guess: q } = device(), i = LEVELS.indexOf(q.level); return LEVELS[Math.max(i, Math.min(d.touch ? 2 : 3, i + known.lift))]; }
/** The level to draw at. Auto uses the guess, but never more than what stayed smooth in earlier flights. */
export function pickLevel(want: 'auto' | Level): Level {
  if (want !== 'auto') return want; const g = first();
  // A chip known by name gets its level back after one choppy flight: that is more often a stall than the chip. Twice, or a page that died, and the lower level stays.
  if (device().guess.sure && known.slow < 2 && !known.died) return g;
  return known.limit && LEVELS.indexOf(known.limit) < LEVELS.indexOf(g) ? known.limit : g;
}
let fell = -1e9;
/** A flight at a higher level was not smooth. Several drops within a minute count once. */
export function rememberLimit(l: Level, forGood = false) { const t = performance.now(); if (forGood) known.slow = 2; else if (t - fell > 60000) known.slow++; fell = t; known.limit = l; known.died = false; keep(); }
/** Lets Auto try the first guess again. */
export function forgetLimit() { Object.assign(known, { limit: '', slow: 0, lift: 0, died: false }); keep(); }
/** Pictures per second that a battery saver or a slow screen allowed in the last flight, although the device was faster. 0: no such limit. */
export const cap = { fps: 0 };
/** Why Auto stays below its first guess, or an empty text. */
export const limited = () => (!known.limit ? '' : known.died ? 'died' : known.slow > 1 ? 'stays' : 'slow');
/** The picture stayed smooth for a long time at the level `now`. Next time Auto takes back one step of an earlier drop. If there was none and the chip's name was no help, it tries one level above its guess. */
export function tryHigher(now: Level) {
  const k = ease(known, now, first()); if (k !== known) { known.limit = k.limit; keep(); }
  if (known.lift || known.limit || known.slow || device().guess.sure) return; known.lift = 1; keep();
}

let level: Level | '' = '';
const note = (on: boolean) => { const l = on && !document.hidden ? level : ''; if (known.playing !== l) { known.playing = l; keep(); } };
/** Leaves a note while the game is on screen. A page that dies cannot take it away, so the next start finds it. */
export function playing(l: Level) {
  if (!level) { addEventListener('pagehide', () => note(false)); addEventListener('pageshow', () => note(true)); document.addEventListener('visibilitychange', () => note(true)); }
  level = l; note(true);
}
