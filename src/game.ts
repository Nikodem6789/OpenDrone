import * as T from 'three';
import * as L from './sim/layout';
import { Atom, type AtomEnv, type FlightMode, type Sticks } from './sim/atom';
import { Fpv, type Flip } from './sim/fpv';
import { TrickTracker, type Trick } from './sim/tricks';
import { ColliderWorld } from './sim/colliders';
import { Referee, type Strike } from './sim/referee';
import { approaching, evaluate, region, type Region, type Violation } from './sim/rules';
import { WorldView } from './render/world';
import { atomModel, fpvModel, type DroneModel } from './render/drones';
import { beep, motors, noiseBurst } from './audio';
import { settings, stats, saveStats } from './store';
import type { Input } from './input';

export type EndKind = 'crash' | 'person' | 'water' | 'battery' | 'strikes';
export interface End { kind: EndKind; title: string; detail: string; lesson: string; strikes: Strike[] }
export interface Lesson { title: string; text: string }
export type Task = { id: string; label: string; done: boolean };

const STEP = 1 / 120;
const DEG = Math.PI / 180;
/** Half of the 79.4 degree diagonal lens, turned into a vertical angle for a 16:9 picture. */
const LENS = Math.tan((79.4 / 2) * DEG) * (9 / Math.hypot(16, 9));

const OBSTACLES: { x: number; z: number; r: number; title: string; text: string }[] = [
  { x: L.CRANE.x - 10, z: L.CRANE.z, r: 62, title: 'Crane ahead', text: 'The arm reaches 38 m sideways and a thin cable hangs from it. Go around the whole crane, never under the arm.' },
  { x: L.MAST.x, z: L.MAST.z, r: 50, title: 'Radio mast ahead', text: 'Thin support wires run from the mast to the ground. You will not see them on camera. Stay 30 m away.' },
  { x: L.PYLONS[1].x, z: L.PYLONS[1].z, r: 75, title: 'Power lines ahead', text: 'Wires almost vanish on camera. Find the pylons, then cross above the top of a pylon.' },
  { x: 12, z: L.TURBINES[0].z, r: 85, title: 'Wind turbines ahead', text: 'Blade tips move fast and the air behind them is rough. Keep well clear of the whole circle.' },
  { x: L.LAKE.x, z: L.LAKE.z, r: 135, title: 'Flying over water', text: 'Water can confuse the downward sensors and there is nowhere to land. Stay above 5 m and keep battery in hand.' },
  { x: -118, z: 150, r: 95, title: 'Trees ahead', text: 'Trees hide thin branches and block your view of the drone. Fly above the tallest tree.' },
  { x: 38, z: -50, r: 34, title: 'Slalom poles', text: 'Weave between the poles slowly. Look where you want to go, not at the pole.' },
];

export class Game {
  readonly renderer: T.WebGLRenderer;
  readonly camera = new T.PerspectiveCamera(45, 16 / 9, 0.05, 3000);
  readonly buildings = L.makeBuildings();
  readonly trees = L.makeTrees();
  readonly people = L.makePeople();
  readonly colliders = new ColliderWorld(this.buildings, this.trees);
  readonly view: WorldView;
  atom = new Atom(); fpv = new Fpv();
  private models: Record<'atom' | 'fpv', DroneModel> = { atom: atomModel(), fpv: fpvModel() };
  referee = new Referee();
  violations: Violation[] = [];
  region: Region = region('us');
  thirdPerson = false; zoom = 1; exposure = 1;
  time = 0; flightTime = 0; travelled = 0;
  running = false; paused = false; over: End | null = null;
  gate = 0; tasks: Task[] = []; tricks = new TrickTracker(); private inFrame = false; private entry = 0; private inTunnel = false; private tunnelFrom = 0;
  private debris: { mesh: T.Mesh; v: T.Vector3 }[] = []; private tumble = new T.Vector3();
  sticks: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  wind = new T.Vector3(); gust = new T.Vector3();
  strong = false;
  /** Set while recording, because a video cannot change size part way through. */
  keepSize = false; private wreckSpin = new T.Quaternion();
  private quality = 1; private pace = 0.016; private settle = 0; private size = [0, 0];
  private acc = 0; private checkAcc = 0; private spin = 0; private csc = 0; private lowWarned = 0;
  private seen = new Set<string>(); private chase = new T.Vector3(0, 3, 8); private wreck = 0; private trickCount = 0; private counted = false;
  onTrick: (t: Trick) => void = () => {};
  onLesson: (l: Lesson) => void = () => {};
  onToast: (t: string) => void = () => {};
  onStrike: (s: Strike, n: number) => void = () => {};
  onEnd: (e: End) => void = () => {};
  onLanded: () => void = () => {};

  constructor(readonly canvas: HTMLCanvasElement, private input: Input) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = settings.shadows; this.renderer.shadowMap.type = T.PCFShadowMap;
    this.view = new WorldView(this.buildings, this.trees, this.people, settings.shadows, this.renderer);
    for (const m of Object.values(this.models)) this.view.scene.add(m.root);
    const g = new T.BoxGeometry(0.03, 0.006, 0.05), m = new T.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6 });
    for (let i = 0; i < 12; i++) { const mesh = new T.Mesh(g, m); mesh.castShadow = true; mesh.visible = false; mesh.scale.setScalar(0.5 + (i % 4) * 0.35); this.view.scene.add(mesh); this.debris.push({ mesh, v: new T.Vector3() }); }
    this.reset();
  }

  /** The wreck is still dropping, before the game over screen. */
  get falling() { return this.wreck > 0.35; }
  get isFpv() { return settings.craft === 'fpv'; }
  get pos() { return this.isFpv ? this.fpv.pos : this.atom.pos; }
  get vel() { return this.isFpv ? this.fpv.vel : this.atom.vel; }
  get yaw() { return this.isFpv ? this.fpv.heading : this.atom.yaw; }
  get airborne() { return this.isFpv ? this.fpv.flying : this.atom.airborne; }
  get battery() { return this.isFpv ? this.fpv.battery : this.atom.battery; }
  get agl() { return this.pos.y - Math.max(L.terrain(this.pos.x, this.pos.z), L.isWater(this.pos.x, this.pos.z) ? L.WATER_Y : -99); }
  get limits() { return settings.beginner ? { height: 30, distance: 30 } : { height: settings.maxHeight, distance: settings.maxDistance }; }
  get attitude() {
    if (!this.isFpv) return { pitch: this.atom.pitch, roll: this.atom.roll };
    const e = new T.Euler().setFromQuaternion(this.fpv.q, 'YXZ'); return { pitch: -e.x, roll: -e.z };
  }
  get nextGate() { return settings.training && this.gate < L.GATES.length ? L.GATES[this.gate] : null; }

  reset() {
    if (settings.region) this.region = region(settings.region);
    this.atom = new Atom(); this.atom.mode = settings.beginner ? 'V' : 'N';
    this.atom.home.set(0, L.terrain(0, 0), 0); this.atom.pos.copy(this.atom.home);
    this.fpv = new Fpv(); this.fpv.acro = settings.acro; this.fpv.rate = settings.rate; this.tricks = new TrickTracker(); this.inFrame = this.inTunnel = false; this.debris.forEach((d) => (d.mesh.visible = false)); this.fpv.reset(0, L.terrain(0, 0), 0);
    this.referee = new Referee(); this.violations = []; this.over = null; this.wreck = 0; this.paused = false;
    this.zoom = 1; this.flightTime = 0; this.travelled = 0; this.gate = 0; this.lowWarned = 0; this.trickCount = 0; this.counted = false; this.spin = 0; this.acc = 0;
    this.seen.clear(); this.chase.set(0, 2.4, 6);
    this.tasks = !settings.training ? [] : [
      { id: 'takeoff', label: 'Take off and hover', done: false },
      { id: 'rings', label: 'Fly through the 5 orange rings in order', done: false },
      { id: 'down', label: this.isFpv ? 'Reach 40 m height' : 'Point the camera straight down above 20 m', done: false },
      this.isFpv ? { id: 'trick', label: 'Land three tricks', done: false } : { id: 'crane', label: 'Photograph the crane from at least 20 m away', done: false },
      { id: 'land', label: 'Land back on the H with no strikes', done: false },
    ];
    this.view.setRegion(settings.rules ? this.region : null); this.view.nextGate(settings.training ? 0 : -1);
  }
  private finish(id: string) {
    const t = this.tasks.find((q) => q.id === id); if (!t || t.done) return;
    t.done = true; beep(1900, 80, 2, 110); this.onToast(`Done: ${t.label}`);
  }

  // Commands from buttons, keys and sticks
  takeoff() {
    if (this.over || this.airborne) return;
    if (this.battery < 6) { this.onToast('Battery empty. Restart for a fresh one'); return; }
    if (this.isFpv) this.fpv.launch(); else { if (this.atom.phase === 'ground') this.atom.home.copy(this.atom.pos); this.atom.takeoff(); }
    beep(1200, 80, 2); this.startFlight();
  }
  private startFlight() { if (!this.counted) { this.counted = true; stats.flights++; saveStats(); } }
  land() { if (this.isFpv) this.onToast('FPV drones have no auto landing. Bring it down with the left stick'); else this.atom.land(); }
  rth() {
    if (this.isFpv) { this.onToast('This FPV drone has no GPS, so it cannot fly itself home'); return; }
    if (!this.atom.airborne) return;
    if (this.atom.phase === 'rth' || this.atom.phase === 'landing') { this.atom.cancel(); this.onToast('Cancelled. You have control'); return; }
    this.atom.returnHome(); beep(1000, 200, 3, 330);
    if ((this.atom.phase as string) === 'rth' && settings.rth < 50) this.onToast('Low return height: it will not steer around obstacles');
  }
  setMode(m: FlightMode) {
    if (this.isFpv) return;
    if (settings.beginner && m !== 'V') { this.onToast('Beginner Mode only allows Video Mode'); return; }
    const why = this.atom.setMode(m); if (why) this.onToast(why); else beep(1500, 50);
  }
  flip(k: Flip) { if (this.isFpv && !this.over && !this.paused && this.fpv.flip(k)) noiseBurst(320, 0.1, 1800); }
  private award(name: string) { this.gotTrick(this.tricks.award(name)); }
  private gotTrick(t: Trick) {
    stats.tricks++; stats.best = Math.max(stats.best, this.tricks.score); beep(1200 + t.combo * 180, 70, 2, 80); this.onTrick(t);
    if (++this.trickCount >= 3) this.finish('trick');
  }
  /** Flying in one side of the concrete building or the container tunnel and out of another. */
  private gaps(p: T.Vector3) {
    const f = L.FRAME, y = p.y - L.terrain(f.x, f.z), x = p.x - f.x, z = p.z - f.z, side = Math.abs(x) / f.w > Math.abs(z) / f.d ? (x > 0 ? 1 : 2) : z > 0 ? 3 : 4;
    const face = y > f.floors * f.floor - 0.6 ? 5 : side, inside = Math.abs(x) < f.w / 2 && Math.abs(z) < f.d / 2 && y > 0 && y < f.floors * f.floor - 0.35;
    if (inside !== this.inFrame) { this.inFrame = inside; if (inside) this.entry = face; else if (face !== this.entry) this.award('Building gap'); }
    const u = L.TUNNEL, tx = Math.abs(p.x - u.x) < 3.2, tz = p.z - u.z, on = tx && Math.abs(tz) < 5 && p.y - L.terrain(u.x, u.z) < 5.2;
    if (on !== this.inTunnel) { this.inTunnel = on; if (on) this.tunnelFrom = Math.sign(tz); else if (tx && Math.sign(tz) !== this.tunnelFrom) this.award('Container gap'); }
  }
  setAcro(v: boolean) { settings.acro = v; this.fpv.acro = v; }

  photographed() {
    const top = new T.Vector3(L.CRANE.x - 8, L.CRANE.h * 0.75, L.CRANE.z), d = Math.hypot(this.pos.x - L.CRANE.x, this.pos.z - L.CRANE.z);
    const p = top.clone().project(this.camera);
    if (!this.thirdPerson && this.airborne && p.z < 1 && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.95 && d > 20 && d < 180 && top.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new T.Vector3())) > 0) this.finish('crane');
  }

  private end(kind: EndKind, title: string, detail: string, lesson: string) {
    if (this.over) return;
    this.over = { kind, title, detail, lesson, strikes: this.referee.strikes };
    if (kind !== 'strikes') { stats.crashes++; noiseBurst(kind === 'water' ? 900 : 450, 0.5, kind === 'water' ? 700 : 2600); this.wreck = 1.7;
      const v = this.vel.clone(), p = this.pos; this.tumble.set(5 + Math.random() * 9, 3, 6 + Math.random() * 8);
      for (const d of this.debris) { d.mesh.position.copy(p); d.mesh.visible = kind !== 'water'; d.v.copy(v).multiplyScalar(0.25 + Math.random() * 0.3).add(new T.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(4)); }
      this.vel.multiplyScalar(-0.22).add(new T.Vector3(0, 1.4, 0));
    } else { beep(500, 400, 2, 500); this.wreck = 0.5; }
    saveStats();
  }

  private physics(dt: number) {
    const p = this.pos, t = this.time;
    const w = settings.wind, a = 0.7 + Math.sin(t * 0.02) * 0.5, lift = 0.75 + Math.min(1, Math.max(0, p.y) / 60) * 0.35;
    this.wind.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(w * lift);
    this.gust.set(Math.sin(t * 0.9) + Math.sin(t * 2.3 + 1) * 0.6, 0, Math.sin(t * 1.1 + 2) + Math.sin(t * 1.9) * 0.6).multiplyScalar(w * 0.22);
    const support = this.colliders.support(p.x, p.y, p.z), water = L.isWater(p.x, p.z), ground = water ? Math.max(support, L.WATER_Y) : support;

    if (this.isFpv) {
      if (!this.fpv.flying && this.sticks.throttle > 0.5) this.takeoff();
      this.fpv.step(this.sticks, dt, this.wind.clone().add(this.gust), settings.drain);
      // Past the edge of the training area the signal fades, so the drone is turned back gently.
      const r = Math.hypot(p.x, p.z); if (r > 620) { this.fpv.vel.x -= (p.x / r) * (r - 620) * dt; this.fpv.vel.z -= (p.z / r) * (r - 620) * dt; }
    } else {
      const s = this.sticks, corner = Math.abs(s.yaw) > 0.55 && Math.abs(s.roll) > 0.55 && s.throttle < -0.55 && s.pitch < -0.55;
      if (this.atom.phase === 'ground' && corner) { this.csc += dt; if (this.csc > 0.8) { this.atom.home.copy(p); this.atom.phase = 'idle'; this.csc = 0; beep(1200, 80, 2); this.onToast('Motors started. Push the throttle up to take off'); } } else this.csc = 0;
      const env: AtomEnv = { ground, wind: this.wind, gust: this.gust, maxHeight: this.limits.height, maxDistance: Math.min(600, this.limits.distance), rthHeight: Math.min(settings.rth, this.limits.height), drain: settings.drain, sensitivity: settings.sensitivity };
      const before = this.atom.airborne; this.atom.step(s, dt, env); if (!before && this.atom.airborne) this.startFlight();
      if (this.atom.notice) { this.onToast(this.atom.notice); this.atom.notice = ''; }
      const g = this.atom.gimbal - this.input.gimbal * settings.gimbalSpeed * dt; this.atom.gimbal = Math.max(-90, Math.min(20, g));
      if (this.atom.battery <= 0 && this.atom.airborne) return this.end('battery', 'Battery empty', 'The motors stopped in the air.', 'Head home while you still have 30% left. Wind on the way back uses more power than you expect.');
    }
    if (!this.airborne) return;

    this.flightTime += dt; this.travelled += this.vel.length() * dt;
    let hit: string | null = null; // fast drones are checked at several points, so they cannot skip through thin wires
    const bits = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.12)), radius = this.isFpv ? 0.12 : 0.19;
    for (let i = 0; i < bits && !hit; i++) hit = this.colliders.hit([p.x - this.vel.x * dt * (i / bits), p.y - this.vel.y * dt * (i / bits), p.z - this.vel.z * dt * (i / bits)], radius, t);
    if (hit) return this.end('crash', 'You crashed', `Your drone hit ${hit}.`, this.advice(hit));
    if (p.y - ground < 2.2) {
      const near = (x: number, z: number) => Math.hypot(p.x - x, p.z - z) < 0.42 && p.y - L.terrain(x, z) < 1.95;
      if (near(L.PILOT.x, L.PILOT.z)) return this.end('person', 'You hit yourself', 'Your drone flew into the pilot.', 'Take off and land a few steps away from yourself, with the nose pointing away from you.');
      for (const q of this.people) if (near(q.x, q.z)) return this.end('person', 'You hit a person', 'Your drone flew into a pedestrian.', 'Even a drone under 250 g can cut skin or injure an eye. If people come close, climb, stop and wait. In real life, help the person first, then report the accident.');
    }
    if (this.isFpv) { for (const q of this.tricks.update(this.fpv.rates, this.fpv.upright, p.y, this.fpv.autoFlip, dt)) this.gotTrick(q); this.gaps(p); }
    const foot = this.isFpv ? 0.03 : 0.05;
    if (p.y - foot <= ground) {
      if (water && ground <= L.WATER_Y + 0.01) return this.end('water', 'Lost in the lake', 'Your drone went into the water.', 'Height is hard to judge over smooth water. Watch the H number and stay above 5 m.');
      const flat = Math.hypot(this.vel.x, this.vel.z), tilt = this.isFpv ? this.fpv.tilt : 0;
      if (-this.vel.y > 3.4 || flat > (this.isFpv ? 4 : 3) || tilt > 0.9) return this.end('crash', 'You crashed', `Your drone hit the ground at ${Math.round(this.vel.length() * 3.6)} km/h.`, 'Stop completely before you descend, and slow down for the last few metres.');
      const climbing = this.vel.y > 0 || (!this.isFpv && this.atom.phase === 'takeoff');
      if (!climbing && (this.isFpv ? this.sticks.throttle <= 0 : this.atom.phase === 'landing' || this.sticks.throttle < -0.1)) this.landed(ground);
      else { p.y = ground + foot + 0.001; if (this.vel.y < 0) this.vel.y = 0; }
    }
  }
  private landed(y: number) {
    if (this.isFpv) this.fpv.touchdown(y); else this.atom.touchdown(y);
    beep(900, 120);
    if (this.referee.strikes.length === 0 && this.flightTime > 20) { stats.clean++; if (Math.hypot(this.pos.x, this.pos.z) < 3) this.finish('land'); }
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
    const p = this.pos;
    if (!this.airborne || this.agl < 0.6 || !settings.rules) { this.violations = []; this.referee.update([], dt); if (settings.rules || !this.airborne || this.agl < 0.6) return; }
    if (settings.rules) {
      let ph = Infinity, pa = Infinity;
      for (const q of this.people) { const d = Math.hypot(p.x - q.x, p.z - q.z); ph = Math.min(ph, d); pa = Math.min(pa, Math.hypot(d, p.y - L.terrain(q.x, q.z) - 1)); }
      const v: [number, number, number] = [p.x, p.y, p.z];
      this.violations = evaluate(this.region, {
        x: p.x, z: p.z, agl: this.agl, zones: L.ZONES, personHorizontal: ph, personAny: pa, propertyDistance: this.region.property ? this.colliders.propertyDistance(v) : Infinity,
        pilotDistance: Math.hypot(p.x - L.PILOT.x, p.y, p.z - L.PILOT.z), sightBlocked: this.colliders.blocked([L.PILOT.x, 1.7, L.PILOT.z], v),
      });
      for (const s of this.referee.update(this.violations, dt)) { beep(620, 220, 3, 260); this.onStrike(s, this.referee.strikes.length); }
      if (this.referee.out) {
        const last = this.referee.strikes[this.referee.strikes.length - 1];
        return this.end('strikes', 'Three strikes', last.reason === 'too long' ? `You kept breaking the rules for ${this.region.name} for too long.` : `You broke the same ${this.region.name} rule too many times.`, last.violation.text);
      }
    }
    if (settings.training) this.teach(p);
    if (!this.isFpv) {
      const b = this.atom.battery;
      if (b <= 20 && this.lowWarned < 1) { this.lowWarned = 1; if (this.atom.phase === 'fly' && this.atom.homeDistance > 20) { this.atom.returnHome(); this.onToast('Low battery. Returning home'); } beep(900, 200, 3, 400); }
      if (b <= 7 && this.lowWarned < 2) { this.lowWarned = 2; this.atom.land(); this.onToast('Battery critical. Landing now'); beep(900, 200, 6, 300); }
    } else if (this.fpv.battery < 20 && this.lowWarned < 1) { this.lowWarned = 1; this.onToast('Low battery. Land now'); beep(900, 200, 3, 400); }
  }

  private teach(p: T.Vector3) {
    // Teaching cards: each one appears once per flight.
    if (settings.rules) for (const q of approaching(this.region, L.ZONES, p.x, p.z)) if (!this.seen.has(q.id)) { this.seen.add(q.id); const r = this.region.zones[q.id]!; this.onLesson({ title: `${q.name} ahead`, text: r.text }); beep(1000, 90); }
    for (const o of OBSTACLES) if (!this.seen.has(o.title) && Math.hypot(p.x - o.x, p.z - o.z) < o.r) { this.seen.add(o.title); this.onLesson(o); break; }
    if (this.isFpv && !this.seen.has('fpv')) { this.seen.add('fpv'); this.onLesson({ title: 'Flying FPV', text: 'With goggles on you cannot watch the sky. Most countries require a spotter standing next to you who can see the drone.' }); }

    if (this.agl > 1 && this.flightTime > 4) this.finish('takeoff');
    if (this.isFpv ? this.agl > 40 : this.agl > 20 && this.atom.gimbal < -85) this.finish('down');
  }

  /** Advance and draw one frame. */
  frame(real: number) {
    const dt = Math.min(real, 0.1);
    if (this.running && !this.paused) {
      this.time += dt; L.walkPeople(this.people, this.time);
      this.sticks = this.input.read(dt);
      if (!this.over) {
        this.acc += dt;
        while (this.acc >= STEP && !this.over) {
          const z0 = this.pos.z; this.acc -= STEP; this.physics(STEP);
          for (let i = 0; i < L.GATES.length; i++) {
            const g = L.GATES[i]; if ((z0 - g.z) * (this.pos.z - g.z) > 0 || z0 === this.pos.z || this.over || Math.hypot(this.pos.x - g.x, this.pos.y - L.terrain(g.x, g.z) - g.y) > g.r) continue;
            if (this.isFpv) this.award('Ring gap');
            if (settings.training && i === this.gate) { this.gate++; beep(1500 + this.gate * 150, 90); this.view.nextGate(this.gate); if (this.gate === L.GATES.length) this.finish('rings'); else this.onToast(`Ring ${this.gate} of ${L.GATES.length}`); }
          }
        }
        if (this.airborne) { stats.seconds += dt; stats.metres += this.vel.length() * dt; }
        this.checkAcc += dt; if (this.checkAcc > 0.1 && !this.over) { this.check(this.checkAcc); this.checkAcc = 0; }
      } else if (this.wreck > 0) { this.wreck -= dt; if (this.over.kind !== 'strikes') this.fall(dt); if (this.wreck <= 0) this.onEnd(this.over); }
      this.strong = settings.wind >= 5.5;
    }
    if (!this.over) this.wreckSpin.identity();
    const on = this.running && !this.paused && !this.over && (this.airborne || this.atom.phase === 'idle');
    this.spin += ((on ? 1 : 0) - this.spin) * Math.min(1, dt * 6);
    this.pose(dt); this.view.update(this.time, this.pos, this.camera.position);
    motors(on ? (this.isFpv && this.airborne ? 0.25 + Math.min(1, this.fpv.thrust / 32) * 1.1 + Math.min(0.2, this.fpv.rates.length() * 0.012) : 0.4 + Math.min(1, this.vel.length() / 20) * 0.6) : 0, this.isFpv, this.thirdPerson ? 4 : 1);
    this.render(); this.adapt(real);
  }
  /** Lowers the picture resolution when the device cannot keep up. */
  private adapt(real: number) {
    if (real > 0.25 || this.keepSize) return;
    this.pace += (real - this.pace) * 0.03; this.settle += real;
    if (this.settle < 3 || this.pace < 0.028 || this.quality <= 0.5) return;
    this.quality = Math.max(0.5, this.quality * 0.8); this.settle = 0; this.resize(this.size[0], this.size[1]);
  }
  /** The broken drone and its bits drop to the ground. */
  private fall(dt: number) {
    const drop = (p: T.Vector3, v: T.Vector3) => { const y = Math.max(this.colliders.support(p.x, p.y, p.z), L.isWater(p.x, p.z) ? L.WATER_Y - 0.6 : -99) + 0.03; v.y -= 9.81 * dt; p.addScaledVector(v, dt); if (p.y < y) { p.y = y; v.multiplyScalar(0.35).y = Math.abs(v.y) * 0.8; return true; } return false; };
    if (drop(this.pos, this.vel)) this.tumble.multiplyScalar(0.55);
    for (const d of this.debris) if (d.mesh.visible && !drop(d.mesh.position, d.v)) { d.mesh.rotation.x += dt * 14; d.mesh.rotation.z += dt * 11; }
    this.wreckSpin.multiply(new T.Quaternion().setFromEuler(new T.Euler(this.tumble.x * dt, this.tumble.y * dt, this.tumble.z * dt)));
  }
  render() { this.renderer.toneMappingExposure = 0.62 * this.exposure; this.renderer.render(this.view.scene, this.camera); }

  private pose(dt: number) {
    const p = this.pos, k = this.isFpv ? 'fpv' : 'atom', m = this.models[k];
    for (const [n, q] of Object.entries(this.models)) q.root.visible = n === k && (this.thirdPerson || !!this.over);
    m.root.position.copy(p).y += this.isFpv ? 0.012 : 0.05;
    if (this.isFpv) m.root.quaternion.copy(this.fpv.q); else m.root.rotation.set(-this.atom.pitch, -this.atom.yaw, -this.atom.roll, 'YXZ');
    if (this.over && this.over.kind !== 'strikes') m.root.quaternion.multiply(this.wreckSpin);
    if (m.gimbal) m.gimbal.rotation.x = this.atom.gimbal * DEG + this.atom.pitch;
    m.spin(this.spin, dt); m.lights.forEach((l, i) => (l.emissiveIntensity = i > 1 && Math.sin(this.time * 6) < 0 ? 0.1 : 2.5));

    const c = this.camera; let zoom = 1;
    if (this.thirdPerson || (this.over && this.over.kind !== 'strikes')) {
      const back = this.isFpv ? 1.35 : 1.35, yaw = this.yaw, want = new T.Vector3(p.x - Math.sin(yaw) * back, p.y + 0.45, p.z + Math.cos(yaw) * back);
      if (!this.over) this.chase.lerp(want, 1 - Math.exp(-dt * 10)); const lag = this.isFpv ? 2.2 : 1.2; if (this.chase.distanceTo(want) > lag) this.chase.copy(want).addScaledVector(this.chase.clone().sub(want).normalize(), lag);
      const floor = L.terrain(this.chase.x, this.chase.z) + 0.25; c.position.copy(this.chase); if (c.position.y < floor) c.position.y = floor;
      c.up.set(0, 1, 0); c.lookAt(p.x + Math.sin(yaw) * 1.5, p.y + 0.12, p.z - Math.cos(yaw) * 1.5);
    } else if (this.isFpv) {
      c.quaternion.copy(this.fpv.q).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), settings.camTilt * DEG));
      c.position.set(0, 0.06, -0.085).applyQuaternion(this.fpv.q).add(p); zoom = 0.5;
    } else {
      // The gimbal hangs under the nose and stays level.
      c.position.set(p.x + Math.sin(this.yaw) * 0.12, p.y + 0.055, p.z - Math.cos(this.yaw) * 0.12);
      c.rotation.set(this.atom.gimbal * DEG, -this.yaw, 0, 'YXZ'); zoom = this.zoom;
    }
    const tan = (LENS / zoom) * Math.max(1, (16 / 9) / c.aspect);
    c.fov = (2 * Math.atan(this.thirdPerson || this.over ? 0.52 : tan)) / DEG; c.updateProjectionMatrix();
  }
  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.size = [w, h];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.running) this.render(); // resizing blanks the picture, so redraw before it is shown
  }
}
