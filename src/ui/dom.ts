type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** Small element builder: h('button.big', { onclick }, 'Text'). */
export function h<K extends keyof HTMLElementTagNameMap = 'div'>(sel: string, props: Props | null = null, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = sel.split('.');
  const e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'html') e.innerHTML = v as string;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...(kids.flat().filter((q) => q || q === '') as (Node | string)[]));
  return e as HTMLElementTagNameMap[K];
}
/** True while the app is drawn on its side on an upright phone, which is a setting. */
export const view = { turned: false };
/** Pointer position inside an element, measured along the element's own edges. */
export function local(e: PointerEvent, el: HTMLElement) {
  const r = el.getBoundingClientRect();
  // In very small windows the whole app is drawn smaller, so convert screen pixels back to the app's own.
  const k = el.offsetWidth ? (view.turned ? r.height : r.width) / el.offsetWidth : 1;
  return view.turned ? { x: (e.clientY - r.top) / k, y: (r.right - e.clientX) / k } : { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
}
const I = (body: string, box = 24) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const icons = {
  sun: I('<circle cx="12" cy="12" r="4.200" fill="currentColor"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/>'),
  moon: I('<path d="M20 14.500A8.500 8.500 0 019.500 4a8.500 8.500 0 1010.500 10.500z" fill="currentColor"/>'),
  logo: I('<g stroke-width="3"><path d="M14.6 3.4a9 9 0 016 6M20.6 14.6a9 9 0 01-6 6M9.400 20.600a9 9 0 01-6-6M3.400 9.400a9 9 0 016-6"/></g><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>'),
  sliders: I('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
  tilt: I('<circle cx="12" cy="12" r="8.500"/><path d="M4.500 15l15-6"/>'),
  back: I('<path d="M15 4l-8 8 8 8"/>'),
  gimbal: I('<path d="M8 3h8M12 3v4"/><rect x="4" y="8" width="16" height="12" rx="4" fill="currentColor"/><circle cx="12" cy="14" r="3.4" fill="#111" stroke="none"/>'),
  sat: I('<path d="M9 7l3-3 3 3-3 3zM14 12l3-3 3 3-3 3z" fill="currentColor"/><path d="M11 9l4 4-3 3-4-4zM5 13a6 6 0 006 6M3 17a4 4 0 004 4"/>'),
  more: I('<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>'),
  photo: I('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M6 15l4-5 3 3 2-2 3 4"/>'),
  video: I('<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 11l6-4v10l-6-4z"/>'),
  album: I('<path d="M6 3h12"/><rect x="3" y="6" width="18" height="15" rx="2.5" fill="currentColor"/><path d="M4 15c4-5 6 2 9-1s4-3 7-1" stroke="#111"/>'),
  home: I('<ellipse cx="12" cy="17" rx="9.5" ry="4.2"/><path d="M12 3v10M8.5 9.5L12 13l3.5-3.5"/><path d="M10 16v2.6M14 16v2.6M10 17.3h4" stroke-width="1.4"/>'),
  person: I('<circle cx="12" cy="7.5" r="4" fill="currentColor"/><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7z" fill="currentColor"/>'),
  cap: I('<path d="M12 4L1.5 9 12 14l10.5-5z" fill="currentColor"/><path d="M6 12v5c3 2.6 9 2.6 12 0v-5M22 9.5V15"/>'),
  view: I('<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><path d="M9 10l6 4M15 10l-6 4"/><circle cx="8.4" cy="9.6" r="1.3"/><circle cx="15.6" cy="9.6" r="1.3"/><circle cx="8.4" cy="14.4" r="1.3"/><circle cx="15.6" cy="14.4" r="1.3"/>'),
  camera: I('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/>'),
  alert: I('<path d="M6 19v-6a6 6 0 0112 0v6z" fill="currentColor"/><path d="M4 21h16M12 2v2M3.5 6l1.6 1.2M20.5 6l-1.6 1.2"/>'),
  phone: I('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'),
  remote: I('<rect x="2" y="9" width="20" height="10" rx="4"/><circle cx="7" cy="14" r="1.8"/><circle cx="17" cy="14" r="1.8"/><path d="M9 9V5M15 9V5"/>'),
  drone: I('<path d="M8 8l8 8M16 8l-8 8"/><circle cx="6" cy="6" r="3.2"/><circle cx="18" cy="6" r="3.2"/><circle cx="6" cy="18" r="3.2"/><circle cx="18" cy="18" r="3.2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="currentColor"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3z"/>'),
  arrow: I('<path d="M3 12h17M14 6l6 6-6 6"/>'),
  close: I('<path d="M5 5l14 14M19 5L5 19"/>'),
  chevron: I('<path d="M9 5l7 7-7 7"/>'),
  map: I('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
  fire: I('<path d="M12.400 2.500c.8 4 5.600 5.700 5.600 11a6 6 0 01-12 0c0-2.200 1.100-3.800 2.300-4.900.2 1.700.9 2.600 2 2.900-.7-3 .3-6.300 2.100-9z" fill="currentColor"/>'),
  check: I('<path d="M4 12.5l5 5L20 6.5"/>'),
  plus: I('<path d="M12 4v16M4 12h16"/>'),
  shrink: I('<path d="M6 12h12" stroke-width="2.600"/>'),
  download: I('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'),
  unfull: I('<path d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/>'),
  full: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  up: I('<path d="M12 20V5M5 12l7-7 7 7"/>'),
  spin: I('<path d="M20 12a8 8 0 11-2.6-5.9M20 3v5h-5"/>'),
  replay: I('<path d="M4 12a8 8 0 102.6-5.9M4 3v5h5"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>'),
  play: I('<path d="M7 4l13 8-13 8z" fill="currentColor"/>'),
  pause: I('<path d="M8 5v14M16 5v14" stroke-width="4"/>'),
  heat: I('<path d="M10 13.500V5a2 2 0 014 0v8.500a4.200 4.200 0 11-4 0z"/><circle cx="12" cy="17" r="1.800" fill="currentColor"/><path d="M12 9v8M18 5h3M18 9h3M18 13h3"/>'),
  flag: I('<path d="M5 21V4M5 5h13l-3 4 3 4H5" fill="currentColor"/>'),
  star: I('<path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z" fill="currentColor"/>'),
  tool: I('<path d="M14.500 6.500a4.500 4.500 0 015.800-4.300l-3 3 .8 2.700 2.700.8 3-3" transform="translate(-2.600 .6)"/><path d="M13.500 10L4 19.500 5.500 21 15 11.500" fill="currentColor"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>'),
};
export const icon = (n: keyof typeof icons) => h<'span'>('span.i', { html: icons[n] });

export const segmented = <V>(options: [V, string][], get: () => V, set: (v: V) => void) => {
  const box = h('div.seg', { role: 'group' });
  const draw = () => box.replaceChildren(...options.map(([v, l]) => h('button', { 'aria-pressed': String(get() === v), onclick: () => { set(v); draw(); } }, l)));
  draw(); return box;
};
export const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
  const b = h('button.toggle', { role: 'switch', 'aria-label': label, 'aria-checked': String(get()), onclick: () => { set(!get()); b.setAttribute('aria-checked', String(get())); } });
  return b;
};
export const slider = (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, show: (v: number) => string) => {
  const out = h('output', null, show(get()));
  const i = h<'input'>('input', { type: 'range', min, max, step, value: get(), 'aria-label': label, oninput: () => { set(+i.value); out.textContent = show(+i.value); } });
  return h('div.slider', null, i, out);
};
export const row = (label: string, control: Node, note?: string) => h('div.row', null, h('div', null, h('div.row-t', null, label), note && h('div.row-n', null, note)), control);
