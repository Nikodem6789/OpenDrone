// Small pictures for the map and drone cards, taken in the simulator itself.
const files = import.meta.glob<string>('../pictures/*.webp', { eager: true, query: '?inline', import: 'default' });
export const pictures: Record<string, string> = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1, -5), v]));
