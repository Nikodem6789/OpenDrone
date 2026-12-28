// Plays the app on an Android emulator the way a person would, and writes what it saw into a folder.
// node check.cjs <apk> <folder> [too-old]    too-old: the phone's web view cannot run the game, so the app has to say so.
'use strict';
const { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const [apk, folder, kind] = process.argv.slice(2), APP = 'io.github.nikodem6789.opendrone', PORT = 9333, seen = { ok: false, steps: {} }; fs.mkdirSync(folder, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 28 }).trim(), shell = (c) => adb('shell', c);
const picture = (name) => fs.writeFileSync(path.join(folder, name + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28, timeout: 60000 }));

// The page inside the app, seen through the debugging port that Android's web view opens on emulators.
let socket = null, id = 0; const answers = new Map(), errors = [];
const get = (url) => new Promise((ok, no) => { const q = http.get(url, { timeout: 8000 }, (r) => { let s = ''; r.on('data', (c) => (s += c)); r.on('end', () => ok(s)); }); q.on('error', no); q.on('timeout', () => q.destroy(new Error('no answer'))); });
async function connect() {
  socket?.close(); socket = null; const pid = shell(`pidof ${APP} || true`); if (!pid) throw new Error('The app is not running');
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid.split(' ')[0]}`); const pages = JSON.parse(await get(`http://127.0.0.1:${PORT}/json`)).filter((p) => p.type === 'page' && p.url.startsWith('https://nikodem6789.github.io/')), page = pages.find((p) => /"attached":true/.test(p.description ?? '')) ?? pages[0]; if (!page) throw new Error('No page yet');
  const s = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { s.onopen = ok; s.onerror = () => no(new Error('No connection to the page')); });
  s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { answers.get(m.id)?.(m); answers.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300)); }; s.onclose = () => { if (socket === s) socket = null; };
  socket = s; void send('Runtime.enable').catch(() => {});
}
async function send(method, params = {}) {
  if (!socket) await connect(); const s = socket, n = ++id, m = await Promise.race([new Promise((ok) => { answers.set(n, ok); s.send(JSON.stringify({ id: n, method, params })); }), wait(15000).then(() => null)]);
  if (!m) { s.close(); throw new Error(`The page did not answer (${method})`); } if (m.error) throw new Error(m.error.message); return m.result;
}
const ask = async (code) => { const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
/** Waits until the code gives something true and returns it. */
async function until(code, seconds) { let why = ''; for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(200)) { try { const v = await ask(code); if (v) return v; } catch (e) { why = e.message; await wait(500); } } throw new Error(`Waited ${seconds} s for: ${code} ${why}`); }

const HOME = "document.querySelector('.home .flynow') && document.querySelector('#app').dataset.screen === 'home' && !document.querySelector('.loading')", PANEL = "document.querySelector('.panel h2')?.textContent";
/** Height, speed, climb and distance as the screen shows them. */
const NUMBERS = "[...document.querySelectorAll('.tele b')].map((b) => parseFloat(b.textContent))";
/** A real tap on the screen, not a click made by the page. */
async function tap(selector) { const r = await until(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((q) => q.offsetWidth); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2].map((v) => Math.round(v * devicePixelRatio)); })()`, 30); shell(`input tap ${r.join(' ')}`); }
/** Both thumbs on the sticks on the screen. l and r: how far they are pushed, from -1 to 1, right and down. */
async function sticks(l, r, ms) {
  const at = await ask("['.stick.left', '.stick.right'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, b.width / 2]; })"), points = (k) => [l, r].map((v, i) => ({ id: i, x: Math.round(at[i][0] + v[0] * at[i][2] * k), y: Math.round(at[i][1] + v[1] * at[i][2] * k) }));
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) }); for (const k of [0.5, 1]) { await wait(60); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(k) }); } await wait(ms); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const start = () => shell(`am start -W -n ${APP}/.MainActivity`), stop = () => { socket?.close(); socket = null; shell(`am force-stop ${APP}`); };
async function internet(on) { shell(`svc wifi ${on ? 'enable' : 'disable'}; svc data ${on ? 'enable' : 'disable'}`); for (let i = 0; i < 40; i++) { const up = !/Active default network: none/.test(shell('dumpsys connectivity | grep "Active default network"')); if (up === on) break; await wait(1000); } await wait(on ? 3000 : 500); }

/** Virtual controllers, made with Android's own test tool. Numbers are those of the Linux input system. */
function controller(file, name, vendor, product, keys, axes, moves) {
  const lines = [{ id: 1, command: 'register', name, vid: vendor, pid: product, bus: 'usb', configuration: [{ type: 100, data: [1, 3] }, { type: 101, data: keys }, { type: 103, data: Object.keys(axes).map(Number) }], abs_info: Object.entries(axes).map(([code, [minimum, maximum, value]]) => ({ code: +code, info: { value, minimum, maximum, fuzz: 0, flat: 0, resolution: 0 } })) }];
  for (const m of moves) lines.push(typeof m === 'number' ? { id: 1, command: 'delay', duration: m } : { id: 1, command: 'inject', events: [...m, 0, 0, 0] });
  const local = path.join(folder, file); fs.writeFileSync(local, lines.map((l) => JSON.stringify(l)).join('\n')); adb('push', local, `/data/local/tmp/${file}`); const run = spawn('adb', ['shell', `uinput /data/local/tmp/${file}`], { stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; run.stdout.on('data', (d) => (said += d)); run.stderr.on('data', (d) => (said += d)); return { done: new Promise((ok) => run.on('exit', ok)), said: () => said.slice(0, 400) };
}
const XBOX = { 0: [-32768, 32767, 0], 1: [-32768, 32767, 0], 2: [0, 255, 0], 3: [-32768, 32767, 0], 4: [-32768, 32767, 0], 5: [0, 255, 0], 16: [-1, 1, 0], 17: [-1, 1, 0] }, RADIO = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i, [0, 2047, 1024]]));

async function step(name, f) { const t = Date.now(); try { const v = await f(); seen.steps[name] = v ?? true; console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`, v === undefined ? '' : JSON.stringify(v)); } catch (e) { seen.steps[name] = { failed: e.message.slice(0, 500) }; console.log(`FAIL  ${name}: ${e.message.slice(0, 500)}`); try { picture(`failed-${name.replace(/\W+/g, '-')}`); } catch { throw new Error('The emulator itself has stopped'); } } }

(async () => {
  seen.android = shell('getprop ro.build.version.release'); shell('settings put secure immersive_mode_confirmations confirmed; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global hide_error_dialogs 1; logcat -c'); spawn('adb', ['logcat'], { stdio: ['ignore', fs.openSync(path.join(folder, 'log.txt'), 'w'), 'ignore'] });
  await step('install', () => { const r = adb('install', '-r', apk); if (!/Success/.test(r)) throw new Error(r); });
  await step('no internet', () => internet(false)); start();

  if (kind === 'too-old') await step('says that the web view is too old', async () => { const v = await until("(document.querySelector('.sorry') || {}).innerText", 60); await wait(1000); picture('too-old'); return { webView: /Chrome\/(\d+)/.exec(await ask('navigator.userAgent'))[1], text: v }; });
  else {
    await step('starts without internet', async () => { await until(HOME, 120); await wait(4000); picture('home'); return ask("({ webView: /Chrome\\/(\\d+)/.exec(navigator.userAgent)[1], screen: [innerWidth, innerHeight, devicePixelRatio], inside: ![...document.scripts].some((s) => s.src), controllers: typeof AndroidPads, saver: typeof AndroidSaver, device: JSON.parse(localStorage.getItem('opendrone.device')) })"); });
    await step('a tap on Fly starts a flight', async () => { await tap('.flynow'); await wait(1500); if ((await ask(PANEL)) === 'Rules') await tap('.norule'); await until("document.querySelector('#app').dataset.screen === 'flight' && !document.querySelector('.loading')", 60); await wait(1500); picture('ready'); });
    await step('two thumbs unlock the motors', async () => { await sticks([0.95, 0.95], [-0.95, 0.95], 3500); await until("!document.querySelector('.feed').classList.contains('locked')", 10); });
    await step('the left thumb takes off', async () => { for (let i = 0; i < 4 && (await ask(NUMBERS))[0] < 2; i++) await sticks([0, -0.95], [0, 0], 3000); const n = await ask(NUMBERS); picture('touch'); if (!(n[0] >= 2)) throw new Error('Height ' + n[0]); return { height: n[0] }; });
    // The left stick goes up first, so that the drone is above the rings when the right stick sends it forward. Then Start, and A on "Keep flying".
    await step('an Xbox controller flies, pauses and goes on', async () => {
      const from = (await ask(NUMBERS))[0], pad = controller('xbox.json', 'Microsoft X-Box 360 pad', 0x045e, 0x028e, [304, 305, 307, 308, 310, 311, 314, 315, 316, 317, 318], XBOX, [5000, [3, 1, -32768], 5000, [3, 1, 0], 1500, [3, 4, -32768], 3000, [3, 4, 0], 5000, [1, 315, 1], 500, [1, 315, 0], 6000, [1, 304, 1], 500, [1, 304, 0], 6000]), out = {};
      await until('JSON.parse(AndroidPads.read()).length', 40); out.name = await ask('JSON.parse(AndroidPads.read())[0].id'); out.height = await until(`(() => { const v = ${NUMBERS}[0]; return v > ${from + 4} ? v : 0; })()`, 20); out.speed = await until(`(() => { const v = ${NUMBERS}[1]; return v > 2 ? v : 0; })()`, 20); await ask('AndroidPads.shake(0.8, 150)'); out.sticksOnScreen = await ask("getComputedStyle(document.querySelector('.stick.left')).display !== 'none'"); picture('controller');
      await until(`${PANEL} === 'Paused'`, 30); picture('controller-paused'); await until("!document.querySelector('.panel')", 30); await pad.done; if (pad.said()) out.tool = pad.said(); if (out.sticksOnScreen) throw new Error('The sticks are still on the screen'); return out;
    });
    await step('an RC transmitter reports all of its channels', async () => {
      const moves = [5000]; for (let c = 0; c < 8; c++) moves.push([3, c, 2047], 700, [3, c, 1024], 500); await ask("window.moved = {}; window.watching = setInterval(() => { for (const p of JSON.parse(AndroidPads.read())) for (const k in p.axes) if (Math.abs(p.axes[k]) > 0.5) (moved[p.id] ??= {})[k] = 1; }, 60); 1");
      await controller('radio.json', 'OpenTX RM TX16S Joystick', 0x1209, 0x4f54, Array.from({ length: 24 }, (_, i) => 288 + i), RADIO, [...moves, 1500]).done; const r = await ask("clearInterval(watching); Object.keys(moved['OpenTX RM TX16S Joystick'] ?? {}).map(Number)"); if (r.length !== 8) throw new Error('Only these moved: ' + r); return r;
    });
    await step('comes back from the background', async () => { shell('input keyevent HOME'); await wait(6000); start(); await until(`${PANEL} === 'Paused'`, 30); await wait(2500); picture('back'); await tap('.panel .primary'); await until("!document.querySelector('.panel')", 20); });
    await step('starts again after a crash and draws less', async () => { void send('Page.crash').catch(() => {}); await wait(4000); await until(HOME, 90); const d = JSON.parse(await ask("localStorage.getItem('opendrone.device')")); if (!d.died) throw new Error('It did not notice the crash: ' + JSON.stringify(d)); return { level: d.playing }; });
    await step('does not restart forever', async () => { for (let i = 0; i < 3; i++) { void send('Page.crash').catch(() => {}); await wait(4000); if (i < 2) await until(HOME, 90); } shell('uiautomator dump /sdcard/ui.xml'); const ui = shell('cat /sdcard/ui.xml'); picture('keeps-stopping'); if (!/keeps stopping/.test(ui)) throw new Error('No message'); });
    await step('plays the website with internet', async () => { stop(); await internet(true); start(); await until(HOME, 120); await wait(4000); picture('website'); const inside = await ask('![...document.scripts].some((s) => s.src)'); if (inside) throw new Error('This is the saved copy'); });
    await step('saves a copy for offline play', async () => { for (let i = 0; i < 30; i++) { const l = shell('logcat -d -s OpenDrone:I'); if (/Saved a new offline copy|Offline copy unchanged/.test(l)) return; await wait(1000); } throw new Error('Not saved'); });
  }
  seen.errors = [...new Set(errors)]; seen.ok = (kind === 'too-old' || !errors.length) && Object.values(seen.steps).every((s) => !s?.failed);
})().catch((e) => { seen.why = e.message; }).finally(() => {
  fs.writeFileSync(path.join(folder, 'check.json'), JSON.stringify(seen, null, 1)); console.log(JSON.stringify({ android: seen.android, ok: seen.ok, why: seen.why, errors: seen.errors })); process.exit(seen.ok ? 0 : 1);
});
