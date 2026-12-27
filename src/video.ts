// Turns a replay into a video file as fast as the device can draw it, without playing it back.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

const FPS = 30;
const CODECS: ['avc' | 'vp9' | 'av1', string][] = [['avc', 'avc1.640028'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42e028'], ['vp9', 'vp09.00.40.08'], ['av1', 'av01.0.08M.08']];

export class VideoExport {
  /** n: frames of a 30 fps video done. step: 1 for all of them, 2 to draw every other one on a slow device. */
  private n = 0; private step = 1; private drawn = 0; private since = 0; private key = 0; private failed: unknown = null; private ending = false;
  private constructor(private source: HTMLCanvasElement, private sheet: HTMLCanvasElement, private g: CanvasRenderingContext2D, private enc: VideoEncoder, private mux: Muxer<ArrayBufferTarget>, readonly total: number) {}

  /** Null when this browser cannot do it. seconds: how long the finished video is. */
  static async open(source: HTMLCanvasElement, seconds: number): Promise<VideoExport | null> {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
    const k = Math.min(1, 1920 / Math.max(source.width, source.height), 1080 / Math.min(source.width, source.height)), even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2), width = even(source.width), height = even(source.height);
    for (const [kind, codec] of CODECS) {
      const config: VideoEncoderConfig = { codec, width, height, bitrate: 9e6, framerate: FPS };
      try { if (!(await VideoEncoder.isConfigSupported(config)).supported) continue; } catch { continue; }
      const sheet = document.createElement('canvas'); sheet.width = width; sheet.height = height; const g = sheet.getContext('2d', { alpha: false }); if (!g) return null;
      const mux = new Muxer({ target: new ArrayBufferTarget(), video: { codec: kind, width, height, frameRate: FPS }, fastStart: 'in-memory' });
      let made: VideoExport | null = null;
      const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: (e) => { if (made) made.failed = e; } });
      try { enc.configure(config); } catch { continue; }
      return (made = new VideoExport(source, sheet, g, enc, mux, Math.max(1, Math.round(seconds * FPS))));
    }
    return null;
  }
  /** Drawing cannot keep up, so leave out the picture on the screen. */
  get slow() { return this.step > 1; }
  get progress() { return this.n / this.total; }
  /** Draws as many frames as fit in a short slice of time. True once there is nothing left to draw. */
  work(draw: (dt: number) => void): boolean {
    if (this.failed || this.ending) return true;
    const until = performance.now() + 40;
    do {
      if (this.enc.encodeQueueSize > 6) return false;
      draw(this.step / FPS); this.g.drawImage(this.source, 0, 0, this.sheet.width, this.sheet.height);
      const f = new VideoFrame(this.sheet, { timestamp: Math.round((this.n * 1e6) / FPS), duration: Math.round((1e6 * this.step) / FPS) });
      try { this.enc.encode(f, { keyFrame: this.n >= this.key }); } catch (e) { this.failed = e; } finally { f.close(); }
      if (this.n >= this.key) this.key = this.n + 60;
      // The first pictures also warm things up, so time the ones after them.
      if (++this.drawn === 3) this.since = performance.now(); else if (this.drawn === 9 && ((performance.now() - this.since) / 6) * FPS > 700) this.step = 2;
      if ((this.n += this.step) >= this.total || this.failed) return (this.ending = true);
    } while (performance.now() < until);
    return false;
  }
  async finish(): Promise<Blob> {
    if (!this.failed) await this.enc.flush(); if (this.failed) throw this.failed;
    this.enc.close(); this.mux.finalize(); return new Blob([this.mux.target.buffer], { type: 'video/mp4' });
  }
  cancel() { if (this.enc.state !== 'closed') this.enc.close(); }
}
