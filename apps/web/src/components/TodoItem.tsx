// Tek todo satırı: işaretle, düzenle, ata, tarih ver, sil, kaynağa git
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, MoreHorizontal, Trash2, CalendarDays, UserRound, MessageSquareText, Pencil, Sparkles, Hash, Hand } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx, dueLabel, relative } from '../lib/format';
import type { Todo } from '../lib/types';
import { Avatar, Menu, MenuItem, useToast } from './ui';

export function useTodoPerms(t: Todo) {
  const { session, authors, role } = useApp();
  const uid = session?.user.id;
  const mine = authors[t.id] === uid;
  return { mine, canToggle: mine || t.assignee_id === uid, canSeeAuthor: role === 'captain' || mine, author: authors[t.id] };
}

export function TodoItem({ todo: t, compact, highlight }: { todo: Todo; compact?: boolean; highlight?: boolean }) {
  const { profiles, members, channels } = useApp();
  const { mine, canToggle, canSeeAuthor, author } = useTodoPerms(t);
  const toast = useToast();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(t.text);
  const [pickDate, setPickDate] = useState(false);

  async function patch(p: Partial<Todo>, ok?: string) {
    const { error } = await supabase.from('todos').update(p).eq('id', t.id);
    if (error) toast(errText(error), 'error'); else if (ok) toast(ok);
  }
  async function remove() {
    const { error } = await supabase.from('todos').delete().eq('id', t.id);
    if (error) toast(errText(error), 'error'); else toast('Todo silindi');
  }
  function goSource() {
    const r = t.source_ref;
    if (r.conversation_id) nav(`/ai/${r.conversation_id}#m-${r.message_id}`);
    else if (r.channel_id) { const c = channels.find(c => c.id === r.channel_id); if (c) nav(`/kanal/${c.name}#m-${r.message_id}`); }
  }

  const due = dueLabel(t.due_date);
  const assignee = t.assignee_id ? profiles[t.assignee_id] : null;
  const authorP = author ? profiles[author] : null;
  const SourceIcon = t.source === 'ai_chat' ? Sparkles : t.source === 'team_chat' ? Hash : Hand;

  return (
    <li id={`todo-${t.id}`} className={cx('group flex items-start gap-3 rounded-xl border bg-surface px-3 py-2.5 transition-colors',
      highlight ? 'border-brand ring-2 ring-brand/20' : 'border-line hover:border-brand/30')}>
      <button disabled={!canToggle} onClick={() => patch({ done: !t.done }, t.done ? undefined : 'Tamamlandı')}
        aria-label={t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı olarak işaretle'}
        title={canToggle ? undefined : 'Yalnızca ekleyen ya da atanan kişi işaretleyebilir'}
        className={cx('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
          t.done ? 'border-ok bg-ok text-white' : 'border-line hover:border-brand', !canToggle && 'cursor-not-allowed opacity-50')}>
        {t.done && <Check className="size-3.5" strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        {editing ? (
          <input autoFocus value={text} onChange={e => setText(e.target.value)} maxLength={300}
            onBlur={() => { setEditing(false); if (text.trim() && text.trim() !== t.text) patch({ text: text.trim() }); else setText(t.text); }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(t.text); setEditing(false); } }}
            className="w-full rounded-md border border-brand bg-surface px-1.5 py-0.5 text-[14px] outline-none" />
        ) : (
          <p className={cx('text-[14px] leading-snug', t.done && 'text-muted line-through')} onDoubleClick={() => mine && setEditing(true)}>{t.text}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1" title={t.source === 'ai_chat' ? 'DerinAI sohbetinden' : t.source === 'team_chat' ? '@derinai ile takım sohbetinden' : 'Elle eklendi'}>
            <SourceIcon className="size-3" />{canSeeAuthor && authorP ? (mine ? 'Sen' : authorP.display_name) : 'Takım'}
          </span>
          {!compact && <span>{relative(t.created_at)}</span>}
          {due && !t.done && <span className={cx('inline-flex items-center gap-1 font-medium', due.tone === 'late' ? 'text-danger' : due.tone === 'soon' ? 'text-warn' : '')}><CalendarDays className="size-3" />{due.text}</span>}
          {assignee && <span className="inline-flex items-center gap-1"><Avatar name={assignee.display_name} color={assignee.avatar_color} size={14} />{assignee.display_name}</span>}
          {canSeeAuthor && t.raw_text && !compact && <span className="truncate italic" title={t.raw_text}>“{t.raw_text}”</span>}
        </div>
        {pickDate && (
          <input type="date" autoFocus defaultValue={t.due_date ?? ''} className="mt-2 rounded-md border border-line bg-surface px-2 py-1 text-sm"
            onChange={e => { patch({ due_date: e.target.value || null }); setPickDate(false); }} onBlur={() => setPickDate(false)} />
        )}
      </div>

      <Menu trigger={open => (
        <button onClick={open} aria-label="Todo seçenekleri" className="rounded-md p-1 text-muted opacity-60 hover:bg-surface-2 hover:text-ink group-hover:opacity-100"><MoreHorizontal className="size-4" /></button>
      )}>
        {close => (<>
          {(t.source_ref.channel_id || (t.source_ref.conversation_id && mine)) && <MenuItem onClick={() => { close(); goSource(); }}><MessageSquareText className="size-4" />Kaynak mesaja git</MenuItem>}
          {mine && <MenuItem onClick={() => { close(); setEditing(true); }}><Pencil className="size-4" />Düzenle</MenuItem>}
          {canToggle && <MenuItem onClick={() => { close(); setPickDate(true); }}><CalendarDays className="size-4" />{t.due_date ? 'Tarihi değiştir' : 'Son tarih ekle'}</MenuItem>}
          {canToggle && t.due_date && <MenuItem onClick={() => { close(); patch({ due_date: null }); }}><CalendarDays className="size-4" />Tarihi kaldır</MenuItem>}
          {mine && (<>
            <div className="my-1 border-t border-line" />
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Ata</p>
            <MenuItem onClick={() => { close(); patch({ assignee_id: null }); }}><UserRound className="size-4" />Kimse</MenuItem>
            {members.map(m => profiles[m.user_id] && (
              <MenuItem key={m.user_id} onClick={() => { close(); patch({ assignee_id: m.user_id }, `${profiles[m.user_id].display_name} kişisine atandı`); }}>
                <Avatar name={profiles[m.user_id].display_name} color={profiles[m.user_id].avatar_color} size={16} />{profiles[m.user_id].display_name}
              </MenuItem>
            ))}
            <div className="my-1 border-t border-line" />
            <MenuItem danger onClick={() => { close(); remove(); }}><Trash2 className="size-4" />Sil</MenuItem>
          </>)}
        </>)}
      </Menu>
    </li>
  );
}

/** Hızlı todo ekleme satırı */
export function AddTodo({ autoFocus }: { autoFocus?: boolean }) {
  const { team } = useApp();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!team || !text.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('add_todo', { t: team.id, todo_text: text.trim() });
    setBusy(false);
    if (error) return toast(errText(error), 'error');
    setText('');
  }
  return (
    <form onSubmit={e => { e.preventDefault(); add(); }} className="flex items-center gap-2 rounded-xl border border-dashed border-line bg-surface px-3 py-1.5 focus-within:border-brand">
      <span className="text-lg leading-none text-muted">+</span>
      <input value={text} onChange={e => setText(e.target.value)} autoFocus={autoFocus} disabled={busy} maxLength={300}
        placeholder="Todo ekle ve Enter'a bas" className="h-8 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted/70" />
    </form>
  );
}
