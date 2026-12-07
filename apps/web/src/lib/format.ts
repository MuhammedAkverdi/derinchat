// Tarih, saat ve küçük yardımcılar (Türkçe)

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

export function dayLabel(iso: string): string {
  const d = new Date(iso); const now = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}), weekday: diff < 7 ? 'long' : undefined });
}

export const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

export function relative(iso: string | null): string {
  if (!iso) return 'hiç';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
}

/** Yerel tarihe göre YYYY-AA-GG (toISOString UTC'ye kaydırır, kullanılmaz) */
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dueLabel(due: string | null): { text: string; tone: 'late' | 'soon' | 'normal' } | null {
  if (!due) return null;
  const today = localDate();
  const [y, m, d] = due.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const diff = Math.round((dt.getTime() - new Date(today.replace(/-/g, '/')).getTime()) / 86_400_000);
  if (diff < 0) return { text: `${-diff} gün gecikti`, tone: 'late' };
  if (diff === 0) return { text: 'Bugün', tone: 'soon' };
  if (diff === 1) return { text: 'Yarın', tone: 'soon' };
  return { text: dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }), tone: 'normal' };
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toLocaleUpperCase('tr')).join('') || '?';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
