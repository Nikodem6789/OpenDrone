import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Writes sw.js, which lets the website open without internet. It keeps every file of the newest version, and forgets the version before. */
const keepCopy = (dir: string): Plugin => ({
  name: 'keep-copy', apply: 'build', closeBundle() {
    if (!existsSync(`${dir}/index.html`)) return; const files = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(`${dir}/${f}`).isFile() && !/^(sw\.js|preview\.jpg|offline\.html)$/.test(f)).sort(), sum = createHash('sha256'); for (const f of files) sum.update(f).update(readFileSync(`${dir}/${f}`));
    writeFileSync(`${dir}/sw.js`, `// Keeps the newest version of the game in the browser, for when there is no internet.
const NAME = 'opendrone-${sum.digest('hex').slice(0, 12)}', FILES = ${JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f)))};
addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('opendrone-') && n !== NAME).map((n) => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url), copy = () => caches.match('./', { ignoreSearch: true, ignoreVary: true }); if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/offline.html')) return;
  // The page itself comes from the internet if that takes less than five seconds, so that nobody is stuck with an old version.
  if (r.mode === 'navigate') { const net = fetch(r), late = new Promise((ok) => setTimeout(ok, 5000)).then(copy).then((q) => q ?? net); e.respondWith(Promise.race([net, late]).catch(async (no) => (await copy()) ?? Promise.reject(no))); return; }
  e.respondWith(caches.match(r, { ignoreVary: true }).then((q) => q ?? fetch(r)));
});
`);
  },
});

// `npm run build` makes a normal static site in dist/.
// `npm run build:single` makes one self-contained HTML file in dist-single/.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [keepCopy('dist')],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1600 },
}));
