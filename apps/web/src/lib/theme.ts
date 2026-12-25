import { useEffect } from 'react';
import { setPref, usePref } from './prefs';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'bb-theme';

function systemDark() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && systemDark());
  document.documentElement.classList.toggle('dark', dark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#A3311F' : '#C2361F');
}

/** Theme preference (system default) applied to <html>, following the OS while on "system". */
export function useTheme() {
  const choice = usePref<ThemeChoice>(KEY, 'system');
  useEffect(() => {
    applyTheme(choice);
    if (choice !== 'system' || typeof matchMedia === 'undefined') return;
    const query = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [choice]);
  return { choice, setChoice: (next: ThemeChoice) => setPref(KEY, next) };
}
