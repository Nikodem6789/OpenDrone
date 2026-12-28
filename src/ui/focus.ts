// Menus without a mouse: a controller, a TV remote or the arrow keys move the focus to the closest control in that direction.
import { view } from './dom';

const PICK = 'button, input, select, a[href], summary, video[controls], [data-stick]';
export type Way = 'up' | 'down' | 'left' | 'right';
interface Box { x: number; y: number; w: number; h: number }
/** Lower is better. null when the box is not in that direction at all. */
export function reach(a: Box, b: Box, way: Way): number | null {
  const side = way === 'left' || way === 'right', s = way === 'right' || way === 'down' ? 1 : -1, d = (side ? b.x - a.x : b.y - a.y) * s, size = side ? (a.w + b.w) / 2 : (a.h + b.h) / 2; if (d <= 1 || d < size * 0.45) return null;
  const off = Math.abs(side ? b.y - a.y : b.x - a.x), gap = Math.max(0, off - (side ? a.h + b.h : a.w + b.w) / 2); return Math.max(0, d - size) + gap * 3 + off * 0.18;
}
export class Focus {
  private held: HTMLElement | null = null;
  /** scope is the part of the screen that is on top right now. */
  constructor(private scope: () => HTMLElement | null) {}
  private list() { return [...(this.scope()?.querySelectorAll<HTMLElement>(PICK) ?? [])].filter((e) => !(e as HTMLButtonElement).disabled && e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); }
  private box(e: HTMLElement): Box { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return view.turned ? { x: y, y: -x, w: r.height, h: r.width } : { x, y, w: r.width, h: r.height }; }
  private to(e: HTMLElement | undefined) { if (!e) return; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  /** The control that has the focus, if it belongs to the part on top. */
  get now() { const e = document.activeElement as HTMLElement | null; return e && this.scope()?.contains(e) && e.matches(PICK) ? e : null; }
  move(way: Way) {
    const l = this.list(), e = this.now, side = way === 'left' ? -1 : way === 'right' ? 1 : 0; if (!e || !l.includes(e)) { this.to(l.find((q) => q.matches('[data-main], .primary, .flynow')) ?? l[0]); return; }
    if (side && e instanceof HTMLInputElement && e.type === 'range') { const span = +e.max - +e.min, step = Math.max(+e.step || 1, Math.round(span / 40 / (+e.step || 1)) * (+e.step || 1)); e.value = String(+e.value + side * step); e.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const a = this.box(e); let best: HTMLElement | undefined, low = Infinity; for (const q of l) { if (q === e) continue; const s = reach(a, this.box(q), way); if (s !== null && s < low) { low = s; best = q; } } this.to(best);
  }
  press(down: boolean) {
    if (!down) { this.held?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 77 })); this.held = null; return; } const e = this.now; if (!e) { this.move('down'); return; }
    if (e.matches('.hold')) { this.held = e; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 77 })); } else e.click();
  }
}
