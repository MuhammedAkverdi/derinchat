// Kenar çubuğu sohbet gruplama yardımcıları

export interface ConversationGroup<T> {
  label: 'Bugün' | 'Dün' | 'Önceki';
  items: T[];
}

const MS_PER_DAY = 86_400_000;
const GROUP_ORDER: readonly ConversationGroup<never>['label'][] = ['Bugün', 'Dün', 'Önceki'];

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Sohbetleri güncellenme tarihine göre yerel takvim günü gruplarına ayırır */
export function groupConversationsByDate<T extends { updated_at: string }>(
  items: readonly T[],
  now = new Date(),
): ConversationGroup<T>[] {
  const buckets: Record<ConversationGroup<T>['label'], T[]> = {
    Bugün: [],
    Dün: [],
    Önceki: [],
  };

  const todayStart = startOfLocalDay(now);

  for (const item of items) {
    const d = new Date(item.updated_at);
    if (Number.isNaN(d.getTime())) {
      buckets.Önceki.push(item);
      continue;
    }

    const diffDays = Math.round((todayStart - startOfLocalDay(d)) / MS_PER_DAY);
    if (diffDays <= 0) buckets.Bugün.push(item);
    else if (diffDays === 1) buckets.Dün.push(item);
    else buckets.Önceki.push(item);
  }

  return GROUP_ORDER
    .filter(label => buckets[label].length > 0)
    .map(label => ({ label, items: buckets[label] }));
}
