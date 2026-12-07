// Web ile aynı renk dili (apps/web/src/index.css)
import { useColorScheme } from 'react-native';

const light = {
  bg: '#f6f7fb', surface: '#ffffff', surface2: '#f1f3f9', border: '#e3e7f0', text: '#0f172a', muted: '#64748b',
  brand: '#2563eb', brandSoft: '#e8efff', ai: '#eef3ff', ok: '#15803d', okSoft: '#e7f6ec', warn: '#b45309', warnSoft: '#fdf3e2',
  danger: '#dc2626', dangerSoft: '#fdecec', header: '#0b1b3f',
};
const dark: typeof light = {
  bg: '#0a0f1d', surface: '#0f172a', surface2: '#162036', border: '#1f2a44', text: '#e5ebf7', muted: '#8a97b2',
  brand: '#4f86ff', brandSoft: '#16264a', ai: '#121f3c', ok: '#4ade80', okSoft: '#0f2a1b', warn: '#fbbf24', warnSoft: '#2b2110',
  danger: '#f87171', dangerSoft: '#2c1414', header: '#070d1c',
};
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toLocaleUpperCase('tr')).join('') || '?';
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
