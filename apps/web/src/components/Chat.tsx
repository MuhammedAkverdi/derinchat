// Sohbet parçaları: mesaj satırı, gün ayracı, todo çipleri, yazıyor göstergesi, mesaj kutusu
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, CheckCircle2, AlertTriangle, WifiOff } from 'lucide-react';
import { cx, dayLabel, sameDay, timeOf } from '../lib/format';
import type { MsgMeta } from '../lib/types';
import { Avatar } from './ui';
import { Markdown } from './Markdown';
import { useApp } from '../state/app';

export interface ChatMsg { id: string; authorId: string | null; name: string; color?: string; ai: boolean; mine: boolean; content: string; meta: MsgMeta; created_at: string }

export function MessageList({ messages, empty, footer, highlightId }: { messages: ChatMsg[]; empty?: ReactNode; footer?: ReactNode; highlightId?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    if (highlightId) { document.getElementById(`m-${highlightId}`)?.scrollIntoView({ block: 'center' }); return; }
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, footer, highlightId]);
  return (
    <div ref={ref} onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; }}
      className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-3 py-4 md:px-6">
        {messages.length === 0 && empty}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.created_at, m.created_at);
          const grouped = !newDay && prev && prev.authorId === m.authorId && prev.ai === m.ai &&
            new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
          return (
            <div key={m.id}>
              {newDay && (
                <div className="my-4 flex items-center gap-3 text-[11.5px] font-medium text-muted">
                  <div className="h-px flex-1 bg-line" />{dayLabel(m.created_at)}<div className="h-px flex-1 bg-line" />
                </div>
              )}
              <MessageRow m={m} grouped={!!grouped} highlight={m.id === highlightId} />
            </div>
          );
        })}
        {footer}
      </div>
    </div>
  );
}

function MessageRow({ m, grouped, highlight }: { m: ChatMsg; grouped: boolean; highlight: boolean }) {
  return (
    <div id={`m-${m.id}`} className={cx('group flex gap-3 rounded-xl px-2 py-1', Date.now() - new Date(m.created_at).getTime() < 10_000 && 'fade-in',
      grouped ? 'mt-0' : 'mt-3', highlight && 'bg-brand-soft ring-1 ring-brand/30')}>
      <div className="w-9 shrink-0">{!grouped && <Avatar name={m.name} color={m.color} size={36} ai={m.ai} />}</div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <span className="text-[14px] font-semibold">{m.mine ? 'Sen' : m.name}</span>
            {m.ai && m.meta.for && <span className="text-[12px] text-muted">→ {m.meta.for}</span>}
            <span className="text-[11.5px] text-muted">{timeOf(m.created_at)}</span>
            {m.ai && m.meta.provider && <span className="hidden text-[11px] text-muted/80 sm:inline">· {m.meta.provider}</span>}
          </div>
        )}
        <div className={cx('break-words [overflow-wrap:anywhere] text-[14.5px] leading-relaxed', m.ai && 'rounded-xl rounded-tl-sm bg-ai px-3.5 py-2.5 mt-1 w-fit max-w-full', m.meta.error && 'bg-warn-soft')}>
          {m.meta.error && <AlertTriangle className="mb-1 size-4 text-warn" />}
          <Markdown text={m.content} />
          <TodoChips added={m.meta.added} />
        </div>
      </div>
    </div>
  );
}

export function TodoChips({ added }: { added?: { id: string; text: string }[] }) {
  if (!added?.length) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {added.map(t => (
        <Link key={t.id} to={`/todo#todo-${t.id}`} title="Todo'ya git"
          className="inline-flex items-center gap-1.5 rounded-lg border border-ok/30 bg-ok-soft px-2 py-1 text-[12.5px] font-medium text-ok hover:border-ok">
          <CheckCircle2 className="size-3.5" />{t.text}
        </Link>
      ))}
    </div>
  );
}

export function Typing({ label = 'DerinAI düşünüyor' }: { label?: string }) {
  return (
    <div className="mt-3 flex items-center gap-3 px-2">
      <Avatar name="DerinAI" ai size={36} />
      <div className="flex items-center gap-2 rounded-xl rounded-tl-sm bg-ai px-3.5 py-2.5 text-[13px] text-muted">
        <span className="flex gap-1">{[0, 1, 2].map(i => <span key={i} className="typing-dot size-1.5 rounded-full bg-brand" />)}</span>{label}
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const { aiStatus, role } = useApp();
  if (!aiStatus || aiStatus.online) return null;
  return (
    <div className="mx-3 md:mx-6">
      <div className="mx-auto mt-2 flex max-w-3xl items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] text-warn">
        <WifiOff className="mt-0.5 size-4 shrink-0" />
        <span>
          DerinAI henüz bağlı değil.{' '}
          {role === 'captain' ? (
            <Link to="/ayarlar/ai" className="font-medium underline">Ayarlar → Bağlayıcılar&apos;dan Vertex AI&apos;ı bağla</Link>
          ) : "Kaptanın Ayarlar → Bağlayıcılar'dan Vertex AI'ı bağlaması gerekiyor."}
        </span>
      </div>
    </div>
  );
}

/** Mesaj kutusu: Enter gönderir, Shift+Enter alt satır; isteğe bağlı @etiket önerisi */
export function Composer({ onSend, placeholder, mentions, disabled, autoFocus }: {
  onSend: (text: string) => Promise<boolean | void> | boolean | void; placeholder: string; mentions?: { key: string; label: string; ai?: boolean; color?: string }[]; disabled?: boolean; autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ta.current; if (!t) return; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 200)}px`; }, [text]);

  const query = useMemo(() => {
    const m = text.match(/(?:^|\s)@([\p{L}\p{N}_-]*)$/u);
    return m ? m[1].toLocaleLowerCase('tr') : null;
  }, [text]);
  const options = useMemo(() => (query === null || !mentions) ? [] :
    mentions.filter(o => o.key.toLocaleLowerCase('tr').startsWith(query) || o.label.toLocaleLowerCase('tr').includes(query)).slice(0, 6), [query, mentions]);
  useEffect(() => setSel(0), [query]);

  function pick(key: string) { setText(t => t.replace(/@([\p{L}\p{N}_-]*)$/u, `@${key} `)); ta.current?.focus(); }

  async function send() {
    const v = text.trim(); if (!v || busy || disabled) return;
    setBusy(true);
    const ok = await onSend(v);
    setBusy(false);
    if (ok !== false) setText('');
    ta.current?.focus();
  }

  return (
    <div className="shrink-0 px-3 pb-3 pt-1 md:px-6" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
      <div className="relative mx-auto max-w-3xl">
        {options.length > 0 && (
          <div className="absolute bottom-full mb-2 w-64 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-xl">
            {options.map((o, i) => (
              <button key={o.key} onMouseDown={e => { e.preventDefault(); pick(o.key); }}
                className={cx('flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm', i === sel ? 'bg-brand-soft' : 'hover:bg-surface-2')}>
                <Avatar name={o.label} color={o.color} ai={o.ai} size={22} /><span className="font-medium">{o.label}</span><span className="text-muted">@{o.key}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
          <textarea ref={ta} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} maxLength={8000}
            aria-label="Mesaj"
            onKeyDown={e => {
              if (options.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => (s + 1) % options.length); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => (s - 1 + options.length) % options.length); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[sel].key); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            }}
            className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-muted/70" />
          <button onClick={send} disabled={!text.trim() || busy || disabled} aria-label="Gönder"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white transition disabled:opacity-40">
            <ArrowUp className="size-[18px]" />
          </button>
        </div>
        <p className="mt-1.5 hidden text-center text-[11px] text-muted md:block">Enter gönderir · Shift + Enter alt satır</p>
      </div>
    </div>
  );
}
