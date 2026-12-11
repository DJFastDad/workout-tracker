import type { Settings } from '../data/types';

export function applyTheme(s: Pick<Settings, 'theme' | 'largeText'>): void {
  const dark =
    s.theme === 'dark' ||
    (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.largeText = String(s.largeText);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#101418' : '#f6f7f9');
}
