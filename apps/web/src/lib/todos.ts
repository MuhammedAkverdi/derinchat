// Todo listesi için saf istatistik, filtreleme ve gruplama yardımcıları

import type { Todo } from './types.ts';
import { localDate } from './format.ts';

export type TodoTab = 'open' | 'done';
export type TodoScope = 'all' | 'mine' | 'assigned';

export interface TodoGroup<T> {
  key: 'late' | 'today' | 'soon' | 'none' | 'done';
  title: string;
  items: T[];
}

export interface TodoStats {
  open: number;
  done: number;
  late: number;
  today: number;
  mineOpen: number;
  assignedOpen: number;
}

export interface FilterTodosOptions {
  tab: TodoTab;
  scope: TodoScope;
  person: string;
  query: string;
  authors: Record<string, string>;
  uid?: string;
}

/** Todo listesinden açık, biten, geciken, bugün ve kullanıcı odaklı sayaçları hesaplar */
export function computeTodoStats(
  todos: Todo[],
  authors: Record<string, string>,
  uid?: string,
  today = localDate(),
): TodoStats {
  let open = 0;
  let done = 0;
  let late = 0;
  let todayCount = 0;
  let mineOpen = 0;
  let assignedOpen = 0;

  for (const t of todos) {
    if (t.done) {
      done++;
      continue;
    }
    open++;
    if (t.due_date) {
      if (t.due_date < today) late++;
      else if (t.due_date === today) todayCount++;
    }
    if (uid) {
      if (authors[t.id] === uid) mineOpen++;
      if (t.assignee_id === uid) assignedOpen++;
    }
  }

  return { open, done, late, today: todayCount, mineOpen, assignedOpen };
}

/** Todo listesini sekme, kapsam, kişi ve arama metnine göre süzer (raw_text gizlilik nedeniyle aranmaz) */
export function filterTodos(todos: Todo[], opts: FilterTodosOptions): Todo[] {
  const { tab, scope, person, query, authors, uid } = opts;
  const needle = query.trim().toLocaleLowerCase('tr');

  return todos.filter(t => {
    if (tab === 'open' ? t.done : !t.done) return false;
    if (scope === 'mine' && (!uid || authors[t.id] !== uid)) return false;
    if (scope === 'assigned' && (!uid || t.assignee_id !== uid)) return false;
    if (person && authors[t.id] !== person && t.assignee_id !== person) return false;
    if (needle && !t.text.toLocaleLowerCase('tr').includes(needle)) return false;
    return true;
  });
}

/** Süzülmüş todo listesini sekmeye göre gruplar ve tarih sırasına dizer */
export function groupTodos(todos: Todo[], tab: TodoTab, today = localDate()): TodoGroup<Todo>[] {
  if (tab === 'done') {
    if (todos.length === 0) return [];
    const items = [...todos].sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));
    return [{ key: 'done', title: 'Bitenler', items }];
  }

  const late: Todo[] = [];
  const todayItems: Todo[] = [];
  const soon: Todo[] = [];
  const none: Todo[] = [];

  for (const t of todos) {
    if (!t.due_date) none.push(t);
    else if (t.due_date < today) late.push(t);
    else if (t.due_date === today) todayItems.push(t);
    else soon.push(t);
  }

  late.sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  soon.sort((a, b) => a.due_date!.localeCompare(b.due_date!));

  const groups: TodoGroup<Todo>[] = [
    { key: 'late', title: 'Gecikenler', items: late },
    { key: 'today', title: 'Bugün', items: todayItems },
    { key: 'soon', title: 'Yaklaşanlar', items: soon },
    { key: 'none', title: 'Tarihsiz', items: none },
  ];

  return groups.filter(g => g.items.length > 0);
}
