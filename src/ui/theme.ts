import { settings } from '../store';

const night = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => (settings.theme === 'auto' ? night.matches : settings.theme === 'dark');
export function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#0b1024' : '#16224f');
}
export const onDeviceTheme = (f: () => void) => night.addEventListener('change', f);
