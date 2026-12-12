// Todo sekmesi: sade araç çubuğu, filtreler, arama, gruplar
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckSquare, Plus, Search, X } from 'lucide-react';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { computeTodoStats, filterTodos, groupTodos, type TodoTab } from '../lib/todos';
import { PageHeader } from '../components/AppShell';
import { Button, EmptyState } from '../components/ui';
import { AddTodo, TodoItem } from '../components/TodoItem';

type SimpleTodoScope = 'all' | 'mine';

const GROUP_TITLE: Record<string, string> = {
  late: 'Geciken',
  today: 'Bugün',
  soon: 'Yaklaşan',
  none: 'Tarihsiz',
  done: 'Bitenler',
};

export function TodosPage() {
  const { todos, authors, session, members, profiles, role } = useApp();
  const uid = session?.user.id;
  const loc = useLocation();
  const [tab, setTab] = useState<TodoTab>('open');
  const [scope, setScope] = useState<SimpleTodoScope>('all');
  const [person, setPerson] = useState<string>('');
  const [q, setQ] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);
  const highlight = loc.hash.startsWith('#todo-') ? loc.hash.slice(6) : null;

  useEffect(() => {
    if (!highlight) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      document.getElementById(`todo-${highlight}`)?.scrollIntoView({
        block: 'center',
        behavior: reduced ? 'auto' : 'smooth',
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  const stats = useMemo(() => computeTodoStats(todos, authors, uid), [todos, authors, uid]);

  const filtered = useMemo(() => {
    const base = filterTodos(todos, { tab, scope: 'all', person, query: q, authors, uid });
    if (scope === 'all') return base;
    return base.filter(t => Boolean(uid) && (authors[t.id] === uid || t.assignee_id === uid));
  }, [todos, tab, scope, person, q, authors, uid]);

  const groups = useMemo(() => groupTodos(filtered, tab), [filtered, tab]);

  const hasActiveFilter = Boolean(q.trim() || scope !== 'all' || person);
  const hasItemsInTab = tab === 'open' ? stats.open > 0 : stats.done > 0;

  function clearFilters() {
    setQ('');
    setScope('all');
    setPerson('');
  }

  function focusNewTodo() {
    if (tab !== 'open') setTab('open');
    requestAnimationFrame(() => addInputRef.current?.focus());
  }

  return (
    <>
      <PageHeader
        title="Todo"
        subtitle={
          <span className="tabular-nums">
            {stats.open} açık · {stats.late} geciken · {stats.today} bugün · {stats.done} bitti
          </span>
        }
        icon={<CheckSquare className="size-[18px]" />}
        actions={
          <Button type="button" size="sm" onClick={focusNewTodo} className="min-h-11 md:min-h-9">
            <Plus className="size-4" />
            Yeni görev
          </Button>
        }
        noPanelToggle
      />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[860px] px-4 py-6 md:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Todo durumu"
              className="inline-flex items-center rounded-xl bg-surface-2 p-1"
            >
              {(['open', 'done'] as const).map(x => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={tab === x}
                  onClick={() => setTab(x)}
                  className={cx(
                    'min-h-11 md:min-h-8 rounded-lg px-3 text-[13px] font-medium transition-colors',
                    tab === x ? 'bg-brand-solid text-white shadow-xs' : 'text-muted hover:text-ink',
                  )}
                >
                  {x === 'open' ? 'Açık' : 'Bitti'}{' '}
                  <span className="tabular-nums">({x === 'open' ? stats.open : stats.done})</span>
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Todo kapsamı"
              className="inline-flex items-center rounded-xl bg-surface-2 p-1"
            >
              {([
                ['all', 'Tümü'],
                ['mine', 'Benimkiler'],
              ] as const).map(([s, l]) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scope === s}
                  onClick={() => setScope(s)}
                  className={cx(
                    'min-h-11 md:min-h-8 rounded-lg px-3 text-[13px] font-medium transition-colors',
                    scope === s ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
                  )}
                >
                  {l}
                </button>
              ))}
            </div>

            {role === 'captain' && (
              <select
                name="todo-person"
                value={person}
                onChange={e => setPerson(e.target.value)}
                aria-label="Kişiye göre süz"
                className="h-11 md:h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink outline-none transition focus:border-brand sm:w-auto sm:min-w-[150px]"
              >
                <option value="">Tüm kişiler</option>
                {members.map(m => profiles[m.user_id] && <option key={m.user_id} value={m.user_id}>{profiles[m.user_id].display_name}</option>)}
              </select>
            )}

            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                id="todo-search"
                name="todo-search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Görev ara"
                aria-label="Görev ara"
                className="h-11 md:h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-10 text-[13.5px] text-ink outline-none transition placeholder:text-muted focus:border-brand"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-0 md:right-1 top-1/2 flex size-11 md:size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </div>

          {tab === 'open' && <div className="mt-4"><AddTodo inputRef={addInputRef} /></div>}

          {groups.length ? groups.map(g => (
            <section key={g.key} className="mt-6">
              <h2
                className={cx(
                  'mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide',
                  g.key === 'late' ? 'text-danger' : g.key === 'today' ? 'text-brand' : g.key === 'done' ? 'text-ok' : 'text-muted',
                )}
              >
                <span>{GROUP_TITLE[g.key] ?? g.title}</span>
                {g.key !== 'none' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{g.items.length}</span>
                  </>
                )}
              </h2>
              <ul className="space-y-1.5">{g.items.map(t => <TodoItem key={t.id} todo={t} highlight={t.id === highlight} />)}</ul>
            </section>
          )) : hasActiveFilter && hasItemsInTab ? (
            <EmptyState
              icon={<Search className="size-6" />}
              title="Eşleşen görev bulunamadı"
              action={<Button variant="secondary" onClick={clearFilters}>Filtreleri temizle</Button>}
            >
              Seçili filtreleri veya arama metnini temizleyip tümünü görebilirsin.
            </EmptyState>
          ) : (
            <EmptyState icon={<CheckSquare className="size-6" />} title={tab === 'open' ? 'Açık görev yok' : 'Henüz biten görev yok'}>
              {tab === 'open' ? 'DerinAI ile sohbet ederken bir iş söylediğinde burada görünür. Elle de ekleyebilirsin.' : 'İşaretlediğin görevler burada toplanır.'}
            </EmptyState>
          )}
          <p className="mt-8 text-center text-xs text-muted">
            {role === 'captain' ? 'Kaptan olarak her görevi kimin eklediğini görüyorsun.' : 'Görevi kimin eklediğini yalnızca kaptan görür; sen kendi eklediklerini görürsün.'} Kendi görevini çift tıklayarak düzenleyebilirsin.
          </p>
        </div>
      </div>
    </>
  );
}
