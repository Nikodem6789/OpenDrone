// Flies the game in a real Safari or Firefox and writes what it saw into a folder. It talks to the browser's own driver, so nothing has to be installed.
// node browsers.cjs <safari|firefox|webkit|chrome> <address of the game> <folder>
'use strict';
const { spawn } = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const [browser, address, folder] = process.argv.slice(2), seen = { browser, ok: false, maps: {} }; fs.mkdirSync(folder, { recursive: true });
const { run, args = [], port, want } = {
  safari: { run: 'safaridriver', args: ['-p', '4491'], port: 4491, want: { browserName: 'safari' } },
  firefox: { run: 'geckodriver', args: ['--port', '4492'], port: 4492, want: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'], prefs: { 'webgl.force-enabled': true } } } },
  // The engine of Safari on Linux: apt install webkit2gtk-driver.
  webkit: { run: 'WebKitWebDriver', args: ['--port=4494'], port: 4494, want: { 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } },
  chrome: { run: 'chromedriver', args: ['--port=4493'], port: 4493, want: { browserName: 'chrome', 'goog:chromeOptions': { binary: process.env.CHROME, args: ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } },
}[browser];
const driver = spawn(run, args, { stdio: 'ignore' }), wait = (ms) => new Promise((r) => setTimeout(r, ms));

let session = '';
async function call(method, url, body) { const r = await fetch(`http://127.0.0.1:${port}${session && `/session/${session}`}${url}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), v = (await r.json()).value; if (v?.error) throw new Error(`${v.error}: ${v.message}`.slice(0, 400)); return v; }
/** Runs code in the page. It may use await. */
const ask = (code) => call('POST', '/execute/async', { script: `const done = arguments[arguments.length - 1]; (async () => { ${code} })().then((v) => done({ v }), (e) => done({ e: String(e && e.stack || e) }));`, args: [] }).then((r) => { if (r?.e) throw new Error(r.e.slice(0, 500)); return r?.v; });
async function until(code, seconds) { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(250)) if (await ask(`return !!(${code})`)) return; throw new Error(`Waited ${seconds} s for: ${code}. The page says: ${await ask('return document.body.textContent.slice(-300)')}`); }
/** Safari's own pictures leave out most of the page, and on GitHub's virtual Macs it paints no page at all. So there the 3D picture itself is saved, without the buttons. */
const DRAWN = "const c = document.querySelector('canvas.view'); return await new Promise((ok) => requestAnimationFrame(() => ok(c.toDataURL('image/jpeg', 0.9).split(',')[1])));";
const picture = async (name) => { const own = browser === 'safari'; fs.writeFileSync(path.join(folder, `${browser}-${name}.${own ? 'jpg' : 'png'}`), Buffer.from(own ? await ask(DRAWN) : await call('GET', '/screenshot'), 'base64')); };

(async () => {
  for (let i = 0; ; i++) { try { await fetch(`http://127.0.0.1:${port}/status`); break; } catch (e) { if (i > 60) throw e; await wait(500); } }
  const s = await call('POST', '/session', { capabilities: { alwaysMatch: want } }); session = s.sessionId; seen.version = `${s.capabilities.browserVersion} on ${s.capabilities.platformName}`;
  await call('POST', '/timeouts', { script: 60000, pageLoad: 60000 }); await call('POST', '/window/rect', { width: 1280, height: 800 }); await call('POST', '/url', { url: address + '#debug' });
  await until("document.querySelector('.home .flynow') && window.settings", 90); await ask("window.wrong = []; addEventListener('error', (e) => wrong.push(e.message)); addEventListener('unhandledrejection', (e) => wrong.push(String(e.reason))); const say = console.error; console.error = (...a) => { wrong.push(a.map(String).join(' ').slice(0, 400)); say(...a); };"); await wait(3000); await picture('home');
  Object.assign(seen, await ask("const g = game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return { agent: navigator.userAgent, graphics: g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER), level: game.quality, device: JSON.parse(localStorage.getItem('opendrone.device')), can: { gamepad: 'getGamepads' in navigator, serial: 'serial' in navigator, record: typeof MediaRecorder !== 'undefined' && ['video/mp4', 'video/webm'].filter((t) => MediaRecorder.isTypeSupported(t)), encode: typeof VideoEncoder, voice: 'speechSynthesis' in window, fullscreen: !!document.fullscreenEnabled } };"));
  for (const map of ['valley', 'city', 'canyon', 'island', 'peak']) {
    await ask(`Object.assign(settings, { rules: false, training: false, mode: 'free', craft: 'atom', map: '${map}', wind: 0, tips: false }); document.querySelector('.flynow').click();`); await until('game.running && input.enabled', 60); await ask('game.arm(); game.takeoff();'); await until('game.agl > 1', 60);
    seen.maps[map] = await ask("let n = 0; const t = performance.now(); await new Promise((ok) => { const f = () => { n++; performance.now() - t < 4000 ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); }); return { fps: Math.round(n / (performance.now() - t) * 1000), level: game.quality, resolution: +game.pacer.scale.toFixed(2) };"); await picture(map);
    if (map === 'valley') { seen.photo = await ask("const b = await game.photo(); if (!b) return 'none'; const i = await createImageBitmap(b); return `${b.type}, ${i.width}x${i.height}, ${Math.round(b.size / 1000)} kB`;").catch((e) => 'FAILED ' + e.message); await ask("game.end('crash', 'You crashed', 'a', 'b');"); await until("document.querySelector('.panel.over')", 20); await ask("[...document.querySelectorAll('.panel button')].find((b) => /Repair/.test(b.textContent)).click();"); await until("document.querySelector('.bench')", 20); await wait(1500); await picture('workbench'); await ask("document.querySelector('.bench .back').click();"); await wait(500); }
    await ask("[...document.querySelectorAll('.panel button')].find((b) => /Home/.test(b.textContent))?.click(); if (document.querySelector('#app').dataset.screen !== 'home') { document.querySelector('button.back').click(); await new Promise((r) => setTimeout(r, 400)); [...document.querySelectorAll('.panel button')].find((b) => /Home/.test(b.textContent))?.click(); }"); await until("document.querySelector('#app').dataset.screen === 'home'", 20);
  }
  seen.wrong = await ask('return wrong;'); seen.ok = !seen.wrong.length;
})().catch(async (e) => { seen.why = e.message; try { Object.assign(seen, await ask("const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { wrong: window.wrong, state: { screen: document.querySelector('#app').dataset.screen, panel: document.querySelector('.panel h2')?.textContent, hidden: document.hidden, size: [innerWidth, innerHeight, outerWidth, outerHeight, devicePixelRatio], app: document.querySelector('#app').getAttribute('style'), middle: e && e.tagName + '.' + e.className, over: !!game.over, paused: game.paused } };")); } catch (q) { seen.state = q.message; } try { await picture('failed'); } catch { /* no picture either */ } }).finally(async () => {
  try { await call('DELETE', ''); } catch { /* it is gone already */ } driver.kill(); fs.writeFileSync(path.join(folder, `${browser}.json`), JSON.stringify(seen, null, 1)); console.log(JSON.stringify(seen, null, 1)); process.exit(seen.ok ? 0 : 1);
});
