// Tek todo satırı: işaretle, düzenle, ata, tarih ver, sil, kaynağa git
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, MoreHorizontal, Trash2, CalendarDays, UserRound, MessageSquareText, Pencil, Sparkles, Hash, Hand, Plus, Loader2 } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx, dueLabel, localDate, relative } from '../lib/format';
import type { Todo } from '../lib/types';
import { mergeTranscriptIntoInput } from '@derinchat/core';
import { Avatar, Button, IconButton, Menu, MenuItem, Modal, useToast } from './ui';
import { useVoiceRecorder } from '../lib/voice';
import { VoiceButton, VoiceRecordingBar } from './VoiceRecorder';

export function useTodoPerms(t: Todo) {
  const { session, authors, role } = useApp();
  const uid = session?.user.id;
  const mine = authors[t.id] === uid;
  return { mine, canToggle: mine || t.assignee_id === uid, canSeeAuthor: role === 'captain' || mine, author: authors[t.id] };
}

function offsetDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export function TodoItem({ todo: t, compact, highlight }: { todo: Todo; compact?: boolean; highlight?: boolean }) {
  const { profiles, members, channels } = useApp();
  const { mine, canToggle, canSeeAuthor, author } = useTodoPerms(t);
  const toast = useToast();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(t.text);
  const [pickDate, setPickDate] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const cancelEditRef = useRef(false);

  useEffect(() => {
    if (!editing) setText(t.text);
    else cancelEditRef.current = false;
  }, [t.text, editing]);

  async function patch(p: Partial<Todo>, ok?: string) {
    const { error } = await supabase.from('todos').update(p).eq('id', t.id);
    if (error) toast(errText(error), 'error'); else if (ok) toast(ok);
  }
  async function toggleDone() {
    if (!canToggle || toggling) return;
    setToggling(true);
    try {
      await patch({ done: !t.done }, t.done ? undefined : 'Tamamlandı');
    } finally {
      setToggling(false);
    }
  }
  async function remove() {
    setDeletingBusy(true);
    try {
      const { error } = await supabase.from('todos').delete().eq('id', t.id);
      if (error) toast(errText(error), 'error'); else toast('Todo silindi');
    } finally {
      setDeletingBusy(false);
      setDeleting(false);
    }
  }
  function goSource() {
    const r = t.source_ref;
    if (r.conversation_id) nav(`/ai/${r.conversation_id}#m-${r.message_id}`);
    else if (r.channel_id) { const c = channels.find(c => c.id === r.channel_id); if (c) nav(`/kanal/${c.name}#m-${r.message_id}`); }
  }

  const due = dueLabel(t.due_date);
  const dueToneClass = due?.tone === 'late'
    ? 'rounded-md bg-danger-soft px-1.5 py-0.5 text-danger font-medium'
    : due?.tone === 'soon'
      ? 'rounded-md bg-warn-soft px-1.5 py-0.5 text-warn font-medium'
      : 'rounded-md bg-surface-2 px-1.5 py-0.5 text-muted font-medium';
  const assignee = t.assignee_id ? profiles[t.assignee_id] : null;
  const authorP = author ? profiles[author] : null;
  const SourceIcon = t.source === 'ai_chat' ? Sparkles : t.source === 'team_chat' ? Hash : Hand;
  const sourceTitle = t.source === 'ai_chat' ? 'DerinAI sohbetinden' : t.source === 'team_chat' ? '@derinai ile takım sohbetinden' : 'Elle eklendi';
  const sourceLabel = canSeeAuthor && authorP ? (mine ? 'Sen' : authorP.display_name) : 'Takım';
  const canGoSource = Boolean(t.source_ref.channel_id || (t.source_ref.conversation_id && mine));
  const hasMenu = canGoSource || mine || canToggle;

  return (
    <li id={`todo-${t.id}`} className={cx(
      'group flex items-start gap-2.5 rounded-[10px] border bg-surface transition-[border-color,background-color] duration-150',
      compact ? 'px-3 py-2' : 'px-3.5 py-2.5',
      highlight ? 'border-brand ring-2 ring-brand/20' : 'border-line hover:border-brand/35',
      t.done && 'bg-surface-2/40',
    )}>
      <button type="button" role="checkbox" aria-checked={t.done} disabled={!canToggle || toggling} aria-busy={toggling}
        onClick={toggleDone}
        aria-label={t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı olarak işaretle'}
        title={canToggle ? undefined : 'Yalnızca ekleyen ya da atanan kişi işaretleyebilir'}
        className={cx('group/cb -ml-2 -mt-1.5 inline-flex size-11 sm:size-8 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none', (!canToggle || toggling) && 'cursor-not-allowed opacity-50')}>
        <span className={cx(
          'flex size-[18px] items-center justify-center rounded-[5px] border-[1.75px] transition-colors group-focus-visible/cb:ring-2 group-focus-visible/cb:ring-brand/40',
          t.done ? 'border-ok-solid bg-ok-solid text-white opacity-75' : 'border-line bg-surface group-hover:border-brand/60',
        )}>
          {t.done && <Check className="dc-check-pop size-3" strokeWidth={3} />}
        </span>
      </button>

      <div className={cx('min-w-0 flex-1 transition-opacity duration-150', t.done && 'opacity-65')}>
        <div className={cx('flex gap-1.5', compact ? 'flex-col' : 'flex-col sm:flex-row sm:items-start sm:justify-between sm:gap-3')}>
          <div className="min-w-0 flex-1">
            {editing ? (
              <input name="todo-edit" aria-label="Todo metni" autoFocus value={text} onChange={e => setText(e.target.value)} maxLength={300}
                onBlur={() => {
                  if (cancelEditRef.current) { cancelEditRef.current = false; return; }
                  setEditing(false);
                  if (text.trim() && text.trim() !== t.text) patch({ text: text.trim() });
                  else setText(t.text);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); }
                  if (e.key === 'Escape') { cancelEditRef.current = true; setText(t.text); setEditing(false); }
                }}
                className="w-full rounded-md border border-brand bg-surface px-1.5 py-0.5 text-[14px] outline-none" />
            ) : (
              <p className={cx('text-[14px] leading-snug text-ink', t.done && 'text-muted line-through')} onDoubleClick={() => mine && setEditing(true)}>{t.text}</p>
            )}
            {canSeeAuthor && t.raw_text && !compact && (
              <p className="mt-0.5 truncate text-[12px] italic text-muted" title={t.raw_text}>“{t.raw_text}”</p>
            )}
          </div>

          <div className={cx('flex shrink-0 flex-wrap items-center gap-1.5 text-[11.5px] text-muted', !compact && 'sm:pt-0.5')}>
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 font-medium text-muted" title={`${sourceTitle} · ${relative(t.created_at)}`}>
              <SourceIcon className="size-3 shrink-0" />
              <span className="truncate max-w-[110px]">{sourceLabel}</span>
            </span>
            {due && !t.done && (
              <span className={cx('inline-flex items-center gap-1', dueToneClass)}>
                <CalendarDays className="size-3 shrink-0" />
                {due.text}
              </span>
            )}
            {assignee && (
              <span className="inline-flex items-center gap-1 rounded-md bg-surface-2/80 px-1.5 py-0.5 text-ink" title={`Atanan: ${assignee.display_name}`}>
                <Avatar name={assignee.display_name} color={assignee.avatar_color} size={16} />
                {!compact && <span className="max-w-[96px] truncate">{assignee.display_name}</span>}
              </span>
            )}
          </div>
        </div>

        {pickDate && (
          <div
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setPickDate(false); } }}
            className="fade-in mt-2.5 flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-2/70 p-2"
          >
            {([['Bugün', 0], ['Yarın', 1], ['+7 gün', 7]] as const).map(([label, days]) => (
              <button key={label} type="button" onClick={() => { patch({ due_date: offsetDate(days) }); setPickDate(false); }}
                className="min-h-11 sm:min-h-8 rounded-md bg-surface px-2.5 text-[12px] font-medium text-ink shadow-xs transition-colors hover:bg-brand-soft hover:text-brand">
                {label}
              </button>
            ))}
            <input type="date" name="todo-due-date" aria-label="Son tarih" autoFocus value={t.due_date ?? ''}
              onChange={e => { patch({ due_date: e.target.value || null }); setPickDate(false); }}
              className="min-h-11 sm:min-h-8 rounded-md border border-line bg-surface px-2 text-[13px] outline-none focus:border-brand" />
            <button type="button" onClick={() => setPickDate(false)}
              className="min-h-11 sm:min-h-8 px-2.5 rounded-md text-[12px] text-muted hover:bg-surface hover:text-ink">
              Kapat
            </button>
          </div>
        )}
      </div>

      {hasMenu && (
        <Menu trigger={(open, isOpen) => (
          <IconButton label="Todo seçenekleri" onClick={open} aria-haspopup="menu" aria-expanded={isOpen}
            className="shrink-0 sm:opacity-60 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <MoreHorizontal className="size-4" />
          </IconButton>
        )}>
          {close => (<>
            {canGoSource && <MenuItem onClick={() => { close(); goSource(); }}><MessageSquareText className="size-4" />Kaynak mesaja git</MenuItem>}
            {mine && <MenuItem onClick={() => { close(); setEditing(true); }}><Pencil className="size-4" />Düzenle</MenuItem>}
            {canToggle && <MenuItem onClick={() => { close(); setPickDate(true); }}><CalendarDays className="size-4" />{t.due_date ? 'Tarihi değiştir' : 'Son tarih ekle'}</MenuItem>}
            {canToggle && t.due_date && <MenuItem onClick={() => { close(); patch({ due_date: null }); }}><CalendarDays className="size-4" />Tarihi kaldır</MenuItem>}
            {mine && (<>
              <div className="my-1 border-t border-line" />
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Ata</p>
              <MenuItem active={t.assignee_id === null} onClick={() => { close(); patch({ assignee_id: null }); }}><UserRound className="size-4" />Kimse</MenuItem>
              {members.map(m => profiles[m.user_id] && (
                <MenuItem key={m.user_id} active={t.assignee_id === m.user_id} onClick={() => { close(); patch({ assignee_id: m.user_id }, `${profiles[m.user_id].display_name} kişisine atandı`); }}>
                  <Avatar name={profiles[m.user_id].display_name} color={profiles[m.user_id].avatar_color} size={16} />{profiles[m.user_id].display_name}
                </MenuItem>
              ))}
              <div className="my-1 border-t border-line" />
              <MenuItem danger onClick={() => { close(); setDeleting(true); }}><Trash2 className="size-4" />Sil</MenuItem>
            </>)}
          </>)}
        </Menu>
      )}

      <Modal open={deleting} onClose={() => !deletingBusy && setDeleting(false)} title="Todo'yu sil"
        footer={(<>
          <Button variant="secondary" disabled={deletingBusy} onClick={() => setDeleting(false)}>Vazgeç</Button>
          <Button variant="danger" loading={deletingBusy} onClick={remove}>Todo'yu sil</Button>
        </>)}>
        <p className="text-sm text-muted">"{t.text}" kalıcı olarak silinecek.</p>
      </Modal>
    </li>
  );
}

/** Hızlı todo ekleme satırı */
export function AddTodo({ autoFocus, compact, inputRef: externalRef }: { autoFocus?: boolean; compact?: boolean; inputRef?: RefObject<HTMLInputElement | null> }) {
  const { team, aiStatus } = useApp();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef ?? internalRef;
  const aiOffline = Boolean(aiStatus && !aiStatus.online);
  const voice = useVoiceRecorder({
    context: 'todo',
    disabled: busy,
    onResult: (transcript: string) => {
      setText(prev => mergeTranscriptIntoInput(prev, transcript, 300));
    },
  });
  const prevVoiceStateRef = useRef(voice.state);
  useEffect(() => {
    if (prevVoiceStateRef.current !== 'idle' && voice.state === 'idle') {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    prevVoiceStateRef.current = voice.state;
  }, [voice.state, inputRef]);
  async function add() {
    if (!team || !text.trim() || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('add_todo', { t: team.id, todo_text: text.trim() });
      if (error) { toast(errText(error), 'error'); return; }
      setText('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={e => { e.preventDefault(); if (voice.state !== 'idle') return; add(); }}
      className="flex items-center gap-2 rounded-[10px] border border-dashed border-line bg-surface px-3 py-1.5 transition-colors focus-within:border-solid focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
      {voice.state !== 'idle' ? (
        <VoiceRecordingBar compact={compact} state={voice.state} elapsedMs={voice.elapsedMs} levels={voice.levels} onStop={voice.stop} onCancel={voice.cancel} />
      ) : (
        <>
          <Plus className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input ref={inputRef} name="new-todo" aria-label="Yeni todo ekle" value={text} onChange={e => setText(e.target.value)} autoFocus={autoFocus} disabled={busy} maxLength={300}
            placeholder="Yeni görev ekle ve Enter'a bas" className="min-h-11 sm:min-h-8 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted/75" />
          <VoiceButton compact state={voice.state} supported={voice.supported} disabled={busy} aiOffline={aiOffline} onStart={voice.start} />
          <button type="submit" disabled={!text.trim() || busy} aria-label="Todo ekle"
            className={cx(
              'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand-solid text-[13px] font-medium text-white transition-[background-color,transform,opacity] duration-150 hover:bg-brand-solid-hover active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40',
              compact ? 'size-11 sm:size-8' : 'min-h-11 sm:min-h-8 px-3',
            )}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : compact ? <Plus className="size-4" /> : 'Ekle'}
          </button>
        </>
      )}
    </form>
  );
}
