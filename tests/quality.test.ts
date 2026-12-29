import { describe, expect, it } from 'vitest';
import { DETAIL, LEVELS, Pacer, ease, gpuScore, guess, shortName, wake, type Device, type Known, type Level } from '../src/quality';

const phone = (gpu: string, more: Partial<Device> = {}): Device => ({ gpu, cores: 8, memory: 8, touch: true, side: 412, ...more });
const desk = (gpu: string, more: Partial<Device> = {}): Device => ({ gpu, cores: 8, memory: 8, touch: false, side: 1080, ...more });
const angle = (maker: string, card: string) => `ANGLE (${maker}, ${card} (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)`;

describe('picking a level by the graphics chip', () => {
  it.each<[string, Device, string]>([
    ['a cheap phone', phone('Mali-G52 MC2'), 'low'], ['an old phone', phone('Adreno (TM) 506'), 'low'], ['a PowerVR phone', phone('PowerVR Rogue GE8320'), 'low'],
    ['a middle phone', phone('Adreno (TM) 642L'), 'medium'], ['a Galaxy S20', phone('Mali-G77 MC11'), 'medium'],
    ['a fast phone', phone('Adreno (TM) 740'), 'high'], ['the fastest phone', phone('ANGLE (Qualcomm, Adreno (TM) 830, OpenGL ES 3.2)'), 'high'], ['a Pixel 7', phone('Mali-G710 MC7'), 'medium'], ['a Dimensity 9300', phone('Mali-G720-Immortalis MC12'), 'high'],
    ['an office laptop', desk(angle('Intel', 'Intel(R) UHD Graphics 620')), 'low'], ['a thin laptop', desk(angle('Intel', 'Intel(R) Iris(R) Xe Graphics')), 'medium'], ['Ryzen graphics', desk(angle('AMD', 'AMD Radeon(TM) Graphics')), 'medium'],
    ['a GTX 1650', desk(angle('NVIDIA', 'NVIDIA GeForce GTX 1650')), 'high'], ['an RTX 3060', desk(angle('NVIDIA', 'NVIDIA GeForce RTX 3060')), 'ultra'], ['an RTX 4090', desk(angle('NVIDIA', 'NVIDIA GeForce RTX 4090')), 'ultra'], ['an RX 6700 XT', desk(angle('AMD', 'AMD Radeon RX 6700 XT')), 'ultra'], ['an RX 580', desk(angle('AMD', 'Radeon RX 580 Series')), 'high'],
    ['a MacBook Air', desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'), 'high'], ['a MacBook Pro', desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)'), 'ultra'],
    ['no graphics chip', desk('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'low'],
  ])('%s', (_, d, level) => { expect(guess(d).level).toBe(level); });

  it('never picks Ultra on a phone, and picks Low with very little memory', () => {
    expect(guess(phone('Adreno (TM) 840')).level).toBe('high'); expect(guess(phone('Adreno (TM) 740', { memory: 2 })).level).toBe('low'); expect(guess(desk('NVIDIA GeForce RTX 4080', { cores: 2 })).level).toBe('low');
  });
  it('asks for a speed test when the name says nothing', () => {
    expect(guess(phone('Apple GPU')).sure).toBe(false); expect(guess(phone('Apple GPU'), 60).level).toBe('high'); expect(guess(phone('Apple GPU'), 10).level).toBe('low'); expect(gpuScore('')).toBe(-1);
  });
  it('shows a short name', () => {
    expect(shortName(angle('NVIDIA', 'NVIDIA GeForce RTX 3060'))).toBe('NVIDIA GeForce RTX 3060'); expect(shortName('Adreno (TM) 740')).toBe('Adreno 740'); expect(shortName('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)')).toBe('Apple M1'); expect(shortName('')).toBe('Unknown graphics chip');
  });
  it('draws more on every step up', () => { for (let i = 1; i < LEVELS.length; i++) { const a = DETAIL[LEVELS[i - 1]], b = DETAIL[LEVELS[i]]; for (const k of ['pixels', 'shadow', 'grass', 'clouds', 'trees', 'surface', 'effects'] as const) expect(b[k]).toBeGreaterThanOrEqual(a[k]); } });
});

describe('keeping it smooth', () => {
  /** A made-up device: frame time follows the number of pixels, and the screen only shows whole refreshes. */
  const run = (p: Pacer, seconds: number, full: number, base = 4) => { const seen: number[] = []; for (let t = 0; t < seconds;) { const need = base + full * p.scale ** 2, ms = Math.ceil(need / 16.67) * 16.67; p.add(ms / 1000); seen.push(ms); t += ms / 1000; } return seen; };
  it('leaves a fast device alone', () => { const p = new Pacer(); run(p, 60, 8); expect(p.scale).toBe(1); expect(p.sink).toBe(false); expect(p.calm).toBeGreaterThan(40); });
  it('lowers the resolution until the flight is smooth', () => { const p = new Pacer(); run(p, 20, 20); expect(p.scale).toBeLessThan(0.82); expect(p.scale).toBeGreaterThan(0.6); expect(p.sink).toBe(false); expect(Math.max(...run(p, 3, 20).slice(0, 60))).toBeLessThan(17); });
  it('raises it again when the scene gets lighter', () => { const p = new Pacer(); run(p, 20, 24); const low = p.scale; run(p, 90, 6); expect(low).toBeLessThan(0.8); expect(p.scale).toBe(1); });
  it('does not keep jumping up and down', () => { const p = new Pacer(); let was = p.scale, turns = 0; for (let t = 0; t < 240; t++) { run(p, 1, 20); if (p.scale !== was) turns++; was = p.scale; } expect(turns).toBeLessThan(14); });
  it('asks for a lower level when the smallest picture is still too slow', () => { const p = new Pacer(); run(p, 30, 10, 40); expect(p.scale).toBeCloseTo(0.6); expect(p.sink).toBe(true); });
  it('notices when every single frame takes a third of a second or longer', () => { const p = new Pacer(); run(p, 40, 200, 350); expect(p.scale).toBeLessThan(0.8); expect(p.sink).toBe(true); });
  it('does not try every step when the device is hopelessly slow', () => { const p = new Pacer(); let t = 0; while (!p.sink && t < 60) { p.add(0.6); t += 0.6; } expect(t).toBeLessThan(11); expect(p.fps).toBeLessThan(8); });
  it('does not blame a fast computer for shaders that compile in many long steps', () => { const p = new Pacer(); run(p, 3, 6); for (let i = 0; i < 9; i++) p.add(0.35); run(p, 10, 6); expect(p.scale).toBe(1); expect(p.sink).toBe(false); });
  it('does not mind a map that loads in a few long steps', () => { const p = new Pacer(); run(p, 6, 6); for (const s of [0.9, 0.5, 1.4]) p.add(s); run(p, 6, 6); expect(p.scale).toBe(1); expect(p.sink).toBe(false); });
  /** A screen or a battery saver that shows a picture only every `every` ms, however fast the device is. */
  const capped = (p: Pacer, seconds: number, every: number, full: number, base = 4) => { for (let t = 0; t < seconds;) { const work = base + full * p.scale ** 2, ms = Math.ceil(work / every) * every; if (p.curious(ms / 1000)) p.worked(work); p.add(ms / 1000); t += ms / 1000; } };
  it('does not blame a fast device for a battery saver', () => { const p = new Pacer(); capped(p, 90, 1000 / 30, 6); expect(p.scale).toBe(1); expect(p.sink).toBe(false); expect(p.held).toBe(true); });
  it('does not blame it for a 50 Hz screen either', () => { const p = new Pacer(); capped(p, 90, 20, 8); expect(p.scale).toBe(1); expect(p.sink).toBe(false); });
  it('still draws less when the device itself is slow on such a screen', () => { const p = new Pacer(); capped(p, 40, 1000 / 30, 24); expect(p.scale).toBeLessThan(0.8); expect(p.scale).toBeGreaterThan(0.6); expect(p.sink).toBe(false); });
  it('does not hope for a higher level when there is little room', () => { const p = new Pacer(); capped(p, 90, 1000 / 30, 9); expect(p.scale).toBe(1); expect(p.calm).toBe(0); });
  it('goes back to full resolution when the battery saver is the only limit left', () => { const p = new Pacer(); run(p, 20, 24); expect(p.scale).toBeLessThan(0.8); capped(p, 90, 1000 / 30, 5); expect(p.scale).toBe(1); });
  it('ignores one hiccup and time in the background', () => { const p = new Pacer(); run(p, 6, 6); p.add(0.12); p.add(5); run(p, 6, 6); expect(p.scale).toBe(1); });
});

describe('getting back up after a choppy flight', () => {
  const known = (more: Partial<Known> = {}): Known => ({ gpu: 'NVIDIA GeForce RTX 4090', test: -1, limit: 'low', slow: 1, lift: 0, playing: '', died: false, ...more });
  it('tries one level more after a long smooth flight, but only one per flight', () => { let k = ease(known(), 'low', 'ultra'); expect(k.limit).toBe('medium'); k = ease(k, 'low', 'ultra'); expect(k.limit).toBe('medium'); });
  it('is back at the first guess after a few smooth flights', () => { let k = known(), now: Level = 'low'; const seen: string[] = []; for (let i = 0; i < 4; i++) { k = ease(k, now, 'ultra'); now = k.limit || 'ultra'; seen.push(now); } expect(seen).toEqual(['medium', 'high', 'ultra', 'ultra']); expect(k.limit).toBe(''); });
  it('leaves a device alone that was too slow twice', () => { expect(ease(known({ slow: 2 }), 'low', 'ultra').limit).toBe('low'); });
  it('does not go back to a level that made the page die', () => { expect(ease(known({ died: true }), 'low', 'ultra').limit).toBe('low'); });
});

describe('after the page died', () => {
  const known = (more: Partial<Known> = {}): Known => ({ gpu: 'Adreno (TM) 740', test: -1, limit: '', slow: 0, lift: 0, playing: '', died: false, ...more });
  it('changes nothing after a normal visit', () => { const k = known({ limit: 'medium' }); expect(wake(k)).toEqual(k); });
  it('goes one level down when the game was still on screen', () => { expect(wake(known({ playing: 'high' }))).toMatchObject({ limit: 'medium', died: true, playing: '' }); });
  it('goes further down when it dies again, but not below Low', () => {
    let k = known({ playing: 'high' }); const seen: string[] = []; for (let i = 0; i < 4; i++) { k = wake(k); seen.push(k.limit); k = { ...k, playing: k.limit }; } expect(seen).toEqual(['medium', 'low', 'low', 'low']);
  });
  it('keeps a lower limit from an earlier choppy flight', () => { expect(wake(known({ playing: 'ultra', limit: 'low' }))).toMatchObject({ limit: 'low' }); });
  it('does not try a higher level any more', () => { expect(wake(known({ playing: 'medium', lift: 1 })).lift).toBe(0); });
});
