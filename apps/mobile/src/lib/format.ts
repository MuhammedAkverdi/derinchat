// Tarih, saat ve metin yardımcıları (saf TypeScript, Türkçe yerel biçimlendirme)

const MS_PER_DAY = 86_400_000;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const GROUP_ORDER: readonly ('Bugün' | 'Dün' | 'Önceki')[] = ['Bugün', 'Dün', 'Önceki'];

function parseDate(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function calendarDayDiff(from: Date, to: Date): number {
  return Math.round((startOfLocalDay(to) - startOfLocalDay(from)) / MS_PER_DAY);
}

function parseLocalYmd(ymd: string): Date | null {
  const m = YMD_RE.exec(ymd);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

export const timeOf = (iso: string): string => {
  const d = parseDate(iso);
  if (!d) return '';
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
};

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]!.toLocaleUpperCase('tr'))
    .join('') || '?';

/** Yerel tarihe göre YYYY-AA-GG */
export const localDate = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const sameDay = (a: string, b: string): boolean => {
  const da = parseDate(a);
  const db = parseDate(b);
  if (!da || !db) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
};

export function dayLabel(iso: string, now = new Date()): string {
  const d = parseDate(iso);
  if (!d || Number.isNaN(now.getTime())) return '';
  const diff = calendarDayDiff(d, now);
  if (diff <= 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  return d.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    ...(diff < 7 ? { weekday: 'long' } : {}),
  });
}

export function dueLabel(
  due: string | null,
  today = localDate(),
): { text: string; tone: 'late' | 'soon' | 'normal' } | null {
  if (!due) return null;
  const dt = parseLocalYmd(due);
  const todayDt = parseLocalYmd(today);
  if (!dt || !todayDt) return null;
  const diff = Math.round((dt.getTime() - todayDt.getTime()) / MS_PER_DAY);
  if (diff < 0) return { text: `${-diff} gün gecikti`, tone: 'late' };
  if (diff === 0) return { text: 'Bugün', tone: 'soon' };
  if (diff === 1) return { text: 'Yarın', tone: 'soon' };
  return {
    text: dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }),
    tone: 'normal',
  };
}

export interface MobileConversationGroup<T> {
  title: 'Bugün' | 'Dün' | 'Önceki';
  items: T[];
}

export function groupConversationsByDate<T extends { updated_at: string }>(
  items: T[],
  now = new Date(),
): MobileConversationGroup<T>[] {
  const buckets: Record<'Bugün' | 'Dün' | 'Önceki', T[]> = {
    Bugün: [],
    Dün: [],
    Önceki: [],
  };
  const validNow = !Number.isNaN(now.getTime());

  for (const item of items) {
    const d = parseDate(item.updated_at);
    if (!d || !validNow) {
      buckets.Önceki.push(item);
      continue;
    }
    const diff = calendarDayDiff(d, now);
    if (diff <= 0) buckets.Bugün.push(item);
    else if (diff === 1) buckets.Dün.push(item);
    else buckets.Önceki.push(item);
  }

  return GROUP_ORDER.filter(title => buckets[title].length > 0).map(title => ({
    title,
    items: buckets[title],
  }));
}
