// Sağ panel: her sayfadan açılıp kapanabilen kısa todo listesi
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, X } from 'lucide-react';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { IconButton } from './ui';
import { AddTodo, TodoItem } from './TodoItem';

export function TodoPanel({ onClose }: { onClose: () => void }) {
  const { todos, authors, session } = useApp();
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const uid = session?.user.id;
  const open = todos.filter(t => !t.done && (scope === 'all' || authors[t.id] === uid || t.assignee_id === uid));
  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
        <CheckSquare className="size-4 text-brand" />
        <h2 className="flex-1 text-[15px] font-semibold tracking-[-0.01em] text-ink">
          Açık görevler <span className="font-normal tabular-nums text-muted">({open.length})</span>
        </h2>
        <IconButton label="Paneli kapat" onClick={onClose}><X className="size-4" /></IconButton>
      </div>
      <div className="bg-surface px-4 pt-3">
        <div className="inline-flex w-full rounded-xl bg-surface-2 p-1" role="group" aria-label="Panel kapsamı">
          {(['all', 'mine'] as const).map(s => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => setScope(s)}
              className={cx(
                'flex-1 min-h-11 xl:min-h-8 rounded-lg px-3 py-1 text-[13px] font-medium transition-colors duration-150',
                scope === s ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
              )}
            >
              {s === 'all' ? 'Herkes' : 'Benimkiler'}
            </button>
          ))}
        </div>
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto bg-surface px-4 py-3">
        <AddTodo compact />
        <ul className="mt-3 space-y-1.5">{open.map(t => <TodoItem key={t.id} todo={t} compact />)}</ul>
        {!open.length && (
          <div className="fade-in mt-8 px-2 text-center">
            <p className="text-sm font-medium text-ink">Açık görev yok</p>
            <p className="mt-1 text-xs text-muted">Sohbette @derinai ile veya yukarıdan ekleyebilirsin.</p>
          </div>
        )}
      </div>
      <Link to="/todo" className="inline-flex min-h-11 items-center justify-center border-t border-line bg-surface px-4 text-[13px] font-medium text-brand transition-colors hover:bg-surface-2">Tüm görevleri aç</Link>
    </>
  );
}
