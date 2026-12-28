// Everything about steering: the controller that is connected, its setup, the touch sticks and the keys.
import { canSerial, connect } from '../dji';
import { PAD, type Action, type Input } from '../input';
import { KIND, Wizard, buttonName, nameOf } from '../pads';
import { saveSettings, settings } from '../store';
import { h, icon, row, slider, toggle } from './dom';
import { closePanel, panel } from './screens';

const kv = (a: string, b: string | Node) => h('div.kv', null, h('span', null, a), h('kbd', null, b));
/** The keyboard. */
export function keyList(fpv: boolean) {
  const m2 = settings.stickMode === 2;
  return h('div.keys', null, kv(m2 ? 'Up / down, turn' : 'Forward / back, turn', 'W S  A D'), kv(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Arrow keys'), kv('Unlock the motors', 'Hold S D + ↓ ←'), kv(fpv ? 'Take off' : 'Take off / land', 'T'), fpv && kv('Flip or roll', 'Shift + arrows'), fpv ? kv('Assisted / Acro', 'F') : kv('Return to home', 'H'), !fpv && kv('Camera down / up', 'Q  E'), !fpv && kv('Slow / Normal / Sport', '1  2  3'), kv('First / second / third person', 'V'), kv('Look at the controller', 'L'), kv('Photo or record', 'Space'), kv('Instant replay', 'P'), kv('Pause', 'Esc'), kv('Restart', 'R'));
}
const DOES: Partial<Record<Action, string>> = { takeoff: 'Take off / land', rth: 'Return to home', view: 'First / second / third person', shutter: 'Photo or record', slower: 'Slower mode', faster: 'Faster mode', acro: 'Assisted / Acro', gimbal: 'Camera ahead / down', pause: 'Pause', mapsize: 'Map', zoomin: 'Zoom in', zoomout: 'Zoom out', restart: 'Restart in games', replay: 'Instant replay', look: 'Look at the controller', 'flip-front': 'Front flip', 'flip-back': 'Back flip', 'flip-left': 'Roll left', 'flip-right': 'Roll right' };
/** What the connected controller does, or null without one. */
function padList(input: Input, fpv: boolean) {
  const k = input.pads.kind, m2 = settings.stickMode === 2; if (!k) return null;
  const ways = [kv(m2 ? 'Up / down, turn' : 'Forward / back, turn', 'Left stick'), kv(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Right stick'), kv('Unlock the motors', input.pads.setup?.arm ? 'Your switch' : 'Both sticks down and in')];
  if (k === 'radio') return h('div.keys', null, ways, kv('In menus', 'Right stick'), kv('Choose / back', 'Turn right / left'));
  return h('div.keys', null, ways, !fpv && kv('Camera down / up', `${buttonName(k, 6)}  ${buttonName(k, 7)}`), Object.entries(PAD[fpv ? 'fpv' : 'gps']).map(([i, a]) => kv(fpv && a === 'takeoff' ? 'Take off' : (DOES[a!] ?? ''), buttonName(k, +i))));
}
/** What is on a touch screen. */
export function touchList(fpv: boolean) {
  const m2 = settings.stickMode === 2;
  return h('div.keys', null, kv(m2 ? 'Up / down, turn' : 'Forward / back, turn', 'Left stick'), settings.tilt ? kv(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Tilt or right stick') : kv(m2 ? 'Forward / back, sideways' : 'Up / down, sideways', 'Right stick'), kv('Unlock the motors', 'Both sticks down and in'), kv(fpv ? 'Take off' : 'Take off, land, return home', icon('home')), fpv && kv('Flip or roll', 'Arrows'), fpv && kv('Assisted / Acro', icon('spin')), kv('First / second / third person', icon('view')), kv('Look at the controller', icon('remote')), kv('Instant replay', icon('replay')), kv('Photo or record', 'Round button'), !fpv && kv('Camera down / up', 'Slider on the right'), kv(fpv ? 'Quick settings' : 'Slow / Normal / Sport', 'Top left'), kv('Pause', icon('back')));
}
/** The controls for whatever you are using now. */
export const controls = (input: Input, fpv: boolean) => (input.source === 'pad' && padList(input, fpv)) || (input.source === 'touch' ? touchList(fpv) : keyList(fpv));

/** Two small sticks that show how they are held. */
function minis() {
  const l = [0, 1].map(() => h('span.mini', null, h('i'), h('u'))), put = (e: HTMLElement, x: number, y: number) => (e.style.transform = `translate(${x * 100}%, ${-y * 100}%)`);
  return { el: h('span.minis', { 'aria-hidden': 'true' }, ...l), held(s: number[]) { l.forEach((e, i) => put(e.firstChild as HTMLElement, s[i * 2], s[i * 2 + 1])); }, aim(i: number, x: number, y: number) { l.forEach((e, k) => { e.classList.toggle('aim', k === i); put(e.lastChild as HTMLElement, x, y); }); } };
}
/** Runs every frame for as long as the element is on screen. */
const alive = (e: HTMLElement, f: (dt: number) => void) => { let last = performance.now(); const go = (t: number) => { if (!e.isConnected) return; f(Math.min(0.1, (t - last) / 1000)); last = t; requestAnimationFrame(go); }; requestAnimationFrame(go); };

/** The controller part of the settings. again draws the page once more. */
export function padPage(input: Input, fpv: boolean, again: () => void): (Node | false)[] {
  const p = input.pads, r = p.active, k = p.kind, m = minis(), card = h('div.padcard', null, icon('remote'), h('span', null, h('b', null, r ? nameOf(r.id) : 'No controller yet'), h('small', null, r && k ? KIND[k] : 'Plug one in or pair it, then press any button')), r && m.el), odd = !!r && !r.standard;
  alive(card, () => { if (p.active?.id !== r?.id) { again(); return; } if (r) m.held(p.sticks()); });
  const keep = (f: () => void) => { f(); saveSettings(); }, pct = (v: number) => `${v}%`, dji = h<'button'>('button.wide', { onclick: async () => {
    dji.disabled = true; dji.textContent = 'Connecting…'; const how = await connect((q) => (p.extra = q)); if (!dji.isConnected) return; if (how === 'ok') { again(); return; } dji.disabled = false; dji.textContent = 'Connect a DJI remote'; djiNote.textContent = how === 'none' ? 'No port chosen.' : 'No answer. Switch the remote on, use the USB-C port at the bottom, and close DJI Assistant.';
  } }, 'Connect a DJI remote'), djiNote = h('p.fine', null, 'For remotes with a phone holder, such as the RC-N1. Experimental: it has not been tried on a real one yet.');
  return [
    h('h4', null, 'Controller'), card,
    odd && h('div.bar', null, h('button.' + (p.known ? 'wide' : 'primary'), { onclick: () => setUp(input, again) }, p.known ? 'Set up again' : 'Set up'), p.known && h('button.wide', { onclick: () => { p.learn(null); again(); } }, 'Forget setup')),
    !!r && h('details', null, h('summary', null, 'What it does'), padList(input, fpv)!),
    !!r && !odd && row('Dead zone', slider('Dead zone', 0, 30, 1, () => settings.dead, (v) => keep(() => (settings.dead = v)), pct), 'Raise this if the drone drifts by itself'),
    !!r && !odd && row('Gentle middle', slider('Gentle middle', 0, 80, 5, () => settings.soft, (v) => keep(() => (settings.soft = v)), pct), 'Softer reactions to small stick movements'),
    row('Vibration', toggle('Vibration', () => settings.rumble, (v) => { keep(() => (settings.rumble = v)); if (v) input.feel('bump'); }), 'Controllers and phones shake when you hit something'),
    !r && h('p.fine', null, 'Works with Xbox, PlayStation and Switch controllers, and with RC transmitters over USB. On an EdgeTX or OpenTX radio, choose USB Joystick when you plug in the cable.'),
    canSerial() && dji, canSerial() && djiNote,
  ];
}
/** Steering by tilt, for devices that have a screen to touch. */
export function tiltRow(input: Input) {
  const note = 'Tilt to move like with the right stick. How you hold it when a flight starts is the middle', t = toggle('Tilt to steer', () => settings.tilt, (v) => {
    settings.tilt = v; if (!v) { input.tilt.stop(); saveSettings(); return; }
    void input.tilt.start().then((ok) => { if (ok) { saveSettings(); return; } settings.tilt = false; t.setAttribute('aria-checked', 'false'); const n = box.querySelector('.row-n'); if (n) n.textContent = 'This browser did not allow access to the motion sensor'; });
  }), box = row('Tilt to steer', t, note); return box;
}

/** Teaches the simulator a transmitter or an unusual joystick. */
export function setUp(input: Input, back: () => void) {
  const first = input.pads.active; if (!first) return; const w = new Wizard(first), up = settings.stickMode === 2 ? ['left', 'right'] : ['right', 'left'], count = h('small.stepn'), title = h('h3'), text = h('p'), bars = h('div.axes', { 'aria-hidden': 'true' }), m = minis(), foot = h('div.bar'); let shown = '', wait = 0;
  const SAY: Record<Wizard['step'], [string, string]> = {
    sweep: ['Move both sticks in big circles', 'Go all the way round a few times, until four bars are full. Then stop.'], throttle: [`Push the ${up[0]} stick all the way up`, 'This is the throttle. Hold it there for a moment.'], yaw: ['Push the left stick all the way to the right', 'This turns the drone. Hold it there for a moment.'], pitch: [`Push the ${up[1]} stick all the way up`, 'This flies forwards. Hold it there for a moment.'], roll: ['Push the right stick all the way to the right', 'This flies sideways. Hold it there for a moment.'],
    rest: ['Pull the throttle down, then let go of both sticks', 'This finds the middle.'], switch: ['Flip the switch that should unlock the motors', 'Turn it to the position that means on. You can also leave this out and use both sticks.'], done: ['Ready', 'Move the sticks. The picture should follow them.'],
  }, ORDER = Object.keys(SAY) as Wizard['step'][];
  const box = h('div.wiz', null, count, title, text, m.el, bars, foot), aims: Partial<Record<Wizard['step'], [number, number, number]>> = { throttle: [up[0] === 'left' ? 0 : 1, 0, 1], yaw: [0, 1, 0], pitch: [up[1] === 'left' ? 0 : 1, 0, 1], roll: [1, 1, 0] };
  const draw = () => {
    if (shown === w.step) return; shown = w.step; const [a, b] = SAY[w.step], done = w.step === 'done'; count.textContent = done ? '' : `Step ${ORDER.indexOf(w.step) + 1} of ${ORDER.length - 1}`; title.textContent = a; text.textContent = b; m.aim(...(aims[w.step] ?? [-1, 0, 0])); bars.hidden = w.step !== 'sweep';
    foot.replaceChildren(...(done ? [h('button.primary', { 'data-main': true, onclick: () => { closePanel(true); back(); } }, 'Done'), h('button.wide', { onclick: () => setUp(input, back) }, 'Do it again')] : w.step === 'switch' ? [h('button.wide', { onclick: () => w.go('done') }, 'Leave out')] : []));
    if (done) { input.learning = false; input.pads.learn(w.setup); }
  };
  input.learning = true; panel('mid', 'Set up your controller', [box], () => { input.learning = false; back(); }); draw();
  alive(box, (dt) => {
    const r = input.pads.active; if (!r || r.id !== first.id) { text.textContent = 'The controller is gone. Plug it in again.'; return; } if (w.step === 'done') { m.held(input.pads.sticks()); return; }
    w.feed(r, dt); draw(); if (w.step !== 'sweep') return; wait += dt; if (bars.childElementCount !== r.axes.length) bars.replaceChildren(...r.axes.map(() => h('i', null, h('b')))); const on = w.moving.filter(Boolean).length;
    [...bars.children].forEach((b, i) => { (b.firstChild as HTMLElement).style.height = `${Math.min(100, (w.hi[i] - w.lo[i]) * 50)}%`; b.classList.toggle('on', w.moving[i]); }); if (wait > 14 && on < 4) text.textContent = `Only ${on} of 4 directions move so far. On an EdgeTX or OpenTX radio, choose USB Joystick when you plug in the cable.`;
  });
}
