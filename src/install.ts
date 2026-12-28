// The website as an app: put it on the home screen, and play it without internet. The Windows and Android apps have their own way to do that.
interface Ask extends Event { prompt(): Promise<unknown> }
let ask: Ask | null = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as Ask; });
const app = /OpenDroneApp|Electron/.test(navigator.userAgent), site = import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === 'localhost') && !app;
/** Opened from the home screen, or in one of the apps. */
export const installed = () => app || matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
/** Keeps a copy of the newest version in the browser. sw.js is written by vite.config.ts. */
export function keepCopy() {
  if (!site) return; const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.append(l);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => { /* Private windows do not allow it. The game works without. */ });
}
/** How to install it here. ask: the browser can do it with one click. Null when there is nothing to do. */
export function howTo(): { text: string; ask: (() => void) | null } | null {
  if (!site || installed()) return null; if (ask) return { text: 'Its own window, and it also opens without internet', ask: () => { void ask?.prompt(); ask = null; } };
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); return { text: `${apple ? 'Tap Share in Safari, then Add to Home Screen' : 'Open the menu of your browser and choose Install or Add to Home screen'}. After that it also opens without internet.`, ask: null };
}
