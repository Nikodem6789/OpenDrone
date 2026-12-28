// DJI remotes that hold a phone (RC-N1 and similar) tell where their sticks are over a USB cable when asked.
// DJI does not publish how. This follows what others have worked out, and has not been tried on a real remote.
import type { Raw } from './pads';

const HEAD = 0x55, MID = 1024, REACH = 660;
export function crc8(b: ArrayLike<number>, n: number) { let c = 0x77; for (let i = 0; i < n; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0x8c : c >> 1; } return c; }
export function crc16(b: ArrayLike<number>, n: number) { let c = 0x3692; for (let i = 0; i < n; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0x8408 : c >> 1; } return c; }
/** A question to the remote: 0x01 asks for the sticks, 0x24 with 1 turns on simulator mode. */
export function ask(cmd: number, seq: number, ...data: number[]) {
  const n = 13 + data.length, b = new Uint8Array(n); b.set([HEAD, n & 255, (n >> 8) | 4]); b[3] = crc8(b, 3); b.set([0x0a, 0x06, seq & 255, (seq >> 8) & 255, 0x40, 0x06, cmd, ...data], 4); const c = crc16(b, n - 2); b[n - 2] = c & 255; b[n - 1] = c >> 8; return b;
}
/** Finds answers in what came in so far. Returns the newest stick positions (right x, right y, left x, left y, wheel) and what is left over. */
export function answers(buf: Uint8Array): { sticks: number[] | null; rest: Uint8Array } {
  let at = 0, sticks: number[] | null = null;
  while (at + 4 <= buf.length) {
    if (buf[at] !== HEAD) { at++; continue; } const n = buf[at + 1] | ((buf[at + 2] & 3) << 8); if (n < 13 || crc8(buf.subarray(at, at + 3), 3) !== buf[at + 3]) { at++; continue; } if (at + n > buf.length) break;
    const b = buf.subarray(at, at + n), v = (i: number) => Math.max(-1, Math.min(1, ((b[i] | (b[i + 1] << 8)) - MID) / REACH)); if (n === 38 && crc16(b, n - 2) === (b[n - 2] | (b[n - 1] << 8))) sticks = [v(13), v(16), v(22), v(19), v(25)]; at += n;
  } return { sticks, rest: buf.slice(at) };
}
interface Port { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null }
const serial = () => (navigator as unknown as { serial?: { requestPort(): Promise<Port> } }).serial;
export const canSerial = () => !!serial();
/** Keeps asking for the sticks until the cable is pulled. change gets the remote as a controller, and null when it is gone. */
export async function connect(change: (r: Raw | null) => void): Promise<'ok' | 'none' | 'silent'> {
  let port: Port; try { port = await serial()!.requestPort(); await port.open({ baudRate: 115200 }); } catch (e) { return (e as Error).name === 'NotFoundError' ? 'none' : 'silent'; }
  const out = port.writable!.getWriter(), inp = port.readable!.getReader(); let seq = 0x34eb, buf = new Uint8Array(), seen = false, open = true; const say = (cmd: number, ...d: number[]) => out.write(ask(cmd, seq++ & 0xffff, ...d));
  const stop = async () => { if (!open) return; open = false; clearInterval(timer); change(null); try { await inp.cancel(); inp.releaseLock(); out.releaseLock(); await port.close(); } catch { /* the cable is already out */ } };
  const timer = setInterval(() => { say(0x01).catch(stop); }, 12); void say(0x24, 1).catch(stop);
  void (async () => { try { for (;;) { const { value, done } = await inp.read(); if (done) break; const all = new Uint8Array(buf.length + value.length); all.set(buf); all.set(value, buf.length); const a = answers(all.length > 4096 ? all.slice(-512) : all); buf = a.rest as Uint8Array<ArrayBuffer>; if (a.sticks) { seen = true; const [rx, ry, lx, ly, w] = a.sticks; change({ id: 'DJI remote (USB)', standard: false, axes: [rx, ry, ly, lx, w], buttons: [] }); } } } catch { /* unplugged */ } void stop(); })();
  await new Promise((r) => setTimeout(r, 1500)); if (!seen) { await stop(); return 'silent'; } return 'ok';
}
