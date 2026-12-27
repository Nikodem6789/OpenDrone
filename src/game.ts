import * as T from 'three';
import * as L from './sim/layout';
import { PilotView } from './render/pilot';
import { PowerLog, type PowerReport } from './sim/power';
import { Atom, type AtomEnv, type FlightMode, type GpsCraft, type Sticks } from './sim/atom';
import { Fpv, type Flip, type FpvCraft } from './sim/fpv';
import { PAINTS, craftOf, type Craft } from './sim/craft';
import { MEDALS, Run, medal, targets, throughGap, through, type Medal, type Star } from './sim/run';
import { TrickTracker, type Trick } from './sim/tricks';
import { ColliderWorld } from './sim/colliders';
import { Referee, type Strike } from './sim/referee';
import { approaching, evaluate, region, type Region, type Violation } from './sim/rules';
import { WorldView } from './render/world';
import { look } from './render/look';
import { craftModel, type DroneModel } from './render/drones';
import { DAILY_XP, GHOST_SIZE, GHOST_STEP, addXp, bestOf, daily, level, loadGhost, record, saveGhost, type Ghost } from './progress';
import { F, Tape, type ReplayCam } from './replay';
import { Stage } from './render/stage';
import { DETAIL, LEVELS, Pacer, type Detail, type Level } from './quality';
import { pickLevel, rememberLimit, tryHigher } from './device';
import { beep, motors, noiseBurst } from './audio';
import { settings, stats, saveStats } from './store';
import type { Input } from './input';

export type EndKind = 'crash' | 'person' | 'water' | 'battery' | 'strikes' | 'finish';
/** What a race, trick run or star run was worth. */
export interface Result { value: number; medal: Medal; best: number | null; isBest: boolean; xp: number; targets: [number, number, number]; daily: boolean; counted: boolean }
export interface End { kind: EndKind; title: string; detail: string; lesson: string; strikes: Strike[]; result?: Result; power?: PowerReport }
export interface Lesson { title: string; text: string }
export type Task = { id: string; label: string; done: boolean };

const STEP = 1 / 120;
const DEG = Math.PI / 180;
/** Half of a diagonal lens angle, turned into a vertical one for a 16:9 picture. */
const lensTan = (deg: number) => Math.tan((deg / 2) * DEG) * (9 / Math.hypot(16, 9));
const CUTSCENE = 3.2;
export type Seat = 'first' | 'second' | 'third';
/** Seconds to hold both sticks down and inwards before the motors unlock. */
const UNLOCK = 0.9;
export interface Replay { from: number; to: number; t: number; speed: number; cam: ReplayCam; playing: boolean; loop: boolean; onEnd?: () => void }

export class Game {
  readonly renderer: T.WebGLRenderer;
  readonly camera = new T.PerspectiveCamera(45, 16 / 9, 0.05, 7000);
  buildings: L.Building[] = []; trees: L.Tree[] = []; people: L.Person[] = [];
  colliders!: ColliderWorld; view!: WorldView;
  craft: Craft = craftOf('atom'); atom = new Atom(); fpv = new Fpv();
  private model!: DroneModel; private modelKey = ''; private loaded = '';
  run: Run | null = null; readonly tape = new Tape(); replay: Replay | null = null;
  /** Your best race, flown again beside you. */
  ghost: Ghost | null = null; private ghostModel: T.Group | null = null; private path: number[] = [];
  referee = new Referee();
  violations: Violation[] = [];
  region: Region = region('us');
  /** Through the drone's camera, from behind the drone, or through the eyes of the pilot. */
  seat: Seat = 'first'; zoom = 1; exposure = 1;
  time = 0; flightTime = 0; travelled = 0;
  running = false; paused = false; over: End | null = null;
  gate = 0; tasks: Task[] = []; tricks = new TrickTracker(); private inFrame = -1; private entry = 0; private inTunnel = -1; private tunnelFrom = 0; private close = 0; private closeAt = -9;
  private debris: { mesh: T.Mesh; v: T.Vector3 }[] = []; private tumble = new T.Vector3();
  sticks: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  wind = new T.Vector3(); gust = new T.Vector3();
  strong = false;
  /** The battery ran out in the air: the motors have stopped and the drone is falling. */
  dead = false; private deadFrom = 0; private power = new PowerLog();
  /** Set while recording, because a video cannot change size part way through. */
  keepSize = false; private wreckSpin = new T.Quaternion();
  /** How much is drawn. It is chosen when a map is built, and can drop during a flight. */
  quality: Level = 'medium'; detail: Detail = DETAIL.medium; readonly pacer = new Pacer(); private stage!: Stage; private size = [0, 0];
  private acc = 0; private checkAcc = 0; private spin = 0; private lowWarned = 0;
  private seen = new Set<string>(); private chase = new T.Vector3(0, 3, 8); private wreck = 0; private trickCount = 0; private counted = false;
  onTrick: (t: Trick) => void = () => {};
  onLesson: (l: Lesson) => void = () => {};
  onToast: (t: string) => void = () => {};
  onStrike: (s: Strike, n: number) => void = () => {};
  onEnd: (e: End) => void = () => {};
  onLanded: () => void = () => {};
  onMap: () => void = () => {};
  onCool: () => void = () => {};
  onSplit: (text: string, ahead: boolean) => void = () => {};

  constructor(readonly canvas: HTMLCanvasElement, private input: Input) {
    this.quality = pickLevel(settings.graphics); this.detail = DETAIL[this.quality]; const smooth = this.detail.samples > 0 && !this.detail.effects;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: smooth, powerPreference: 'high-performance' }); this.stage = new Stage(this.renderer, smooth);
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.shadowMap.type = T.PCFShadowMap;
    const g = new T.BoxGeometry(0.03, 0.006, 0.05), m = new T.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6 });
    for (let i = 0; i < 12; i++) { const mesh = new T.Mesh(g, m); mesh.castShadow = true; mesh.visible = false; mesh.scale.setScalar(0.5 + (i % 4) * 0.35); this.debris.push({ mesh, v: new T.Vector3() }); }
    this.reset();
  }

  /** Builds the chosen map and drone. Nothing happens if they are already there. */
  private build() {
    if (this.needsLoad()) {
      this.quality = pickLevel(settings.graphics); this.detail = DETAIL[this.quality]; this.pacer.reset(); this.renderer.shadowMap.enabled = this.detail.shadow > 0; this.resize(this.size[0], this.size[1]);
      L.loadMap(settings.map); this.loaded = `${settings.map}.${this.quality}`;
      this.buildings = L.makeBuildings(); this.trees = L.makeTrees(); this.people = L.makePeople(); this.colliders = new ColliderWorld(this.buildings, this.trees);
      if (this.view) { for (const o of [this.model?.root, this.ghostModel, ...this.debris.map((d) => d.mesh)]) o?.removeFromParent(); this.view.dispose(); }
      this.view = new WorldView(this.buildings, this.trees, this.people, this.detail, this.renderer);
      for (const d of this.debris) { this.view.scene.add(d.mesh); this.view.finish(d.mesh); }
      this.onMap();
    }
    this.craft = craftOf(settings.craft); const paint = PAINTS[settings.paint]?.level <= level() ? settings.paint : 0, key = `${this.craft.id}.${paint}`;
    if (this.modelKey !== key) { this.model?.root.removeFromParent(); this.model = craftModel(this.craft.id, PAINTS[paint].color); this.modelKey = key; }
    this.model.root.traverse((o) => (o.userData.moves = true)); this.view.finish(this.model.root); this.view.scene.add(this.model.root);
  }
  /** True when the chosen map or graphics level is not the one that is built. */
  needsLoad() { return this.loaded !== `${settings.map}.${pickLevel(settings.graphics)}`; }

  /** The wreck is still dropping, before the game over screen. */
  get falling() { return this.wreck > 0.35; }
  get crashed() { return !!this.over && this.over.kind !== 'strikes' && this.over.kind !== 'finish'; }
  /** Country rules only apply to free flying. Game modes never use them. */
  get rulesOn() { return settings.rules && settings.mode === 'free'; }
  get training() { return settings.training && settings.mode === 'free'; }
  get beginner() { return settings.beginner && settings.mode === 'free' && !this.isFpv; }
  get isFpv() { return this.craft.kind === 'fpv'; }
  get pos() { return this.isFpv ? this.fpv.pos : this.atom.pos; }
  get vel() { return this.isFpv ? this.fpv.vel : this.atom.vel; }
  get yaw() { return this.isFpv ? this.fpv.heading : this.atom.yaw; }
  get thirdPerson() { return this.seat === 'third'; }
  set thirdPerson(v: boolean) { this.seat = v ? 'third' : 'first'; }
  get airborne() { return this.isFpv ? this.fpv.flying : this.atom.airborne; }
  get battery() { return this.isFpv ? this.fpv.battery : this.atom.battery; }
  get agl() { return this.pos.y - Math.max(L.terrain(this.pos.x, this.pos.z), L.isWater(this.pos.x, this.pos.z) ? L.WATER_Y : -99); }
  get limits() { return this.beginner ? { height: 30, distance: 30 } : !this.rulesOn ? { height: 500, distance: 900 } : { height: settings.maxHeight, distance: settings.maxDistance }; }
  get attitude() {
    if (!this.isFpv) return { pitch: this.atom.pitch, roll: this.atom.roll };
    const e = new T.Euler().setFromQuaternion(this.fpv.q, 'YXZ'); return { pitch: -e.x, roll: -e.z };
  }
  get nextGate() { return this.training && this.gate < L.GATES.length ? L.GATES[this.gate] : null; }
  /** Where to go next: a ring or the closest star. */
  get target(): { x: number; y: number; z: number } | null {
    const r = this.run, up = (g: L.Gate) => ({ x: g.x, y: L.terrain(g.x, g.z) + g.y, z: g.z }); if (this.over) return null;
    if (r?.mode === 'race') return r.next < r.course.length ? up(r.course[r.next]) : null;
    if (r?.mode === 'stars') return r.stars.reduce((a, b) => (this.pos.distanceToSquared(b) < this.pos.distanceToSquared(a) ? b : a));
    return this.nextGate ? up(this.nextGate) : null;
  }

  reset() {
    this.build(); this.replay = null; this.tape.clear();
    if (settings.region) this.region = region(settings.region);
    this.atom = new Atom(this.isFpv ? undefined : (this.craft as GpsCraft)); this.atom.mode = this.beginner ? 'V' : 'N'; this.atom.free = !this.rulesOn && !this.beginner;
    this.atom.home.set(0, L.terrain(0, 0), 0); this.atom.pos.copy(this.atom.home);
    this.fpv = new Fpv(this.isFpv ? (this.craft as FpvCraft) : undefined); this.fpv.acro = settings.acro; this.fpv.rate = settings.rate; this.tricks = new TrickTracker(); this.inFrame = this.inTunnel = -1; this.close = 0; this.closeAt = -9; this.debris.forEach((d) => (d.mesh.visible = false)); this.fpv.reset(0, L.terrain(0, 0), 0);
    this.referee = new Referee(); this.violations = []; this.over = null; this.wreck = 0; this.paused = false; this.armed = false; this.unlock = 0; this.lookDown = false; this.glance.set(0, 0); this.dead = false; this.power = new PowerLog();
    this.zoom = 1; this.flightTime = 0; this.travelled = 0; this.gate = 0; this.lowWarned = 0; this.trickCount = 0; this.counted = false; this.spin = 0; this.acc = 0;
    this.seen.clear(); this.chase.set(0, L.terrain(0, 0) + 2.4, 6);
    const mode = settings.mode; this.run = mode === 'free' ? null : new Run(mode, L.COURSE, () => this.placeStar());
    this.ghostModel?.removeFromParent(); this.ghostModel = null; this.path = []; this.ghost = mode === 'race' ? loadGhost(settings.map, this.craft.id) : null;
    if (this.ghost) { const m = craftModel(this.craft.id, null).root, see = new T.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.32, depthWrite: false }); m.traverse((o) => { if (o instanceof T.Mesh) { o.material = see; o.castShadow = false; } }); m.visible = false; this.ghostModel = m; this.view.scene.add(m); }
    this.view.setRun(this.run);
    this.tasks = !this.training ? [] : [
      { id: 'takeoff', label: 'Take off and hover', done: false },
      ...(L.GATES.length ? [{ id: 'rings', label: 'Fly through the 5 orange rings in order', done: false }] : []),
      { id: 'down', label: this.isFpv ? 'Reach 40 m height' : 'Point the camera straight down above 20 m', done: false },
      this.isFpv ? { id: 'trick', label: 'Land three tricks', done: false } : L.CRANES.length ? { id: 'crane', label: 'Photograph the crane from at least 20 m away', done: false } : { id: 'photo', label: 'Take a photo from the air', done: false },
      { id: 'land', label: 'Land back on the H with no strikes', done: false },
    ];
    this.view.setRegion(this.rulesOn ? this.region : null); this.view.nextGate(this.training ? 0 : -1);
  }
  /** A free spot for a star: in the open, above dry land or water, within reach of the drone. */
  private placeStar(): Star {
    const reach = 25 + this.craft.pace * 7;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 6.283, d = 10 + Math.sqrt(Math.random()) * reach, x = Math.cos(a) * d, z = Math.sin(a) * d, y = Math.max(L.terrain(x, z), L.WATER_Y) + 2.5 + Math.random() * 11;
      const near = this.colliders.nearest([x, y, z]); if (Math.hypot(x, z - L.PILOT.z) > 6 && (!near || near.d > 2.2) && !this.colliders.blocked([0, L.terrain(0, 0) + 12, 0], [x, y, z])) return { x, y, z };
    }
    return { x: 6 - Math.random() * 12, y: L.terrain(0, 0) + 6, z: -12 };
  }
  private earn(xp: number) { const up = addXp(xp); if (up) { const p = PAINTS.find((q) => q.level === up); this.onToast(`Level ${up}!${p ? ` New paint: ${p.name}` : ''}`); beep(1300, 120, 4, 120); } }
  private finish(id: string) {
    const t = this.tasks.find((q) => q.id === id); if (!t || t.done) return;
    t.done = true; this.earn(15); beep(1900, 80, 2, 110); this.onToast(`Done: ${t.label}`);
  }

  /** The motors only start once they are unlocked with both sticks, like on a real drone. unlock goes from 0 to 1. */
  armed = false; unlock = 0; private rest = 0;
  arm() {
    if (this.armed || this.over || this.battery < 6) return;
    this.armed = true; this.unlock = 0; this.rest = 0; if (!this.isFpv) { this.atom.home.copy(this.pos); this.atom.phase = 'idle'; }
    beep(1200, 80, 2); this.onToast('Motors unlocked');
  }
  private locks(dt: number) {
    if (this.airborne) { this.rest = 0; return; }
    if (this.armed) { // on the ground again: an FPV drone gets a moment, so a short touch does not stop it
      if (this.flightTime > 0 && (this.rest += dt) > (this.isFpv ? 4 : 0)) { this.armed = false; this.onToast('Motors locked'); } return;
    }
    const [l, r] = this.input.held, on = l.x > 0.45 && l.y < -0.45 && r.x < -0.45 && r.y < -0.45; if (on && this.unlock === 0 && this.battery < 6) this.onToast('Battery empty. Restart for a fresh one');
    this.unlock = Math.max(0, Math.min(1, this.unlock + (on ? dt / UNLOCK : -dt * 2))); if (this.unlock >= 1) this.arm();
  }

  // Commands from buttons, keys and sticks
  takeoff() {
    if (this.over || this.airborne) return;
    if (!this.armed) { this.onToast('Unlock the motors first: pull both sticks down and inwards'); return; }
    if (this.battery < 6) { this.onToast('Battery empty. Restart for a fresh one'); return; }
    if (this.isFpv) this.fpv.launch(); else { if (this.atom.phase === 'ground') this.atom.home.copy(this.atom.pos); this.atom.takeoff(); }
    beep(1200, 80, 2); this.startFlight();
  }
  private startFlight() { if (!this.counted) { this.counted = true; stats.flights++; saveStats(); } }
  land() { if (this.isFpv) this.onToast('FPV drones have no auto landing. Bring it down with the left stick'); else this.atom.land(); }
  rth() {
    if (this.dead) return;
    if (this.isFpv) { this.onToast('This FPV drone has no GPS, so it cannot fly itself home'); return; }
    if (!this.atom.airborne) return;
    if (this.atom.phase === 'rth' || this.atom.phase === 'landing') { this.atom.cancel(); this.onToast('Cancelled. You have control'); return; }
    this.atom.returnHome(); beep(1000, 200, 3, 330);
    if ((this.atom.phase as string) === 'rth' && settings.rth < 50) this.onToast('Low return height: it will not steer around obstacles');
  }
  setMode(m: FlightMode) {
    if (this.isFpv) return;
    if (this.beginner && m !== 'V') { this.onToast('Beginner Mode only allows Video Mode'); return; }
    const why = this.atom.setMode(m); if (why) this.onToast(why); else beep(1500, 50);
  }
  flip(k: Flip) { if (this.isFpv && !this.over && !this.dead && !this.paused && this.fpv.flip(k)) noiseBurst(320, 0.1, 1800); }
  private award(name: string) { this.gotTrick(this.tricks.award(name)); }
  private gotTrick(t: Trick) {
    stats.tricks++; stats.best = Math.max(stats.best, this.tricks.score); beep(1200 + t.combo * 180, 70, 2, 80); this.onTrick(t); this.earn(t.points / 20);
    if (t.points >= 200 && t.name !== 'Close call') this.onCool();
    if (++this.trickCount >= 3) this.finish('trick');
  }
  /** Flying in one side of a concrete building or container tunnel and out of another, or through any other opening. */
  private gaps(p: T.Vector3, from: T.Vector3, dt: number) {
    const f = L.FRAME, high = f.floors * f.floor;
    L.FRAMES.forEach((at, i) => {
      const y = p.y - L.terrain(at.x, at.z), x = p.x - at.x, z = p.z - at.z, side = Math.abs(x) / f.w > Math.abs(z) / f.d ? (x > 0 ? 1 : 2) : z > 0 ? 3 : 4, face = y > high - 0.6 ? 5 : side;
      const inside = Math.abs(x) < f.w / 2 && Math.abs(z) < f.d / 2 && y > 0 && y < high - 0.35;
      if (inside && this.inFrame !== i) { this.inFrame = i; this.entry = face; } else if (!inside && this.inFrame === i) { this.inFrame = -1; if (face !== this.entry) this.award('Building gap'); }
    });
    L.TUNNELS.forEach((u, i) => {
      const tx = Math.abs(p.x - u.x) < 3.2, tz = p.z - u.z, on = tx && Math.abs(tz) < 5 && p.y - L.terrain(u.x, u.z) < 5.2;
      if (on && this.inTunnel !== i) { this.inTunnel = i; this.tunnelFrom = Math.sign(tz); } else if (!on && this.inTunnel === i) { this.inTunnel = -1; if (tx && Math.sign(tz) !== this.tunnelFrom) this.award('Container gap'); }
    });
    for (const g of L.MAP.gaps) if (throughGap(g, from, p)) this.award(g.name);
    // A close call: something solid went past within an arm's length, fast, and you got away with it.
    if (this.close > 0 && (this.close -= dt) <= 0) this.award('Close call');
    else if (this.close <= 0 && this.flightTime - this.closeAt > 3 && this.vel.length() > 9) { const n = this.colliders.nearest([p.x, p.y, p.z]); if (n && n.d < 0.8) { this.close = 0.5; this.closeAt = this.flightTime; } }
  }
  setAcro(v: boolean) { settings.acro = v; this.fpv.acro = v; }

  photographed() {
    if (this.airborne) this.finish('photo'); const crane = L.CRANES[0]; if (!crane) return;
    const top = new T.Vector3(crane.x - 8, L.terrain(crane.x, crane.z) + crane.h * 0.75, crane.z), d = Math.hypot(this.pos.x - crane.x, this.pos.z - crane.z);
    const p = top.clone().project(this.camera);
    if (this.seat === 'first' && this.airborne && p.z < 1 && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.95 && d > 20 && d < 180 && top.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new T.Vector3())) > 0) this.finish('crane');
  }

  /** The battery is empty in the air. */
  private powerOut() {
    this.dead = true; this.deadFrom = Math.max(0, this.agl); this.sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
    this.tumble.set((Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random()), (Math.random() - 0.5) * 2, (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random()));
    this.chase.copy(this.camera.position); beep(700, 160, 1); setTimeout(() => beep(520, 180, 1), 190); setTimeout(() => beep(340, 420, 1), 400);
  }
  /** No power: gravity, air drag and a slow tumble. */
  private drop(dt: number) {
    const v = this.vel, k = 0.035 * v.clone().sub(this.wind).length(); v.y -= 9.81 * dt; v.addScaledVector(v.clone().sub(this.wind), -k * dt); this.pos.addScaledVector(v, dt);
    if (this.isFpv) this.fpv.q.multiply(new T.Quaternion().setFromEuler(new T.Euler(this.tumble.x * dt, this.tumble.y * dt, this.tumble.z * dt))).normalize();
    else { this.atom.pitch += this.tumble.x * dt; this.atom.roll += this.tumble.z * dt; this.atom.yaw += this.tumble.y * dt; }
  }

  private end(kind: EndKind, title: string, detail: string, lesson: string) {
    if (this.over) return;
    const wet = kind === 'water', speed = this.vel.length(); let power: PowerReport | undefined;
    if (this.dead) {
      const where = wet ? 'landed in the water' : kind === 'person' ? 'hit a person' : kind === 'crash' && detail.startsWith('Your drone hit ') ? detail.slice(11, -1) : 'hit the ground', fell = Math.round(this.deadFrom);
      kind = 'battery'; title = 'Battery empty'; detail = fell < 2 ? `The motors stopped just above the ground, and the drone ${where}.` : `The motors stopped ${settings.imperial ? `${Math.round(fell * 3.281)} ft` : `${fell} m`} up, and the drone ${where}.`;
      power = this.power.report(this.isFpv ? this.craft.pace : Math.min(10, (this.craft as GpsCraft).modes.N.speed), this.craft.minutes, settings.drain); lesson = '';
    }
    this.over = { kind, title, detail, lesson, strikes: this.referee.strikes, power };
    // A crash still counts what you had in a trick or star run. A race has to be finished.
    if (this.run && this.run.mode !== 'race') this.over.result = this.score(this.run);
    if (kind !== 'strikes') { stats.crashes++; noiseBurst(wet ? 900 : 450, 0.5, wet ? 700 : 2600); this.wreck = CUTSCENE; const broken = !wet && (!this.dead || speed > 3.4);
      const v = this.vel.clone(), p = this.pos; this.tumble.set(5 + Math.random() * 9, 3, 6 + Math.random() * 8);
      for (const d of this.debris) { d.mesh.position.copy(p); d.mesh.visible = broken; if (!broken) d.mesh.position.x = 1e6; d.v.copy(v).multiplyScalar(0.25 + Math.random() * 0.3).add(new T.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(4)); }
      this.vel.multiplyScalar(-0.22).add(new T.Vector3(0, 1.4, 0));
    } else { beep(500, 400, 2, 500); this.wreck = 0.5; }
    saveStats();
  }

  private score(r: Run): Result {
    const value = r.mode === 'race' ? r.time : r.mode === 'tricks' ? this.tricks.score : r.count, t = targets(r.mode, r.course, this.craft.pace), old = bestOf(r.mode, settings.map, this.craft.id);
    const counted = !settings.unbreakable, won: Medal = counted ? medal(r.mode, value, t) : 0, isBest = counted && record(r.mode, settings.map, this.craft.id, value, won), d = daily();
    const isDaily = counted && won >= 2 && !d.done && d.mode === r.mode && d.map === settings.map && d.craft === this.craft.id;
    if (isDaily) { stats.daily = d.day; stats.dailies++; }
    const xp = counted ? [10, 40, 80, 150][won] + (isBest ? 25 : 0) + (isDaily ? DAILY_XP : 0) + (r.mode === 'stars' ? r.count * 5 : 0) : 0; this.earn(xp);
    if (isBest && r.mode === 'race') saveGhost(settings.map, this.craft.id, { splits: r.splits, path: this.path });
    return { value, medal: won, best: old?.value ?? null, isBest, xp, targets: t, daily: isDaily, counted };
  }
  /** The run ended the good way: the race is finished or the clock ran out. */
  private complete(r: Run) {
    const result = this.score(r), name = { race: 'Race complete', tricks: 'Time is up', stars: 'Time is up', free: '' }[r.mode];
    this.over = { kind: 'finish', title: name, detail: MEDALS[result.medal], lesson: '', strikes: [], result }; this.wreck = 1.2; beep(1200, 130, result.medal + 1, 150); saveStats();
  }
  private progress(from: T.Vector3) {
    const r = this.run; if (!r || this.over || this.dead) return; const got = r.step(from, this.pos, this.airborne, STEP);
    if (r.mode === 'race' && r.started && r.time >= (this.path.length / GHOST_SIZE) * GHOST_STEP) { const q = this.turn(new T.Quaternion()); this.path.push(this.pos.x, this.pos.y, this.pos.z, q.x, q.y, q.z, q.w); }
    if (r.mode === 'race' && got) { const i = r.splits.length - 1, d = this.ghost && i ? r.splits[i] - this.ghost.splits[i] : null; if (d !== null) this.onSplit(`${d <= 0 ? '-' : '+'}${Math.abs(d).toFixed(2)}`, d <= 0); beep(1400 + i * 45, 90); this.earn(2); }
    if (got === 'star') beep(1500 + (r.count % 8) * 120, 70, 2, 70);
    if (got === 'done') this.complete(r);
  }
  private turn(q: T.Quaternion) { return this.isFpv ? q.copy(this.fpv.q) : q.setFromEuler(new T.Euler(-this.atom.pitch, -this.atom.yaw, -this.atom.roll, 'YXZ')); }
  /** Bounces off a surface instead of breaking. Returns false when the hit was too hard. */
  private bounce(r: number): boolean {
    const p = this.pos, v = this.vel, n = this.colliders.nearest([p.x, p.y, p.z]), away = n ? new T.Vector3(...n.away) : new T.Vector3(); if (away.lengthSq() < 0.5) away.copy(v).multiplyScalar(-1).normalize();
    const into = -v.dot(away); if (!settings.unbreakable && !(this.craft.guards && into < 5)) return false;
    p.addScaledVector(away, Math.max(0.01, r - (n?.d ?? 0) + 0.01)); if (into > 0) { v.addScaledVector(away, into * 1.4); if (into > 1) { noiseBurst(90, 0.2, 1500); beep(300, 50); } } this.close = 0; return true;
  }

  private physics(dt: number) {
    const p = this.pos, t = this.time, from = p.clone();
    const w = settings.wind, a = 0.7 + Math.sin(t * 0.02) * 0.5, lift = 0.75 + Math.min(1, Math.max(0, p.y - L.terrain(0, 0)) / 60) * 0.35;
    this.wind.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(w * lift);
    this.gust.set(Math.sin(t * 0.9) + Math.sin(t * 2.3 + 1) * 0.6, 0, Math.sin(t * 1.1 + 2) + Math.sin(t * 1.9) * 0.6).multiplyScalar(w * 0.22);
    const support = this.colliders.support(p.x, p.y, p.z), water = L.isWater(p.x, p.z), ground = water ? Math.max(support, L.WATER_Y) : support;

    this.locks(dt);
    if (this.dead) this.drop(dt);
    else if (this.isFpv) {
      if (!this.fpv.flying && this.armed && this.sticks.throttle > 0.5) this.takeoff();
      this.fpv.step(this.sticks, dt, this.wind.clone().add(this.gust), settings.drain);
      // Past the edge of the training area the signal fades, so the drone is turned back gently.
      const r = Math.hypot(p.x, p.z), edge = this.rulesOn ? 620 : 900; if (r > edge) { this.fpv.vel.x -= (p.x / r) * (r - edge) * dt; this.fpv.vel.z -= (p.z / r) * (r - edge) * dt; }
    } else {
      const s = this.sticks;
      const env: AtomEnv = { ground, wind: this.wind, gust: this.gust, maxHeight: this.limits.height, maxDistance: Math.min(this.rulesOn ? 600 : 900, this.limits.distance), rthHeight: Math.min(settings.rth, this.limits.height), drain: settings.drain, sensitivity: settings.sensitivity };
      const before = this.atom.airborne; this.atom.step(s, dt, env); if (!before && this.atom.airborne) this.startFlight();
      if (this.atom.notice) { this.onToast(this.atom.notice); this.atom.notice = ''; }
      const g = this.atom.gimbal - this.input.gimbal * settings.gimbalSpeed * dt; this.atom.gimbal = Math.max(-90, Math.min(20, g));
    }
    if (!this.airborne) return;
    if (!this.dead) { this.power.add(this.flightTime, this.battery, Math.hypot(p.x - this.atom.home.x, p.z - this.atom.home.z), Math.max(0, this.agl)); if (this.battery <= 0) this.powerOut(); }

    this.flightTime += dt; this.travelled += this.vel.length() * dt;
    let hit: string | null = null; // fast drones are checked at several points, so they cannot skip through thin wires
    const bits = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.12)), radius = (this.isFpv ? 0.12 : 0.19) * this.craft.size;
    for (let i = bits - 1; i >= 0 && !hit; i--) { const k = i / bits, at: [number, number, number] = [p.x - this.vel.x * dt * k, p.y - this.vel.y * dt * k, p.z - this.vel.z * dt * k]; hit = this.colliders.hit(at, radius, t); if (hit) p.set(...at); }
    if (hit && (this.dead || !this.bounce(radius))) return this.end('crash', 'You crashed', `Your drone hit ${hit}.`, this.advice(hit));
    if (p.y - ground < 2.2) {
      const near = (x: number, z: number) => Math.hypot(p.x - x, p.z - z) < 0.42 && p.y - L.terrain(x, z) < 1.95;
      if (near(L.PILOT.x, L.PILOT.z) && this.flightTime > 0.5) return this.end('person', 'You hit yourself', 'Your drone flew into the pilot.', 'Take off and land a few steps away from yourself, with the nose pointing away from you.');
      for (const q of this.people) if (near(q.x, q.z)) return this.end('person', 'You hit a person', 'Your drone flew into a pedestrian.', 'Even a small drone can cut skin or injure an eye. If people come close, climb, stop and wait. In real life, help the person first, then report the accident.');
    }
    if (this.isFpv && !this.dead) { for (const q of this.tricks.update(this.fpv.rates, this.fpv.upright, p.y, this.fpv.autoFlip, dt)) this.gotTrick(q); this.gaps(p, from, dt); }
    const foot = this.isFpv ? 0.03 : 0.05;
    if (p.y - foot <= ground) {
      if (this.dead) { p.y = ground + foot; return this.end(water && ground <= L.WATER_Y + 0.01 ? 'water' : 'crash', '', '', ''); }
      if (water && ground <= L.WATER_Y + 0.01 && !settings.unbreakable) return this.end('water', L.MAP.sea ? 'Lost at sea' : 'Lost in the water', 'Your drone went into the water.', 'Height is hard to judge over smooth water. Watch the H number and stay above 5 m.');
      const flat = Math.hypot(this.vel.x, this.vel.z), tilt = this.isFpv ? this.fpv.tilt : 0;
      if (-this.vel.y > 3.4 || flat > (this.isFpv ? 4 : 3) || tilt > 0.9) {
        if (settings.unbreakable || (this.craft.guards && this.vel.length() < 7 && tilt < 2)) { p.y = ground + foot + 0.02; this.vel.set(this.vel.x * 0.75, Math.abs(this.vel.y) * 0.45 + (tilt > 0.9 ? 2.5 : 0), this.vel.z * 0.75); if (this.isFpv && tilt > 0.9) this.fpv.level(); noiseBurst(80, 0.2, 1200); return; }
        return this.end('crash', 'You crashed', `Your drone hit the ground at ${Math.round(this.vel.length() * 3.6)} km/h.`, 'Stop completely before you descend, and slow down for the last few metres.');
      }
      const climbing = this.vel.y > 0 || (!this.isFpv && this.atom.phase === 'takeoff');
      if (!climbing && (this.isFpv ? this.sticks.throttle <= 0 : this.atom.phase === 'landing' || this.sticks.throttle < -0.1)) this.landed(ground);
      else { p.y = ground + foot + 0.001; if (this.vel.y < 0) this.vel.y = 0; }
    }
  }
  private landed(y: number) {
    if (this.isFpv) this.fpv.touchdown(y); else this.atom.touchdown(y);
    beep(900, 120);
    if (this.referee.strikes.length === 0 && this.flightTime > 20) { stats.clean++; if (this.rulesOn) this.earn(10); if (Math.hypot(this.pos.x, this.pos.z) < 3) this.finish('land'); }
    saveStats(); this.onLanded();
  }
  private advice(hit: string) {
    if (/wire|line|cable/.test(hit)) return 'Wires are almost invisible on camera. Look for the pylons or masts holding them, and stay above the top.';
    if (/tree/.test(hit)) return 'Climb above the treetops before you fly over or behind trees.';
    if (/ring|pole/.test(hit)) return 'Slow down before each obstacle. Line up and stop first, then fly straight through.';
    if (/building|roof|tower|stage/.test(hit)) return 'The camera only sees forward. Check your surroundings in third person before you fly sideways or backwards.';
    return 'Keep a wide gap around tall structures, and remember the camera cannot see beside or behind the drone.';
  }

  private check(dt: number) {
    const p = this.pos; if (this.dead) { this.violations = []; return; }
    if (!this.airborne || this.agl < 0.6 || !this.rulesOn) { this.violations = []; this.referee.update([], dt); if (this.rulesOn || !this.airborne || this.agl < 0.6) return; }
    if (this.rulesOn) {
      let ph = Infinity, pa = Infinity;
      for (const q of this.people) { const d = Math.hypot(p.x - q.x, p.z - q.z); ph = Math.min(ph, d); pa = Math.min(pa, Math.hypot(d, p.y - L.terrain(q.x, q.z) - 1)); }
      const v: [number, number, number] = [p.x, p.y, p.z];
      this.violations = evaluate(this.region, {
        x: p.x, z: p.z, agl: this.agl, zones: L.ZONES, personHorizontal: ph, personAny: pa, propertyDistance: this.region.property ? this.colliders.propertyDistance(v) : Infinity,
        pilotDistance: Math.hypot(p.x - L.PILOT.x, p.y - L.terrain(0, 7), p.z - L.PILOT.z), sightBlocked: this.colliders.blocked([L.PILOT.x, L.terrain(L.PILOT.x, L.PILOT.z) + 1.7, L.PILOT.z], v),
      });
      for (const s of this.referee.update(this.violations, dt)) { beep(620, 220, 3, 260); this.onStrike(s, this.referee.strikes.length); }
      if (this.referee.out) {
        const last = this.referee.strikes[this.referee.strikes.length - 1];
        return this.end('strikes', 'Three strikes', last.reason === 'too long' ? `You kept breaking the rules for ${this.region.name} for too long.` : `You broke the same ${this.region.name} rule too many times.`, last.violation.text);
      }
    }
    if (this.training) this.teach(p);
    if (!this.isFpv) {
      const b = this.atom.battery;
      if (b <= 20 && this.lowWarned < 1) { this.lowWarned = 1; if (this.rulesOn && this.atom.phase === 'fly' && this.atom.homeDistance > 20) { this.atom.returnHome(); this.onToast('Low battery. Returning home'); } else if (!this.rulesOn) this.onToast('Low battery'); beep(900, 200, 3, 400); }
      if (b <= 7 && this.lowWarned < 2 && this.rulesOn) { this.lowWarned = 2; this.atom.land(); this.onToast('Battery critical. Landing now'); beep(900, 200, 6, 300); }
    } else if (this.fpv.battery < 20 && this.lowWarned < 1) { this.lowWarned = 1; this.onToast('Low battery. Land now'); beep(900, 200, 3, 400); }
  }

  private teach(p: T.Vector3) {
    // Teaching cards: each one appears once per flight.
    if (this.rulesOn) for (const q of approaching(this.region, L.ZONES, p.x, p.z)) if (!this.seen.has(q.id)) { this.seen.add(q.id); const r = this.region.zones[q.id]!; this.onLesson({ title: `${q.name} ahead`, text: r.text }); beep(1000, 90); }
    for (const o of L.MAP.lessons) if (!this.seen.has(o.title) && Math.hypot(p.x - o.x, p.z - o.z) < o.r) { this.seen.add(o.title); this.onLesson(o); break; }
    if (this.isFpv && !this.seen.has('fpv')) { this.seen.add('fpv'); this.onLesson({ title: 'Flying FPV', text: 'With goggles on you cannot watch the sky. Most countries require a spotter standing next to you who can see the drone.' }); }

    if (this.agl > 1 && this.flightTime > 4) this.finish('takeoff');
    if (this.isFpv ? this.agl > 40 : this.agl > 20 && this.atom.gimbal < -85) this.finish('down');
  }

  /** Home screen: the chosen drone hovers in the chosen world. */
  showHome() { this.running = false; this.reset(); this.view.setRun(null); this.view.setRegion(null); this.view.nextGate(-1); this.homeT = 0; }
  private homeT = 0;
  home(dt: number, still: boolean, side: number) {
    this.homeT += dt; this.time += dt; const t = still ? 0 : this.homeT, [y, turn, dip] = ({ valley: [9, 0.35, 0.09], city: [30, 0.1, 0.09], canyon: [15, 0.12, 0.09], island: [17, -0.35, 0.09], peak: [8, 2.9, 0.09] } as const)[settings.map];
    const m = this.model, size = Math.max(0.55, this.craft.size), p = new T.Vector3(0, L.terrain(0, 0) + y + Math.sin(t * 1.1) * 0.02 * size, 0), a = turn + Math.sin(t * 0.11) * 0.42, c = this.camera, upright = side === 0, far = 1.02 * size * (upright ? Math.max(1.1, 0.74 / c.aspect) * (c.aspect > 0.52 ? 1.12 : 1) : 1);
    this.rig.root.visible = false; this.view.pilot.visible = true;
    m.root.visible = true; m.root.position.copy(p); m.root.quaternion.setFromEuler(new T.Euler(Math.sin(t * 0.9) * 0.03, a + 2.45, Math.sin(t * 0.7) * 0.05, 'YXZ')); if (m.gimbal) m.gimbal.rotation.x = 0; m.spin(1, dt); m.lights.forEach((l) => (l.emissiveIntensity = 2.5));
    L.walkPeople(this.people, this.time); c.position.set(p.x + Math.sin(a) * far, p.y + far * dip * 1.9, p.z + Math.cos(a) * far); c.up.set(0, 1, 0); c.fov = 46;
    const right = new T.Vector3(Math.cos(a), 0, -Math.sin(a)), w = Math.tan((c.fov * DEG) / 2) * c.aspect * far * side; c.lookAt(p.clone().addScaledVector(right, -w).setY(p.y - far * (upright ? (c.aspect > 0.52 ? 0.22 : 0.13) : -0.03))); c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.view.update(this.time, dt, p, c.position, new T.Vector3(3, 0, 1.4), null); this.render();
  }

  /** Advance and draw one frame. */
  frame(real: number) {
    const dt = Math.min(real, 0.1);
    if (this.replay) { const busy = this.exporter; if (busy?.()) return; this.playback(dt); if (!busy) this.adapt(real); return; }
    if (this.running && !this.paused) {
      this.time += dt; L.walkPeople(this.people, this.time);
      this.sticks = this.input.read(dt);
      if (!this.over) {
        this.acc += dt;
        while (this.acc >= STEP && !this.over) {
          const from = this.pos.clone(); this.was.copy(from); this.turn(this.wasQ); this.wasYaw = this.yaw; this.acc -= STEP; this.physics(STEP); this.progress(from);
          for (let i = 0; i < L.GATES.length && !this.over; i++) {
            const g = L.GATES[i]; if (!through(g, from, this.pos)) continue;
            if (this.isFpv) this.award('Ring gap');
            if (this.training && i === this.gate) { this.gate++; beep(1500 + this.gate * 150, 90); this.view.nextGate(this.gate); if (this.gate === L.GATES.length) this.finish('rings'); else this.onToast(`Ring ${this.gate} of ${L.GATES.length}`); }
          }
        }
        if (this.airborne) { stats.seconds += dt; stats.metres += this.vel.length() * dt; }
        this.checkAcc += dt; if (this.checkAcc > 0.1 && !this.over) { this.check(this.checkAcc); this.checkAcc = 0; }
      } else if (this.wreck > 0) { this.wreck -= dt; if (this.crashed) { const left = CUTSCENE - this.wreck; this.fall(dt * (left < 1 ? 0.3 : 1)); } if (this.wreck <= 0) this.onEnd(this.over); }
      this.strong = settings.wind >= 5.5;
    }
    if (!this.over) this.wreckSpin.identity();
    const on = this.running && !this.paused && !this.over && !this.dead && (this.airborne || this.armed);
    this.spin += ((on ? 1 : 0) - this.spin) * Math.min(1, dt * 6);
    this.between(); this.pose(dt); this.showGhost(); this.film(); this.view.update(this.time, dt, this.at, this.camera.position, this.wind, this.run); this.spot();
    if (this.running && !this.paused && (!this.over || this.wreck > 0)) this.tape.add(this.time, (r) => this.keep(r));
    motors(on ? (this.isFpv && this.airborne ? 0.25 + Math.min(1, this.fpv.thrust / 32) * 1.1 + Math.min(0.2, this.fpv.rates.length() * 0.012) : 0.4 + Math.min(1, this.vel.length() / 20) * 0.6) : 0, this.craft.pitch * (this.isFpv ? 230 : 165), this.seat === 'second' ? this.pos.distanceTo(this.eyes) * 1.5 : this.thirdPerson ? 4 : 1);
    this.render(); this.adapt(real);
  }
  /** Follows how long frames take: first the resolution goes down, then the level. Both come back when there is room. */
  private adapt(real: number) {
    if (this.keepSize) return; const auto = settings.graphics === 'auto', i = LEVELS.indexOf(this.quality);
    if (this.pacer.add(real)) this.resize(this.size[0], this.size[1]);
    if (auto && this.pacer.calm > 50) tryHigher();
    if (auto && this.pacer.sink && i > 0) { const next = LEVELS[i - 1]; rememberLimit(next); this.view.lighten(DETAIL[next]); this.detail = { ...DETAIL[next], shadow: this.detail.shadow, world: this.detail.world }; this.quality = next; this.pacer.reset(0.85); this.resize(this.size[0], this.size[1]); }
  }
  /** On devices without sharp shadows a soft spot shows where the drone is above the ground. */
  private spot() {
    const b = this.view.blob; b.visible = !this.detail.shadow && this.model.root.visible && !this.replay; if (!b.visible) return;
    const p = this.at, y = Math.max(this.colliders.support(p.x, p.y, p.z), L.isWater(p.x, p.z) ? L.WATER_Y : -99), h = Math.max(0, p.y - y), w = 0.36 * this.craft.size + h * 0.05; b.position.set(p.x - look.sunWay.value.x * h * 0.9, 0, p.z - look.sunWay.value.z * h * 0.9); b.position.y = Math.max(y, L.terrain(b.position.x, b.position.z)) + 0.03; b.scale.set(w, 1, w); (b.material as T.MeshBasicMaterial).opacity = Math.max(0, 0.75 - h * 0.05);
  }
  /** The broken drone and its bits drop to the ground. */
  private fall(dt: number) {
    const drop = (p: T.Vector3, v: T.Vector3) => { const y = Math.max(this.colliders.support(p.x, p.y, p.z), L.isWater(p.x, p.z) ? L.WATER_Y - 0.6 : -99) + 0.03; v.y -= 9.81 * dt; p.addScaledVector(v, dt); if (p.y < y) { p.y = y; v.multiplyScalar(0.35).y = Math.abs(v.y) * 0.8; return true; } return false; };
    if (drop(this.pos, this.vel)) this.tumble.multiplyScalar(0.55);
    for (const d of this.debris) if (d.mesh.visible && !drop(d.mesh.position, d.v)) { d.mesh.rotation.x += dt * 14; d.mesh.rotation.z += dt * 11; }
    this.wreckSpin.multiply(new T.Quaternion().setFromEuler(new T.Euler(this.tumble.x * dt, this.tumble.y * dt, this.tumble.z * dt)));
  }
  private showGhost() {
    const m = this.ghostModel, g = this.ghost, r = this.run; if (!m || !g || !r) return;
    const n = g.path.length / GHOST_SIZE, i = r.time / GHOST_STEP, a = Math.min(n - 1, Math.floor(i)), b = Math.min(n - 1, a + 1), k = i - Math.floor(i); m.visible = r.started && !this.over && i < n; if (!m.visible) return;
    const v = (j: number) => new T.Vector3().fromArray(g.path, j * GHOST_SIZE), q = (j: number) => new T.Quaternion().fromArray(g.path, j * GHOST_SIZE + 3);
    m.position.copy(v(a)).lerp(v(b), k); m.quaternion.copy(q(a)).slerp(q(b), k);
  }

  // Instant replay
  private keep(r: Float32Array) {
    const m = this.model, c = this.camera; m.root.position.toArray(r, F.pos); m.root.quaternion.toArray(r, F.quat); r[F.gimbal] = m.gimbal?.rotation.x ?? 0;
    c.position.toArray(r, F.cam); c.quaternion.toArray(r, F.camQ); r[F.fov] = c.fov; r[F.spin] = this.spin; r[F.shown] = m.root.visible ? 1 : 0; r[F.next] = this.run?.next ?? 0;
    this.debris.forEach((d, i) => { const o = F.bits + i * 6; if (d.mesh.visible) d.mesh.position.toArray(r, o); else r[o] = 1e6; r[o + 3] = d.mesh.rotation.x; r[o + 5] = d.mesh.rotation.z; });
  }
  /** Starts a replay of the last few seconds. The flight waits until endReplay. */
  startReplay(seconds: number, cam: ReplayCam, speed: number) { const to = this.tape.end, from = Math.max(this.tape.start, to - seconds); this.replay = { from, to, t: from, speed, cam, playing: true, loop: true }; this.track.set(1e9, 0, 0); }
  endReplay() { this.replay = null; this.exporter = null; this.track.set(1e9, 0, 0); this.debris.forEach((d) => (d.mesh.visible = this.crashed && d.mesh.position.x < 1e5)); }
  /** Draws frames of a video being saved, before the picture you see is drawn over them. True to leave that one out. */
  exporter: (() => boolean) | null = null;
  /** A second run through the replay, separate from the one on the screen. */
  copyReplay() {
    const R = this.replay!, E: Replay = { ...R, t: R.from, playing: true, loop: false, onEnd: undefined }; let track = new T.Vector3(1e9, 0, 0), first = true;
    return { seconds: (R.to - R.from) / R.speed, draw: (dt: number) => {
      const r = this.replay, mine = this.track; if (first) { E.t = E.from - dt * E.speed; first = false; }
      this.replay = E; this.track = track; this.playback(dt); track = this.track; this.replay = r; this.track = mine;
    } };
  }
  private watching = false;
  private track = new T.Vector3(1e9, 0, 0);
  private playback(dt: number) {
    const R = this.replay!; if (R.playing) R.t += dt * R.speed;
    if (R.t >= R.to) { const f = R.onEnd; R.onEnd = undefined; if (f) { R.t = R.to; f(); } else if (R.loop) { R.t = R.from; this.track.set(1e9, 0, 0); } else { R.t = R.to; R.playing = false; } }
    const s = this.tape.find(R.t); if (!s) return; const { a, b, k } = s, m = this.model, c = this.camera, V = (r: Float32Array, i: number) => new T.Vector3(r[i], r[i + 1], r[i + 2]), Q = (r: Float32Array, i: number) => new T.Quaternion(r[i], r[i + 1], r[i + 2], r[i + 3]);
    const p = V(a, F.pos).lerp(V(b, F.pos), k), q = Q(a, F.quat).slerp(Q(b, F.quat), k);
    m.root.position.copy(p); m.root.quaternion.copy(q); if (m.gimbal) m.gimbal.rotation.x = a[F.gimbal]; m.root.visible = R.cam !== 'flown' || a[F.shown] > 0; m.spin(a[F.spin], dt * R.speed); if (this.ghostModel) this.ghostModel.visible = false;
    this.debris.forEach((d, i) => { const o = F.bits + i * 6; d.mesh.visible = a[o] < 1e5 && b[o] < 1e5; d.mesh.position.copy(V(a, o)).lerp(V(b, o), k); d.mesh.rotation.set(a[o + 3], 0, a[o + 5]); });
    const far = 1.2 * Math.max(0.6, this.craft.size), floor = (v: T.Vector3) => { v.y = Math.max(v.y, L.terrain(v.x, v.z) + 0.3, L.isWater(v.x, v.z) ? L.WATER_Y + 0.4 : -99); return v; };
    if (R.cam === 'flown') { c.position.copy(V(a, F.cam)).lerp(V(b, F.cam), k); c.quaternion.copy(Q(a, F.camQ)).slerp(Q(b, F.camQ), k); c.fov = a[F.fov]; }
    else {
      let at: T.Vector3;
      if (R.cam === 'orbit') { const w = (R.t - R.from) * 0.55 + 0.8; at = this.clear(p, new T.Vector3(p.x + Math.cos(w) * far * 1.5, p.y + 0.7, p.z + Math.sin(w) * far * 1.5)); c.fov = 48; }
      else if (R.cam === 'chase') {
        const h = this.tape.find(Math.max(R.from, R.t - 0.35))!, back = p.clone().sub(V(h.a, F.pos)).setY(0), f = new T.Vector3(0, 0, -1).applyQuaternion(q).setY(0), dir = (back.length() > 0.4 ? back : f.lengthSq() > 0.05 ? f : new T.Vector3(0, 0, -1)).normalize();
        at = p.clone().addScaledVector(dir, -far * 1.25); at.y += far * 0.42; at = this.track.x > 1e8 ? at : this.track.clone().lerp(at, 1 - Math.exp(-dt * R.speed * 9)); if (at.distanceTo(p) > far * 2.1) at.sub(p).setLength(far * 2.1).add(p); c.fov = 55;
      } else { // stands still like a camera crew, and moves on once the drone is far away
        at = this.track.clone(); const d = at.distanceTo(p);
        if (d > 32) { const h = this.tape.find(Math.min(R.to, R.t + 0.9))!, n = V(h.a, F.pos), side = n.clone().sub(p).setY(0); if (side.lengthSq() < 1) side.set(1, 0, 0); side.normalize(); at = this.clear(n, n.clone().add(new T.Vector3(-side.z * 4.5, 0.6, side.x * 4.5))); }
        c.fov = Math.max(9, Math.min(55, 480 / Math.max(6, at.distanceTo(p) * 1.6)));
      }
      this.track.copy(floor(at)); c.position.copy(this.track); c.up.set(0, 1, 0); c.lookAt(p.x, p.y + 0.05, p.z);
    }
    this.rig.root.visible = false; this.view.pilot.visible = c.position.distanceTo(this.eyes) > 0.5; c.updateProjectionMatrix(); L.walkPeople(this.people, R.t); this.view.update(R.t, dt * R.speed, p, c.position, this.wind, this.run && Object.assign(Object.create(this.run) as Run, { next: a[F.next] })); motors(R.playing ? 0.45 : 0, this.craft.pitch * (this.isFpv ? 230 : 165) * R.speed, 4); this.render();
  }
  /** Pulls a camera towards the drone until nothing solid is in between. */
  private clear(p: T.Vector3, at: T.Vector3) {
    const out = p.clone(); for (let i = 1; i <= 12; i++) { const q = p.clone().lerp(at, i / 12); if (i > 3 && (this.colliders.hit([q.x, q.y, q.z], 0.22, -99) || q.y < L.terrain(q.x, q.z) + 0.15)) break; out.copy(q); } return out;
  }

  render() { this.renderer.toneMappingExposure = 0.62 * this.exposure; this.stage.render(this.view.scene, this.camera, this.detail); }

  /** Where the drone is drawn. Physics runs in fixed steps, so the picture shows a point between the last two and never stutters. */
  private at = new T.Vector3(); private atQ = new T.Quaternion(); private atYaw = 0; private was = new T.Vector3(); private wasQ = new T.Quaternion(); private wasYaw = 0;
  private between() {
    this.at.copy(this.pos); this.turn(this.atQ); this.atYaw = this.yaw; if (this.over || !this.running || this.was.distanceToSquared(this.pos) > 4) return; const k = Math.min(1, this.acc / STEP), d = this.yaw - this.wasYaw;
    this.at.lerpVectors(this.was, this.pos, k); this.atQ.copy(this.wasQ).slerp(this.turn(new T.Quaternion()), k); this.atYaw = this.wasYaw + Math.atan2(Math.sin(d), Math.cos(d)) * k;
  }
  private pose(dt: number) {
    const p = this.at, m = this.model, size = Math.max(0.6, this.craft.size);
    m.root.visible = this.seat !== 'first' || !!this.over || this.dead;
    m.root.position.copy(p).y += this.isFpv ? 0.012 : 0.05 * this.craft.size;
    m.root.quaternion.copy(this.atQ); if (this.crashed) m.root.quaternion.multiply(this.wreckSpin);
    if (m.gimbal) m.gimbal.rotation.x = this.atom.gimbal * DEG + this.atom.pitch;
    m.spin(this.spin, dt); m.lights.forEach((l, i) => (l.emissiveIntensity = i > 1 && Math.sin(this.time * 6) < 0 ? 0.1 : 2.5));

    const c = this.camera; if (!this.crashed && !this.dead) this.watching = false;
    if (this.crashed || this.dead) { // the crash is shown from outside, circling slowly
      const w = Math.atan2(this.chase.z - p.z, this.chase.x - p.x) + dt * 0.45, far = 1.7 * size; this.chase.set(p.x + Math.cos(w) * far, p.y + 0.55 * size, p.z + Math.sin(w) * far);
      const at = this.clear(p, this.chase); at.y = Math.max(at.y, L.terrain(at.x, at.z) + 0.25, L.isWater(at.x, at.z) ? L.WATER_Y + 0.3 : -99); c.position.lerp(at, (this.dead ? !this.watching : this.wreck > CUTSCENE - 0.05) ? 1 : 1 - Math.exp(-dt * (this.dead && !this.over ? 16 : 9))); c.up.set(0, 1, 0); c.lookAt(p.x, p.y + 0.04, p.z); this.watching = true;
    } else if (this.thirdPerson) {
      const back = 1.35 * size, yaw = this.atYaw, want = new T.Vector3(p.x - Math.sin(yaw) * back, p.y + 0.45 * size, p.z + Math.cos(yaw) * back);
      if (!this.over) this.chase.lerp(want, 1 - Math.exp(-dt * 10)); const lag = (this.isFpv ? 2.2 : 1.2) * size; if (this.chase.distanceTo(want) > lag) this.chase.copy(want).addScaledVector(this.chase.clone().sub(want).normalize(), lag);
      const floor = L.terrain(this.chase.x, this.chase.z) + 0.25; c.position.copy(this.chase); if (c.position.y < floor) c.position.y = floor;
      c.up.set(0, 1, 0); c.lookAt(p.x + Math.sin(yaw) * 1.5, p.y + 0.12, p.z - Math.cos(yaw) * 1.5);
    } else if (this.seat === 'second') { this.pilotEyes(dt); }
    else { this.droneEye(c); }
    if (this.seat !== 'first' || this.crashed || this.dead) { const far = this.seat === 'second' && !this.watching ? 1 - 0.35 * Math.min(1, Math.max(0, p.distanceTo(this.eyes) - 15) / 90) * (1 - this.down) : 1; c.fov = (2 * Math.atan(0.52 * far * (this.seat === 'second' && c.aspect < 1 ? 1.25 : 1))) / DEG; }
    this.rig.root.visible = this.seat === 'second' && !this.watching; this.view.pilot.visible = !this.rig.root.visible; c.near = this.seat === 'second' && !this.watching ? 0.05 : this.seat === 'first' && !this.watching ? 0.08 : 0.15; c.updateProjectionMatrix();
  }
  /** Puts a camera where the drone's own camera is. */
  private droneEye(c: T.PerspectiveCamera) {
    const p = this.at; let zoom = this.zoom; c.up.set(0, 1, 0);
    if (this.isFpv) {
      c.quaternion.copy(this.atQ).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), settings.camTilt * DEG));
      c.position.set(0, 0.06, -0.085).applyQuaternion(this.atQ).add(p); zoom = 0.5;
    } else {
      // The gimbal hangs under the nose and stays level.
      c.position.set(p.x + Math.sin(this.atYaw) * 0.12, p.y + 0.055, p.z - Math.cos(this.atYaw) * 0.12);
      c.rotation.set(this.atom.gimbal * DEG, -this.atYaw, 0, 'YXZ');
    }
    c.fov = (2 * Math.atan((lensTan(this.isFpv ? 79.4 : this.craft.lens) / zoom) * Math.max(1, (16 / 9) / c.aspect))) / DEG;
  }

  // Second person: you stand at the pad and watch the drone. Look down and there is the controller in your hands.
  private rig = new PilotView();
  lookDown = false;
  /** How far you look away from the drone by dragging, in radians: x to the right, y up. */
  private glance = new T.Vector2(); private held = false; private away = 0;
  private body = 0; private head = new T.Vector2(); private down = 0; private reel = 0;
  get eyes() { return new T.Vector3(L.PILOT.x, L.terrain(L.PILOT.x, L.PILOT.z) + 1.66, L.PILOT.z); }
  /** Drag to look around. Ending a look far down stays on the controller, anything else goes back to the drone. */
  look(dx: number, dy: number) { this.held = true; this.away = 0; this.glance.x = Math.max(-2.6, Math.min(2.6, this.glance.x + dx)); this.glance.y = Math.max(-1.6, Math.min(1.6, this.glance.y + dy)); }
  lookEnd() { if (!this.held) return; this.held = false; const at = this.head.y; if (!this.lookDown && at < -0.6) this.setLook(true); else if (this.lookDown && at > -0.45) this.setLook(false); }
  setLook(down: boolean) { this.lookDown = down; this.away = 9; }
  private pilotEyes(dt: number) {
    const c = this.camera, e = this.eyes, d = this.at.clone().sub(e), flat = Math.hypot(d.x, d.z), wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v)), first = !this.rig.root.visible, ease = (k: number) => (first ? 1 : 1 - Math.exp(-dt * k));
    const yaw = flat > 0.6 ? Math.atan2(d.x, -d.z) : this.body; this.body += wrap(yaw - this.body) * ease(4);
    if (!this.held && (this.away += dt) > 1.2) this.glance.multiplyScalar(1 - ease(5));
    this.down += ((this.lookDown ? 1 : 0) - this.down) * ease(9);
    const up = Math.atan2(d.y, Math.max(0.4, flat)), wantX = wrap(yaw - this.body) * (1 - this.down) + this.glance.x, wantY = Math.max(-1.35, Math.min(1.45, up * (1 - this.down) - 0.86 * this.down + this.glance.y));
    this.head.x += (wantX - this.head.x) * ease(this.held ? 30 : 12); this.head.y += (wantY - this.head.y) * ease(this.held ? 30 : 12);
    c.position.copy(e); c.rotation.set(this.head.y, -(this.body + this.head.x), 0, 'YXZ');
    this.rig.root.position.copy(e); this.rig.root.rotation.y = -this.body; this.rig.move(this.input.held[0], this.input.held[1], this.armed);
  }
  /** Draws the drone's picture on the phone, only while you can see it and not for every frame. */
  private film() {
    const r = this.rig; if (r.root.parent !== this.view.scene) { this.view.finish(r.root); this.view.scene.add(r.root); }
    if (!r.root.visible || this.head.y > -0.12 || this.reel++ % 3) return;
    const m = this.model.root, was = m.visible; this.droneEye(r.lens); r.lens.updateProjectionMatrix(); m.visible = false; r.root.visible = false; this.view.pilot.visible = true;
    const shadows = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false; this.renderer.setRenderTarget(r.feed); this.renderer.render(this.view.scene, r.lens); this.renderer.setRenderTarget(null); this.renderer.shadowMap.autoUpdate = shadows;
    m.visible = was; r.root.visible = true; this.view.pilot.visible = false;
  }
  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.size = [w, h];
    const ratio = Math.min(Math.min(devicePixelRatio, this.detail.ratio), Math.sqrt(this.detail.pixels / (w * h))) * (this.keepSize ? 1 : this.pacer.scale); this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.running) this.render(); // resizing blanks the picture, so redraw before it is shown
  }
}
