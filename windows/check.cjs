// OpenDrone.exe --check=<folder> starts the game by itself, flies for a few seconds, and writes what it saw into that folder.
// It is how a build is tested on a real Windows computer without anyone sitting there.
'use strict';
const { app } = require('electron'); const fs = require('node:fs'), path = require('node:path');

module.exports = async (win, folder, offline) => {
  const web = win.webContents, wait = (ms) => new Promise((r) => setTimeout(r, ms)), seen = { version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, system: `${process.platform} ${process.getSystemVersion()} ${process.arch}`, errors: [] };
  web.on('console-message', (e) => { if (e.level === 'error') seen.errors.push(e.message.slice(0, 300)); }); fs.mkdirSync(folder, { recursive: true });
  const ask = async (code) => web.executeJavaScript(code, true), until = async (code, seconds) => { for (let i = 0; i < seconds * 4; i++) { try { if (await ask(code)) return true; } catch { /* still loading */ } await wait(250); } throw new Error(`Waited ${seconds} s for: ${code}`); };
  const picture = async (name) => { const p = await web.capturePage(); fs.writeFileSync(path.join(folder, name), p.toPNG()); return p.getSize(); };
  try {
    await until("!!document.querySelector('.home .flynow') && !!window.settings && !document.querySelector('.loading')", 90); await wait(2500); seen.offline = offline(); seen.window = await picture('home.png');
    seen.device = await ask("(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return { webgl2: !!g, graphics: g && e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '', serial: 'serial' in navigator, gamepad: 'getGamepads' in navigator, voice: 'speechSynthesis' in window ? speechSynthesis.getVoices().length : -1, sound: typeof AudioContext }; })()");
    await ask("Object.assign(settings, { rules: false, training: false, mode: 'free', craft: 'atom', map: 'valley' }); document.querySelector('.flynow').click()"); await until('window.game.running', 60);
    await ask('window.game.arm(); window.game.takeoff()'); await until('window.game.agl > 1', 60); const from = await ask('[performance.now(), window.game.renderer.info.render.frame]'); await wait(5000); const to = await ask('[performance.now(), window.game.renderer.info.render.frame]');
    seen.fps = Math.round(((to[1] - from[1]) / (to[0] - from[0])) * 1000); seen.height = await ask('+window.game.agl.toFixed(2)'); seen.level = await ask('window.game.quality'); await picture('flight.png'); seen.ok = true;
  } catch (e) { seen.ok = false; seen.why = e.message; try { await picture('failed.png'); } catch { /* no picture either */ } }
  fs.writeFileSync(path.join(folder, 'check.json'), JSON.stringify(seen, null, 1)); console.log(JSON.stringify(seen)); app.exit(seen.ok ? 0 : 1);
};
