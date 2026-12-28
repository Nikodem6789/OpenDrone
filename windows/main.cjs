// OpenDrone for Windows. Plays the website when there is internet and downloads a copy meanwhile. Without internet it plays that copy.
// The copy is served at the website's own address, so settings, medals and the album are the same in both.
'use strict';
const { app, BrowserWindow, dialog, net, powerSaveBlocker, session, shell } = require('electron');
const fs = require('node:fs'), path = require('node:path');

const SITE = 'https://nikodem6789.github.io/OpenDrone/', COPY = SITE + 'offline.html';
/** How long the website may take to start before the copy is used. */
const PATIENCE = 12000;
/** USB maker number of DJI, the way Electron writes it. */
const DJI = String(0x2ca3);
/** What the page may use. Everything else is refused. */
const ALLOWED = new Set(['fullscreen', 'keyboardLock', 'pointerLock', 'serial', 'screen-wake-lock', 'speaker-selection']);
const argument = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3), OFFLINE = process.argv.includes('--offline'), CHECK = argument('check');

let win, offline = false, patience, awake = -1;
const own = (name) => path.join(app.getPath('userData'), name), saved = () => own(`offline-${app.getVersion()}.html`), bundled = path.join(__dirname, 'offline.html');
const read = (file, or) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return or; } };
const isSite = (url) => url.startsWith(SITE), outside = (url) => { if (url.startsWith('https://')) void shell.openExternal(url); };
const run = (code) => win.webContents.executeJavaScript(code, true).catch(() => null);

/** The newest copy that is on this computer. The one inside the app is used until a newer one has been downloaded. */
const copy = () => (fs.existsSync(saved()) ? saved() : bundled);
function playOffline(why) {
  clearTimeout(patience); if (offline || win.isDestroyed()) return; offline = true; console.log(why);
  session.defaultSession.protocol.handle('https', (r) => (r.url.split(/[?#]/)[0] === SITE ? new Response(fs.readFileSync(copy()), { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response(null, { status: 404 })));
  void win.loadURL(SITE + (CHECK ? '#debug' : '')).catch(() => {});
}
async function download() {
  try {
    const mark = own('offline.json'), old = read(mark, {}), known = fs.existsSync(saved()) && old.version === app.getVersion() ? old.etag : undefined, r = await net.fetch(COPY, { headers: known ? { 'If-None-Match': known } : {}, cache: 'no-cache' });
    if (r.status === 304) return; if (!r.ok) throw new Error(`status ${r.status}`); const text = await r.text();
    if (text.length < 200000 || !text.includes('OpenDrone') || !/<\/html>\s*$/i.test(text)) throw new Error('this is not the game'); // for example the sign-in page of a hotel
    fs.writeFileSync(saved() + '.new', text); fs.renameSync(saved() + '.new', saved()); fs.writeFileSync(mark, JSON.stringify({ version: app.getVersion(), etag: r.headers.get('etag') ?? undefined }));
    for (const f of fs.readdirSync(app.getPath('userData'))) if (/^offline-.*\.html(\.new)?$/.test(f) && own(f) !== saved()) fs.rmSync(own(f), { force: true });
    console.log('Saved a new offline copy');
  } catch (e) { console.log(`Offline copy not updated: ${e.message}`); }
}

/** Remotes that plug in with a cable. A DJI remote is picked by itself, anything else is your choice. */
async function choosePort(event, ports, _page, done) {
  event.preventDefault(); const dji = ports.filter((p) => p.vendorId === DJI), main = dji.find((p) => /protocol/i.test(p.displayName ?? '')) ?? (dji.length === 1 ? dji[0] : null); if (main) { done(main.portId); return; }
  if (!ports.length) { done(''); await dialog.showMessageBox(win, { type: 'info', title: 'OpenDrone', message: 'No remote found', detail: 'Switch the remote on and use the USB-C port at the bottom. If it still does not show up, install DJI Assistant 2 once: it brings the driver.' }); return; }
  const list = ports.slice(0, 6), { response } = await dialog.showMessageBox(win, { type: 'question', title: 'OpenDrone', message: 'Which one is the remote?', buttons: [...list.map((p) => p.displayName || p.portName), 'Cancel'], cancelId: list.length, noLink: true }); done(list[response]?.portId ?? '');
}

function open() {
  const last = read(own('window.json'), { width: 1280, height: 760, max: true, full: false }), page = session.defaultSession;
  win = new BrowserWindow({ width: Math.max(480, last.width), height: Math.max(320, last.height), minWidth: 480, minHeight: 320, show: false, backgroundColor: '#16224f', title: 'OpenDrone', icon: path.join(__dirname, 'icon.ico'), webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false, backgroundThrottling: !CHECK } });
  win.removeMenu(); if (last.max) win.maximize(); win.once('ready-to-show', () => win.show()); let full = last.full;
  win.on('close', () => { const b = win.getNormalBounds(); try { fs.writeFileSync(own('window.json'), JSON.stringify({ width: b.width, height: b.height, max: win.isMaximized(), full })); } catch { /* the size is not worth an error */ } });
  win.on('enter-html-full-screen', () => (full = true)); win.on('leave-html-full-screen', () => (full = false));
  // With a controller nobody touches the mouse or the keys, and Windows would switch the screen off.
  win.on('focus', () => { if (awake < 0) awake = powerSaveBlocker.start('prevent-display-sleep'); }); win.on('blur', () => { if (awake >= 0) powerSaveBlocker.stop(awake); awake = -1; });

  page.setPermissionRequestHandler((_w, what, done) => done(ALLOWED.has(what))); page.setPermissionCheckHandler((_w, what) => ALLOWED.has(what)); page.setDevicePermissionHandler((d) => d.deviceType === 'serial'); page.on('select-serial-port', choosePort);
  page.on('will-download', (_e, file) => file.setSaveDialogOptions({ defaultPath: path.join(app.getPath(file.getMimeType().startsWith('video') ? 'videos' : 'pictures'), file.getFilename()) }));
  const web = win.webContents; web.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; }); web.on('will-navigate', (e) => { if (!isSite(e.url)) { e.preventDefault(); outside(e.url); } });
  web.on('before-input-event', (e, key) => { if (key.type === 'keyDown' && !key.isAutoRepeat && (key.key === 'F11' || (key.key === 'Enter' && key.alt))) { e.preventDefault(); void run('document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()'); } });
  web.on('did-fail-load', (_e, code, text, _url, main) => { if (main && code !== -3) playOffline(`No internet (${text}). Playing the saved copy`); });
  web.on('did-navigate', (_e, _url, status) => { if (status >= 400) playOffline(`The website answered ${status}. Playing the saved copy`); });
  web.on('did-finish-load', () => { if (full && last.full) { last.full = false; void run('document.documentElement.requestFullscreen()'); } });
  // The game draws less after a crash, so a new start usually helps. If it does not, say so instead of trying forever.
  let stops = 0, lastStop = 0;
  web.on('render-process-gone', async (_e, why) => {
    console.log(`The page stopped: ${why.reason}`); if (why.reason === 'clean-exit' || win.isDestroyed()) return;
    stops = Date.now() - lastStop < 120000 ? stops + 1 : 1; lastStop = Date.now(); if (stops < 4) { web.reload(); return; }
    const { response } = await dialog.showMessageBox(win, { type: 'error', title: 'OpenDrone', message: 'OpenDrone keeps stopping', detail: 'Close other programs or restart the computer. If it still happens, update the driver of your graphics card.', buttons: ['Try again', 'Close'], cancelId: 1, noLink: true });
    if (response === 1) app.quit(); else { stops = 0; web.reload(); }
  });
  if (CHECK) { win.show(); void require('./check.cjs')(win, CHECK, () => offline); }

  if (OFFLINE || !net.isOnline()) { playOffline('No internet. Playing the saved copy'); return; }
  void win.loadURL(SITE + (CHECK ? '#debug' : '')).catch(() => {}); void download();
  patience = setTimeout(async () => { if (!(await run("!!document.querySelector('.home')"))) playOffline('The website is not answering. Playing the saved copy'); }, PATIENCE);
}

app.setAppUserModelId('io.github.nikodem6789.opendrone');
// Laptops with two graphics chips should use the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');
// Without a working graphics driver the game is drawn by the processor. Slow, but it starts.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
if (CHECK || app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(open);
} else app.quit();
