import { useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'dc-theme';
const listeners = new Set<(mode: ThemeMode) => void>();

export function getTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // localStorage erişimi engellendiğinde varsayılana düş
  }
  return 'system';
}

export function isDarkResolved(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false;
}

export function applyTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // localStorage yazımı engellendiğinde sessizce devam et
  }

  if (typeof document !== 'undefined') {
    const dark = isDarkResolved(mode);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#080d18' : '#0b1b3f');
  }

  listeners.forEach((listener) => listener(mode));
}

export function initThemeListener(): () => void {
  applyTheme(getTheme());
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      applyTheme(getTheme());
    }
  };
  window.addEventListener('storage', handleStorage);

  if (typeof window.matchMedia !== 'function') {
    return () => window.removeEventListener('storage', handleStorage);
  }

  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  const handleChange = () => {
    if (getTheme() === 'system') {
      applyTheme('system');
    }
  };
  mql.addEventListener('change', handleChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    mql.removeEventListener('change', handleChange);
  };
}

export function useTheme(): [ThemeMode, (next: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(() => getTheme());

  useEffect(() => {
    const listener = (next: ThemeMode) => setMode(next);
    listeners.add(listener);
    setMode(getTheme());
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return [mode, applyTheme];
}
