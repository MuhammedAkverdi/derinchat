// Sohbet parçaları: mesaj satırı, gün ayracı, todo kartları, yazıyor göstergesi, mesaj kutusu
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type UIEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, CheckCircle2, AlertTriangle, Copy, Loader2, Trash2, WifiOff } from 'lucide-react';
import { mergeTranscriptIntoInput, type TranscribeContext } from '@derinchat/core';
import { cx, dayLabel, sameDay, timeOf } from '../lib/format';
import type { MsgMeta } from '../lib/types';
import { useVoiceRecorder } from '../lib/voice';
import { Avatar, Skeleton, SkeletonLines } from './ui';
import { Markdown } from './Markdown';
import { VoiceButton, VoiceRecordingBar } from './VoiceRecorder';
import { useApp } from '../state/app';

export interface ChatMsg { id: string; authorId: string | null; name: string; color?: string; ai: boolean; mine: boolean; content: string; meta: MsgMeta; created_at: string }

const SKELETON_ITEMS = [
  { ai: false, lines: 2, headerW: 'w-24' },
  { ai: true, lines: 3, headerW: 'w-28' },
  { ai: false, lines: 1, headerW: 'w-20' },
  { ai: true, lines: 2, headerW: 'w-32' },
];

export function MessageListSkeleton() {
  return (
    <div role="status" aria-label="Mesajlar yükleniyor" className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-4 py-6 md:px-6">
      {SKELETON_ITEMS.map((item, idx) =>
        item.ai ? (
          <div key={idx} className="flex items-start gap-3.5">
            <Skeleton className="size-[34px] shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <Skeleton className={cx('h-3.5', item.headerW)} />
                <Skeleton className="h-3 w-10" />
              </div>
              <SkeletonLines lines={item.lines} className="max-w-lg" />
            </div>
          </div>
        ) : (
          <div key={idx} className="flex justify-end">
            <div className="w-full max-w-xs rounded-2xl rounded-br-sm bg-surface-2 px-4 py-3">
              <SkeletonLines lines={item.lines} />
            </div>
          </div>
        ),
      )}
    </div>
  );
}

export function MessageList({ messages, empty, footer, highlightId, resetKey, onDelete }: {
  messages: ChatMsg[]; empty?: ReactNode; footer?: ReactNode; highlightId?: string | null; resetKey?: string; onDelete?: (id: string) => Promise<void> | void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const awayRef = useRef(false);
  const prevCountRef = useRef(0);
  const jumpingRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [newSinceAway, setNewSinceAway] = useState(0);

  useLayoutEffect(() => {
    stick.current = true;
    awayRef.current = false;
    jumpingRef.current = false;
    prevCountRef.current = 0;
    setAwayFromBottom(false);
    setNewSinceAway(0);
  }, [resetKey]);

  useLayoutEffect(() => {
    const prevCount = prevCountRef.current;
    if (prevCount > 0 && messages.length > prevCount && !stick.current) {
      setNewSinceAway(n => n + (messages.length - prevCount));
    }
    prevCountRef.current = messages.length;

    const el = ref.current;
    if (!el) return;
    if (highlightId) {
      document.getElementById(`m-${highlightId}`)?.scrollIntoView({ block: 'center' });
      return;
    }
    if (stick.current) {
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
    }
  }, [messages.length, footer, highlightId, resetKey]);

  function handleScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const st = el.scrollTop;
    const distance = el.scrollHeight - st - el.clientHeight;
    const isNear = distance < 140;

    if (jumpingRef.current) {
      if (isNear || st < lastScrollTopRef.current) {
        jumpingRef.current = false;
      } else {
        lastScrollTopRef.current = st;
        return;
      }
    }
    lastScrollTopRef.current = st;

    stick.current = isNear;
    const isAway = !isNear;
    if (isAway !== awayRef.current) {
      awayRef.current = isAway;
      setAwayFromBottom(isAway);
    }
    if (isNear) {
      setNewSinceAway(prev => (prev === 0 ? prev : 0));
    }
  }

  function scrollToBottom() {
    const el = ref.current;
    if (!el) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    jumpingRef.current = !reduced;
    stick.current = true;
    awayRef.current = false;
    setAwayFromBottom(false);
    setNewSinceAway(0);
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={ref} onScroll={handleScroll} className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[720px] flex-col justify-end px-4 py-6 md:px-6">
          {messages.length === 0 && empty}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || !sameDay(prev.created_at, m.created_at);
            const grouped = !newDay && prev && prev.authorId === m.authorId && prev.ai === m.ai &&
              new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
            return (
              <div key={m.id}>
                {newDay && (
                  <div className="my-6 flex items-center gap-3">
                    <div className="h-px flex-1 bg-line/60" />
                    <span className="text-[11px] font-medium tracking-wide text-muted">
                      {dayLabel(m.created_at)}
                    </span>
                    <div className="h-px flex-1 bg-line/60" />
                  </div>
                )}
                <MessageRow m={m} grouped={!!grouped} highlight={m.id === highlightId} onDelete={onDelete} />
              </div>
            );
          })}
          {footer}
        </div>
      </div>
      {awayFromBottom && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <button
            type="button"
            onClick={scrollToBottom}
            className="dc-pop pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3.5 text-[13px] font-medium text-ink shadow-float backdrop-blur-sm transition-colors hover:bg-surface-2 active:scale-[0.98] sm:min-h-9"
          >
            <ArrowDown className="size-3.5 text-brand" />
            <span>{newSinceAway > 0 ? `${newSinceAway} yeni mesaj` : 'En alta in'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function MessageRow({ m, grouped, highlight, onDelete }: {
  m: ChatMsg; grouped: boolean; highlight: boolean; onDelete?: (id: string) => Promise<void> | void;
}) {
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const copyTimer = useRef<number>(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function copyMessage() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(m.content);
      if (!mounted.current) return;
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Pano erişimi engellenirse sessizce yoksay
    }
  }

  async function handleDelete() {
    if (!onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(m.id);
    } finally {
      if (mounted.current) setDeleting(false);
    }
  }

  const isFresh = Date.now() - new Date(m.created_at).getTime() < 10_000;
  const highlightCls = highlight && '-mx-2 rounded-2xl bg-brand-soft/60 p-2 ring-1 ring-brand/30';

  const copyButton = (
    <button
      type="button"
      onClick={copyMessage}
      aria-label={copied ? 'Kopyalandı' : 'Mesajı kopyala'}
      title={copied ? 'Kopyalandı' : 'Mesajı kopyala'}
      className={cx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-lg transition-[background-color,color] hover:bg-surface-2 hover:text-ink sm:size-7',
        copied ? 'text-ok' : 'text-muted',
      )}
    >
      {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
    </button>
  );

  const deleteButton = m.mine && onDelete && !m.id.startsWith('tmp-') ? (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      aria-label="Mesajı sil"
      title="Mesajı sil"
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-[background-color,color] hover:bg-danger-soft hover:text-danger disabled:opacity-40 sm:size-7"
    >
      <Trash2 className="size-3.5" />
    </button>
  ) : null;

  const errorNotice = m.meta.error ? (
    <div className="mb-2 flex items-center gap-1.5 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-[12.5px] font-semibold text-warn">
      <AlertTriangle className="size-4 shrink-0" />
      <span>Yanıt oluşturulamadı</span>
    </div>
  ) : null;

  if (m.mine) {
    return (
      <div
        id={`m-${m.id}`}
        className={cx(
          'group flex items-start justify-end gap-2',
          isFresh && 'fade-in',
          grouped ? 'mt-1.5' : 'mt-5',
          highlightCls,
        )}
      >
        <div
          className={cx(
            'flex shrink-0 items-center gap-0.5 self-center transition-opacity',
            copied || deleting
              ? 'opacity-100'
              : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
          )}
        >
          {deleteButton}
          {copyButton}
          <span className="hidden pl-1 text-[11px] tabular-nums text-muted sm:inline">
            {timeOf(m.created_at)}
          </span>
        </div>
        <div
          className={cx(
            'max-w-[85%] sm:max-w-[78%] break-words [overflow-wrap:anywhere] rounded-2xl rounded-br-sm px-4 py-2.5 text-[14.5px] leading-relaxed',
            m.meta.error ? 'border border-warn/40 bg-warn-soft text-ink' : 'bg-surface-2 text-ink',
          )}
        >
          {errorNotice}
          <Markdown text={m.content} />
          <TodoChips added={m.meta.added} />
        </div>
      </div>
    );
  }

  return (
    <div
      id={`m-${m.id}`}
      className={cx(
        'group flex items-start gap-3.5',
        isFresh && 'fade-in',
        grouped ? 'mt-2' : 'mt-6',
        highlightCls,
      )}
    >
      <div className="w-[34px] shrink-0">
        {!grouped ? (
          <Avatar name={m.name} color={m.color} size={34} ai={m.ai} />
        ) : (
          <span className="flex items-center justify-end pr-0.5 pt-1 text-[10.5px] tabular-nums text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            {timeOf(m.created_at)}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
            <span className="text-[13.5px] font-semibold text-ink">{m.name}</span>
            {m.ai && m.meta.for && <span>→ {m.meta.for}</span>}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{timeOf(m.created_at)}</span>
          </div>
        )}
        <div className={cx('break-words [overflow-wrap:anywhere] text-[14.5px] text-ink', m.ai ? 'leading-[1.65]' : 'leading-relaxed')}>
          {errorNotice}
          <Markdown text={m.content} />
          <TodoChips added={m.meta.added} />
        </div>
      </div>
      <div
        className={cx(
          'shrink-0 self-start transition-opacity',
          copied
            ? 'opacity-100'
            : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
        )}
      >
        {copyButton}
      </div>
    </div>
  );
}

export function TodoChips({ added }: { added?: { id: string; text: string }[] }) {
  if (!added?.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {added.map(t => (
        <div
          key={t.id}
          className="flex items-center justify-between gap-3 rounded-xl border border-line border-l-[3px] border-l-brand-solid bg-surface px-3.5 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-brand">
              <CheckCircle2 className="size-3.5 shrink-0" />
              <span>DerinAI · Görev eklendi</span>
            </div>
            <p className="mt-0.5 break-words text-[13.5px] font-medium text-ink">{t.text}</p>
          </div>
          <Link
            to={`/todo#todo-${t.id}`}
            title="Todo'ya git"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2/70 px-3 py-1 text-[12px] font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand active:scale-[0.98] sm:min-h-7 sm:min-w-0"
          >
            Aç
          </Link>
        </div>
      ))}
    </div>
  );
}

export function Typing({ label = 'DerinAI düşünüyor' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="fade-in mt-5 flex items-center gap-3.5">
      <Avatar name="DerinAI" ai size={34} thinking />
      <div className="flex items-center gap-2 py-1 text-[13px] text-muted">
        <span className="flex gap-1" aria-hidden="true">
          {[0, 1, 2].map(i => <span key={i} className="typing-dot size-1.5 rounded-full bg-brand" />)}
        </span>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const { aiStatus, role } = useApp();
  if (!aiStatus || aiStatus.online) return null;
  return (
    <div className="mx-4 md:mx-6">
      <div className="mx-auto mt-2 flex max-w-[720px] items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] text-warn">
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
export function Composer({ onSend, placeholder, mentions, disabled, autoFocus, voiceContext = 'ai_chat', centered = false }: {
  onSend: (text: string) => Promise<boolean | void> | boolean | void; placeholder: string; mentions?: { key: string; label: string; ai?: boolean; color?: string }[]; disabled?: boolean; autoFocus?: boolean; voiceContext?: TranscribeContext; centered?: boolean;
}) {
  const { aiStatus } = useApp();
  const aiOffline = Boolean(aiStatus && !aiStatus.online);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [dismissedQuery, setDismissedQuery] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const listboxId = useId();
  const voice = useVoiceRecorder({
    context: voiceContext,
    disabled: busy || disabled,
    onResult: transcript => {
      setText(prev => mergeTranscriptIntoInput(prev, transcript, 8000));
    },
  });
  const prevVoiceStateRef = useRef(voice.state);
  useEffect(() => {
    if (prevVoiceStateRef.current !== 'idle' && voice.state === 'idle') {
      requestAnimationFrame(() => ta.current?.focus());
    }
    prevVoiceStateRef.current = voice.state;
  }, [voice.state]);
  useEffect(() => { const t = ta.current; if (!t) return; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 200)}px`; }, [text]);

  const query = useMemo(() => {
    const m = text.match(/(?:^|\s)@([\p{L}\p{N}_-]*)$/u);
    return m ? m[1].toLocaleLowerCase('tr') : null;
  }, [text]);
  const options = useMemo(() => (query === null || query === dismissedQuery || !mentions) ? [] :
    mentions.filter(o => o.key.toLocaleLowerCase('tr').startsWith(query) || o.label.toLocaleLowerCase('tr').includes(query)).slice(0, 6),
  [query, dismissedQuery, mentions]);
  const safeSel = options.length ? Math.min(sel, options.length - 1) : 0;
  const hasMentions = Boolean(mentions?.length);
  useEffect(() => { setSel(0); }, [query]);
  useEffect(() => { setDismissedQuery(null); }, [text]);

  function pick(key: string) {
    setText(t => t.replace(/@([\p{L}\p{N}_-]*)$/u, `@${key} `));
    setDismissedQuery(null);
    ta.current?.focus();
  }

  async function send() {
    const v = text.trim(); if (!v || busy || disabled) return;
    setBusy(true);
    try {
      const ok = await onSend(v);
      if (ok !== false) setText('');
    } finally {
      setBusy(false);
      ta.current?.focus();
    }
  }

  const showCounter = text.length >= 6500;

  return (
    <div
      className={centered ? 'w-full' : 'shrink-0 px-3 pb-4 pt-2 md:px-6'}
      style={centered ? undefined : { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >
      <div className="relative mx-auto w-full max-w-[720px]">
        {options.length > 0 && voice.state === 'idle' && (
          <div id={listboxId} role="listbox" aria-label="Etiket önerileri"
            className="dc-pop shadow-float absolute bottom-full mb-2 w-80 max-w-full overflow-hidden rounded-xl border border-line bg-surface py-1">
            {options.map((o, i) => (
              <button type="button" key={o.key} id={`${listboxId}-opt-${i}`} role="option" tabIndex={-1} aria-selected={i === safeSel}
                onMouseDown={e => { e.preventDefault(); pick(o.key); }}
                className={cx('flex w-full items-center gap-2.5 px-3 min-h-11 sm:min-h-8 py-1.5 text-left text-sm transition-colors', i === safeSel ? 'bg-brand-soft' : 'hover:bg-surface-2')}>
                <Avatar name={o.label} color={o.color} ai={o.ai} size={22} />
                <span className="min-w-0 flex-1 truncate font-medium">{o.label}</span>
                <span className="max-w-[50%] shrink-0 truncate text-muted">@{o.key}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-card transition-[border-color,box-shadow] duration-150 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
          {voice.state !== 'idle' ? (
            <div className="flex min-h-[44px] min-w-0 flex-1 items-center px-1">
              <VoiceRecordingBar
                state={voice.state}
                elapsedMs={voice.elapsedMs}
                levels={voice.levels}
                onStop={voice.stop}
                onCancel={voice.cancel}
              />
            </div>
          ) : (
            <>
              <textarea ref={ta} name="chat-message" rows={centered ? 2 : 1} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} maxLength={8000}
                aria-label="Mesaj"
                {...(hasMentions ? {
                  role: 'combobox',
                  'aria-multiline': true,
                  'aria-autocomplete': 'list' as const,
                  'aria-haspopup': 'listbox' as const,
                  'aria-expanded': options.length > 0,
                  'aria-controls': options.length > 0 ? listboxId : undefined,
                  'aria-activedescendant': options.length > 0 ? `${listboxId}-opt-${safeSel}` : undefined,
                } : {})}
                onKeyDown={e => {
                  if (options.length) {
                    if (e.key === 'Escape') { e.preventDefault(); setDismissedQuery(query); return; }
                    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => (s + 1) % options.length); return; }
                    if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => (s - 1 + options.length) % options.length); return; }
                    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[safeSel]!.key); return; }
                  }
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                }}
                className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-muted/70" />
              <VoiceButton
                state={voice.state}
                supported={voice.supported}
                disabled={busy || disabled}
                aiOffline={aiOffline}
                onStart={voice.start}
              />
              <button type="button" onClick={send} disabled={!text.trim() || busy || disabled} aria-label="Gönder" aria-busy={busy}
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-solid text-white transition-[background-color,transform,opacity] duration-150 hover:bg-brand-solid-hover active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40 sm:size-9">
                {busy ? <Loader2 className="size-[18px] animate-spin" /> : <ArrowUp className="size-[18px]" />}
              </button>
            </>
          )}
        </div>
        {(!centered || showCounter) && (
          <div className={cx('mt-1.5 items-center px-1', showCounter ? 'flex justify-between gap-2' : 'hidden sm:block')}>
            {!centered && (
              <p className={cx('hidden text-[11px] text-muted sm:block', !showCounter && 'text-center')}>
                Enter ile gönder · Shift+Enter yeni satır{mentions?.length ? ' · @etiket' : ''}{voice.supported ? ' · Sesle yaz' : ''}
              </p>
            )}
            {showCounter && (
              <span className={cx('ml-auto text-[11px] tabular-nums', text.length >= 7600 ? 'text-warn' : 'text-muted')}>
                {text.length}/8000
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
