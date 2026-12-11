// Todo sekmesi: filtreler, arama, gruplar
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckSquare, Search } from 'lucide-react';
import { useApp } from '../state/app';
import { cx, localDate } from '../lib/format';
import type { Todo } from '../lib/types';
import { PageHeader } from '../components/AppShell';
import { EmptyState } from '../components/ui';
import { AddTodo, TodoItem } from '../components/TodoItem';

type Scope = 'all' | 'mine' | 'assigned';

export function TodosPage() {
  const { todos, authors, session, members, profiles, role } = useApp();
  const uid = session?.user.id;
  const loc = useLocation();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [scope, setScope] = useState<Scope>('all');
  const [person, setPerson] = useState<string>('');
  const [q, setQ] = useState('');
  const highlight = loc.hash.startsWith('#todo-') ? loc.hash.slice(6) : null;

  useEffect(() => {
    if (highlight) setTimeout(() => document.getElementById(`todo-${highlight}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100);
  }, [highlight]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr');
    return todos.filter(t => {
      if (tab === 'open' ? t.done : !t.done) return false;
      if (scope === 'mine' && authors[t.id] !== uid) return false;
      if (scope === 'assigned' && t.assignee_id !== uid) return false;
      if (person && authors[t.id] !== person && t.assignee_id !== person) return false;
      return !needle || t.text.toLocaleLowerCase('tr').includes(needle);
    });
  }, [todos, tab, scope, person, q, authors, uid]);

  const groups = useMemo(() => {
    if (tab === 'done') return [{ key: 'done', title: 'Bitenler', items: [...filtered].sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? '')) }];
    const today = localDate();
    const g: Record<string, Todo[]> = { late: [], today: [], soon: [], none: [] };
    for (const t of filtered) {
      if (!t.due_date) g.none.push(t);
      else if (t.due_date < today) g.late.push(t);
      else if (t.due_date === today) g.today.push(t);
      else g.soon.push(t);
    }
    g.soon.sort((a, b) => a.due_date!.localeCompare(b.due_date!));
    return [
      { key: 'late', title: 'Gecikenler', items: g.late },
      { key: 'today', title: 'Bugün', items: g.today },
      { key: 'soon', title: 'Yaklaşanlar', items: g.soon },
      { key: 'none', title: 'Tarihsiz', items: g.none },
    ].filter(x => x.items.length);
  }, [filtered, tab]);

  const openCount = todos.filter(t => !t.done).length;
  const doneCount = todos.length - openCount;

  return (
    <>
      <PageHeader title="Todo" subtitle={`${openCount} açık · ${doneCount} bitti`} icon={<CheckSquare className="size-[18px]" />} noPanelToggle />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex h-9 w-fit items-center rounded-lg border border-line bg-surface p-0.5">
              {(['open', 'done'] as const).map(x => (
                <button key={x} onClick={() => setTab(x)} className={cx('h-8 rounded-md px-3 text-[13px] font-medium', tab === x ? 'bg-brand text-white' : 'text-muted hover:text-ink')}>
                  {x === 'open' ? `Açık (${openCount})` : `Bitti (${doneCount})`}
                </button>
              ))}
            </div>
            <label className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Todo ara" aria-label="Todo ara"
                className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-[14px] outline-none focus:border-brand" />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {([['all', 'Herkes'], ['mine', 'Eklediklerim'], ['assigned', 'Bana atanan']] as [Scope, string][]).map(([s, l]) => (
                <button key={s} onClick={() => setScope(s)} className={cx('inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-medium', scope === s ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2')}>{l}</button>
              ))}
            </div>
            {role === 'captain' && (
              <select value={person} onChange={e => setPerson(e.target.value)} aria-label="Kişiye göre süz"
                className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink sm:w-auto sm:min-w-[160px]">
                <option value="">Tüm kişiler</option>
                {members.map(m => profiles[m.user_id] && <option key={m.user_id} value={m.user_id}>{profiles[m.user_id].display_name}</option>)}
              </select>
            )}
          </div>

          {tab === 'open' && <div className="mt-5"><AddTodo /></div>}

          {groups.length ? groups.map(g => (
            <section key={g.key} className="mt-6">
              <h2 className={cx('mb-2 text-[12px] font-semibold uppercase tracking-wide', g.key === 'late' ? 'text-danger' : 'text-muted')}>{g.title} · {g.items.length}</h2>
              <ul className="space-y-2">{g.items.map(t => <TodoItem key={t.id} todo={t} highlight={t.id === highlight} />)}</ul>
            </section>
          )) : (
            <EmptyState icon={<CheckSquare className="size-6" />} title={tab === 'open' ? 'Açık todo yok' : 'Henüz biten todo yok'}>
              {tab === 'open' ? 'DerinAI ile sohbet ederken bir iş söylediğinde burada görünür. Elle de ekleyebilirsin.' : 'İşaretlediğin todo\'lar burada toplanır.'}
            </EmptyState>
          )}
          <p className="mt-8 text-center text-xs text-muted">
            {role === 'captain' ? 'Kaptan olarak her todo\'yu kimin eklediğini görüyorsun.' : 'Todo\'yu kimin eklediğini yalnızca kaptan görür; sen kendi eklediklerini görürsün.'} Kendi todo'nu çift tıklayarak düzenleyebilirsin.
          </p>
        </div>
      </div>
    </>
  );
}
