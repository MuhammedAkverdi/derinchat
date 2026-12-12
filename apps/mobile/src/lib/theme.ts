// Web ile aynı renk dili (apps/web/src/index.css)
import { useColorScheme } from 'react-native';

const light = {
  bg: '#f6f8fc',
  surface: '#ffffff',
  surface2: '#eff3fa',
  border: '#e2e8f2',
  text: '#0f172a',
  muted: '#52627a',
  brand: '#2563eb',
  brandSolid: '#2563eb',
  brandSoft: '#e8f0ff',
  ai: '#eef4ff',
  ok: '#166534',
  okSolid: '#16a34a',
  okSoft: '#e7f6ec',
  warn: '#b45309',
  warnSoft: '#fdf3e2',
  danger: '#b91c1c',
  dangerSolid: '#dc2626',
  dangerSoft: '#fdecec',
  header: '#0b1b3f',
};
const dark: typeof light = {
  bg: '#080d18',
  surface: '#0f1729',
  surface2: '#182338',
  border: '#22304c',
  text: '#edf2fc',
  muted: '#94a3bf',
  brand: '#6094ff',
  brandSolid: '#2563eb',
  brandSoft: '#16284d',
  ai: '#121f3a',
  ok: '#4ade80',
  okSolid: '#16a34a',
  okSoft: '#0f2a1b',
  warn: '#fbbf24',
  warnSoft: '#2b2110',
  danger: '#f87171',
  dangerSolid: '#dc2626',
  dangerSoft: '#2e1518',
  header: '#060b14',
};
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);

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
