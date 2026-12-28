// The repair game: find what broke, then mend it part by part. Every task works with a finger, a mouse, keys or a controller.
import { mix, quiet, sfx } from '../audio';
import type { Game } from '../game';
import { level } from '../progress';
import { Bench, type Spot } from '../render/bench';
import { bent } from '../render/drones';
import { CORNER_NAMES, WORN, jobs, type Damage, type Job } from '../sim/damage';
import { PAINTS } from '../sim/craft';
import { saveStats, settings, stats } from '../store';
import { h, icon, local, slider } from './dom';

/** Health of a part after a poor and after a perfect repair. A drone mended badly keeps shaking a little. */
const POOR = 0.78, SPOTS: Spot[] = [0, 1, 2, 3, 'camera', 'body'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1), clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), between = (a: number, b: number) => a + Math.random() * (b - a);
const shuffle = <V>(l: V[]) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const spotOf = (j: Job): Spot => ('corner' in j ? (j.corner as Spot) : j.kind === 'camera' ? 'camera' : 'body');
const PART = { prop: 'propeller', motor: 'motor', arm: 'arm', guard: 'guard', camera: 'camera', battery: 'battery', dry: 'wet electronics' } as const;
const jobName = (j: Job) => ('corner' in j ? cap(`${CORNER_NAMES[j.corner]} ${PART[j.kind]}`) : cap(PART[j.kind]));
const svg = (box: string, body: string) => `<svg viewBox="${box}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const PROP = (cw: boolean) => svg('0 0 90 66', `<g${cw ? '' : ' transform="translate(90 0) scale(-1 1)"'}><path d="M45 36c8-9 22-13 33-10 4 1 4 5 0 6-10 3-22 5-33 4zM45 36c-8 9-22 13-33 10-4-1-4-5 0-6 10-3 22-5 33-4z" fill="currentColor"/><circle cx="45" cy="36" r="5.500" fill="var(--paper)" stroke="currentColor" stroke-width="3"/><path d="M25 14a30 30 0 0138-3" stroke="var(--link)" stroke-width="4"/><path d="M55 5l9 6-9 6" stroke="var(--link)" stroke-width="4"/></g>`);
const CELL = (kind: 'good' | 'puffed' | 'dented') => svg('0 0 90 66', `<path d="${kind === 'puffed' ? 'M18 18C30 4 60 4 72 18c6 12 6 24 0 34-12 13-42 13-54 0-6-10-6-22 0-34z' : kind === 'dented' ? 'M17 15h22l7 10 9-10h18a4 4 0 014 4v30a4 4 0 01-4 4H17a4 4 0 01-4-4V19a4 4 0 014-4z' : 'M17 15h56a4 4 0 014 4v30a4 4 0 01-4 4H17a4 4 0 01-4-4V19a4 4 0 014-4z'}" fill="currentColor"/>${[0, 1, 2, 3].map((i) => `<circle cx="${30 + i * 10}" cy="42" r="3" fill="${kind === 'good' || (kind === 'puffed' && i < 3) || i < 1 ? '#5dff9b' : '#fff3'}"/>`).join('')}`);

export class Repair {
  readonly el: HTMLElement; private bench: Bench; private d: Damage; private todo: Job[]; private marks: number[] = [];
  private time = 0; private now = -1; private q = 1; private eye = 1; private tick: ((dt: number) => void) | null = null; private pads = new Map<Spot, HTMLElement>(); private card = h('div.bcard', { role: 'region', 'aria-label': 'Workbench' }); private list = h('ol.bjobs');
  private turned: { sum: number; from: number } | null = null; private over = false; private pause = 0; private later: (() => void) | null = null; private keys = new Set<string>(); private off = new AbortController();

  /** landed: the drone was mended between two flights, not after a crash. */
  constructor(private g: Game, landed: boolean, private out: { fly(d: Damage): void; leave(): void }) {
    const d = g.damage; this.d = { props: [...d.props], motors: [...d.motors], arms: [...d.arms], guards: [...d.guards], camera: d.camera, battery: d.battery, wet: d.wet }; this.todo = jobs(this.d, g.craft.guards);
    this.bench = new Bench(g.renderer, g.craft, PAINTS[PAINTS[settings.paint]?.level <= level() ? settings.paint : 0].color, g.setup.guards && !g.craft.ducts, g.detail.shadow ? Math.min(2048, g.detail.shadow) : 0); this.bench.show(this.d);
    this.el = h('div.bench', { 'data-screen-label': 'Workbench' }, h('div.btop', null, h('button.back', { 'aria-label': 'Leave the workbench', title: 'Leave the workbench', onclick: () => this.out.leave() }, icon('back')), h('b', null, landed ? 'Quick repair' : 'Workbench')), this.card);
    for (const k of SPOTS) { const b = h('button.hot', { 'data-main': k === 0, 'aria-label': `Check the ${typeof k === 'number' ? `${CORNER_NAMES[k]} corner` : k}`, onclick: () => this.check(k) }, h('i'), h('span')); this.pads.set(k, b); this.el.append(b); }
    let id = -1, at = { x: 0, y: 0 }; const e = this.el, o = { signal: this.off.signal };
    e.addEventListener('pointerdown', (v) => { if (v.target !== e || id >= 0) return; id = v.pointerId; at = local(v, e); e.setPointerCapture(id); }, o);
    e.addEventListener('pointermove', (v) => { if (v.pointerId !== id) return; const p = local(v, e); this.drag((p.x - at.x) * 0.008, (p.y - at.y) * 0.006); at = p; }, o);
    for (const n of ['pointerup', 'pointercancel'] as const) e.addEventListener(n, (v) => { if (v.pointerId === id) id = -1; }, o);
    addEventListener('keydown', (v) => { if (v.code.startsWith('Arrow') && !(v.target instanceof HTMLInputElement)) { this.keys.add(v.code); v.preventDefault(); } }, o); addEventListener('keyup', (v) => this.keys.delete(v.code), o); addEventListener('blur', () => this.keys.clear(), o);
    e.addEventListener('stick', (v) => { const s = (v as CustomEvent<{ x: number; y: number }>).detail; this.stick = s; }, o);
    this.find();
  }
  /** Steering from the arrow keys or a stick: x right, y up. */
  private stick = { x: 0, y: 0 };
  private get push() { const k = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0); return { x: clamp(k('ArrowRight', 'ArrowLeft') + this.stick.x, -1, 1), y: clamp(k('ArrowUp', 'ArrowDown') + this.stick.y, -1, 1) }; }
  private drag(x: number, y: number) { if (this.turned) { this.turned.sum += x; this.bench.turn(this.turned.from + this.turned.sum); } else this.bench.swing(x, y); }

  /** Keeps the drone in the middle of the part that the card leaves free. */
  size(w: number, h2: number, tall: boolean) { this.bench.size(w, h2, tall ? 0 : (this.card.offsetWidth + 24) / 2 / w, tall ? 0.2 : 0); }
  frame(dt: number) {
    if (!this.over) this.time += dt; const p = this.push; if (!this.rub && (p.x || p.y)) this.drag(p.x * dt * 2.2, -p.y * dt * 1.2);
    if (this.later && (this.pause -= dt) <= 0) { const f = this.later; this.later = null; f(); } this.tick?.(dt); this.bench.update(dt);
    if (this.now < 0 && !this.over) for (const [k, b] of this.pads) { const v = this.bench.point(k); b.style.left = `${v.x * 100}%`; b.style.top = `${v.y * 100}%`; }
    this.g.draw(this.bench.scene, this.bench.camera, 0.95);
  }
  bake() { this.bench.bake(this.g.renderer); }
  close() { this.off.abort(); this.el.remove(); this.bench.dispose(); quiet(); }

  private then(wait: number, f: () => void) { this.pause = wait; this.later = f; }
  /** Fills the card. The main control gets the focus, so keys and controllers can go straight on. */
  private show(title: string, text: string, ...ui: (Node | false)[]) {
    this.tick = null; this.rub = null; this.list.replaceChildren(...this.todo.map((j, i) => h('li' + (i < this.marks.length ? '.done' : i === this.now ? '.on' : ''), null, h('i', i < this.marks.length ? { html: icon('check').innerHTML } : null), jobName(j), i < this.marks.length && h('b', null, `${Math.round(this.marks[i] * 100)}%`))));
    this.say = h('p', { role: 'status' }, text); this.card.replaceChildren(h('h2', null, title), this.say, h('div.btool', null, ...ui), ...(this.now >= 0 && !this.over ? [this.list] : [])); this.card.querySelector<HTMLElement>('[data-main]')?.focus({ preventScroll: true });
  }
  private say = h('p');
  private slip(cost: number, text: string) { this.q = Math.max(0, this.q - cost); this.say.textContent = text; this.card.classList.remove('oops'); void this.card.offsetWidth; this.card.classList.add('oops'); }

  // First: look at the drone and tap what is broken.
  private found = new Set<Spot>();
  private find() {
    this.bench.look('all'); const n = new Set(this.todo.map(spotOf)).size; this.count = h('b', null, `0 of ${n} found`);
    this.show('Find the damage', 'Drag to look around. Tap every spot that looks broken.', this.count, h('button.wide', { onclick: () => { this.eye = 0.4; for (const j of this.todo) this.check(spotOf(j)); } }, 'Show me'));
  }
  private count = h('b');
  private check(k: Spot) {
    if (this.now >= 0 || this.later || this.found.has(k)) return; const here = this.todo.filter((j) => spotOf(j) === k), b = this.pads.get(k)!, all = new Set(this.todo.map(spotOf));
    if (!here.length) { if (b.classList.contains('fine')) return; this.eye = Math.max(0, this.eye - 0.2); b.classList.add('fine'); b.lastChild!.textContent = 'This is fine'; sfx('bad'); return; }
    this.found.add(k); b.classList.add('hit'); b.lastChild!.textContent = here.map((j, i) => (i ? PART[j.kind] : cap(PART[j.kind]))).join(', '); sfx('good'); this.count.textContent = `${this.found.size} of ${all.size} found`;
    if (this.found.size === all.size) this.then(1.1, () => { for (const p of this.pads.values()) p.hidden = true; this.next(); });
  }

  private next() {
    this.now++; this.q = 1; const j = this.todo[this.now]; if (!j) { this.last(); return; } sfx('grab'); this.bench.look(spotOf(j));
    if (j.kind === 'prop') this.propeller(j.corner); else if (j.kind === 'motor') this.motor(j.corner); else if (j.kind === 'arm') this.arm(j.corner); else if (j.kind === 'guard') this.guard(j.corner); else if (j.kind === 'camera') this.camera(); else if (j.kind === 'battery') this.battery(); else this.dry();
  }
  /** The part is mended. How well decides how it flies. */
  private mended(set: (health: number) => void) {
    set(POOR + (1 - POOR) * this.q); this.marks.push(this.q); this.bench.screw(null); this.bench.spinArrow(null); this.bench.show(this.d); this.tick = null; sfx('good'); this.say.textContent = this.q > 0.95 ? 'Perfect.' : this.q > 0.7 ? 'Good enough.' : 'It holds, but it will shake a little.'; this.then(0.7, () => this.next());
  }
  private skip(set: (health: number) => void) { return h('button.link', { onclick: () => { if (this.later) return; this.q = Math.min(this.q, 0.2); this.mended(set); } }, 'Skip this part'); }
  /** A button that counts for as long as it is held. */
  private hold(label: string, on: (down: boolean) => void) {
    let down = false; const set = (v: boolean) => { if (v !== down) { down = v; b.classList.toggle('down', v); on(v); } };
    const b = h('button.primary.hold', { 'data-main': true, onpointerdown: (e: PointerEvent) => { e.preventDefault(); b.focus({ preventScroll: true }); try { b.setPointerCapture(e.pointerId); } catch { /* sent by a controller */ } set(true); }, onpointerup: () => set(false), onpointercancel: () => set(false), oncontextmenu: (e: Event) => e.preventDefault(), onblur: () => set(false), onkeydown: (e: KeyboardEvent) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); set(true); } }, onkeyup: (e: KeyboardEvent) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); set(false); } } }, label); return b;
  }

  private propeller(i: number) {
    const cw = i % 2 === 0, set = (v: number) => (this.d.props[i] = v), hub = this.bench.model.hubs[i]; hub.visible = false; this.bench.spinArrow(i);
    const pick = (right: boolean) => () => { if (!hub.visible && right) { hub.visible = true; this.d.props[i] = 1; this.bench.show(this.d); this.bench.spinArrow(null); sfx('drop'); this.screw(i, set); } else if (!right) { sfx('slip'); this.slip(0.25, 'That one turns the other way and would push the drone down. Look at the yellow arrow.'); } };
    this.show('Fit a new propeller', 'The yellow arrow shows which way this motor turns. Pick the propeller for that direction.', h('div.picks', null, ...shuffle([true, false]).map((c, k) => h('button', { 'data-main': k === 0, 'aria-label': c ? 'Turns clockwise' : 'Turns counterclockwise', onclick: pick(c === cw), html: PROP(c) }))), this.skip((v) => { hub.visible = true; set(v); }));
  }
  private screw(i: number, set: (v: number) => void) {
    const from = between(0.6, 0.74), to = from + between(0.12, 0.16), R = 52, C = 2 * Math.PI * R, arc = (a: number, b: number) => `stroke-dasharray="${(b - a) * C} ${C}" stroke-dashoffset="${-a * C}"`; let v = 0, on = false, step = 0;
    const box = h('div.gauge', { html: svg('0 0 130 130', `<g transform="rotate(-90 65 65)" stroke-width="13" stroke-linecap="butt"><circle cx="65" cy="65" r="${R}" stroke="var(--mist)"/><circle cx="65" cy="65" r="${R}" stroke="#36b46c" ${arc(from, to)}/><circle class="v" cx="65" cy="65" r="${R}" stroke="var(--accent)" stroke-width="6" ${arc(0, 0)}/></g>`) }), ring = box.querySelector('.v')!;
    this.show('Tighten the screw', 'Hold the button to turn the screwdriver. Let go in the green part.', box, this.hold('Hold to tighten', (down) => {
      if (this.later) return; on = down; if (down) return; if (v > to) { v = 0.3; sfx('slip'); this.slip(0.22, 'Too tight, that strips the thread. Loosened a bit, try again.'); } else if (v >= from) { sfx('tight'); this.mended(set); } else if (v > 0.05) this.say.textContent = 'Still loose. Keep turning.';
    }), this.skip(set));
    this.tick = (dt) => { if (on) { v += dt * (0.34 + v * 0.3); if ((step += dt * 14) > 1) { step = 0; sfx('turn'); } if (v >= 1) { on = false; v = 0.3; sfx('slip'); this.slip(0.22, 'Too tight, that strips the thread. Loosened a bit, try again.'); } } this.bench.screw(i, v * 16, v); ring.setAttribute('stroke-dasharray', `${v * C} ${C}`); };
  }
  private arm(i: number) {
    const set = (v: number) => (this.d.arms[i] = v), start = bent(this.d.arms[i]), goal = between(52, 80); let want = 0, x = 0, v = 0, still = 0, said = '';
    const bubble = h('div.bubble', { 'aria-hidden': 'true' }, h('i')), off = h('b', null, ''), s = slider('Bend the arm', 0, 100, 1, () => 0, (n) => { want = n; }, () => ''); s.querySelector('input')!.dataset.main = '';
    this.show('Straighten the arm', 'Bend it back slowly until the bubble sits in the middle, and hold it there.', bubble, off, s, this.skip(set));
    this.tick = (dt) => {
      if (this.later) return; v += ((want - x) * 46 - v * 7.5) * dt; x += v * dt; const err = (goal - x) / goal, deg = (err * start * 180) / Math.PI; this.bench.model.bend(i, err * start); (bubble.firstChild as HTMLElement).style.left = `${50 - clamp(err, -1, 1) * 44}%`; const t = `${Math.abs(deg).toFixed(0)}° off`; if (t !== said) { said = t; off.textContent = t; }
      still = Math.abs(err) < 0.06 && Math.abs(v) < 14 ? still + dt : 0; bubble.classList.toggle('ok', still > 0); if (x > goal * 1.3) { x = goal * 1.3; if (v > 30) { sfx('crack'); this.slip(0.15, 'Too far. Go slower, or it cracks.'); } v = 0; } if (still > 0.8) { sfx('snap'); this.mended(set); }
    };
  }
  private motor(i: number) {
    const set = (v: number) => (this.d.motors[i] = v), C = [['Yellow', '#f0b400'], ['Blue', '#3b6cff'], ['Red', '#e23b3b']], wires = shuffle([0, 1, 2]), pads = shuffle([0, 1, 2]); let k = 0;
    const y = (n: number) => 22 + n * 46, wire = (a: number, b: number | null, c: string) => (b === null ? `<path d="M0 ${y(a)}h46" stroke="${c}" stroke-width="8"/>` : `<path d="M0 ${y(a)}h46C110 ${y(a)} 120 ${y(b)} 190 ${y(b)}" stroke="${c}" stroke-width="8"/>`);
    const art = h('div.cables'), draw = () => { art.innerHTML = svg('0 0 200 136', wires.map((c, n) => wire(n, n < k ? pads.indexOf(c) : null, C[c][1]) + (n === k ? `<circle cx="52" cy="${y(n)}" r="9" fill="var(--paper)" stroke="${C[c][1]}" stroke-width="5"/>` : '')).join('')); };
    const ask = () => `Solder the ${C[wires[k]][0].toLowerCase()} wire to the pad with the same colour.`;
    const b = pads.map((c, n) => h('button.pad', { 'data-main': n === 0, style: `--c:${C[c][1]}`, onclick: () => { if (this.later) return; if (c !== wires[k]) { sfx('bad'); this.slip(0.25, `Wrong pad, that would short the motor. ${ask()}`); return; } sfx('solder'); b[n].classList.add('used'); k++; draw(); if (k === 3) this.mended(set); else this.say.textContent = ask(); } }, C[c][0]));
    draw(); this.show('Wire up a new motor', ask(), h('div.solder', null, art, h('div.pads', null, ...b)), this.skip(set));
  }
  private guard(i: number) {
    const set = (v: number) => (this.d.guards[i] = v), clips = h('b', null, 'Clip 1 of 3'); let t = Math.random() * 2, n = 0, a = between(0.2, 0.6), rest = 0; const W = 0.2, zone = h('u'), mark = h('i'), place = () => { zone.style.left = `${a * 100}%`; zone.style.width = `${W * 100}%`; }; place();
    this.show('Clip on a new guard', 'Press when the clip is over the slot. It takes three.', clips, h('div.timing', { 'aria-hidden': 'true' }, zone, mark), h('button.primary', { 'data-main': true, onclick: () => {
      if (this.later || rest > 0) return; const x = Math.abs(((t % 2) + 2) % 2 - 1); if (x > a - 0.015 && x < a + W + 0.015) { sfx('snap'); n++; rest = 0.3; if (n === 1) { this.d.guards[i] = 0.5; this.bench.show(this.d); } if (n === 3) { this.mended(set); return; } clips.textContent = `Clip ${n + 1} of 3`; a = between(0.08, 0.72); place(); } else { rest = 0.4; sfx('slip'); this.slip(0.14, 'It slipped past the slot. Watch the marker.'); }
    } }, 'Press'), this.skip(set));
    this.tick = (dt) => { rest -= dt; if (rest <= 0 && !this.later) t += dt * (0.85 + n * 0.22); mark.style.left = `${Math.abs(((t % 2) + 2) % 2 - 1) * 100}%`; };
  }
  /** Rubbing the lens clean: moves the cloth by a stick or keys. */
  private rub: ((x: number, y: number) => void) | null = null;
  private camera() {
    const N = 220, set = (v: number) => (this.d.camera = v), c = h<'canvas'>('canvas.lensc', { width: N, height: N, tabindex: 0, 'data-main': true, 'data-stick': true, 'aria-label': 'Dirty lens. Rub it clean, or use the arrow keys.' }), x = c.getContext('2d')!, dirt = document.createElement('canvas'); dirt.width = dirt.height = N; const m = dirt.getContext('2d')!;
    // Dirty spots, 7 pixels apart. Counting these instead of the pixels also works in browsers that are slow or refuse to read a picture back.
    let spots: { x: number; y: number }[] = []; const blobs: { x: number; y: number; a: number; w: number; h: number }[] = [];
    m.save(); m.beginPath(); m.arc(N / 2, N / 2, 84, 0, 7); m.clip(); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * 80, q = between(12, 34), b = { x: N / 2 + Math.cos(a) * r, y: N / 2 + Math.sin(a) * r, a, w: q, h: q * between(0.5, 1) }; blobs.push(b); m.fillStyle = ['rgba(92,74,48,.85)', 'rgba(120,102,70,.7)', 'rgba(150,150,140,.5)'][i % 3]; m.beginPath(); m.ellipse(b.x, b.y, b.w, b.h, a, 0, 7); m.fill(); } m.restore();
    for (let y = 26; y < N - 26; y += 7) for (let x = 26; x < N - 26; x += 7) if (Math.hypot(x - N / 2, y - N / 2) < 83 && blobs.some((b) => { const dx = x - b.x, dy = y - b.y, c = Math.cos(b.a), s = Math.sin(b.a); return ((dx * c + dy * s) / b.w) ** 2 + ((dy * c - dx * s) / b.h) ** 2 < 1; })) spots.push({ x, y });
    const all = spots.length || 1; let at: { x: number; y: number } | null = null, hand = { x: N / 2, y: N / 2 }, quiet2 = 0, done = false; const clean = h('b', null, '0% clean');
    const wipe = (px: number, py: number) => { m.globalCompositeOperation = 'destination-out'; m.lineCap = 'round'; m.lineWidth = 46; const x0 = at?.x ?? px, y0 = at?.y ?? py, lx = px - x0, ly = py - y0, ll = lx * lx + ly * ly || 1; m.beginPath(); m.moveTo(x0, y0); m.lineTo(px + 0.1, py); m.stroke(); spots = spots.filter((s) => { const k = clamp(((s.x - x0) * lx + (s.y - y0) * ly) / ll); return Math.hypot(s.x - x0 - lx * k, s.y - y0 - ly * k) > 23; }); if (at && quiet2 <= 0 && Math.hypot(px - at.x, py - at.y) > 4) { sfx('wipe'); quiet2 = 0.13; } at = { x: px, y: py }; hand = at; };
    let id = -1; const spot = (e: PointerEvent) => { const p = local(e, c), k = N / c.offsetWidth; wipe(p.x * k, p.y * k); };
    c.addEventListener('pointerdown', (e) => { id = e.pointerId; c.setPointerCapture(id); at = null; spot(e); }); c.addEventListener('pointermove', (e) => { if (e.pointerId === id) spot(e); }); for (const n of ['pointerup', 'pointercancel'] as const) c.addEventListener(n, () => { id = -1; at = null; });
    this.show('Clean the camera', 'Rub the mud off the lens.', c, clean, this.skip(set)); this.rub = (dx, dy) => { hand = { x: clamp(hand.x + dx, 26, N - 26), y: clamp(hand.y + dy, 26, N - 26) }; wipe(hand.x, hand.y); }; let sum = 0;
    this.tick = (dt) => {
      quiet2 -= dt; const p = this.push; if (p.x || p.y) this.rub?.(p.x * dt * 260, -p.y * dt * 260); const g = x; g.clearRect(0, 0, N, N); g.fillStyle = '#1a1e28'; g.beginPath(); g.arc(N / 2, N / 2, 104, 0, 7); g.fill(); g.fillStyle = '#2c3242'; g.beginPath(); g.arc(N / 2, N / 2, 94, 0, 7); g.fill(); const f = g.createRadialGradient(N / 2 - 26, N / 2 - 30, 6, N / 2, N / 2, 86); f.addColorStop(0, '#5a78d8'); f.addColorStop(0.35, '#22307a'); f.addColorStop(1, '#070a1a'); g.fillStyle = f; g.beginPath(); g.arc(N / 2, N / 2, 85, 0, 7); g.fill(); g.fillStyle = '#ffffff30'; g.beginPath(); g.ellipse(N / 2 - 30, N / 2 - 36, 26, 14, -0.7, 0, 7); g.fill(); g.drawImage(dirt, 0, 0);
      if ((sum += dt) > 0.2 && !done) { sum = 0; const r = 1 - spots.length / all; clean.textContent = `${Math.min(100, Math.round(r * 104))}% clean`; if (r > 0.95) { done = true; sfx('good'); this.then(0.35, () => this.level(set)); } }
    };
  }
  private level(set: (v: number) => void) {
    const goal = between(25, 75), start = (Math.random() < 0.5 ? -1 : 1) * between(14, 24), begin = goal > 50 ? between(4, 18) : between(82, 96); let want = begin, x = begin, still = 0; const view = h('div.horizon', { 'aria-hidden': 'true' }, h('i')), off = h('b', null, ''), s = slider('Turn the camera', 0, 100, 0.5, () => begin, (n) => { want = n; }, () => ''); s.querySelector('input')!.dataset.main = '';
    this.show('Level the gimbal', 'Turn the camera until the horizon is flat, and hold it there.', view, off, s, this.skip(set)); const k = Math.abs(start / (begin - goal));
    this.tick = (dt) => { if (this.later) return; x += (want - x) * Math.min(1, dt * 7); const a = (x - goal) * k * Math.sign(start); (view.firstChild as HTMLElement).style.transform = `rotate(${a}deg)`; if (this.bench.model.gimbal) this.bench.model.gimbal.rotation.z = (a * Math.PI) / 180; off.textContent = `${Math.abs(a).toFixed(1)}° off`; still = Math.abs(a) < 0.9 && Math.abs(want - x) < 1 ? still + dt : 0; view.classList.toggle('ok', still > 0); if (still > 0.7) { sfx('snap'); this.mended(set); } };
  }
  private battery() {
    const set = (v: number) => (this.d.battery = v), why = { puffed: 'That one is swollen. It can catch fire, so never charge or fly it.', dented: 'That one is dented and nearly empty. A damaged cell can fail in the air.', good: '' };
    this.show('Swap the battery', 'Pick the battery that is safe to fly.', h('div.picks', null, ...shuffle(['good', 'puffed', 'dented'] as const).map((k, n) => h('button', { 'data-main': n === 0, 'aria-label': { good: 'Battery with straight sides and four lights', puffed: 'Battery with bulging sides', dented: 'Battery with a dent and one light' }[k], onclick: () => { if (this.later) return; if (k !== 'good') { sfx('bad'); this.slip(0.3, why[k]); return; } sfx('plug'); this.mended(set); }, html: CELL(k) }))), this.skip(set));
  }
  private dry() {
    let t = 22, on = false, sum = 0, burnt = 0; const set = () => (this.d.wet = false), bar = h('i'), gauge = h('div.heat', { 'aria-hidden': 'true' }, h('u'), bar), num = h('b', null, '22 °C'), part = h('div.xpb', null, h('i'));
    this.show('Dry the electronics', 'Hold to blow warm air. Stay between 45 and 60 °C until everything is dry.', gauge, num, part, this.hold('Hold to heat', (v) => (on = v)), this.skip(set));
    this.tick = (dt) => { if (this.later) return; t += (on ? 30 : -17) * dt; t = clamp(t, 22, 90); burnt -= dt; const ok = t >= 45 && t <= 60; if (ok) sum += dt; gauge.classList.toggle('ok', ok); bar.style.left = `${((t - 20) / 60) * 100}%`; num.textContent = `${Math.round(t)} °C`; (part.firstChild as HTMLElement).style.width = `${clamp(sum / 4) * 100}%`; if (t > 66 && burnt <= 0) { burnt = 1.4; sfx('bad'); this.slip(0.2, 'Too hot. Let go for a moment.'); } if (sum >= 4) this.mended(set); };
  }

  // The end: compass, a motor test, and the result.
  private last() {
    this.bench.look('all'); if (this.g.isFpv || !this.todo.some((j) => j.kind !== 'prop' && j.kind !== 'guard')) { this.test(); return; }
    const ring = h('div.xpb', null, h('i')), part = h('b', null, '0°'); this.turned = { sum: 0, from: 0 }; this.show('Calibrate the compass', 'After work like this the compass needs it. Drag sideways to turn the drone once all the way round.', ring, part, h('button.link', { onclick: () => { this.turned = null; this.bench.turn(0); this.test(); } }, 'Skip'));
    this.card.append(this.list); this.el.focus({ preventScroll: true }); let heard = 0;
    this.tick = () => { const a = Math.abs(this.turned?.sum ?? 0), k = clamp(a / 6.2832); (ring.firstChild as HTMLElement).style.width = `${k * 100}%`; part.textContent = `${Math.round(k * 360)}°`; if (a - heard > 0.52) { heard = a; sfx('tick'); } if (k >= 1 && !this.later) { sfx('good'); this.then(0.5, () => { this.turned = null; this.test(); }); } };
  }
  private test() {
    let t = 0, on = false; const names = CORNER_NAMES.map((n) => h('li', null, h('i'), cap(n))), g = this.g;
    this.show('Test the motors', 'Hold the button. All four should start and sound the same.', h('ul.bjobs', null, names), this.hold('Hold to start', (v) => (on = v)));
    this.tick = (dt) => {
      if (this.later) return; t = Math.max(0, t + (on ? dt : -dt * 2)); const s = [0, 1, 2, 3].map((i) => clamp((t - i * 0.4) * 1.8)); s.forEach((v, i) => { this.bench.motor(i, v * 0.7); names[i].classList.toggle('done', v >= 1); if (v >= 1 && !names[i].firstElementChild!.innerHTML) names[i].firstElementChild!.innerHTML = icon('check').innerHTML; });
      const wob = 1 - this.score; mix({ motors: s.map((v, i) => (v < 0.02 ? 0 : v * 0.55 * (1 + (Math.random() - 0.5) * wob * 0.6 + (i - 1.5) * 0.01))) as [number, number, number, number], pitch: g.craft.pitch, loud: g.craft.loud ?? 1, fpv: g.isFpv, far: 1, shift: 1, air: 0, wind: 0, agl: 0, map: settings.map, scrape: 0, planes: [] });
      if (t > 2.3) { sfx('done'); this.then(0.6, () => { for (let i = 0; i < 4; i++) this.bench.motor(i, 0); quiet(); this.result(); }); }
    };
  }
  /** Skill from 0 to 1: how well every part went, and a little for spotting the damage. */
  private get score() { const n = this.marks.length; return n ? (this.marks.reduce((a, b) => a + b, 0) / n) * 0.88 + this.eye * 0.12 : 1; }
  private result() {
    this.over = true; const q = this.score, quick = this.time < 12 + this.todo.length * 11, xp = Math.round(this.marks.reduce((a, b) => a + 6 + 12 * b, 0)) + (quick ? 10 : 0); stats.repairs++; saveStats(); this.g.earn(xp); sfx('medal', q > 0.92 ? 3 : q > 0.75 ? 2 : 1);
    this.show('Ready to fly', q > 0.95 ? 'As good as new.' : q > 0.75 ? 'Solid work. You might feel a slight vibration.' : 'It flies, but it shakes. Take more care with the next one.', h('div.bigq', null, h('b', null, `${Math.round(q * 100)}%`), h('span', null, `in ${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, '0')}`)), h('p.fine0', null, `+${xp} XP${quick ? ', with 10 for quick hands' : ''}`), h('button.primary', { 'data-main': true, onclick: () => this.out.fly(this.d) }, icon('up'), 'Fly'));
    for (const l of [this.d.props, this.d.motors, this.d.arms, this.d.guards]) l.forEach((v, i) => { if (v < WORN) l[i] = POOR; });
  }
}
