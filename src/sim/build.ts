// Building your own race track by flying: a gate stands wherever you want to fly through. No graphics.
import type { Vector3 } from 'three';
import type { MapId } from './maps';
import { NOTHING, STATE, type Cue, type Flying, type Mission, type Outcome, type Spawn } from './mission';
import { floorAt, middle, through, type GateKind, type Track, type TrackGate, type V } from './track';

export const KIND_NAMES: Record<GateKind, string> = { square: 'Gate', ring: 'Ring', dive: 'Dive', flag: 'Flag' }, SIZES = [2, 2.8, 3.8], SIZE_NAMES = ['Small', 'Medium', 'Large'], MOST_GATES = 40;
const AHEAD = 5;

export class Builder implements Mission {
  readonly state = new Float32Array(STATE); readonly start: Spawn; wait = 0; time = 0; outcome: Outcome | null = null; readonly brief = 'Fly to where a gate should stand, then place it';
  readonly gates: TrackGate[]; kind: GateKind = 'square'; size = 1; laps: number;
  /** Where the next gate would stand, and whether there is room for it. */
  preview: TrackGate; ok = false; /** The gate you are close enough to, to take it away again. */ near = -1;
  /** Goes up with every change, so that the picture follows. */
  version = 0; private at: Spawn;

  /** room: how much open air there is around a point, in metres. */
  constructor(readonly map: MapId, private room: (p: V) => number, old: Track | null = null) {
    this.gates = old ? old.gates.map((g) => ({ ...g })) : []; this.laps = old?.laps ?? 2; const l = this.gates[this.gates.length - 1], m = l && middle(l); this.start = m ? { x: m.x + Math.sin(l.a) * 6, y: Math.max(m.y, floorAt(m.x, m.z) + 3), z: m.z - Math.cos(l.a) * 6, a: l.a, hover: true } : { x: 0, y: floorAt(0, 0) + 4, z: 0, a: 0, hover: true };
    this.at = this.start; this.preview = this.made({ x: this.start.x, y: this.start.y, z: this.start.z }, this.start.a);
  }
  /** A gate a few metres in front of the drone, lifted if it would stand in the ground. */
  private made(p: V, a: number): TrackGate {
    const r = SIZES[this.size], x = p.x + Math.sin(a) * AHEAD, z = p.z - Math.cos(a) * AHEAD, y = p.y - floorAt(x, z), round = (v: number) => Math.round(v * 10) / 10; return { kind: this.kind, x: round(x), z: round(z), a, r, turn: 1, y: this.kind === 'flag' ? 4 : round(Math.max(this.kind === 'dive' ? 4 : r + 0.4, Math.min(60, y))) };
  }
  step(_: Vector3, f: Flying, dt: number): Cue[] {
    this.time += dt; this.preview = this.made(f.pos, f.yaw); const m = middle(this.preview), r = this.preview.kind === 'flag' ? 1 : this.preview.r; let near = -1, d = Math.max(5, r + 1.5); this.gates.forEach((g, i) => { const q = middle(g), k = Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z); if (k < d) { d = k; near = i; } });
    this.near = near; this.ok = near < 0 && this.gates.length < MOST_GATES && Math.hypot(m.x, m.z) < 600 && this.room(m) > r * 0.75; if (f.flying && this.room(f.pos) > 1.5 && f.agl > 1.5) this.at = { x: f.pos.x, y: f.pos.y, z: f.pos.z, a: f.yaw, hover: true }; return NOTHING;
  }
  back(): Spawn { return this.at; }
  /** Puts the gate down. Returns what is in the way if it does not fit. */
  place(): string | null { if (this.near >= 0) return 'There is a gate already'; if (this.gates.length >= MOST_GATES) return `${MOST_GATES} gates are the most a track can have`; if (!this.ok) return 'Not enough room here'; this.gates.push({ ...this.preview }); this.version++; return null; }
  /** Takes away the gate in front of you, or else the last one. */
  remove(): boolean { if (!this.gates.length) return false; this.gates.splice(this.near >= 0 ? this.near : this.gates.length - 1, 1); this.version++; return true; }
  change(k: Partial<Pick<Builder, 'kind' | 'size' | 'laps'>>) { Object.assign(this, k); this.version++; }
  /** The finished track. The start is on the ground in front of the first gate, where there is room. */
  track(id: string, name: string): Track {
    const g = this.gates[0], m = middle(g), f = through(g), loop = this.laps > 1; let back = 6; for (const d of [18, 14, 10, 8]) { const x = m.x - f.x * d, z = m.z - f.z * d; if (this.room({ x, y: floorAt(x, z) + 1.2, z }) > 1.1) { back = d; break; } } const x = f.y ? Math.sin(g.a) : f.x, z = f.y ? -Math.cos(g.a) : f.z;
    return { id, name, map: this.map, laps: this.laps, loop, start: { x: m.x - x * back, z: m.z - z * back, a: Math.atan2(x, -z) }, gates: this.gates.map((q) => ({ ...q })), via: [] };
  }
  get target() { return null; }
  get line() { return `${this.gates.length} gate${this.gates.length === 1 ? '' : 's'}`; }
}
