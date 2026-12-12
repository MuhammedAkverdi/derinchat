// Web ile aynı renk dili (apps/web/src/index.css)
import 'expo-sqlite/localStorage/install';
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

const light = {
  bg: '#f8fafc',
  sidebar: '#f1f5f9',
  surface: '#ffffff',
  surface2: '#eff4fa',
  border: '#e2e8f0',
  text: '#0f172a',
  muted: '#566376',
  brand: '#1d4ed8',
  brandSolid: '#2563eb',
  brandSoft: '#ebf2ff',
  ai: '#f1f6ff',
  ok: '#15803d',
  okSolid: '#16a34a',
  okSoft: '#ecfdf5',
  warn: '#b45309',
  warnSoft: '#fef3c7',
  danger: '#b91c1c',
  dangerSolid: '#dc2626',
  dangerSoft: '#fee2e2',
  header: '#ffffff',
};
const dark: typeof light = {
  bg: '#0b111e',
  sidebar: '#080d18',
  surface: '#111827',
  surface2: '#182235',
  border: '#1f2d45',
  text: '#f1f5f9',
  muted: '#94a3b8',
  brand: '#60a5fa',
  brandSolid: '#2563eb',
  brandSoft: '#172554',
  ai: '#121d33',
  ok: '#4ade80',
  okSolid: '#16a34a',
  okSoft: '#0d2b1d',
  warn: '#fbbf24',
  warnSoft: '#2c210e',
  danger: '#f87171',
  dangerSolid: '#dc2626',
  dangerSoft: '#311417',
  header: '#111827',
};
export type Colors = typeof light;
export type ThemePref = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'derinchat.theme';

interface ThemeContextValue {
  pref: ThemePref;
  setPref: (next: ThemePref) => void;
  dark: boolean;
  hydrated: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredThemePref(): ThemePref {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (raw === 'system' || raw === 'light' || raw === 'dark') return raw;
  } catch {
    // localStorage erişimi yoksa varsayılana düş
  }
  return 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const sysScheme = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPrefState(readStoredThemePref());
    setHydrated(true);
  }, []);

  const setPref = useCallback((next: ThemePref) => {
    setPrefState(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      }
    } catch {
      // localStorage yazımı engellendiğinde sessizce devam et
    }
  }, []);

  const dark = pref === 'system' ? sysScheme === 'dark' : pref === 'dark';

  const value = useMemo<ThemeContextValue>(() => ({ pref, setPref, dark, hydrated }), [pref, setPref, dark, hydrated]);

  return createElement(ThemeContext.Provider, { value }, children);
}

const noopSetPref = (_next: ThemePref) => {};

export const useThemePref = (): { pref: ThemePref; setPref: (next: ThemePref) => void } => {
  const ctx = useContext(ThemeContext);
  if (!ctx) return { pref: 'system', setPref: noopSetPref };
  return { pref: ctx.pref, setPref: ctx.setPref };
};

export const useIsDark = (): boolean => {
  const ctx = useContext(ThemeContext);
  const sysDark = useColorScheme() === 'dark';
  return ctx ? ctx.dark : sysDark;
};

export const useThemeHydrated = (): boolean => {
  const ctx = useContext(ThemeContext);
  return ctx ? ctx.hydrated : true;
};

export const useColors = (): Colors => (useIsDark() ? dark : light);

export {
  timeOf,
  initials,
  localDate,
  sameDay,
  dayLabel,
  dueLabel,
  groupConversationsByDate,
  type MobileConversationGroup,
} from './format';
