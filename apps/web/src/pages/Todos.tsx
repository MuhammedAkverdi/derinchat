// Todo sekmesi: özet kartları, filtreler, arama, gruplar
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckSquare, Search, X } from 'lucide-react';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { computeTodoStats, filterTodos, groupTodos, type TodoScope, type TodoTab } from '../lib/todos';
import { PageHeader } from '../components/AppShell';
import { Button, EmptyState } from '../components/ui';
import { AddTodo, TodoItem } from '../components/TodoItem';

export function TodosPage() {
  const { todos, authors, session, members, profiles, role } = useApp();
  const uid = session?.user.id;
  const loc = useLocation();
  const [tab, setTab] = useState<TodoTab>('open');
  const [scope, setScope] = useState<TodoScope>('all');
  const [person, setPerson] = useState<string>('');
  const [q, setQ] = useState('');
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

  const filtered = useMemo(
    () => filterTodos(todos, { tab, scope, person, query: q, authors, uid }),
    [todos, tab, scope, person, q, authors, uid],
  );

  const groups = useMemo(() => groupTodos(filtered, tab), [filtered, tab]);

  const hasActiveFilter = Boolean(q.trim() || scope !== 'all' || person);
  const hasItemsInTab = tab === 'open' ? stats.open > 0 : stats.done > 0;

  function clearFilters() {
    setQ('');
    setScope('all');
    setPerson('');
  }

  const kpiCards = [
    {
      label: 'Açık',
      value: stats.open,
      onClick: () => { setTab('open'); setScope('all'); },
      cardClass: 'border-line bg-surface',
      valueClass: 'text-ink',
    },
    {
      label: 'Geciken',
      value: stats.late,
      onClick: () => setTab('open'),
      cardClass: stats.late > 0 ? 'border-danger/30 bg-danger-soft/40' : 'border-line bg-surface',
      valueClass: stats.late > 0 ? 'text-danger' : 'text-ink',
    },
    {
      label: 'Bugün',
      value: stats.today,
      onClick: () => setTab('open'),
      cardClass: 'border-line bg-surface',
      valueClass: stats.today > 0 ? 'text-brand' : 'text-ink',
    },
    {
      label: 'Bitti',
      value: stats.done,
      onClick: () => setTab('done'),
      cardClass: 'border-line bg-surface',
      valueClass: 'text-ok',
    },
  ];

  return (
    <>
      <PageHeader title="Todo" subtitle={`${stats.open} açık · ${stats.done} bitti`} icon={<CheckSquare className="size-[18px]" />} noPanelToggle />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {kpiCards.map(c => (
              <button
                key={c.label}
                type="button"
                onClick={c.onClick}
                className={cx(
                  'rounded-xl border px-3.5 py-3 text-left shadow-card transition-[border-color,background-color,transform] duration-150 hover:border-brand/40 active:scale-[0.99]',
                  c.cardClass,
                )}
              >
                <div className={cx('text-xl font-bold tabular-nums', c.valueClass)}>{c.value}</div>
                <div className="text-[12px] font-medium text-muted">{c.label}</div>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Todo durumu"
              className="inline-flex w-fit items-center rounded-lg border border-line bg-surface p-0.5"
            >
              {(['open', 'done'] as const).map(x => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={tab === x}
                  onClick={() => setTab(x)}
                  className={cx(
                    'min-h-11 sm:min-h-8 rounded-md px-3 text-[13px] font-medium transition-colors',
                    tab === x ? 'bg-brand-solid text-white shadow-xs' : 'text-muted hover:text-ink',
                  )}
                >
                  {x === 'open' ? 'Açık' : 'Bitti'}{' '}
                  <span className="tabular-nums">({x === 'open' ? stats.open : stats.done})</span>
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                id="todo-search"
                name="todo-search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Todo ara"
                aria-label="Todo ara"
                className="min-h-11 sm:min-h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-10 text-[14px] outline-none focus:border-brand"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-0 sm:right-1 top-1/2 flex size-11 sm:size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Todo kapsamı">
              {([
                ['all', 'Herkes', stats.open],
                ['mine', 'Eklediklerim', stats.mineOpen],
                ['assigned', 'Bana atanan', stats.assignedOpen],
              ] as [TodoScope, string, number][]).map(([s, l, count]) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scope === s}
                  onClick={() => setScope(s)}
                  className={cx(
                    'inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
                    scope === s ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2',
                  )}
                >
                  <span>{l}</span>
                  {tab === 'open' && <span className="tabular-nums text-[11.5px] opacity-80">{count}</span>}
                </button>
              ))}
            </div>
            {role === 'captain' && (
              <select
                name="todo-person"
                value={person}
                onChange={e => setPerson(e.target.value)}
                aria-label="Kişiye göre süz"
                className="min-h-11 sm:min-h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-brand sm:w-auto sm:min-w-[160px]"
              >
                <option value="">Tüm kişiler</option>
                {members.map(m => profiles[m.user_id] && <option key={m.user_id} value={m.user_id}>{profiles[m.user_id].display_name}</option>)}
              </select>
            )}
          </div>

          {tab === 'open' && <div className="mt-5"><AddTodo /></div>}

          {groups.length ? groups.map(g => (
            <section key={g.key} className="mt-6">
              <h2
                className={cx(
                  'mb-2 text-[12px] font-semibold uppercase tracking-wide',
                  g.key === 'late' ? 'text-danger' : g.key === 'today' ? 'text-brand' : g.key === 'done' ? 'text-ok' : 'text-muted',
                )}
              >
                {g.title} · <span className="tabular-nums">{g.items.length}</span>
              </h2>
              <ul className="space-y-2">{g.items.map(t => <TodoItem key={t.id} todo={t} highlight={t.id === highlight} />)}</ul>
            </section>
          )) : hasActiveFilter && hasItemsInTab ? (
            <EmptyState
              icon={<Search className="size-6" />}
              title="Eşleşen todo bulunamadı"
              action={<Button variant="secondary" onClick={clearFilters}>Filtreleri temizle</Button>}
            >
              Seçili filtreleri veya arama metnini temizleyip tümünü görebilirsin.
            </EmptyState>
          ) : (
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
