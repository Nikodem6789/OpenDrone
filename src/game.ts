import * as T from 'three';
import * as L from './sim/layout';
import { PilotView } from './render/pilot';
import { PowerLog, type PowerReport } from './sim/power';
import { Atom, type AtomEnv, type FlightMode, type GpsCraft, type Sticks } from './sim/atom';
import { Fpv, type Flip, type FpvCraft } from './sim/fpv';
import { PAINTS, craftOf, type Craft } from './sim/craft';
import { CORNERS, effects, intact, scuff, touch, wreck, type Damage, type Effect } from './sim/damage';
import { Senses, homeNeed } from './sim/sense';
import { blow } from './sim/weather';
import { guardLimit, isTuned, stock, tuned, type Build } from './sim/tune';
import { planeDistance, wake } from './sim/traffic';
import { buildOf } from './garage';
import { MEDALS, Run, medal, targets, throughGap, through, type Medal, type Star } from './sim/run';
import { TrickTracker, type Trick } from './sim/tricks';
import { ColliderWorld } from './sim/colliders';
import { Referee, type Strike } from './sim/referee';
import { approaching, evaluate, region, type Region, type Violation } from './sim/rules';
import { WorldView } from './render/world';
import { free, look } from './render/look';
import { craftModel, type DroneModel } from './render/drones';
import { ALL_XP, GAP_XP, found } from './gaps';
import { DAILY_XP, GHOST_SIZE, GHOST_STEP, addXp, bestOf, daily, level, loadGhost, record, saveGhost, type Ghost } from './progress';
import { F, Tape, type ReplayCam } from './replay';
import { Stage } from './render/stage';
import { repaint } from './render/tools';
import { DETAIL, LEVELS, Pacer, type Detail, type Level } from './quality';
import { cap, pickLevel, playing, rememberLimit, tryHigher } from './device';
import { mix, sfx, speak } from './audio';
import { settings, stats, saveStats } from './store';
import { plan } from './plan';
import { fieldFor, learn, settle, type Won } from './career';
import type { Cue, Flying, Mission, Spawn } from './sim/mission';
import { Race } from './sim/race';
import { Builder } from './sim/build';
import { Trace } from './share';
import { makeJob } from './sim/jobs';
import { makeLesson } from './sim/school';
import type { World } from './sim/mission';
import { flownOf, keepRun } from './tracks';
import { scaleOf, pipes } from './sim/track';
import type { Quad } from './sim/craft';
import type { Event } from './sim/events';
import { viewOf } from './render/scenery';
import type { MissionView } from './render/course';
import type { Input } from './input';

export type EndKind = 'crash' | 'person' | 'water' | 'battery' | 'strikes' | 'finish';
/** What a race, trick run or star run was worth. */
export interface Result { value: number; medal: Medal; best: number | null; isBest: boolean; xp: number; targets: [number, number, number]; daily: boolean; counted: boolean }
export interface End { kind: EndKind; title: string; detail: string; lesson: string; strikes: Strike[]; result?: Result; power?: PowerReport; /** The drone can be mended on the workbench. */ repair?: boolean; /** How an event went. */ won?: Won }
export interface Lesson { title: string; text: string }
export type Task = { id: string; label: string; done: boolean };

const STEP = 1 / 120, HOME = { ...L.PILOT };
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
  /** The event that is being flown: a race, a job or a lesson. */
  mission: Mission | null = null; private scenery: MissionView | null = null; private lost: { t: number; to: Spawn } | null = null; private hold = 0; onCue: (c: Cue) => void = () => {};
  private debris: { mesh: T.Mesh; v: T.Vector3 }[] = []; private tumble = new T.Vector3();
  sticks: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  wind = new T.Vector3(); gust = new T.Vector3();
  /** What the sensors say, and what is broken. */
  senses!: Senses; damage: Damage = intact(); hurt: Effect = effects(this.damage); private rough = 0; private failsafe = false; private scrapes = 0; /** Percent of battery needed to fly home from here. */ need = 0;
  /** Workshop setup of this drone. Games use the factory setup unless you choose otherwise. */
  setup: Build = stock();
  /** The motors have stopped in the air and the drone is falling: the battery is empty, or a propeller came off. */
  dead = false; cause: 'battery' | 'prop' | 'switch' = 'battery'; private deadFrom = 0; private power = new PowerLog();
  /** After a light crash: it tumbles, lies on its back, or is flipping over again. */
  fallen: { state: 'tumble' | 'rest' | 'turn'; t: number; still: number; push: number; way: T.Vector3; from: T.Quaternion; base: number } | null = null;
  /** Seconds that the picture is still disturbed by a knock. */ jolt = 0; private blow = 0;
  /** Set while recording, because a video cannot change size part way through. */
  keepSize = false; private sharp = 0; private wreckSpin = new T.Quaternion();
  /** How much is drawn. It is chosen when a map is built, and can drop during a flight. */
  quality: Level = 'medium'; detail: Detail = DETAIL.medium; readonly pacer = new Pacer(); private stage!: Stage; private size = [0, 0];
  private acc = 0; private checkAcc = 0; private spin = 0; private lowWarned = 0;
  private seen = new Set<string>(); private chase = new T.Vector3(0, 3, 8); private wreck = 0; private trickCount = 0; private counted = false;
  /** more: this gap was found for the first time. */
  onTrick: (t: Trick, more?: { title: string; text: string }) => void = () => {};
  onLesson: (l: Lesson) => void = () => {};
  onToast: (t: string) => void = () => {};
  onStrike: (s: Strike, n: number) => void = () => {};
  onEnd: (e: End) => void = () => {};
  onLanded: () => void = () => {};
  onMap: () => void = () => {};
  onCool: () => void = () => {};
  onSplit: (text: string, ahead: boolean) => void = () => {};
  /** The graphics chip has lost everything (true), or is back and the picture is whole again (false). */
  onChip: (gone: boolean) => void = () => {}; private losses = 0;

  constructor(readonly canvas: HTMLCanvasElement, private input: Input) {
    this.quality = pickLevel(settings.graphics); playing(this.quality); this.detail = DETAIL[this.quality]; const smooth = this.detail.samples > 0 && !this.detail.effects;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: smooth, powerPreference: 'high-performance' }); this.stage = new Stage(this.renderer, smooth);
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.shadowMap.type = T.PCFShadowMap;
    const g = new T.BoxGeometry(0.03, 0.006, 0.05), m = new T.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6 });
    for (let i = 0; i < 12; i++) { const mesh = new T.Mesh(g, m); mesh.castShadow = true; mesh.visible = false; mesh.scale.setScalar(0.5 + (i % 4) * 0.35); this.debris.push({ mesh, v: new T.Vector3() }); }
    // Once can be bad luck. Losing it again in the middle of a flight means that this is too much for the chip.
    canvas.addEventListener('webglcontextlost', () => { if (!document.hidden && ++this.losses > 1) rememberLimit(LEVELS[Math.max(0, LEVELS.indexOf(this.quality) - 1)], true); this.onChip(true); });
    canvas.addEventListener('webglcontextrestored', () => { repaint(); this.view.bake(this.renderer); this.onChip(false); });
    this.reset();
  }

  /** Builds the chosen map and drone. Nothing happens if they are already there. */
  private build() {
    if (this.needsLoad()) {
      this.quality = pickLevel(settings.graphics); playing(this.quality); this.detail = DETAIL[this.quality]; this.pacer.reset(); this.renderer.shadowMap.enabled = this.detail.shadow > 0; this.resize(this.size[0], this.size[1]);
      Object.assign(L.PILOT, HOME); L.loadMap(plan.map); this.loaded = `${plan.map}.${this.quality}`;
      this.buildings = L.makeBuildings(); this.trees = L.makeTrees(); this.people = L.makePeople(); this.colliders = new ColliderWorld(this.buildings, this.trees);
      if (this.view) { this.scenery?.dispose(); this.scenery = null; for (const o of [this.model?.root, this.ghostModel, ...this.debris.map((d) => d.mesh)]) o?.removeFromParent(); this.view.dispose(); }
      this.view = new WorldView(this.buildings, this.trees, this.people, this.detail, this.renderer);
      for (const d of this.debris) { this.view.scene.add(d.mesh); this.view.finish(d.mesh); }
      this.onMap();
    }
    const own = buildOf(plan.craft); this.setup = plan.event || (settings.factory && plan.mode !== 'free') ? { ...stock(), guards: own.guards } : own; const base = craftOf(plan.craft), add = this.setup.guards && !base.guards; this.craft = tuned(base, this.setup);
    const paint = PAINTS[settings.paint]?.level <= level() ? settings.paint : 0, key = `${this.craft.id}.${paint}.${add}`;
    if (this.modelKey !== key) { if (this.model) { free(this.model.root); this.model.root.removeFromParent(); } this.model = craftModel(this.craft.id, PAINTS[paint].color, add); this.modelKey = key; }
    this.model.root.traverse((o) => (o.userData.moves = true)); this.view.finish(this.model.root); this.view.scene.add(this.model.root);
  }
  /** True when the chosen map or graphics level is not the one that is built. */
  needsLoad() { return this.loaded !== `${plan.map}.${pickLevel(settings.graphics)}`; }

  /** The wreck is still dropping, before the game over screen. */
  get falling() { return this.wreck > 0.35; }
  get crashed() { return !!this.over && this.over.kind !== 'strikes' && this.over.kind !== 'finish'; }
  /** Country rules only apply to free flying. Game modes never use them. */
  get rulesOn() { return settings.rules && plan.mode === 'free'; }
  get training() { return settings.training && plan.mode === 'free'; }
  get beginner() { return settings.beginner && plan.mode === 'free' && !this.isFpv; }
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
    const r = this.run, up = (g: L.Gate) => ({ x: g.x, y: L.terrain(g.x, g.z) + g.y, z: g.z }); if (this.over) return null; if (this.mission) return this.mission.target;
    if (r?.mode === 'race') return r.next < r.course.length ? up(r.course[r.next]) : null;
    if (r?.mode === 'stars') return r.stars.reduce((a, b) => (this.pos.distanceToSquared(b) < this.pos.distanceToSquared(a) ? b : a));
    return this.nextGate ? up(this.nextGate) : null;
  }

  /** mended: how well the last repair went. Without one you start with a new drone. */
  reset(mended: Damage | null = null) {
    this.build(); this.told.clear(); this.nudged = -9; this.need = 0; this.wait = 0; this.replay = null; this.tape.clear(); this.damage = mended ?? intact(); this.showDamage(); this.rough = 0; this.failsafe = false; this.scrapes = 0;
    this.senses = new Senses(this.colliders, this.craft, settings.real && plan.mode === 'free');
    if (settings.region) this.region = region(settings.region);
    this.atom = new Atom(this.isFpv ? undefined : (this.craft as GpsCraft)); this.atom.mode = this.beginner || L.MAP.tight ? 'V' : 'N'; this.atom.free = !this.rulesOn && !this.beginner;
    this.atom.home.set(0, L.terrain(0, 0), 0); this.atom.pos.copy(this.atom.home);
    this.fpv = new Fpv(this.isFpv ? (this.craft as FpvCraft) : undefined); this.fpv.acro = plan.acro; this.fpv.stick = settings.rates; this.tricks = new TrickTracker(); this.inFrame = this.inTunnel = -1; this.close = 0; this.closeAt = -9; this.debris.forEach((d) => (d.mesh.visible = false)); this.fpv.reset(0, L.terrain(0, 0), 0);
    this.referee = new Referee(); this.violations = []; this.over = null; this.wreck = 0; this.paused = false; this.armed = false; this.unlock = 0; this.fallen = null; this.jolt = 0; this.lookDown = false; this.glance.set(0, 0); this.dead = false; this.power = new PowerLog();
    this.zoom = 1; this.flightTime = 0; this.travelled = 0; this.gate = 0; this.lowWarned = 0; this.trickCount = 0; this.counted = false; this.spin = 0; this.acc = 0;
    this.seen.clear(); this.chase.set(0, L.terrain(0, 0) + 2.4, 6);
    const mode = plan.mode; this.taken = []; this.run = null; this.run = mode === 'free' || mode === 'event' ? null : new Run(mode, L.COURSE, () => this.placeStar(), L.MAP.tight ? 0.55 : 1.9); this.stage2(plan.event);
    if (this.ghostModel) { free(this.ghostModel); this.ghostModel.removeFromParent(); } this.ghostModel = null; this.path = []; this.ghost = mode === 'race' ? loadGhost(plan.map, this.craft.id) : null;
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
  /** Sets up an event: what stands there, who takes part, and where the drone starts. */
  private stage2(e: Event | null) {
    this.scenery?.dispose(); this.scenery = null; this.mission = null; this.lost = null; this.hold = 0; let from: { x: number; z: number } = HOME;
    if (e) { this.mission = e.kind === 'lesson' ? makeLesson(e.spec, this.world) : e.kind === 'job' ? makeJob(e.spec, this.world, e.map) : e.kind === 'build' ? new Builder(e.map, (p) => { const n = this.colliders.nearest([p.x, p.y, p.z]); return n ? n.d : 20; }, e.old) : new Race(e.track, this.craft as Quad, e.kind === 'race' ? e.field ?? fieldFor(e) : { pilots: [], marks: [], band: 0, seed: 1, me: e.me, ghosts: e.ghosts.map((g) => ({ name: g.name, color: g.color, way: new Trace(g.run) })) }); if (e.kind === 'race' || e.kind === 'trial') from = { x: this.mission.start.x - Math.sin(this.mission.start.a) * 5 + Math.cos(this.mission.start.a) * 5.5, z: this.mission.start.z + Math.cos(this.mission.start.a) * 5 + Math.sin(this.mission.start.a) * 5.5 }; }
    // You stand next to the start with your controller.
    const dy = L.terrain(from.x, from.z) - L.terrain(HOME.x, HOME.z); Object.assign(L.PILOT, from); this.view.pilot.position.set(from.x - HOME.x, dy, from.z - HOME.z);
    const M = this.mission; this.colliders.setExtra(M instanceof Race ? M.track.gates.flatMap((g) => pipes(g).map(({ a, b }) => ({ t: 'rod' as const, a: [a.x, a.y, a.z] as [number, number, number], b: [b.x, b.y, b.z] as [number, number, number], r: 0.09 * Math.min(1, scaleOf(M.track) * 2), label: g.kind === 'flag' ? 'a flag' : 'a gate' }))) : (M?.solids ?? []).map((q) => ({ t: 'rod' as const, a: [q.a.x, q.a.y, q.a.z] as [number, number, number], b: [q.b.x, q.b.y, q.b.z] as [number, number, number], r: q.r, label: q.label })));
    if (!M) return; this.scenery = viewOf(M, this.detail, Math.max(0.5, this.craft.size), (o) => this.view.finish(o), e!); this.thermal = false; if (this.scenery) { this.view.finish(this.scenery.root); this.view.scene.add(this.scenery.root); } this.place(M.start); this.armed = true;
  }
  /** Puts the drone somewhere, standing or hovering, with everything else at rest. */
  private place(s: Spawn) {
    const y = s.hover ? s.y : Math.max(L.terrain(s.x, s.z), L.isWater(s.x, s.z) ? L.WATER_Y : -99) + s.y; this.dead = false; this.fallen = null; this.damage = intact(); this.showDamage(); this.tricks.drop(); this.debris.forEach((d) => (d.mesh.visible = false));
    if (this.isFpv) { const b = this.fpv.battery; this.fpv.reset(s.x, y, s.z); this.fpv.battery = Math.max(30, b); this.fpv.face(s.a); if (s.hover) { this.fpv.flying = true; this.fpv.hover(); } }
    else { const a = this.atom; a.pos.set(s.x, y, s.z); a.vel.set(0, 0, 0); a.acc.set(0, 0, 0); a.yaw = s.a; a.yawRate = a.pitch = a.roll = 0; a.home.set(s.x, L.terrain(s.x, s.z), s.z); a.phase = s.hover ? 'fly' : 'idle'; }
    this.armed = true; this.was.copy(this.pos); this.turn(this.wasQ); this.wasYaw = this.yaw; const f = new T.Vector3(Math.sin(s.a), 0, -Math.cos(s.a)); this.chase.copy(this.pos).addScaledVector(f, -2).add(new T.Vector3(0, 0.8, 0));
  }
  /** Back to the last gate, by yourself or after a crash. */
  retry() { const M = this.mission, to = M && !M.outcome && M.wait <= 0 && !this.lost && !this.over ? M.back() : null; if (!to) return; this.lost = { t: 0.25, to }; this.jolt = 0.4; }
  /** What events may ask about the map. */
  private world: World = {
    hit: (p, r) => this.colliders.hit([p.x, p.y, p.z], r, this.time), floor: (x, y, z) => this.colliders.support(x, y, z), blocked: (a, b) => this.colliders.blocked([a.x, a.y, a.z], [b.x, b.y, b.z]), wind: this.wind,
    room: (p) => { const n = this.colliders.nearest([p.x, p.y, p.z]); return Math.min(20, n ? n.d : 20, Math.max(0, p.y - L.terrain(p.x, p.z))); },
  };
  /** The camera shows how warm things are. */
  private hot = false; get thermal() { return this.hot; } set thermal(v: boolean) { this.hot = v && !!this.mission?.thermal; this.scenery?.heat?.(this.hot); }
  /** The button that takes photos does the work in some events. True when it did. */
  act(): boolean { const M = this.mission; if (!M?.act || this.over || this.lost) return false; this.cue(M.act(this.flying())); this.wrap(); return true; }
  private cue(l: Cue[]) { for (const c of l) { if (c.sound) sfx(c.sound, c.k); if (c.say) this.onToast(c.say); if (c.big || c.split) this.onCue(c); if (c.home && this.mission) this.place(this.mission.start); } }
  private flying(): Flying { const c = this.camera; return { pos: this.pos, vel: this.vel, q: this.isFpv ? this.fpv.q : this.turn(new T.Quaternion()), yaw: this.yaw, flying: this.airborne, agl: this.agl, sticks: this.sticks, look: c.getWorldDirection(new T.Vector3()) }; }
  /** One step of an event. */
  private play(from: T.Vector3) {
    const M = this.mission; if (!M || this.over) return; const was = M.wait; this.cue(M.step(from, this.flying(), STEP)); if (M.pull) this.vel.addScaledVector(M.pull, STEP * 0.6);
    if (was > 0 && M.wait <= 0) { this.startFlight(); if (!this.isFpv) this.atom.takeoff(); else if (!(this.input.low && plan.acro)) this.fpv.launch(); }
    this.wrap();
  }
  /** An event that is over gets written down and shown. */
  private wrap() {
    const M = this.mission; if (M?.outcome && plan.event && !this.over) {
      const won = settle(plan.event, M.outcome); if (M instanceof Race) { if (plan.event.kind === 'race') learn(plan.event, M.time); won.run = flownOf(M.time, M.splits, M.trace); if (!(plan.event.kind === 'trial' && plan.event.party)) keepRun(plan.event.kind === 'race' ? M.track.id : plan.event.id, plan.event.craft, won.run); } this.earn(won.xp);
      this.over = { kind: 'finish', title: won.title, detail: won.text, lesson: '', strikes: [], won }; this.wreck = 1.6; saveStats();
    }
  }
  private taken: Star[] = [];
  /** A free spot for a star: in the open, above dry land or water, within reach of the drone. */
  private placeStar(): Star {
    const list = L.MAP.spots; if (list) { // chosen places, and never one that has a star already or is right in front of you
      const taken = this.taken = this.taken.filter((s) => this.run?.stars.includes(s) ?? true), far = L.MAP.tight ? 2.5 : 9, room = list.filter(([x, y, z]) => !taken.some((s) => s.x === x && s.y === y && s.z === z) && Math.hypot(x - this.pos.x, y - this.pos.y, z - this.pos.z) > far), [x, y, z] = room[Math.floor(Math.random() * room.length)] ?? list[0], s = { x, y, z }; taken.push(s); return s;
    }
    const reach = 25 + this.craft.pace * 7;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 6.283, d = 10 + Math.sqrt(Math.random()) * reach, x = Math.cos(a) * d, z = Math.sin(a) * d, y = Math.max(L.terrain(x, z), L.WATER_Y) + 2.5 + Math.random() * 11;
      const near = this.colliders.nearest([x, y, z]); if (Math.hypot(x, z - L.PILOT.z) > 6 && (!near || near.d > 2.2) && !this.colliders.blocked([0, L.terrain(0, 0) + 12, 0], [x, y, z])) return { x, y, z };
    }
    return { x: 6 - Math.random() * 12, y: L.terrain(0, 0) + 6, z: -12 };
  }
  private showDamage() { this.hurt = effects(this.damage); this.model.hurt(this.damage); }
  /** Mended on the workbench while it stood on the ground. */
  mend(d: Damage) { this.damage = d; this.showDamage(); }
  /** Where a direction in the world points for the drone: x right, z back. */
  private local(x: number, z: number): [number, number] { const a = this.yaw, c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, -(x * s - z * c)]; }
  earn(xp: number) { const up = addXp(xp); if (up) { const p = PAINTS.find((q) => q.level === up); this.onToast(`Level ${up}!${p ? ` New paint: ${p.name}` : ''}`); sfx('level'); } }
  private finish(id: string) {
    const t = this.tasks.find((q) => q.id === id); if (!t || t.done) return;
    t.done = true; this.earn(15); sfx('done'); this.onToast(`Done: ${t.label}`);
  }

  /** The motors only start once they are unlocked with both sticks, like on a real drone. unlock goes from 0 to 1. */
  armed = false; unlock = 0; private rest = 0;
  arm() {
    if (this.armed || this.over || this.battery < 6) return;
    this.armed = true; this.unlock = 0; this.rest = 0; if (!this.isFpv) { this.atom.home.copy(this.pos); this.atom.phase = 'idle'; }
    sfx('arm'); this.onToast(this.isFpv || this.senses.gnss === 'none' ? 'Motors unlocked' : 'Motors unlocked. Home point updated');
  }
  /** The arm switch of a transmitter. Turned off in the air, an FPV drone drops, just like a real one. */
  disarm() {
    if (!this.armed || this.over || this.dead) return; if (this.airborne) { if (this.isFpv) this.powerOut('switch'); else this.onToast('This drone keeps its motors running until it has landed'); return; }
    this.armed = false; if (!this.isFpv) this.atom.phase = 'ground'; sfx('disarm'); this.onToast('Motors locked');
  }
  private locks(dt: number) {
    if (this.airborne || this.mission) { this.rest = 0; return; }
    if (this.armed) { // on the ground again: an FPV drone gets a moment, so a short touch does not stop it
      if (this.flightTime > 0 && (this.rest += dt) > (this.isFpv ? 4 : 0)) { this.armed = false; sfx('disarm'); this.onToast('Motors locked'); } return;
    }
    const [l, r] = this.input.held, on = l.x > 0.45 && l.y < -0.45 && r.x < -0.45 && r.y < -0.45; if (on && this.unlock === 0 && this.battery < 6) this.onToast('Battery empty. Restart for a fresh one');
    this.unlock = Math.max(0, Math.min(1, this.unlock + (on ? dt / UNLOCK : -dt * 2))); if (this.unlock >= 1) this.arm();
  }

  // Commands from buttons, keys and sticks
  takeoff() {
    if (this.over || this.airborne) return; if (this.fallen) { this.turtle(0, 1); return; }
    if (!this.armed) { this.onToast('Unlock the motors first: pull both sticks down and inwards'); return; }
    if (this.battery < 6) { this.onToast('Battery empty. Restart for a fresh one'); return; }
    if (this.isFpv) this.fpv.launch(); else { if (this.atom.phase === 'ground') this.atom.home.copy(this.atom.pos); this.atom.takeoff(); }
    sfx('go'); this.startFlight();
  }
  private startFlight() { if (!this.counted) { this.counted = true; stats.flights++; saveStats(); } }
  land() { if (this.isFpv) this.onToast('FPV drones have no auto landing. Bring it down with the left stick'); else this.atom.land(); }
  rth() {
    if (this.dead) return;
    if (this.isFpv) { this.onToast(this.craft.maker === 'FPV' ? 'This FPV drone has no GPS, so it cannot fly itself home' : 'Return to home is not simulated for this drone. Fly it back yourself'); return; }
    if (!this.atom.airborne) return;
    if (this.senses.lost) { this.onToast('No signal. The drone does not hear you yet'); return; }
    if (this.atom.phase === 'fly' && this.senses.gnss === 'none') { this.onToast('No GNSS, so it cannot fly home by itself'); return; }
    this.failsafe = false; if (this.atom.phase === 'rth' || this.atom.phase === 'landing') { this.atom.cancel(); this.onToast('Cancelled. You have control'); return; }
    this.atom.returnHome(); sfx('home');
    if ((this.atom.phase as string) === 'rth' && settings.rth < 50) this.onToast('Low return height: it will not steer around obstacles');
  }
  setMode(m: FlightMode) {
    if (this.isFpv) return;
    if (this.beginner && m !== 'V') { this.onToast('Beginner Mode only allows Video Mode'); return; }
    const why = this.atom.setMode(m); if (why) this.onToast(why); else sfx('mode');
  }
  flip(k: Flip) { if (plan.event?.kind === 'lesson') { this.onToast('Here you fly it by hand'); return; } if (this.isFpv && !this.over && !this.dead && !this.paused && this.fpv.flip(k)) sfx('flip'); }
  /** Through a gap. title: its own name, for the gap hunt. */
  private award(name: string, title?: string) {
    const f = title && !plan.unbreakable ? found(plan.map, title) : null, last = f?.now === f?.all; this.gotTrick(this.tricks.award(name), f ? { title: title!, text: last ? `All ${f.all} gaps found!` : `New gap, ${f.now} of ${f.all}` } : undefined);
    if (f) { this.earn(GAP_XP + (last ? ALL_XP : 0)); sfx(last ? 'level' : 'good'); }
  }
  private gotTrick(t: Trick, more?: { title: string; text: string }) {
    this.mission?.trick?.(t);
    stats.tricks++; stats.best = Math.max(stats.best, this.tricks.score); sfx('trick', t.combo); this.onTrick(t, more); this.earn(t.points / 20);
    if (t.points >= 200 && t.name !== 'Close call') this.onCool();
    if (++this.trickCount >= 3) this.finish('trick');
  }
  /** Flying in one side of a concrete building or container tunnel and out of another, or through any other opening. */
  private gaps(p: T.Vector3, from: T.Vector3, dt: number) {
    const f = L.FRAME, high = f.floors * f.floor;
    L.FRAMES.forEach((at, i) => {
      const y = p.y - L.terrain(at.x, at.z), x = p.x - at.x, z = p.z - at.z, side = Math.abs(x) / f.w > Math.abs(z) / f.d ? (x > 0 ? 1 : 2) : z > 0 ? 3 : 4, face = y > high - 0.6 ? 5 : side;
      const inside = Math.abs(x) < f.w / 2 && Math.abs(z) < f.d / 2 && y > 0 && y < high - 0.35;
      if (inside && this.inFrame !== i) { this.inFrame = i; this.entry = face; } else if (!inside && this.inFrame === i) { this.inFrame = -1; if (face !== this.entry) this.award('Building gap', 'Concrete building'); }
    });
    L.TUNNELS.forEach((u, i) => {
      const tx = Math.abs(p.x - u.x) < 3.2, tz = p.z - u.z, on = tx && Math.abs(tz) < 5 && p.y - L.terrain(u.x, u.z) < 5.2;
      if (on && this.inTunnel !== i) { this.inTunnel = i; this.tunnelFrom = Math.sign(tz); } else if (!on && this.inTunnel === i) { this.inTunnel = -1; if (tx && Math.sign(tz) !== this.tunnelFrom) this.award('Container gap', 'Container tunnel'); }
    });
    for (const g of L.MAP.gaps) if (throughGap(g, from, p)) this.award(g.name, g.title ?? g.name);
    // A close call: something solid went past within an arm's length, fast, and you got away with it.
    if (this.close > 0 && (this.close -= dt) <= 0) this.award('Close call');
    else if (this.close <= 0 && this.flightTime - this.closeAt > 3 && this.vel.length() > 9) { const n = this.colliders.nearest([p.x, p.y, p.z]); if (n && n.d < 0.8) { this.close = 0.5; this.closeAt = this.flightTime; } }
  }
  setAcro(v: boolean) { settings.acro = v; this.fpv.acro = plan.acro; }

  photographed() {
    if (this.airborne) this.finish('photo'); const crane = L.CRANES[0]; if (!crane) return;
    const top = new T.Vector3(crane.x - 8, L.terrain(crane.x, crane.z) + crane.h * 0.75, crane.z), d = Math.hypot(this.pos.x - crane.x, this.pos.z - crane.z);
    const p = top.clone().project(this.camera);
    if (this.seat === 'first' && this.airborne && p.z < 1 && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.95 && d > 20 && d < 180 && top.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new T.Vector3())) > 0) this.finish('crane');
  }

  /** The battery is empty, a propeller came off, or the arm switch was turned off, in the air. */
  private powerOut(cause: Game['cause'] = 'battery') {
    this.dead = true; this.cause = cause; this.deadFrom = Math.max(0, this.agl); this.sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
    this.tumble.set((Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random()), (Math.random() - 0.5) * 2, (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random()));
    this.chase.copy(this.camera.position); sfx(cause === 'prop' ? 'crack' : cause === 'switch' ? 'disarm' : 'empty');
  }
  /** No power: gravity, air drag and a slow tumble. */
  private drop(dt: number) {
    const v = this.vel, k = 0.035 * v.clone().sub(this.wind).length(); v.y -= 9.81 * dt; v.addScaledVector(v.clone().sub(this.wind), -k * dt); this.pos.addScaledVector(v, dt);
    if (this.isFpv) this.fpv.q.multiply(new T.Quaternion().setFromEuler(new T.Euler(this.tumble.x * dt, this.tumble.y * dt, this.tumble.z * dt))).normalize();
    else { this.atom.pitch += this.tumble.x * dt; this.atom.roll += this.tumble.z * dt; this.atom.yaw += this.tumble.y * dt; }
  }

  private end(kind: EndKind, title: string, detail: string, lesson: string) {
    if (this.over) return;
    // In an event a crash costs time, and then you go on from the last gate.
    const back = this.mission && !this.mission.outcome ? this.mission.back() : null; if (back) { this.lost = { t: 1.15, to: back }; this.jolt = 1.15; stats.crashes++; sfx(kind === 'water' ? 'splash' : kind === 'person' ? 'thud' : 'crash', 0.7); this.vel.multiplyScalar(-0.25); this.tumble.set(7, 2, 6); if (this.isFpv) this.fpv.thrust = this.fpv.spin = 0; return; }
    const wet = kind === 'water', speed = this.vel.length(); let power: PowerReport | undefined;
    if (this.dead && this.cause === 'prop') { title = 'A propeller came off'; detail = 'The damaged propeller broke away in the air, and the drone fell.'; lesson = 'A chipped propeller only gets worse. Land as soon as you see the warning, and repair it.'; if (kind !== 'person') kind = 'crash'; }
    else if (this.dead && this.cause === 'switch') { title = 'Motors switched off'; detail = 'You turned the arm switch off in the air, so the motors stopped.'; lesson = 'Pilots do this only when a crash cannot be avoided, to protect people and the motors. Keep your fingers off that switch until you have landed.'; if (kind !== 'person') kind = 'crash'; }
    else if (this.dead) {
      const where = wet ? 'landed in the water' : kind === 'person' ? 'hit a person' : kind === 'crash' && detail.startsWith('Your drone hit ') ? detail.slice(11, -1) : 'hit the ground', fell = Math.round(this.deadFrom);
      kind = 'battery'; title = 'Battery empty'; detail = fell < 2 ? `The motors stopped just above the ground, and the drone ${where}.` : `The motors stopped ${settings.imperial ? `${Math.round(fell * 3.281)} ft` : `${fell} m`} up, and the drone ${where}.`;
      power = this.power.report(this.isFpv ? this.craft.pace : Math.min(10, (this.craft as GpsCraft).modes.N.speed), this.craft.minutes, plan.drain); lesson = '';
    }
    this.over = { kind, title, detail, lesson, strikes: this.referee.strikes, power };
    // A crash still counts what you had in a trick or star run. A race has to be finished.
    if (this.run && this.run.mode !== 'race') this.over.result = this.score(this.run);
    if (kind !== 'strikes') { stats.crashes++; sfx(wet ? 'splash' : kind === 'person' ? 'thud' : 'crash', Math.min(1, 0.45 + speed / 22)); this.wreck = CUTSCENE; const broken = !wet && (!this.dead || speed > 3.4);
      if ((broken || wet) && !plan.unbreakable) { const [x, z] = this.local(this.vel.x, this.vel.z), l = Math.max(0.1, speed); this.damage = wreck(this.damage, x / l, z / l, speed, this.craft.guards, wet, Math.random); this.showDamage(); this.over.repair = true; }
      const v = this.vel.clone(), p = this.pos; this.tumble.set(5 + Math.random() * 9, 3, 6 + Math.random() * 8);
      for (const d of this.debris) { d.mesh.position.copy(p); d.mesh.visible = broken; if (!broken) d.mesh.position.x = 1e6; d.v.copy(v).multiplyScalar(0.25 + Math.random() * 0.3).add(new T.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(4)); }
      this.vel.multiplyScalar(-0.22).add(new T.Vector3(0, 1.4, 0));
    } else { sfx('strike'); this.wreck = 0.5; }
    saveStats();
  }

  private score(r: Run): Result {
    const value = r.mode === 'race' ? r.time : r.mode === 'tricks' ? this.tricks.score : r.count, t = targets(r.mode, r.course, this.craft.pace * (L.MAP.pace ?? 1)), old = bestOf(r.mode, plan.map, this.craft.id);
    const counted = !plan.unbreakable && !isTuned(this.setup), won: Medal = counted ? medal(r.mode, value, t) : 0, isBest = counted && record(r.mode, plan.map, this.craft.id, value, won), d = daily();
    const isDaily = counted && won >= 2 && !d.done && d.mode === r.mode && d.map === plan.map && d.craft === this.craft.id;
    if (isDaily) { stats.daily = d.day; stats.dailies++; }
    const xp = counted ? [10, 40, 80, 150][won] + (isBest ? 25 : 0) + (isDaily ? DAILY_XP : 0) + (r.mode === 'stars' ? r.count * 5 : 0) : 0; this.earn(xp);
    if (isBest && r.mode === 'race') saveGhost(plan.map, this.craft.id, { splits: r.splits, path: this.path });
    return { value, medal: won, best: old?.value ?? null, isBest, xp, targets: t, daily: isDaily, counted };
  }
  /** The run ended the good way: the race is finished or the clock ran out. */
  private complete(r: Run) {
    const result = this.score(r), name = { race: 'Race complete', tricks: 'Time is up', stars: 'Time is up', free: '' }[r.mode];
    this.over = { kind: 'finish', title: name, detail: MEDALS[result.medal], lesson: '', strikes: [], result }; this.wreck = 1.2; sfx('medal', result.medal); saveStats();
  }
  private progress(from: T.Vector3) {
    const r = this.run; if (!r || this.over || this.dead) return; const got = r.step(from, this.pos, this.airborne, STEP);
    if (r.mode === 'race' && r.started && r.time >= (this.path.length / GHOST_SIZE) * GHOST_STEP) { const q = this.turn(new T.Quaternion()); this.path.push(this.pos.x, this.pos.y, this.pos.z, q.x, q.y, q.z, q.w); }
    if (r.mode === 'race' && got) { const i = r.splits.length - 1, d = this.ghost && i ? r.splits[i] - this.ghost.splits[i] : null; if (d !== null) this.onSplit(`${d <= 0 ? '-' : '+'}${Math.abs(d).toFixed(2)}`, d <= 0); sfx('ring', i); this.earn(2); }
    if (got === 'star') sfx('star', r.count);
    if (got === 'done') this.complete(r);
  }
  private turn(q: T.Quaternion) { return this.isFpv ? q.copy(this.fpv.q) : q.setFromEuler(new T.Euler(-this.atom.pitch, -this.atom.yaw, -this.atom.roll, 'YXZ')); }
  /** What the guards take before they break, in m/s. */
  get guard() { return guardLimit(this.craft); }
  /**
   * Touching something solid. Guards bounce and slide along it, and wear down. Without them the blades hit first: a brush chips them, anything harder is a crash.
   * Returns false when the drone did not survive.
   */
  private bump(r: number): boolean {
    const p = this.pos, v = this.vel, n = this.colliders.nearest([p.x, p.y, p.z]), away = n ? new T.Vector3(...n.away) : new T.Vector3(); if (away.lengthSq() < 0.5) away.copy(v).multiplyScalar(-1).normalize();
    const into = Math.max(0, -v.dot(away)), [x, z] = this.local(-away.x, -away.z); let soft = 0.4; this.blow = into; this.side.set(x, 0, z);
    if (!plan.unbreakable) {
      const was = Math.min(...this.damage.guards), end = touch(this.damage, x, z, into, this.guard); if (end === 'crash') return false; soft = end === 'nick' ? 0.25 : 0.4;
      if (end === 'nick') { sfx('nick', Math.min(1, into)); this.onToast('The blades touched something'); } else if (end === 'guard') { sfx('crack'); this.onToast('A propeller guard broke, but it saved the drone'); } else if (into > 0.7) sfx('bump', Math.min(1, into / 6));
      if (end !== 'bounce' || was - Math.min(...this.damage.guards) > 0.002) this.showDamage();
    } else if (into > 0.7) sfx('bump', Math.min(1, into / 6));
    p.addScaledVector(away, Math.max(0.01, r - (n?.d ?? 0) + 0.01)); const slide = v.clone().addScaledVector(away, into), along = slide.length(); v.addScaledVector(away, into * (1 + soft));
    // Rubbing along the wall slows it down and turns it towards the side that touches.
    v.addScaledVector(slide, -Math.min(0.3, 0.05 + into * 0.05)); this.scrapes = Math.min(1, Math.max(this.scrapes, 0.25 + along / 12)); const [sx, sz] = this.local(slide.x, slide.z), kick = (x * -sz + z * sx) * 0.4 + (Math.random() - 0.5) * into * 0.4;
    if (this.isFpv) { this.fpv.q.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -kick * 0.08)).multiply(new T.Quaternion().setFromEuler(new T.Euler(-z * into * 0.05, 0, -x * into * 0.05))).normalize(); } else { this.atom.yawRate += kick; this.atom.acc.addScaledVector(away, into * 0.8); }
    this.close = 0; return true;
  }

  private physics(dt: number) {
    if (this.mission && this.mission.wait > 0) return; if (this.mission && !this.isFpv && this.atom.phase === 'ground') this.atom.phase = 'idle';
    if (this.mission?.held) { this.hold = 0.35; return; }
    if (this.lost) { const l = this.lost; if ((l.t -= dt) > 0) { if (this.pos.y > this.colliders.support(this.pos.x, this.pos.y, this.pos.z) + 0.1) this.drop(dt); return; } this.lost = null; this.jolt = 0; this.place(l.to); this.hold = 0.7; sfx('note'); return; }
    // Put back in the air, the drone waits a moment. With a real throttle it waits until that is up.
    if (this.hold > 0) { this.hold -= dt; if (this.isFpv && this.input.low && plan.acro && this.fpv.wanted(this.sticks.throttle) < 7) this.hold = Math.max(this.hold, 0.05); return; }
    const p = this.pos, t = this.time, from = p.clone(), planes = this.view.planes.list, S = this.senses;
    this.rough = Math.max(plan.mode === 'free' || !this.rulesOn ? wake(planes, p.x, p.y, p.z) : 0, this.cloudy * 0.4); blow(this.wind, this.gust, t, p, this.agl, L.roomAt(p.x, p.y, p.z) ? 0 : plan.wind, this.rough); this.scrapes *= Math.exp(-dt * 14);
    const support = this.colliders.support(p.x, p.y, p.z), water = L.isWater(p.x, p.z), ground = water ? Math.max(support, L.WATER_Y) : support;

    if (this.fallen) { this.lie(dt, water); return; }
    this.locks(dt);
    if (this.dead) this.drop(dt);
    else if (this.isFpv) {
      const low = this.fpv.real = this.input.low && this.fpv.acro; if (!this.fpv.flying && this.armed && (low ? this.fpv.wanted(this.sticks.throttle) > 10.2 : this.sticks.throttle > (this.input.low ? 0 : 0.5))) this.takeoff();
      this.fpv.step(this.calm(), dt, this.wind.clone().add(this.gust), plan.drain, this.hurt, Math.max(0, p.y - ground));
      // Past the edge of the training area the signal fades, so the drone is turned back gently.
      const r = Math.hypot(p.x, p.z), edge = this.rulesOn ? 620 : 900; if (r > edge) { this.fpv.vel.x -= (p.x / r) * (r - edge) * dt; this.fpv.vel.z -= (p.z / r) * (r - edge) * dt; }
    } else {
      const s = S.lost ? { throttle: 0, yaw: 0, pitch: 0, roll: 0 } : this.sticks; // without a radio link it does not hear you
      const env: AtomEnv = { ground, wind: this.wind, gust: this.gust, maxHeight: this.limits.height, maxDistance: Math.min(this.rulesOn ? 600 : 900, this.limits.distance), rthHeight: Math.min(settings.rth, this.limits.height), drain: plan.drain, sensitivity: settings.sensitivity, hold: S.hold, near: S.near, compass: S.compass, chill: S.chill, hurt: this.hurt };
      const before = this.atom.airborne; this.atom.step(s, dt, env); if (!before && this.atom.airborne) this.startFlight();
      if (this.atom.notice) { this.onToast(this.atom.notice); this.atom.notice = ''; }
      const g = this.atom.gimbal - this.input.gimbal * settings.gimbalSpeed * dt; this.atom.gimbal = Math.max(-90, Math.min(20, g));
    }
    if (!this.airborne) return;
    if (!this.dead) { this.power.add(this.flightTime, this.battery, Math.hypot(p.x - this.atom.home.x, p.z - this.atom.home.z), Math.max(0, this.agl)); if (this.battery <= 0) this.powerOut(); }

    this.flightTime += dt; this.travelled += this.vel.length() * dt;
    let hit: string | null = null, struck: (typeof planes)[number] | undefined; // fast drones are checked at several points, so they cannot skip through thin wires
    const bits = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.12)), radius = (this.isFpv ? 0.12 : 0.19) * this.craft.size * (this.setup.guards && !this.craft.ducts ? 1.15 : 1);
    for (let i = bits - 1; i >= 0 && !hit && !struck; i--) { const k = i / bits, at: [number, number, number] = [p.x - this.vel.x * dt * k, p.y - this.vel.y * dt * k, p.z - this.vel.z * dt * k]; hit = this.colliders.hit(at, radius, t); struck ??= planes.find((q) => planeDistance(q, ...at) < radius); if (hit || struck) p.set(...at); }
    if (struck) return this.end('crash', '', struck.speed > 1 ? 'Your drone hit an aircraft in flight.' : 'Your drone hit a parked plane.', 'A small drone can break a windscreen or an engine and bring down a plane. Go down and move away as soon as you hear one.');
    if (hit && (this.dead || !this.bump(radius))) { if (this.knock(this.blow, this.side.x, this.side.z)) return; return this.end('crash', 'You crashed', `Your drone hit ${hit}.`, this.advice(hit)); }
    if (p.y - ground < 2.2) {
      const near = (x: number, z: number) => Math.hypot(p.x - x, p.z - z) < 0.42 && p.y - L.terrain(x, z) < 1.95;
      if (near(L.PILOT.x, L.PILOT.z) && this.flightTime > 0.5) return this.end('person', 'You hit yourself', 'Your drone flew into the pilot.', 'Take off and land a few steps away from yourself, with the nose pointing away from you.');
      for (const q of this.people) if (near(q.x, q.z)) { if (this.guard && !this.dead && this.vel.length() < 3 && Math.min(...this.damage.guards) > 0.3) { this.nudge(q.x, q.z); continue; } return this.end('person', 'You hit a person', 'Your drone flew into a pedestrian.', 'Even a small drone can cut skin or injure an eye. If people come close, climb, stop and wait. In real life, help the person first, then report the accident.'); }
    }
    if (this.isFpv && !this.dead) { for (const q of this.tricks.update(this.fpv.rates, this.fpv.upright, p.y, this.fpv.autoFlip, dt)) this.gotTrick(q); this.gaps(p, from, dt); }
    const foot = this.isFpv ? 0.03 : 0.05;
    if (p.y - foot <= ground) {
      if (this.dead) { p.y = ground + foot; return this.end(water && ground <= L.WATER_Y + 0.01 ? 'water' : 'crash', '', '', ''); }
      if (water && ground <= L.WATER_Y + 0.01 && !plan.unbreakable) return this.end('water', L.MAP.sea ? 'Lost at sea' : 'Lost in the water', 'Your drone went into the water.', 'Height is hard to judge over smooth water. Watch the H number and stay above 5 m.');
      const flat = Math.hypot(this.vel.x, this.vel.z), tilt = this.isFpv ? this.fpv.tilt : 0;
      if (-this.vel.y > 3.4 || flat > (this.isFpv ? 4 : 3) || tilt > 0.9) {
        const speed = this.vel.length(), safe = this.guard && speed < this.guard * 1.3 && tilt < 2 && Math.min(...this.damage.guards) > 0.2, rough = !safe && speed < 5.4 && tilt < 0.7 && flat < 4;
        if (plan.unbreakable || safe || rough) {
          if (!plan.unbreakable) { const [x, z] = this.local(this.vel.x, this.vel.z), l = Math.hypot(x, z) > 1.2 ? speed : 1e3; if (safe) touch(this.damage, x / l, z / l, speed * 0.7, this.guard); else { const i = Math.floor(Math.random() * 4); this.damage.props[i] = Math.max(0.2, this.damage.props[i] - 0.18 - Math.random() * 0.2); this.damage.arms[i] = Math.max(0.3, this.damage.arms[i] - Math.random() * 0.2); if (Math.random() < 0.3) this.damage.camera = Math.max(0.3, this.damage.camera - 0.35); this.onToast('Hard landing. Check the drone for damage'); } this.showDamage(); }
          p.y = ground + foot + 0.02; this.vel.set(this.vel.x * 0.7, Math.abs(this.vel.y) * (safe || plan.unbreakable ? 0.45 : 0.2) + (tilt > 0.9 ? 2.5 : 0), this.vel.z * 0.7); if (this.isFpv && tilt > 0.9) this.fpv.level(); sfx(safe ? 'bump' : 'land', Math.min(1, speed / 6)); return;
        }
        { const [x, z] = this.local(this.vel.x, this.vel.z), l = Math.hypot(x, z) || 1; if (this.knock(Math.hypot(this.vel.y, flat * 0.5), flat > 2 ? x / l : 0, flat > 2 ? z / l : 0)) return; }
        return this.end('crash', 'You crashed', `Your drone hit the ground at ${Math.round(this.vel.length() * 3.6)} km/h.`, 'Stop completely before you descend, and slow down for the last few metres.');
      }
      const climbing = this.vel.y > 0 || (!this.isFpv && this.atom.phase === 'takeoff');
      if (!climbing && (this.isFpv ? this.sticks.throttle <= (this.fpv.real ? -0.6 : 0) : this.atom.phase === 'landing' || this.sticks.throttle < -0.1)) this.landed(ground);
      else { p.y = ground + foot + 0.001; if (this.vel.y < 0) this.vel.y = 0; }
    }
  }
  /** Indoors the Assisted mode leans and climbs less, as whoop pilots set theirs up. */
  private calm(): Sticks { const s = this.sticks; return L.MAP.tight && !this.fpv.acro ? { ...s, pitch: s.pitch * 0.58, roll: s.roll * 0.58, throttle: s.throttle * 0.55 } : s; }
  /** Which side of the drone took the last hit: x right, z back. */
  private side = new T.Vector3();
  /** A small FPV drone survives light crashes. It tumbles to a stop, and you can flip it back over. False: this was too much for it. */
  private knock(speed: number, x: number, z: number): boolean {
    const c = this.craft; if (c.kind !== 'fpv' || this.dead || !settings.turtle || speed > c.tough) return false;
    if (!plan.unbreakable) { const fine = scuff(this.damage, x, z, speed / c.tough, c.guards, Math.random); this.showDamage(); if (!fine) return false; }
    const v = this.vel, n = this.colliders.nearest([this.pos.x, this.pos.y, this.pos.z]); if (n && n.d < 0.6) { const away = new T.Vector3(...n.away), into = Math.max(0, -v.dot(away)); v.addScaledVector(away, into * 1.35); this.pos.addScaledVector(away, 0.08); } v.multiplyScalar(0.62);
    this.tumble.set(-z * speed * 1.7 + (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4, -x * speed * 1.7 + (Math.random() - 0.5) * 5); this.tumble.multiplyScalar(Math.min(1, 0.15 + speed / 4));
    this.fpv.flying = false; this.fpv.thrust = this.fpv.spin = 0; this.fallen = { state: 'tumble', t: 0, still: 0, push: 0, way: new T.Vector3(), from: new T.Quaternion(), base: 0 }; this.jolt = 0.35 + speed * 0.03; this.close = 0; this.tricks.drop(); sfx('crash', 0.25 + 0.4 * (speed / c.tough)); return true;
  }
  /** Starts to flip it back over, towards the side the stick points to: x right, y ahead. */
  private turtle(x: number, y: number) {
    const d = this.fallen; if (!d || d.state !== 'rest') return; const l = Math.hypot(x, y) || 1; d.way.set(-y / l, 0, -x / l); d.state = 'turn'; d.t = 0; d.from.copy(this.fpv.q); sfx('spin', 2);
  }
  /** Tumbling, lying still, and flipping over. */
  private lie(dt: number, water: boolean) {
    const d = this.fallen!, p = this.pos, v = this.vel, f = this.fpv, radius = 0.12 * this.craft.size; d.t += dt; this.flightTime += dt;
    const floor = () => Math.max(this.colliders.support(p.x, p.y, p.z), L.terrain(p.x, p.z));
    if (d.state === 'tumble') {
      v.y -= 9.81 * dt; v.multiplyScalar(1 - Math.min(0.5, 0.02 * v.length() * dt)); p.addScaledVector(v, dt); const w = this.tumble.length() * dt; if (w > 1e-6) f.q.multiply(new T.Quaternion().setFromAxisAngle(this.tumble.clone().normalize(), w)).normalize();
      const n = this.colliders.nearest([p.x, p.y, p.z]); if (n && n.d < radius) { const away = new T.Vector3(...n.away), into = -v.dot(away); p.addScaledVector(away, radius - n.d + 0.01); if (into > 0) { v.addScaledVector(away, into * 1.35); this.tumble.multiplyScalar(0.8); if (into > 1.2) sfx('bump', Math.min(1, into / 7)); } }
      if (water && p.y <= L.WATER_Y + 0.02) { this.fallen = null; return this.end('water', L.MAP.sea ? 'Lost at sea' : 'Lost in the water', 'Your drone fell into the water.', 'Electronics and water do not mix. Leave more room when you fly close to it.'); }
      const y = floor() + 0.06, on = p.y <= y; if (on) { p.y = y; if (v.y < -1.1) sfx('bump', Math.min(1, -v.y / 7)); v.y = v.y < -0.7 ? -v.y * 0.36 : 0; v.x *= 1 - Math.min(1, dt * 7); v.z *= 1 - Math.min(1, dt * 7); if (v.y > 0) { this.tumble.multiplyScalar(0.7); this.tumble.x += (Math.random() - 0.5) * 4; } else this.tumble.multiplyScalar(1 - Math.min(1, dt * 9)); }
      d.still = on && v.length() < 0.7 ? d.still + dt : 0; if (d.still < 0.22 && d.t < 5) return;
      d.state = 'rest'; d.t = 0; d.from.copy(f.q); d.base = y; return;
    }
    // Lying there it settles flat, either on its feet or on its back.
    const flat = (over: boolean) => { const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -f.heading); return over ? q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI)) : q; };
    if (d.state === 'rest') {
      const over = new T.Vector3(0, 1, 0).applyQuaternion(d.from).y < 0.1; v.set(0, 0, 0); f.q.copy(d.from).slerp(flat(over), Math.min(1, d.t * 5)); p.y = d.base + (over ? 0.03 * this.craft.size : 0);
      if (!over) { if (d.t > 0.25) this.upright('Still in one piece. Throttle up'); return; }
      const s = this.input.held[1], push = Math.hypot(s.x, s.y); d.push = push > 0.5 ? d.push + dt : 0; if (d.push > 0.12) this.turtle(s.x, s.y); return;
    }
    const k = Math.min(1, d.t / 0.5), e = k * k * (3 - 2 * k); f.q.copy(d.from).multiply(new T.Quaternion().setFromAxisAngle(d.way.clone().applyQuaternion(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI)), Math.PI * e)); p.y = d.base + Math.sin(Math.PI * k) * 0.32; if (k >= 1) this.upright('');
  }
  private upright(say: string) { const f = this.fpv; f.level(); f.touchdown(this.fallen!.base - 0.03); this.fallen = null; this.armed = true; this.rest = 0; sfx('good'); if (say) this.onToast(say); }
  private landed(y: number) {
    if (this.isFpv) this.fpv.touchdown(y); else this.atom.touchdown(y);
    sfx('land', 0.6);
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

  /** The guards touched a person at walking speed: nobody is hurt, but it is still a strike. */
  private nudge(x: number, z: number) {
    const d = Math.hypot(this.pos.x - x, this.pos.z - z) || 0.01, ax = (this.pos.x - x) / d, az = (this.pos.z - z) / d; this.pos.x = x + ax * 0.46; this.pos.z = z + az * 0.46; this.vel.x = ax * 1.8; this.vel.z = az * 1.8; if (this.flightTime - this.nudged < 2) return; this.nudged = this.flightTime; sfx('bump', 0.4);
    this.onToast('You touched a person. The guards kept the blades away'); if (!this.rulesOn) return;
    const s: Strike = { reason: 'contact', violation: { id: 'contact', title: 'Touched a person', text: 'Guards protect skin, but not eyes, and people do not expect a drone to touch them. Keep your distance.', basis: 'law' } }; this.referee.strikes.push(s); sfx('strike'); this.onStrike(s, this.referee.strikes.length);
  }
  private nudged = -9; private cloudy = 0; private told = new Map<string, { level: number; at: number; loud: number }>();
  /** Sensors, warnings, and what the drone does about them by itself. Runs ten times a second. */
  private sense(dt: number) {
    const p = this.pos, a = this.atom, S = this.senses, hx = a.home.x - p.x, hz = a.home.z - p.z, away = Math.hypot(hx, hz), against = away > 1 ? -(this.wind.x * hx + this.wind.z * hz) / away : 0, high = Math.max(0, this.agl), gps = !this.isFpv; this.cloudy = this.view.inCloud(p);
    const need = this.need = gps ? homeNeed({ speed: Math.min(10, (this.craft as GpsCraft).modes.N.speed), minutes: this.craft.minutes }, away, Math.max(0, Math.min(settings.rth, this.limits.height) - a.height), high, against, plan.drain * this.hurt.drain) : 0;
    S.update(dt, { time: this.time, pos: [p.x, p.y, p.z], vel: [this.vel.x, this.vel.y, this.vel.z], agl: high, airborne: this.airborne && !this.dead, water: L.isWater(p.x, p.z), battery: this.battery, mode: gps ? a.mode : 'S', phase: gps ? a.phase : 'fly', wind: Math.hypot(this.wind.x, this.wind.z) + Math.hypot(this.gust.x, this.gust.z) * 0.6, planes: this.view.planes.list, drain: plan.drain, limits: this.limits, height: a.height, away, hurt: this.hurt, damage: this.damage, guards: this.craft.guards, need, inCloud: this.cloudy > 0.45, free: !this.rulesOn, rough: this.rough });
    if (this.dead) return; const now = this.time;
    // Each warning sounds when it starts and when it gets worse. Serious ones repeat.
    for (const w of S.alerts) {
      const t = this.told.get(w.id); if (!t || now - t.at > 6 || w.level > t.level || (w.level === 3 && now - t.loud > 7)) { if (w.level > 1) sfx(w.level === 3 ? 'danger' : 'care'); if (!t || w.level > t.level || now - t.at > 6) speak(w.text); this.told.set(w.id, { level: w.level, at: now, loud: now }); } else { t.at = now; t.level = w.level; }
    }
    if (gps && a.phase === 'fly' && S.lost && S.gone > 3) { this.failsafe = true; if (S.gnss === 'none') a.land(); else a.returnHome(); sfx('home'); this.onToast(S.gnss === 'none' ? 'No signal and no GNSS. Landing' : 'Signal lost. Returning home'); }
    if (this.failsafe && !S.lost) { this.failsafe = false; if (a.phase === 'rth' || a.phase === 'landing') this.onToast('Signal is back. Press H to take over'); }
    if (gps && this.rulesOn && a.phase === 'fly' && !S.lost && S.gnss !== 'none' && this.lowWarned < 1 && this.battery < need + 2 && away > 25) { this.lowWarned = 1; a.returnHome(); sfx('home'); this.onToast('Battery only just enough to fly home. Returning'); }
    // A broken blade keeps getting worse until it comes off.
    const i = this.damage.props.indexOf(Math.min(...this.damage.props)); if (this.airborne && !plan.unbreakable && this.damage.props[i] < 0.45) { this.damage.props[i] -= dt * 0.009 * (0.7 + this.vel.length() / 12); this.hurt = effects(this.damage); if (this.damage.props[i] < 0.14) { this.damage.props[i] = 0; this.showDamage(); this.powerOut('prop'); } }
  }
  private check(dt: number) {
    const p = this.pos; this.sense(dt); if (this.dead) { this.violations = []; return; }
    if (!this.airborne || this.agl < 0.6 || !this.rulesOn) { this.violations = []; this.referee.update([], dt); if (this.rulesOn || !this.airborne || this.agl < 0.6) return; }
    if (this.rulesOn) {
      let ph = Infinity, pa = Infinity;
      for (const q of this.people) { const d = Math.hypot(p.x - q.x, p.z - q.z); ph = Math.min(ph, d); pa = Math.min(pa, Math.hypot(d, p.y - L.terrain(q.x, q.z) - 1)); }
      const v: [number, number, number] = [p.x, p.y, p.z];
      this.violations = evaluate(this.region, {
        x: p.x, z: p.z, agl: this.agl, zones: L.ZONES, personHorizontal: ph, personAny: pa, propertyDistance: this.region.property ? this.colliders.propertyDistance(v) : Infinity,
        pilotDistance: Math.hypot(p.x - L.PILOT.x, p.y - L.terrain(0, 7), p.z - L.PILOT.z), sightBlocked: this.colliders.blocked([L.PILOT.x, L.terrain(L.PILOT.x, L.PILOT.z) + 1.7, L.PILOT.z], v), aircraft: this.senses.aircraft,
      });
      for (const s of this.referee.update(this.violations, dt)) { sfx('strike'); this.onStrike(s, this.referee.strikes.length); }
      if (this.referee.out) {
        const last = this.referee.strikes[this.referee.strikes.length - 1];
        return this.end('strikes', 'Three strikes', last.reason === 'too long' ? `You kept breaking the rules for ${this.region.name} for too long.` : last.reason === 'contact' ? 'You touched a person.' : `You broke the same ${this.region.name} rule too many times.`, last.violation.text);
      }
    }
    if (this.training) this.teach(p);
    if (!this.isFpv) {
      const b = this.atom.battery;
      if (b <= 20 && this.lowWarned < 1) { this.lowWarned = 1; if (this.rulesOn && this.atom.phase === 'fly' && this.atom.homeDistance > 20) { this.atom.returnHome(); this.onToast('Low battery. Returning home'); } else if (!this.rulesOn) this.onToast('Low battery'); }
      if (b <= 7 && this.lowWarned < 2 && this.rulesOn) { this.lowWarned = 2; this.atom.land(); this.onToast('Battery critical. Landing now'); }
    } else if (this.fpv.battery < 20 && this.lowWarned < 1) { this.lowWarned = 1; this.onToast('Low battery. Land now'); }
  }

  private teach(p: T.Vector3) {
    // Teaching cards: each one appears once per flight.
    if (this.rulesOn) for (const q of approaching(this.region, L.ZONES, p.x, p.z)) if (!this.seen.has(q.id)) { this.seen.add(q.id); const r = this.region.zones[q.id]!; this.onLesson({ title: `${q.name} ahead`, text: r.text }); sfx('note'); }
    for (const o of L.MAP.lessons) if (!this.seen.has(o.title) && Math.hypot(p.x - o.x, p.z - o.z) < o.r) { this.seen.add(o.title); this.onLesson(o); break; }
    if (this.isFpv && !this.seen.has('fpv')) { this.seen.add('fpv'); this.onLesson({ title: 'Flying FPV', text: 'With goggles on you cannot watch the sky. Most countries require a spotter standing next to you who can see the drone.' }); }

    if (this.agl > 1 && this.flightTime > 4) this.finish('takeoff');
    if (this.isFpv ? this.agl > 40 : this.agl > 20 && this.atom.gimbal < -85) this.finish('down');
  }

  /** Home screen: the chosen drone hovers in the chosen world. */
  showHome() { this.running = false; this.reset(); this.view.setRun(null); this.view.setRegion(null); this.view.nextGate(-1); this.homeT = 0; }
  private homeT = 0;
  home(dt: number, still: boolean, side: number, high = false) {
    this.homeT += dt; this.time += dt; const t = still ? 0 : this.homeT, [y, turn, dip] = ({ valley: [9, 0.35, 0.09], city: [30, 0.1, 0.09], canyon: [15, 0.12, 0.09], island: [17, -0.35, 0.09], peak: [8, 2.9, 0.09], works: [11, 0.5, 0.09], house: [2.3, 0.3, 0.06] } as const)[plan.map];
    const m = this.model, size = Math.max(0.55, this.craft.size), p = new T.Vector3(0, L.terrain(0, 0) + y + Math.sin(t * 1.1) * 0.02 * size, 0), a = turn + Math.sin(t * 0.11) * 0.42, c = this.camera, upright = side === 0, far = 1.02 * size * (upright ? Math.max(1.1, 0.74 / c.aspect) * (c.aspect > 0.52 ? 1.12 : 1) : 1);
    this.rig.root.visible = false; this.view.pilot.visible = true;
    m.root.visible = true; m.root.position.copy(p); m.root.quaternion.setFromEuler(new T.Euler(Math.sin(t * 0.9) * 0.03, a + 2.45, Math.sin(t * 0.7) * 0.05, 'YXZ')); if (m.gimbal) m.gimbal.rotation.x = 0; m.spin(1, dt); m.lights.forEach((l) => (l.emissiveIntensity = 2.5));
    L.walkPeople(this.people, this.time); c.position.set(p.x + Math.sin(a) * far, p.y + far * dip * 1.9, p.z + Math.cos(a) * far); c.up.set(0, 1, 0); c.fov = 46;
    const right = new T.Vector3(Math.cos(a), 0, -Math.sin(a)), w = Math.tan((c.fov * DEG) / 2) * c.aspect * far * side; c.lookAt(p.clone().addScaledVector(right, -w).setY(p.y - far * (upright ? (high ? 0.25 : c.aspect > 0.52 ? 0.22 : 0.13) : -0.03))); c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.view.update(this.time, dt, p, c.position, new T.Vector3(3, 0, 1.4), null); this.render();
  }

  /** Advance and draw one frame. */
  frame(real: number) {
    const dt = Math.min(real, 0.1), began = performance.now();
    if (this.replay) { const busy = this.exporter; if (busy?.()) return; this.playback(dt); if (!busy) this.adapt(real, began); return; }
    if (this.running && !this.paused) {
      this.time += dt; L.walkPeople(this.people, this.time);
      this.sticks = this.input.read(dt);
      if (!this.over) {
        this.acc += dt;
        while (this.acc >= STEP && !this.over) {
          const from = this.pos.clone(); this.was.copy(from); this.turn(this.wasQ); this.wasYaw = this.yaw; this.acc -= STEP; this.physics(STEP); this.progress(from); this.play(from);
          for (let i = 0; i < L.GATES.length && !this.over; i++) {
            const g = L.GATES[i]; if (!through(g, from, this.pos)) continue;
            if (this.isFpv) this.award('Ring gap', `Ring ${i + 1}`);
            if (this.training && i === this.gate) { this.gate++; sfx('ring', this.gate); this.view.nextGate(this.gate); if (this.gate === L.GATES.length) this.finish('rings'); else this.onToast(`Ring ${this.gate} of ${L.GATES.length}`); }
          }
        }
        if (this.airborne) { stats.seconds += dt; stats.metres += this.vel.length() * dt; }
        this.checkAcc += dt; if (this.checkAcc > 0.1 && !this.over) { this.check(this.checkAcc); this.checkAcc = 0; }
      } else if (this.wreck > 0) { this.wreck -= Math.min(real, 0.5); if (this.crashed) { const left = CUTSCENE - this.wreck; this.fall(dt * (left < 1 ? 0.3 : 1)); } if (this.wreck <= 0) this.onEnd(this.over); }
    }
    if (!this.over) this.wreckSpin.identity();
    const on = this.running && !this.paused && !this.over && !this.dead && !this.lost && (this.fallen ? this.fallen.state === 'turn' : this.airborne || this.armed); if (this.jolt > 0) this.jolt -= dt;
    this.spin += ((on ? 1 : 0) - this.spin) * Math.min(1, dt * 6);
    this.between(); this.pose(dt); this.showGhost(); this.scenery?.show(this.mission!.state, this.over || this.paused ? 0 : STEP - this.acc, this.time, dt, this.camera, this.at); this.film(); this.view.update(this.time, dt, this.at, this.camera.position, this.wind, this.run); this.spot();
    if (this.running && !this.paused && (!this.over || this.wreck > 0)) this.tape.add(this.time, (r) => this.keep(r));
    this.listen(on || (this.running && !this.paused && this.wreck > 0));
    this.fresh = !this.stall(dt); if (this.fresh) this.render(); this.adapt(real, began);
  }
  /** How well the drone's picture arrives, while you look through its camera: 1 is clear, 0 is gone. */
  get picture() { const S = this.senses; return !S.real || this.over || this.dead || this.replay || this.seat !== 'first' || !this.airborne ? 1 : S.lost ? 0 : Math.max(0.05, Math.min(1, (S.signal - 0.09) / 0.25)); }
  /** Its video link is analog, as on most drones that people build themselves. */
  get analog() { return this.isFpv && this.craft.maker !== 'DJI'; }
  /** A digital picture stutters on a weak link and freezes when it is gone. Analog video shows static instead. */
  private wait = 0;
  /** The picture was drawn in this frame. */
  fresh = true;
  private stall(dt: number) {
    const q = this.picture; if (q >= 1 || this.analog) { this.wait = 0; return false; } if (q <= 0) return true;
    if ((this.wait -= dt) > 0) return true; this.wait = (1 - q) * (0.04 + Math.random() * 0.24); return false;
  }
  /** Everything you hear all the time: motors, wind, the place and the planes. */
  private listen(on: boolean) {
    if (!this.running || this.paused) { mix(null); return; } const e = this.camera.position, d = this.pos.clone().sub(e), far = d.length(), inside = this.seat === 'first' && !this.crashed && !this.dead; this.sound(on ? this.spin : this.spin * 0.6, 1, inside ? 0.5 : far, inside || this.seat === 'third' ? 1 : 1 / (1 + this.vel.dot(d) / Math.max(1, far) / 343));
  }
  private sound(on: number, rate: number, far: number, shift: number) {
    const f = this.isFpv, g = this.fpv, a = this.atom, sum = f ? (this.airborne ? Math.max(0.12, g.spin ** 2 * (1 + g.craft.power)) : 0.35) : this.airborne ? 0.95 + a.acc.y * 0.05 + a.acc.length() * 0.03 + this.vel.length() * 0.01 : 0.35, q = this.hurt.shake + (f ? g.wash * 0.8 : 0);
    // Each motor works harder on the side the drone lifts or turns from.
    const motors = CORNERS.map(([x, z], i) => { const tip = f ? -z * g.rates.x * 0.035 - x * -g.rates.z * 0.035 : (z * a.acc.dot(new T.Vector3(Math.sin(a.yaw), 0, -Math.cos(a.yaw))) - x * a.acc.dot(new T.Vector3(Math.cos(a.yaw), 0, Math.sin(a.yaw)))) * 0.02, turn = (i % 2 ? 1 : -1) * (f ? -g.rates.y * 0.03 : a.yawRate * 0.05); return on < 0.03 ? 0 : Math.max(0.05, (sum + tip + turn) * on * (1 + (Math.random() - 0.5) * q * 0.5)); }) as [number, number, number, number];
    const e = this.camera.position, v = new T.Vector3(), planes = this.view.planes.list.filter((p) => p.power > 0).map((p) => { v.set(p.x - e.x, p.y - e.y, p.z - e.z); const d = v.length(), away = ((Math.sin(p.heading) * v.x - Math.cos(p.heading) * v.z) * p.speed) / Math.max(1, d); return { kind: p.kind, far: d, shift: (1 / (1 + away / 343)) * rate, power: p.power }; }).sort((x, y) => x.far - y.far).slice(0, 2);
    const own = this.seat === 'first' && !this.replay ? this.vel.clone().sub(this.wind).length() : this.replay ? 0 : this.vel.length() * (this.seat === 'third' ? 0.35 : 0);
    mix({ motors, pitch: this.craft.pitch * rate, loud: this.craft.loud ?? 1, fpv: f, far, shift, air: on > 0.03 ? own : 0, wind: Math.hypot(this.wind.x, this.wind.z), agl: Math.max(0, e.y - L.terrain(e.x, e.z)), map: plan.map, scrape: this.scrapes, planes, others: (this.scenery?.heard?.(e) ?? []).sort((x, y) => x.far - y.far).slice(0, 2).map((o) => ({ ...o, shift: o.shift * rate })) });
  }
  /** Measures how long the device works on this picture, until the graphics chip is done. The time between two pictures also depends on the screen and on battery savers. */
  private clock(began: number) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!done) return; gl.flush();
    const look = () => { if (gl.isContextLost()) return; const ms = performance.now() - began; if (ms < 60 && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED) { setTimeout(look, 1); return; } this.pacer.worked(ms); gl.deleteSync(done); };
    setTimeout(look, 1);
  }
  /** Follows how long frames take: first the resolution goes down, then the level. Both come back when there is room. */
  private adapt(real: number, began: number) {
    if (this.keepSize) return; if (this.fresh && this.pacer.curious(real)) this.clock(began); const auto = settings.graphics === 'auto', i = LEVELS.indexOf(this.quality);
    if (this.pacer.add(real)) this.resize(this.size[0], this.size[1]); cap.fps = this.pacer.held ? Math.round(this.pacer.fps) : 0;
    if (auto && this.pacer.calm > 50) tryHigher(this.quality);
    if (auto && this.pacer.sink && i > 0) { const next = LEVELS[i - 1]; /* one step at a time: a stall that looks hopeless must not drop a fast computer to Low */ rememberLimit(next); this.view.lighten(DETAIL[next]); this.detail = { ...DETAIL[next], shadow: this.detail.shadow, world: this.detail.world }; this.quality = next; playing(next); this.pacer.reset(0.85); this.resize(this.size[0], this.size[1]); }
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
    this.debris.forEach((d, i) => { const o = F.bits + i * 6; if (d.mesh.visible) d.mesh.position.toArray(r, o); else r[o] = 1e6; r[o + 3] = d.mesh.rotation.x; r[o + 5] = d.mesh.rotation.z; }); if (this.mission) r.set(this.mission.state, F.event);
  }
  /** Starts a replay of the last few seconds. The flight waits until endReplay. */
  startReplay(seconds: number, cam: ReplayCam, speed: number) { const to = this.tape.end, from = Math.max(this.tape.start, to - seconds); this.replay = { from, to, t: from, speed, cam, playing: true, loop: true }; this.track.set(1e9, 0, 0); }
  endReplay() { this.replay = null; this.exporter = null; if (this.sharp) this.setSharp(0); this.track.set(1e9, 0, 0); this.debris.forEach((d) => (d.mesh.visible = this.crashed && d.mesh.position.x < 1e5)); }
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
    if (this.scenery) { const e = this.mission!.state.slice(); e.forEach((_, i) => (e[i] = a[F.event + i] + (b[F.event + i] - a[F.event + i]) * k)); this.scenery.show(e, 0, R.t, dt * R.speed, c, p); }
    this.rig.root.visible = false; this.view.pilot.visible = c.position.distanceTo(this.eyes) > 0.5; c.updateProjectionMatrix(); L.walkPeople(this.people, R.t); this.view.update(R.t, dt * R.speed, p, c.position, this.wind, this.run && Object.assign(Object.create(this.run) as Run, { next: a[F.next] })); this.sound(R.playing ? a[F.spin] : 0, R.speed, c.position.distanceTo(p), 1); this.render();
  }
  /** Pulls a camera towards the drone until nothing solid is in between. */
  private clear(p: T.Vector3, at: T.Vector3) {
    const out = p.clone(); for (let i = 1; i <= 12; i++) { const q = p.clone().lerp(at, i / 12); if (i > 3 && (this.colliders.hit([q.x, q.y, q.z], 0.22, -99) || q.y < L.terrain(q.x, q.z) + 0.15)) break; out.copy(q); } return out;
  }

  /** Draws another scene, like the workbench, with the same picture quality. */
  draw(scene: T.Scene, camera: T.PerspectiveCamera, exposure: number) { this.renderer.toneMappingExposure = exposure; this.stage.render(scene, camera, this.detail); }
  render() { this.renderer.toneMappingExposure = 0.62 * this.exposure * this.adapted(); this.stage.render(this.view.scene, this.camera, this.detail, this.isFpv && this.seat === 'first' && this.running && !this.over && !this.dead && !this.replay ? 0.16 : 0, this.thermal && this.seat === 'first' && !this.replay); }

  /** Cameras turn up the brightness indoors, and need a moment for it. */
  private bright = 1; private brightAt = 0;
  private adapted() {
    if (!L.MAP.rooms.length) return 1; const c = this.camera.position, now = performance.now(), dt = Math.min(0.1, (now - this.brightAt) / 1000), inside = L.roomAt(c.x, c.y, c.z); this.brightAt = now;
    this.bright += ((inside ? 1.55 : 1) - this.bright) * (1 - Math.exp(-dt * 2.6)); return this.bright;
  }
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
      const floor = L.terrain(this.chase.x, this.chase.z) + 0.25; c.position.copy(this.chase); if (c.position.y < floor) c.position.y = floor; if (L.MAP.parts.length) c.position.copy(this.clear(p, c.position));
      c.up.set(0, 1, 0); c.lookAt(p.x + Math.sin(yaw) * 1.5, p.y + 0.12, p.z - Math.cos(yaw) * 1.5);
    } else if (this.seat === 'second') { this.pilotEyes(dt); }
    else { this.droneEye(c); }
    if (this.seat !== 'first' || this.crashed || this.dead) { const far = this.seat === 'second' && !this.watching ? 1 - 0.35 * Math.min(1, Math.max(0, p.distanceTo(this.eyes) - 15) / 90) * (1 - this.down) : 1; c.fov = (2 * Math.atan(0.52 * far * (this.seat === 'second' && c.aspect < 1 ? 1.25 : 1))) / DEG; }
    this.rig.root.visible = this.seat === 'second' && !this.watching; this.view.pilot.visible = !this.rig.root.visible; c.near = L.MAP.tight ? 0.035 : this.seat === 'second' && !this.watching ? 0.05 : this.seat === 'first' && !this.watching ? (this.craft.size < 0.5 ? 0.05 : 0.08) : 0.15; c.updateProjectionMatrix();
  }
  /** Degrees the camera looks up. In a house you fly slowly, so it looks up less, or you would only see the ceiling. */
  get tilt() { return settings.camTilt * (L.MAP.tight ? 0.4 : 1); }
  /** Puts a camera where the drone's own camera is. */
  private droneEye(c: T.PerspectiveCamera) {
    const p = this.at, zoom = this.zoom; c.up.set(0, 1, 0);
    if (this.isFpv) {
      c.quaternion.copy(this.atQ).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), this.tilt * DEG));
      const near = Math.min(1, this.craft.size); c.position.set(0, 0.06 * near, -0.085 * near).applyQuaternion(this.atQ).add(p); if (this.fallen) c.position.y = Math.max(c.position.y, L.terrain(c.position.x, c.position.z) + 0.14);
    } else {
      // The gimbal hangs under the nose and stays level.
      c.position.set(p.x + Math.sin(this.atYaw) * 0.12, p.y + 0.055, p.z - Math.cos(this.atYaw) * 0.12);
      c.rotation.set(this.atom.gimbal * DEG, -this.atYaw, 0, 'YXZ');
    }
    // Bent blades and rough air shake the picture. A gimbal takes most of it away.
    const q = this.airborne && !this.over ? (this.hurt.shake + this.rough * 0.35) * (this.isFpv ? 1 : 0.5) : 0, w = this.time; if (q > 0.02) c.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(Math.sin(w * 83) * 0.0035 * q + Math.sin(w * 131 + 1) * 0.002 * q, Math.sin(w * 97 + 2) * 0.002 * q, Math.sin(w * 71 + 4) * 0.004 * q)));
    c.fov = (2 * Math.atan((this.isFpv ? Math.tan((settings.fov / 2) * DEG) * (9 / 16) : lensTan(this.craft.lens) / zoom) * Math.max(1, (16 / 9) / c.aspect))) / DEG;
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
  /** Photos and saved replays get their own number of pixels, so they stay sharp where the game draws fewer to stay smooth. 0: back to the screen. */
  setSharp(pixels: number) { this.sharp = pixels; this.resize(this.size[0], this.size[1]); }
  /** Pixels in a saved replay. */
  get filmSize() { return Math.min(1920 * 1080, Math.max(1280 * 720, this.detail.pixels)); }
  /** A photo of what is on the screen right now. */
  photo() {
    const c = this.canvas, want = Math.min(2560 * 1440, Math.max(1920 * 1080, this.detail.pixels)), more = !this.keepSize && c.width * c.height < want * 0.8; if (more) this.setSharp(want); if (!more || !this.running) this.render();
    const shot = new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92)); if (more) this.setSharp(0); return shot;
  }
  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.size = [w, h];
    const ratio = this.sharp ? Math.sqrt(this.sharp / (w * h)) : Math.min(Math.min(devicePixelRatio, this.detail.ratio), Math.sqrt(this.detail.pixels / (w * h))) * (this.keepSize ? 1 : this.pacer.scale); this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.running) this.render(); // resizing blanks the picture, so redraw before it is shown
  }
}
