// Web ile aynı renk dili (apps/web/src/index.css)
import { useColorScheme } from 'react-native';

const light = {
  bg: '#f8fafc',
  sidebar: '#f1f5f9',
  surface: '#ffffff',
  surface2: '#eff4fa',
  border: '#e2e8f0',
  text: '#0f172a',
  muted: '#64748b',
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
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
export const useIsDark = (): boolean => useColorScheme() === 'dark';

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
