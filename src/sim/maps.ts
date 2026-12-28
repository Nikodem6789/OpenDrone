// Every place you can fly, as plain data. Units are metres, y is up, north is -z, and home is the origin.
import { fbm, noise, rng, segDist, smooth } from './noise';
import { CIRCLE, inZone, type Zone } from './zones';
import { AIRPORT } from './traffic';
import type { Part } from './parts';
import { works } from './works';
import { house } from './house';

export type MapId = 'valley' | 'city' | 'canyon' | 'island' | 'peak' | 'works' | 'house';
export interface Building {
  x: number; z: number; w: number; d: number; h: number; roof: number; color: number;
  /** The airport draws its own buildings. The shape says what the drone can hit. */ own?: 'hall' | 'tower' | 'hangar';
}
export interface Tree { x: number; z: number; y: number; h: number; r: number; pine: boolean; tint: number; kind: 'leaf' | 'pine' | 'palm' | 'cactus' }
/** A ring. y is its height above the ground and a is the heading you fly through it. */
export interface Gate { x: number; y: number; z: number; r: number; a: number }
export interface Block { x: number; y: number; z: number; w: number; h: number; d: number; color: number; glow?: boolean; label?: string }
export interface Arch { x: number; z: number; a: number; span: number; h: number; r: number }
export interface Spire { x: number; z: number; r: number; h: number; kind: 'rock' | 'ice' | 'lighthouse' }
/** An opening worth points: an ellipse for arches, a rectangle for the rest. y0 is above the ground. */
export interface Gap { x: number; z: number; a: number; y0: number; rx: number; ry: number; arch: boolean; name: string; /** It lies flat, and you fall through it. */ down?: boolean; /** What it is called in the gap hunt, when the map has several of a kind. */ title?: string }
export interface Spot { x: number; z: number }
/** A room and what lights it: lamps, and windows with the way they face into the room. */
export interface Room { box: [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number]; lights: { x: number; y: number; z: number; color: number; power: number; way?: [number, number] }[]; /** Share of the daylight that gets in everywhere. */ day: number }
export interface Lesson { x: number; z: number; r: number; title: string; text: string }
/** x1 z1 x2 z2 width. Roads narrower than 5 m are footpaths. */
export type Road = [number, number, number, number, number];
export interface Person { x: number; z: number; ax: number; az: number; bx: number; bz: number; speed: number; phase: number; crowd: boolean; tint: number; heading: number }
export interface Look {
  horizon: number; zenith: number; stars: number;
  /** Clouds: how many on the whole sky, height of their flat bottoms, size and how tall they grow in metres. low adds a layer around the slopes, outside a hole. */
  clouds: { count: number; base: number; size: number; tall: number; /** How dark their shadows are. */ shade?: number; /** Light from the sky on the clouds. */ dim?: number; low?: { count: number; base: number; size: number; hole: number } };
  /** Distance in metres at which the haze gets thick. */
  haze: number;
  sun: number; sunPower: number; sunDir: [number, number, number]; ambient: [number, number, number];
  floor: number; water: number; grass: boolean;
}
export interface MapDef {
  id: MapId; name: string; blurb: string; look: Look; sea: boolean;
  /** Air temperature in degrees Celsius. */ air: number; /** Too dark for simple vision sensors. */ dark?: boolean; /** Snow has nothing on it for a sensor to hold on to. */ snow?: boolean;
  height(x: number, z: number): number;
  /** 1 where the hills are kept low, so that planes can fly in. */
  low?(x: number, z: number): number;
  /** Slides each row of the ground grid sideways, so it can follow a bend. */
  bend?(z: number): number;
  zones: Zone[]; lake: { x: number; z: number; rx: number; rz: number } | null;
  gates: Gate[]; course: [number, number, number][];
  poles: { x: number; z: number; h: number }[];
  cranes: { x: number; z: number; h: number; jib: number; back: number }[];
  masts: { x: number; z: number; h: number; guy: number }[];
  pylons: { x: number; z: number; h: number }[];
  turbines: { x: number; z: number; h: number; blade: number }[];
  frames: Spot[]; tunnels: Spot[]; arches: Arch[]; spires: Spire[]; blocks: Block[]; gaps: Gap[]; roads: Road[];
  cars: [number, number, number][]; lessons: Lesson[];
  /** Everything that is built from boxes, pipes and rods. Heights are absolute, so the ground below should be level. */
  parts: Part[]; /** Rooms, as x0, x1, y0, y1, z0, z1: no wind in there, and light from lamps and windows. */ rooms: Room[];
  /** Small and full of things: closer shadows, a closer camera, shorter grass. */ tight?: boolean;
  /** Radius of the race rings, and how fast they can be flown compared with open country. */ ring?: number; pace?: number;
  /** Where nothing grows. */ bare?(x: number, z: number): boolean;
  /** Good places for stars. Without them they turn up anywhere. */ spots?: [number, number, number][];
  buildings(): Building[];
  trees(add: (x: number, z: number, kind: Tree['kind'], size?: number) => void, r: () => number): void;
  people(walk: (ax: number, az: number, bx: number, bz: number) => void, r: () => number): void;
}
const none = { sea: false, lake: null, gates: [], poles: [], cranes: [], masts: [], pylons: [], turbines: [], frames: [], tunnels: [], arches: [], spires: [], blocks: [], gaps: [], roads: [], cars: [], lessons: [], parts: [], rooms: [], buildings: () => [], people: () => {} };
const DAY: Look = {
  horizon: 0x8cadc7, zenith: 0x17408f, clouds: { count: 88, base: 330, size: 150, tall: 1 }, haze: 2500, stars: 0, sun: 0xfff0d8, sunPower: 3.7, sunDir: [0.55, 0.62, 0.4], ambient: [0xcfe4ff, 0x5b6640, 0.75],
  floor: 0x4d5f38, water: 0x1f5566, grass: true,
};

// ---- Training Valley -------------------------------------------------------
const vz: Zone[] = [
  { id: 'airfield', name: 'Airfield', shape: 'rect', x: -50, z: 402, hw: 460, hd: 84 }, { id: 'town', name: 'Town', shape: 'rect', x: 290, z: -25, hw: 88, hd: 118 },
  { id: 'event', name: 'Open-air concert', ...CIRCLE(150, -215, 35) }, { id: 'restricted', name: 'Power station', ...CIRCLE(-290, -250, 60) },
  { id: 'emergency', name: 'Emergency scene', ...CIRCLE(-170, 230, 50) }, { id: 'park', name: 'Lake national park', ...CIRCLE(-330, 90, 130) },
];
const vLake = { x: -330, z: 90, rx: 110, rz: 80 };
/** 1 in the middle of a zone, falling to 0 past its edge: used to level the ground there. */
const level = (q: Zone, pad: number, x: number, z: number) => q.shape === 'rect'
  ? 1 - smooth(0, pad, Math.max(Math.abs(x - q.x) - q.hw, Math.abs(z - q.z) - q.hd))
  : 1 - smooth(q.r * 0.75, q.r + pad, Math.hypot(x - q.x, z - q.z));
/** Woods on the hills around a map: thick patches with clearings between them. */
export type Woods = typeof woods;
const woods = (add: (x: number, z: number, kind: Tree['kind'], size?: number) => void, r: () => number, n: number, from: number, to: number, pines: number) => {
  for (let i = 0; i < n; i++) { const a = r() * 6.283, q = Math.sqrt(from * from + r() * (to * to - from * from)), x = Math.cos(a) * q, z = Math.sin(a) * q, k = noise(x / 130 + 31, z / 130) * 0.7 + noise(x / 37, z / 37 + 9) * 0.3; if (k > 0.47) add(x, z, r() < pines + (k > 0.62 ? 0.25 : -0.15) ? 'pine' : 'leaf', 0.85 + r() * 0.5); }
};
const dip = (l: { x: number; z: number; rx: number; rz: number }, h: number, x: number, z: number) => {
  const d = Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz); return h * smooth(0.95, 1.5, d) - 7 * (1 - smooth(0.7, 1.04, d));
};
const hillsAround = (x: number, z: number, r: number) => smooth(560, 850, r) * (25 + 90 * fbm(x / 170 + 5, z / 170 + 5));

/** A gap in the hills for planes on their way in and out. */
const glide = (z: number) => 1 - smooth(70, 270, Math.abs(z - AIRPORT.z));
const valley: MapDef = {
  ...none, id: 'valley', air: 18, name: 'Training Valley', blurb: 'Rings, a crane, wires, a town and an airfield', look: DAY, zones: vz, lake: vLake,
  height(x, z) {
    const r = Math.hypot(x, z), north = smooth(-310, -620, z) * (30 + 95 * fbm(x / 170 + 5, z / 170 + 5));
    const flat = Math.max(level(vz[0], 60, x, z), level(vz[1], 60, x, z), level(vz[2], 40, x, z), level(vz[3], 40, x, z), level(vz[4], 30, x, z));
    return dip(vLake, Math.max(north, hillsAround(x, z, r) * (1 - 0.95 * glide(z))) + fbm(x / 90, z / 90) * 5 * smooth(70, 260, r) * (1 - Math.max(flat, 0.8 * glide(z))), x, z);
  },
  low: (_, z) => glide(z),
  gates: [{ x: 0, y: 3, z: -40, r: 2.2, a: 0 }, { x: 7, y: 5, z: -68, r: 2, a: 0 }, { x: -6, y: 8, z: -96, r: 1.8, a: 0 }, { x: 6, y: 12, z: -124, r: 1.6, a: 0 }, { x: 0, y: 6, z: -152, r: 1.4, a: 0 }],
  course: [[22, 4, -18], [58, 12, -42], [105, 12, -58], [138, 13, -105], [108, 16, -150], [40, 14, -180], [-22, 12, -165], [-52, 10, -118], [-42, 8, -60], [-55.5, 7.5, 16], [-55.5, 7.5, 64], [-15, 7, 78], [34, 5, 72], [52, 2.8, 56], [52, 2.8, 20], [24, 4, 2]],
  poles: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 38 + (i % 2 ? 4 : -4), z: -20 - i * 12, h: 7 })),
  cranes: [{ x: 95, z: -95, h: 46, jib: 38, back: 12 }], masts: [{ x: -95, z: -60, h: 58, guy: 26 }],
  pylons: [{ x: -205, z: -115, h: 26 }, { x: -70, z: -215, h: 26 }, { x: 65, z: -300, h: 26 }], turbines: [{ x: -45, z: -355, h: 48, blade: 19 }, { x: 70, z: -372, h: 48, blade: 19 }],
  frames: [{ x: -60, z: 40 }], tunnels: [{ x: 52, z: 38 }],
  roads: [[-195, 95, 245, 95, 4], [245, 95, 245, -140, 7], [310, 95, 310, -140, 7], [205, -65, 375, -65, 7], [205, 15, 375, 15, 7], [150, 95, 60, 306, 6], [20, 306, 104, 306, 6], [-170, 95, -170, 260, 6]],
  cars: [[240, -90, 0xb23a35], [313, -30, 0x3a6fb2], [248, 40, 0xe2e2df], [307, 60, 0x4b4f55], [30, 312, 0xe2e2df], [38, 312, 0x3a6fb2], [88, 312, 0x8a2f2a], [78, 347, 0xf0b429], [-20, 349, 0xf2f2ee]],
  lessons: [
    { x: 85, z: -95, r: 62, title: 'Crane ahead', text: 'The arm reaches 38 m sideways and a thin cable hangs from it. Go around the whole crane, never under the arm.' },
    { x: -95, z: -60, r: 50, title: 'Radio mast ahead', text: 'Thin support wires run from the mast to the ground. You will not see them on camera. Stay 30 m away.' },
    { x: -70, z: -215, r: 75, title: 'Power lines ahead', text: 'Wires almost vanish on camera. Find the pylons, then cross above the top of a pylon.' },
    { x: 12, z: -355, r: 85, title: 'Wind turbines ahead', text: 'Blade tips move fast and the air behind them is rough. Keep well clear of the whole circle.' },
    { x: -330, z: 90, r: 135, title: 'Flying over water', text: 'Water can confuse the downward sensors and there is nowhere to land. Stay above 5 m and keep battery in hand.' },
    { x: -118, z: 150, r: 95, title: 'Trees ahead', text: 'Trees hide thin branches and block your view of the drone. Fly above the tallest tree.' },
    { x: 38, z: -50, r: 34, title: 'Slalom poles', text: 'Weave between the poles slowly. Look where you want to go, not at the pole.' },
  ],
  buildings() {
    const r = rng(11), out: Building[] = [], walls = [0xd9cbb3, 0xc7a98a, 0xb7705a, 0xe4ded2, 0xa9b0b4, 0xcdbb94];
    for (const x of [222, 268, 288, 333, 355]) for (const z of [-128, -105, -84, -44, -22, -4, 36, 57, 78]) {
      const tall = r() > 0.8;
      out.push({ x, z, w: 11 + r() * 5, d: 10 + r() * 4, h: tall ? 16 + r() * 16 : 5 + r() * 4, roof: tall ? 0 : 3 + r() * 1.5, color: walls[Math.floor(r() * walls.length)] });
    }
    const own = (b: { x: number; z: number; w: number; d: number; h: number }, kind: Building['own']): Building => ({ ...b, roof: 0, color: 0xffffff, own: kind });
    out.push(own(AIRPORT.terminal, 'hall'), own(AIRPORT.fire, 'hall'), own(AIRPORT.tower, 'tower'), ...AIRPORT.hangars.map((h) => own(h, 'hangar')), { x: -290, z: -250, w: 36, d: 24, h: 15, roof: 0, color: 0xb8b8b2 }, { x: 12, z: 48, w: 9, d: 7, h: 4, roof: 2.4, color: 0x9b6b48 });
    return out;
  },
  trees(add, r) {
    const put = (x: number, z: number) => add(x, z, z < -240 || r() > 0.6 ? 'pine' : 'leaf');
    for (let i = 0; i < 260; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 62; put(-118 + Math.cos(a) * q * 1.2, 150 + Math.sin(a) * q * 0.7); }
    for (let i = 0; i < 260; i++) put(-200 + r() * 400, -420 + r() * 150);
    for (let i = 0; i < 620; i++) { const x = (r() - 0.5) * 1300, z = (r() - 0.5) * 1300; if (noise(x / 80, z / 80) > 0.45) put(x, z); }
    woods(add, r, 3200, 480, 1090, 0.62);
  },
  people(walk, r) {
    for (let i = 0; i < 12; i++) { const a = -190 + r() * 390; walk(a, 95 + (r() - 0.5) * 3, a + 30 + r() * 40, 95 + (r() - 0.5) * 3); }
    for (let i = 0; i < 20; i++) { const x = (i % 2 ? 245 : 310) + (r() > 0.5 ? 4.6 : -4.6), z = -130 + r() * 170; walk(x, z, x, z + 30 + r() * 30); }
    for (let i = 0; i < 10; i++) { const z = (i % 2 ? -65 : 15) + 4.6, x = 208 + r() * 110; walk(x, z, x + 40, z); }
  },
};

// ---- Dusk City -------------------------------------------------------------
const river = { x: 0, z: 190, rx: 460, rz: 55 };
const COLS = [-210, -150, -90, -30, 30, 90, 150, 210], ROWS = [-110, -170, -230, -290, -350, -410];
const plaza = (x: number, z: number) => Math.abs(x) === 30 && z === -230;
const bridge = (x: number, z: number, y: number): Block[] => [0, 9].map((k) => ({ x, z, y: y + k, w: 30, d: 5, h: 1.6, color: 0x6e7f92, label: 'a footbridge' }));
const bridgeGap = (x: number, z: number, y: number, title: string): Gap => ({ x, z, a: 0, y0: y + 5.3, rx: 13, ry: 3.6, arch: false, name: 'Bridge gap', title });
const BRIDGES: [number, number, number, string][] = [[60, -170, 20, 'East bridge'], [-60, -290, 17, 'Middle bridge'], [0, -350, 26, 'North bridge'], [-120, -170, 24, 'West bridge'], [120, -350, 19, 'North east bridge']];
const city: MapDef = {
  ...none, id: 'city', air: 15, dark: true, name: 'Dusk City', blurb: 'Towers, footbridges and neon to weave through', lake: river,
  look: { horizon: 0xe08a62, zenith: 0x1b1f55, clouds: { count: 80, base: 390, size: 175, tall: 0.8, shade: 0.4, dim: 0.5 }, haze: 1700, stars: 0.35, sun: 0xffa877, sunPower: 2.1, sunDir: [-0.62, 0.42, 0.66], ambient: [0x9aa6e6, 0x5a4a56, 1.25], floor: 0x3a3440, water: 0x243a5c, grass: true },
  zones: [{ id: 'town', name: 'City centre', shape: 'rect', x: 0, z: -262, hw: 245, hd: 185 }, { id: 'event', name: 'Street party', ...CIRCLE(0, -226, 30) }, { id: 'restricted', name: 'Government building', ...CIRCLE(210, -110, 42) }, { id: 'emergency', name: 'Emergency scene', ...CIRCLE(-190, 40, 45) }],
  height: (x, z) => dip(river, hillsAround(x, z, Math.hypot(x, z)), x, z),
  course: [[0, 5, -30], [0, 9, -85], [0, 13, -145], [8, 15, -192], [60, 17, -200], [112, 19, -204], [120, 21, -260], [114, 20, -314], [60, 18, -320], [0, 16, -320], [-56, 14, -314], [-60, 14, -262], [-112, 13, -256], [-120, 12, -200], [-120, 9, -140], [-116, 7, -72], [-58, 5, -42], [-14, 4, -14]],
  cranes: [{ x: 275, z: -20, h: 60, jib: 38, back: 12 }], frames: [{ x: -62, z: 38 }], tunnels: [{ x: 56, z: 42 }],
  blocks: [
    ...BRIDGES.flatMap(([x, z, y]) => bridge(x, z, y)),
    ...([[-12.6, -110, 22, 0xff2e88], [-12.6, -170, 30, 0x21d4ff], [12.6, -110, 34, 0xffb020], [-72.6, -230, 26, 0x8a5bff], [72.6, -290, 30, 0x21d4ff], [47.4, -110, 18, 0x35e08a], [-107.4, -290, 24, 0xff2e88], [107.4, -230, 30, 0xffb020], [12.6, -290, 20, 0xff4a3d]] as const).map(([x, z, y, color]) => ({ x, z, y, w: 0.6, d: 7, h: 14, color, glow: true, label: 'a neon sign' })),
  ],
  gaps: BRIDGES.map(([x, z, y, title]) => bridgeGap(x, z, y, title)),
  roads: [...[-180, -120, -60, 0, 60, 120, 180].map((x): Road => [x, -62, x, -440, 11]), ...[-80, -140, -200, -260, -320, -380].map((z): Road => [-240, z, 240, z, 9]), [-260, -62, 260, -62, 11], [-250, 70, 250, 70, 4]],
  cars: [[-3, -95, 0xb23a35], [3, -160, 0xe2e2df], [63, -120, 0x3a6fb2], [57, -240, 0xf0b429], [-63, -190, 0x4b4f55], [-117, -300, 0xe2e2df], [123, -150, 0xf0b429], [117, -280, 0xb23a35], [-40, -62, 0x3a6fb2], [90, -62, 0xe2e2df]],
  lessons: [{ x: 0, z: -110, r: 60, title: 'Between tall buildings', text: 'Towers block GPS and the control signal, and wind funnels hard down the streets. Real drones often drift here.' }, { x: 265, z: -20, r: 62, title: 'Crane ahead', text: 'The arm reaches 38 m sideways and a thin cable hangs from it. Go around the whole crane, never under the arm.' }],
  buildings() {
    const r = rng(23), out: Building[] = [], walls = [0x8d96a3, 0xb7a58e, 0x9a7f74, 0xa8b2ba, 0x74808e, 0xc2b8a8];
    // Buildings next to the main street all reach the same line, so signs and bridges meet the walls.
    for (const x of COLS) for (const z of ROWS) { const h = plaza(x, z) ? 0 : 38 + r() ** 1.6 * 80, color = walls[Math.floor(r() * walls.length)]; if (h) out.push({ x, z, w: 34.2, d: 36 + r() * 6, h, roof: 0, color }); }
    return out;
  },
  trees(add, r) { for (let i = 0; i < 230; i++) add((r() - 0.5) * 520, -40 + r() * 165, 'leaf', 0.75); for (let i = 0; i < 260; i++) { const a = r() * 6.283, q = 300 + r() * 380; add(Math.cos(a) * q, Math.sin(a) * q + 60, r() > 0.6 ? 'pine' : 'leaf'); } woods(add, r, 2200, 540, 1080, 0.4); },
  people(walk, r) {
    for (let i = 0; i < 50; i++) { const x = [-120, -60, 0, 60, 120][i % 5] + (r() > 0.5 ? 8 : -8), z = -400 + r() * 300; walk(x, z, x, z + 25 + r() * 25); }
    for (let i = 0; i < 12; i++) { const x = -220 + r() * 400; walk(x, 70 + (r() - 0.5) * 3, x + 40, 70 + (r() - 0.5) * 3); }
  },
};

// ---- Red Canyon ------------------------------------------------------------
export const canyonX = (z: number) => 55 * Math.sin(z / 90) + 12 * Math.sin(z / 37);
const cAngle = (z: number) => Math.atan2(canyonX(z - 2) - canyonX(z + 2), 4);
const cArch = (z: number, span: number, h: number): Arch => ({ x: canyonX(z), z, a: cAngle(z), span, h, r: 3.2 });
const cArches = [cArch(-95, 15, 19), cArch(-205, 13, 16), cArch(-330, 15, 21), cArch(140, 14, 17)];
const archGap = (titles: string[]) => (q: Arch, i: number): Gap => ({ x: q.x, z: q.z, a: q.a, y0: 0, rx: q.span - q.r, ry: q.h - q.r, arch: true, name: 'Arch gap', title: titles[i] });
const cSpires: Spire[] = [{ x: -34, z: -8, r: 3.4, h: 24, kind: 'rock' }, { x: 36, z: 22, r: 4.4, h: 31, kind: 'rock' }, { x: 26, z: -34, r: 2.6, h: 17, kind: 'rock' }, { x: -24, z: 38, r: 2.4, h: 15, kind: 'rock' }, { x: canyonX(-150) + 9, z: -150, r: 2.4, h: 22, kind: 'rock' }, { x: canyonX(-268) - 9, z: -268, r: 2.6, h: 26, kind: 'rock' }];
const canyon: MapDef = {
  ...none, id: 'canyon', air: 34, name: 'Red Canyon', blurb: 'Race the bends and dive under stone arches',
  bend: canyonX,
  look: { horizon: 0xe9b98a, zenith: 0x2a66b8, clouds: { count: 34, base: 430, size: 120, tall: 0.8 }, haze: 2300, stars: 0, sun: 0xffdcae, sunPower: 4.1, sunDir: [0.45, 0.68, 0.32], ambient: [0xd9e2ff, 0xa86a48, 0.95], floor: 0xa5633f, water: 0x2f6f6a, grass: false },
  zones: [{ id: 'park', name: 'Canyon national park', ...CIRCLE(canyonX(-420), -440, 90) }, { id: 'emergency', name: 'Emergency scene', ...CIRCLE(canyonX(235), 235, 40) }],
  height(x, z) {
    const d = Math.abs(x - canyonX(z)), w = 23 + 34 * Math.exp(-((z / 62) ** 2)) + 16 * Math.exp(-(((z - 235) / 40) ** 2)), t = smooth(w, w + 13, d), r = Math.hypot(x, z);
    return t * 34 + smooth(w + 21, w + 32, d) * 15 + smooth(w + 70, w + 90, d) * 12 + t * fbm(x / 60, z / 60) * 9 + (1 - t) * fbm(x / 40, z / 40) * 1.4 * smooth(24, 60, r) + smooth(620, 860, r) * 60 * fbm(x / 150, z / 150);
  },
  course: [-22, -58, -95, -128, -165, -205, -238, -278, -330, -362, -395].map((z, i) => [canyonX(z) + (z === -278 ? 5 : z === -165 ? -5 : 0), [4, 7, 8, 9, 7, 7, 12, 9, 9, 12, 8][i], z]),
  masts: [{ x: 150, z: -60, h: 48, guy: 22 }], pylons: [{ x: canyonX(75) - 78, z: 75, h: 26 }, { x: canyonX(75) + 78, z: 75, h: 26 }],
  arches: cArches, spires: cSpires, gaps: cArches.map(archGap(['First arch', 'Narrow arch', 'Far arch', 'South arch'])),
  lessons: [{ x: canyonX(-95), z: -95, r: 45, title: 'Stone arch ahead', text: 'Rock walls block the control signal. If you lose sight of the drone behind a bend, climb straight up.' }, { x: canyonX(75), z: 75, r: 45, title: 'Power lines ahead', text: 'Wires cross high above the canyon and almost vanish on camera. Stay low here, or cross above the pylons.' }],
  trees(add, r) { for (let i = 0; i < 420; i++) { const z = (r() - 0.5) * 900, near = r() > 0.55, x = canyonX(z) + (near ? (r() - 0.5) * 60 : (r() - 0.5) * 700); add(x, z, 'cactus'); } },
  people(walk, r) { for (let i = 0; i < 10; i++) { const z = 60 + r() * 150, x = canyonX(z) + 13; walk(x, z, canyonX(z + 14) + 13, z + 14); } },
};

// ---- Coral Island ----------------------------------------------------------
const iArches: Arch[] = [{ x: 205, z: -150, a: 0.9, span: 13, h: 17, r: 2.8 }, { x: -250, z: 60, a: 0.2, span: 12, h: 15, r: 2.6 }, { x: 60, z: 262, a: 1.5, span: 14, h: 18, r: 3 }];
const boat = (x: number, z: number, color: number): Block[] => [{ x, z, y: 0, w: 4, d: 11, h: 2, color, label: 'a boat' }, { x, z: z + 1, y: 2, w: 2.8, d: 4, h: 1.8, color: 0xf2f2ee, label: 'a boat' }];
const island: MapDef = {
  ...none, id: 'island', air: 28, name: 'Coral Island', blurb: 'Beaches, a volcano, sea arches and a lighthouse', sea: true,
  look: { horizon: 0xa9dbe8, zenith: 0x1463b5, clouds: { count: 80, base: 300, size: 138, tall: 1.35 }, haze: 3000, stars: 0, sun: 0xfff3da, sunPower: 4, sunDir: [0.4, 0.75, 0.45], ambient: [0xd4f1ff, 0x8a9a62, 0.9], floor: 0x2b9aa8, water: 0x128a9c, grass: true },
  zones: [{ id: 'park', name: 'Turtle reserve', ...CIRCLE(165, 40, 55) }, { id: 'event', name: 'Beach party', ...CIRCLE(-40, 145, 32) }, { id: 'emergency', name: 'Rescue scene', ...CIRCLE(-165, -10, 38) }],
  height(x, z) {
    const r = Math.hypot(x, z), e = r / (222 + 90 * (fbm(x / 130 + 3, z / 130 + 8) - 0.5)), v = Math.hypot(x + 70, z + 118);
    return 4.2 * (1 - smooth(0.78, 1.02, e)) - 8 * smooth(0.9, 1.25, e) + fbm(x / 55, z / 55) * 5 * smooth(40, 110, r) * (1 - smooth(0.6, 0.82, e)) + 66 * (1 - smooth(6, 98, v)) ** 1.25 - 15 * (1 - smooth(3, 17, v));
  },
  course: [[18, 5, -22], [62, 6, -58], [118, 7, -92], [172, 8, -122], [205, 7, -150], [190, 10, -200], [120, 14, -222], [45, 22, -205], [-15, 40, -165], [-70, 63, -118], [-122, 34, -72], [-170, 14, -12], [-215, 8, 32], [-250, 6, 60], [-218, 8, 112], [-150, 9, 152], [-88, 9, 122], [-34, 6, 58], [-6, 4, 16]],
  arches: iArches, gaps: iArches.map(archGap(['North east arch', 'West arch', 'South arch'])), spires: [{ x: 128, z: 128, r: 3.2, h: 30, kind: 'lighthouse' }],
  blocks: [...boat(232, -60, 0xc9402f), ...boat(150, 235, 0x2f6db3), ...boat(-120, 262, 0xf0b429), ...boat(-262, -70, 0xf2f2ee)],
  roads: [[-150, 60, 120, 74, 4], [20, 70, 60, 170, 4]],
  lessons: [{ x: 205, z: -150, r: 60, title: 'Flying over water', text: 'Water can confuse the downward sensors and there is nowhere to land. Stay above 5 m and keep battery in hand.' }],
  buildings() { const r = rng(9), out: Building[] = []; for (const [x, z] of [[52, 88], [74, 96], [96, 90], [40, 112], [66, 122], [88, 118], [-72, 78], [-94, 84], [-60, 96]]) out.push({ x, z, w: 7 + r() * 2, d: 6 + r() * 2, h: 3.2, roof: 2.8, color: [0xf1e2bf, 0x9fd3d0, 0xf4b8a0][Math.floor(r() * 3)] }); return out; },
  trees(add, r) { for (let i = 0; i < 620; i++) { const a = r() * 6.283, q = 36 + Math.sqrt(r()) * 180; if (Math.hypot(Math.cos(a) * q + 70, Math.sin(a) * q + 118) > 78) add(Math.cos(a) * q, Math.sin(a) * q, q > 95 && r() > 0.25 ? 'palm' : r() > 0.5 ? 'palm' : 'leaf', 0.85); } },
  people(walk, r) { for (let i = 0; i < 14; i++) { const x = -130 + r() * 220, z = 60 + (x + 150) * 0.052; walk(x, z, x + 26, z + 1.3); } },
};

// ---- Frost Peak ------------------------------------------------------------
const pz: Zone[] = [{ id: 'town', name: 'Ski village', shape: 'rect', x: 10, z: -560, hw: 75, hd: 45 }, { id: 'emergency', name: 'Avalanche rescue', ...CIRCLE(190, -140, 40) }, { id: 'park', name: 'Alpine reserve', ...CIRCLE(-300, 60, 110) }];
const peakAt = (x: number, z: number) => {
  const r = Math.hypot(x, z), out = smooth(28, 150, r), v = 1 - level(pz[0], 50, x, z);
  return 150 * (1 - smooth(24, 520, r)) + fbm(x / 75, z / 75) * 16 * out * (0.3 + 0.7 * smooth(20, 90, Math.abs(x))) * v + smooth(640, 900, r) * 130 * fbm(x / 160 + 2, z / 160);
};
const pArches: Arch[] = [{ x: -30, z: -196, a: 0, span: 13, h: 17, r: 2.6 }, { x: 26, z: -352, a: 0, span: 13, h: 16, r: 2.6 }];
const peak: MapDef = {
  ...none, id: 'peak', air: -9, snow: true, name: 'Frost Peak', blurb: 'Start on the summit and dive down the slope',
  look: { horizon: 0xc4d8ea, zenith: 0x1c4f9e, clouds: { count: 72, base: 370, size: 150, tall: 0.9, low: { count: 26, base: 62, size: 70, hole: 620 } }, haze: 2700, stars: 0, sun: 0xfff5e6, sunPower: 4.4, sunDir: [0.62, 0.42, 0.42], ambient: [0xc4dcff, 0xa9bfde, 1.05], floor: 0xdfe8f0, water: 0x5a8aa5, grass: false },
  zones: pz,
  height: (x, z) => { const k = level(pz[1], 40, x, z); return k ? peakAt(x, z) * (1 - k) + peakAt(pz[1].x, pz[1].z) * k : peakAt(x, z); },
  course: [[0, 5, -30], [24, 7, -66], [-22, 7, -108], [18, 7, -150], [-30, 7, -196], [16, 7, -238], [-24, 7, -280], [6, 8, -318], [26, 7, -352], [-14, 7, -392], [20, 7, -432], [0, 7, -474]],
  masts: [{ x: 34, z: 34, h: 40, guy: 18 }], turbines: [{ x: -150, z: -40, h: 42, blade: 17 }, { x: -190, z: -110, h: 42, blade: 17 }],
  arches: pArches, gaps: pArches.map(archGap(['Upper ice arch', 'Lower ice arch'])), spires: [{ x: 60, z: -120, r: 3, h: 17, kind: 'ice' }, { x: -66, z: -150, r: 3.6, h: 21, kind: 'ice' }, { x: 58, z: -262, r: 3, h: 18, kind: 'ice' }, { x: -62, z: -330, r: 3.4, h: 22, kind: 'ice' }],
  roads: [[-60, -560, 80, -560, 7]], cars: [[-20, -558, 0xb23a35], [40, -562, 0x3a6fb2]],
  lessons: [{ x: 0, z: -60, r: 40, title: 'Flying downhill', text: 'Height on screen is measured from where you took off, so it goes negative on the way down. Judge your clearance by eye.' }, { x: -160, z: -70, r: 70, title: 'Wind turbines ahead', text: 'Blade tips move fast and the air behind them is rough. Keep well clear of the whole circle.' }],
  buildings() { const r = rng(6), out: Building[] = []; for (const x of [-48, -24, 2, 28, 54, 76]) for (const z of [-580, -541]) out.push({ x, z, w: 11 + r() * 3, d: 10 + r() * 2, h: 5.5 + r() * 3, roof: 5, color: [0x8a5a3a, 0xa87850, 0x6d4a34][Math.floor(r() * 3)] }); return out; },
  trees(add, r) { for (let i = 0; i < 900; i++) { const a = r() * 6.283, q = 90 + Math.sqrt(r()) * 520; const x = Math.cos(a) * q, z = Math.sin(a) * q; if (noise(x / 60, z / 60) > 0.4) add(x, z, 'pine', 1.1); } woods(add, r, 1700, 430, 1050, 1); },
  people(walk, r) { for (let i = 0; i < 12; i++) { const x = -50 + r() * 90; walk(x, -555 + (r() - 0.5) * 2, x + 24, -555); } },
};

export const MAPS: MapDef[] = [valley, city, canyon, island, peak, { ...none, ...works(woods) }, { ...none, ...house(woods) }];
export const mapDef = (id: string) => MAPS.find((m) => m.id === id) ?? valley;
export { inZone, segDist };
