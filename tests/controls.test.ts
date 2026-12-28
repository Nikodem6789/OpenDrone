import { describe, expect, it } from 'vitest';
import { Wizard, buttonName, channel, fromAndroid, isOn, kindOf, nameOf, radioSetup, shape, type Raw } from '../src/pads';
import { answers, ask, crc16, crc8 } from '../src/dji';
import { lean, up } from '../src/tilt';
import { reach } from '../src/ui/focus';
import { Fpv } from '../src/sim/fpv';
import { Vector3 } from 'three';

const raw = (axes: number[], buttons: number[] = []): Raw => ({ id: 'test', axes, buttons, standard: false });

describe('controllers', () => {
  it('knows what is plugged in', () => {
    for (const [id, std, kind] of [
      ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', true, 'xbox'], ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', true, 'xbox'], ['045e-028e-Microsoft X-Box 360 pad', true, 'xbox'],
      ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', true, 'playstation'], ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', true, 'playstation'],
      ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', true, 'switch'], ['Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)', true, 'switch'],
      ['EdgeTX Radiomaster TX16S Joystick (Vendor: 1209 Product: 4f54)', false, 'radio'], ['FrSky Taranis Joystick (Vendor: 0483 Product: 5710)', false, 'radio'], ['BETAFPV Joystick', false, 'radio'], ['Jumper T-Lite (Vendor: 1209 Product: 4f54)', false, 'radio'], ['DJI remote (USB)', false, 'radio'],
      ['USB Gamepad (Vendor: 0810 Product: e501)', false, 'other'], ['Logitech Gamepad F310 (STANDARD GAMEPAD Vendor: 046d Product: c21d)', true, 'pad'],
    ] as const) expect(kindOf(id, std), id).toBe(kind);
  });
  it('shortens names', () => { expect(nameOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('Xbox 360 Controller'); expect(nameOf('054c-0ce6-DualSense Wireless Controller')).toBe('DualSense Wireless Controller'); expect(nameOf('EdgeTX TX12 Joystick (Vendor: 1209 Product: 4f54)')).toBe('EdgeTX TX12 Joystick'); expect(nameOf('')).toBe('Controller'); });
  it('names buttons the way they are printed', () => { expect([0, 1, 6, 9].map((i) => buttonName('xbox', i))).toEqual(['A', 'B', 'LT', 'Menu']); expect(buttonName('playstation', 0)).toBe('Cross'); expect(buttonName('switch', 0)).toBe('B'); });
  it('leaves out the wobble in the middle but still reaches the end', () => { expect(shape(0.07, 0.08, 0.2)).toBe(0); expect(shape(-0.07, 0.08, 0.2)).toBeCloseTo(0); expect(shape(1, 0.08, 0.2)).toBeCloseTo(1); expect(shape(-1, 0.3, 0.8)).toBeCloseTo(-1); expect(shape(0.5, 0.08, 0.8)).toBeLessThan(shape(0.5, 0.08, 0)); expect(shape(NaN, 0.1, 0)).toBe(0); for (let v = 0; v < 1; v += 0.02) expect(shape(v + 0.02, 0.08, 0.5)).toBeGreaterThanOrEqual(shape(v, 0.08, 0.5)); });
  it('reads channels that run backwards or sit off centre', () => { const c = { i: 0, lo: 1, mid: 0.1, hi: -0.8 }; expect(channel(c, 1)).toBeCloseTo(-1); expect(channel(c, -0.8)).toBeCloseTo(1); expect(channel(c, 0.1)).toBe(0); expect(channel(c, -0.35)).toBeCloseTo(0.5); expect(channel(c, 5)).toBe(-1); });
  it('starts EdgeTX radios with roll, pitch, throttle, yaw', () => { const s = radioSetup(); expect([s.ways.roll.i, s.ways.pitch.i, s.ways.throttle.i, s.ways.yaw.i]).toEqual([0, 1, 2, 3]); expect(s.low).toBe(true); });

  /** Plays a person with a transmitter: map says which axis and direction each stick movement has. */
  const teach = (map: Record<string, [number, number]>, throttleRest: number, sw: boolean) => {
    const rest = [0, 0, 0, 0, -1, -1]; rest[map.throttle[0]] = throttleRest * map.throttle[1]; const w = new Wizard(raw(rest)), dt = 1 / 60, noise = () => (Math.random() - 0.5) * 0.01, feed = (a: number[], s: number) => { for (let t = 0; t < s; t += dt) w.feed(raw(a.map((v) => v + noise())), dt); };
    for (let t = 0; t < 4; t += dt) { const a = [...rest]; for (const [k, i] of [['throttle', 0], ['yaw', 1], ['pitch', 2], ['roll', 3]] as const) a[map[k][0]] = Math.sin(t * 4 + i * 1.4); w.feed(raw(a), dt); } feed(rest, 2.2);
    const order: string[] = []; for (const k of ['throttle', 'yaw', 'pitch', 'roll'] as const) { order.push(w.step); feed(rest, 0.4); const a = [...rest]; a[map[k][0]] = map[k][1]; feed(a, 0.9); } order.push(w.step); feed(rest, 1.4); order.push(w.step); if (sw) { const a = [...rest]; a[5] = 1; feed(a, 0.6); } else w.go('done'); return { w, order };
  };
  it('learns a transmitter whose throttle stays down', () => {
    const { w, order } = teach({ throttle: [2, 1], yaw: [3, 1], pitch: [1, 1], roll: [0, 1] }, -1, true); expect(order).toEqual(['throttle', 'yaw', 'pitch', 'roll', 'rest', 'switch']); expect(w.step).toBe('done'); const s = w.setup!;
    expect(s.low).toBe(true); expect([s.ways.throttle.i, s.ways.yaw.i, s.ways.pitch.i, s.ways.roll.i]).toEqual([2, 3, 1, 0]); expect(channel(s.ways.throttle, -1)).toBeCloseTo(-1, 1); expect(channel(s.ways.throttle, 1)).toBeCloseTo(1, 1); expect(isOn(s.arm, raw([0, 0, -1, 0, -1, 1]))).toBe(true); expect(isOn(s.arm, raw([0, 0, -1, 0, -1, -1]))).toBe(false);
  });
  it('learns mixed up and reversed channels, and a throttle that springs back', () => {
    const { w } = teach({ throttle: [0, -1], yaw: [2, -1], pitch: [3, 1], roll: [1, -1] }, 0, false), s = w.setup!; expect(s.low).toBe(false); expect(s.arm).toBeUndefined(); expect([s.ways.throttle.i, s.ways.yaw.i, s.ways.pitch.i, s.ways.roll.i]).toEqual([0, 2, 3, 1]); expect(channel(s.ways.throttle, -1)).toBeCloseTo(1, 1); expect(channel(s.ways.roll, -1)).toBeCloseTo(1, 1); expect(channel(s.ways.pitch, 1)).toBeCloseTo(1, 1);
  });
  it('turns Android codes into the standard layout, or keeps transmitter channels in order', () => {
    const p = fromAndroid({ id: 'Xbox Wireless Controller', pad: true, axes: { 0: 0.1, 1: -0.2, 11: 0.3, 14: -0.4, 15: -1, 16: 0, 22: 0.9, 23: 0 }, keys: [96, 108] }); expect(p.standard).toBe(true); expect(p.axes).toEqual([0.1, -0.2, 0.3, -0.4]); expect(p.buttons[0]).toBe(1); expect(p.buttons[9]).toBe(1); expect(p.buttons[14]).toBe(1); expect(p.buttons[7]).toBeCloseTo(0.9);
    const r = fromAndroid({ id: 'EdgeTX TX12 Joystick', pad: false, axes: { 0: 0.1, 1: 0.2, 11: 0.3, 12: 0.4, 13: 0.5, 14: 0.6, 19: 0.7, 20: 0.8 }, keys: [188] }); expect(r.standard).toBe(false); expect(r.axes).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]); expect(r.buttons[0]).toBe(1);
  });
  it('gives FPV drones a real throttle for transmitters: nothing at the bottom, hover below the middle', () => {
    const g = (t: number) => { const f = new Fpv(); f.acro = true; f.real = true; f.launch(); for (let i = 0; i < 60; i++) f.step({ throttle: t, yaw: 0, pitch: 0, roll: 0 }, 1 / 120, new Vector3(), 1); return f.thrust / 9.81; }; expect(g(-1)).toBeLessThan(0.01); expect(g(0)).toBeGreaterThan(1.1); expect(g(-0.6)).toBeLessThan(0.7); expect(g(1)).toBeGreaterThan(3.4);
  });
});

describe('DJI remotes over USB', () => {
  it('builds the question that is known to work', () => { expect([...ask(0x01, 0x34eb)].map((b) => b.toString(16).padStart(2, '0')).join(' ')).toBe('55 0d 04 33 0a 06 eb 34 40 06 01 74 24'); });
  const reply = (rx: number, ry: number, ly: number, lx: number) => { const b = new Uint8Array(38), put = (i: number, v: number) => { b[i] = v & 255; b[i + 1] = v >> 8; }; b.set([0x55, 38, 4]); b[3] = crc8(b, 3); b.set([0x06, 0x0a, 0xeb, 0x34, 0x80, 0x06, 0x01], 4); put(13, rx); put(16, ry); put(19, ly); put(22, lx); put(25, 1024); const c = crc16(b, 36); b[36] = c & 255; b[37] = c >> 8; return b; };
  it('reads the sticks out of an answer, also when it comes in pieces and with noise', () => {
    const a = reply(1684, 364, 1024, 1354), all = new Uint8Array([1, 0x55, 9, ...a, ...reply(1024, 1024, 1684, 364)]); expect(answers(new Uint8Array([1, 0x55, 9, ...a])).sticks).toEqual([1, -1, 0.5, 0, 0]); expect(answers(all).sticks).toEqual([0, 0, -1, 1, 0]);
    const first = answers(all.slice(0, 30)); expect(first.sticks).toBeNull(); const joined = new Uint8Array([...first.rest, ...all.slice(30)]); expect(answers(joined).sticks).toEqual([0, 0, -1, 1, 0]);
  });
  it('ignores damaged answers', () => { const a = reply(1684, 364, 1024, 1354); a[14] ^= 3; expect(answers(a).sticks).toBeNull(); expect(answers(new Uint8Array(200).fill(0x55)).sticks).toBeNull(); });
});

describe('tilt', () => {
  const deg = (v: number) => (v * 180) / Math.PI;
  it('is level when the phone lies flat, whichever way the picture is turned', () => { for (const a of [0, 90, 180, 270]) { const [r, p] = lean(up(0, 0, a)); expect(deg(r)).toBeCloseTo(0); expect(deg(p)).toBeCloseTo(0); } });
  it('knows right and forward upright: gamma to the right, beta down is forward', () => { const flat = lean(up(40, 0, 0)), right = lean(up(40, 20, 0)), ahead = lean(up(20, 0, 0)); expect(right[0]).toBeGreaterThan(flat[0]); expect(ahead[1] - flat[1]).toBeCloseTo((20 * Math.PI) / 180, 2); });
  // On its side with the top to the left (angle 90), gamma tells how far it leans back: around -50 when held like a pad.
  it('knows right and forward on its side', () => { const hold = lean(up(0, -50, 90)), ahead = lean(up(0, -30, 90)), back = lean(up(0, -70, 90)); expect(ahead[1]).toBeGreaterThan(hold[1]); expect(back[1]).toBeLessThan(hold[1]); expect(Math.abs(hold[0])).toBeLessThan(0.01); const right = lean(up(15, -50, 90)), left = lean(up(-15, -50, 90)); expect(Math.sign(right[0])).toBe(-Math.sign(left[0])); expect(right[0]).toBeGreaterThan(0.1); });
  it('does not jump when the phone is held almost upright on its side', () => { let last = lean(up(0, -80, 90)); for (let t = -80; t > -100; t -= 0.5) { const g = t < -90 ? 180 + t : t, b = t < -90 ? 180 : 0, l = lean(up(b, g, 90)); expect(Math.hypot(l[0] - last[0], l[1] - last[1])).toBeLessThan(0.05); last = l; } });
});

describe('moving the focus', () => {
  const b = (x: number, y: number, w = 80, h = 40) => ({ x, y, w, h });
  it('goes to the closest control in that direction', () => { const a = b(100, 100), right = b(200, 100), far = b(400, 100), diag = b(190, 170), below = b(100, 160); expect(reach(a, right, 'right')!).toBeLessThan(reach(a, far, 'right')!); expect(reach(a, right, 'right')!).toBeLessThan(reach(a, diag, 'right')!); expect(reach(a, below, 'down')!).toBeLessThan(reach(a, diag, 'down')!); expect(reach(a, right, 'left')).toBeNull(); expect(reach(a, below, 'up')).toBeNull(); });
});
