// Hafıza: DerinAI'ın uzun süreli notları (modelden bağımsız)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Calendar, Search, Link2, Sparkles, X } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { cx, localDate, relative } from '../../lib/format';
import type { MemoryNote, MemoryReview, MemoryReviewAction, MemoryReviewItem } from '../../lib/types';
import { Badge, Button, Card, ConfirmButton, EmptyState, SkeletonCard, Spinner, useToast } from '../../components/ui';

const KIND_LABEL: Record<string, string> = { core: 'Çekirdek', person: 'Kişi', fact: 'Bilgi', preference: 'Tercih', decision: 'Karar', project: 'Proje', summary: 'Sohbet özeti' };

const ACTION_META: Record<MemoryReviewAction, { label: string; tone: 'brand' | 'warn' | 'neutral' | 'ok' }> = {
  merge: { label: 'Birleştir', tone: 'brand' },
  update: { label: 'Güncelle', tone: 'brand' },
  archive: { label: 'Arşivle', tone: 'warn' },
  review_clear: { label: 'Tarihi Güncelle', tone: 'neutral' },
  add_todo: { label: 'Görev Önerisi', tone: 'ok' },
};

function ReviewProposalPreview({ item, targetNote }: { item: MemoryReviewItem; targetNote?: MemoryNote }) {
  if (item.action === 'add_todo') {
    return item.proposed_todo_text ? (
      <div className="mt-2 rounded-lg border border-ok/25 bg-ok-soft/40 px-3 py-2 text-[13px] text-ink break-words">
        <span className="font-medium text-ok">Önerilen görev: </span>
        {item.proposed_todo_text}
      </div>
    ) : null;
  }

  if (item.action === 'review_clear') {
    return (
      <div className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink break-words">
        {item.proposed_review_at ? `Yeni gözden geçirme tarihi: ${item.proposed_review_at}` : 'Gözden geçirme tarihi kaldırılacak'}
      </div>
    );
  }

  if (item.action !== 'update' && item.action !== 'merge') return null;

  const hasMeta =
    (item.proposed_aliases?.length ?? 0) > 0 ||
    (item.proposed_tags?.length ?? 0) > 0 ||
    !!item.proposed_review_at;

  return (
    <div className="mt-2 rounded-lg border border-line bg-surface-2/70 p-3 text-[13px] min-w-0">
      {targetNote?.body && (
        <p className="mb-2 border-b border-line/70 pb-2 text-[12px] text-muted break-words line-clamp-3">
          <span className="font-medium text-ink/75">Mevcut içerik: </span>
          {targetNote.body}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {item.proposed_kind && (
          <Badge tone="neutral">{KIND_LABEL[item.proposed_kind] ?? item.proposed_kind}</Badge>
        )}
        {item.proposed_title && (
          <p className="font-semibold text-ink break-words">{item.proposed_title}</p>
        )}
      </div>
      {item.proposed_body && (
        <p className="mt-1.5 whitespace-pre-wrap text-ink/90 break-words">{item.proposed_body}</p>
      )}
      {hasMeta && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
          {item.proposed_review_at && (
            <span className="inline-flex items-center gap-1 rounded-md bg-surface px-1.5 py-0.5 text-muted">
              <Calendar className="size-3" />Gözden geçirme: {item.proposed_review_at}
            </span>
          )}
          {item.proposed_aliases?.map(a => (
            <span key={a} className="rounded-md bg-surface px-1.5 py-0.5 text-muted break-words">Takma ad: {a}</span>
          ))}
          {item.proposed_tags?.map(t => (
            <span key={t} className="text-brand break-words">#{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

export function MemoryTab() {
  const { team, session, role, profiles } = useApp();
  const toast = useToast();
  const isCaptain = role === 'captain';
  const [notes, setNotes] = useState<MemoryNote[] | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [review, setReview] = useState<MemoryReview | null>(null);
  const [reviewItems, setReviewItems] = useState<MemoryReviewItem[]>([]);
  const [startingReview, setStartingReview] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [dismissedPanel, setDismissedPanel] = useState(false);
  const [pollExpired, setPollExpired] = useState(false);
  const activeTeamRef = useRef<string | undefined>(team?.id);
  activeTeamRef.current = team?.id;
  const today = localDate();
  const isDue = (n: MemoryNote) => !!n.review_at && n.review_at <= today;

  const load = useCallback(async () => {
    if (!team) return;
    const { data, error } = await supabase.from('memory_notes').select('id, team_id, user_id, kind, title, body, tags, links, aliases, review_at, status, updated_at, created_at')
      .eq('team_id', team.id).eq('status', 'active').order('updated_at', { ascending: false });
    if (error) toast(errText(error), 'error');
    setNotes(data ?? []);
  }, [team, toast]);
  useEffect(() => { load(); }, [load]);

  const loadReview = useCallback(async () => {
    const reqTeamId = team?.id;
    if (!reqTeamId || !isCaptain) return;
    const { data: rev, error: revErr } = await supabase
      .from('memory_reviews')
      .select('id, team_id, requested_by, status, summary, error, provider, note_count, todo_count, created_at, started_at, finished_at')
      .eq('team_id', reqTeamId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (activeTeamRef.current !== reqTeamId) return;
    if (revErr) {
      toast(errText(revErr), 'error');
      return;
    }
    if (!rev) {
      setReview(null);
      setReviewItems([]);
      return;
    }
    const { data: items, error: itemsErr } = await supabase
      .from('memory_review_items')
      .select('id, review_id, team_id, action, status, reason, target_note_id, secondary_note_ids, proposed_kind, proposed_title, proposed_body, proposed_tags, proposed_aliases, proposed_review_at, proposed_todo_text, created_at')
      .eq('review_id', rev.id)
      .order('created_at', { ascending: true });
    if (activeTeamRef.current !== reqTeamId) return;
    if (itemsErr) toast(errText(itemsErr), 'error');
    setReview(rev as MemoryReview);
    setReviewItems((items ?? []) as MemoryReviewItem[]);
  }, [team?.id, isCaptain, toast]);

  useEffect(() => {
    setReview(null);
    setReviewItems([]);
    setDismissedPanel(false);
    setPollExpired(false);
    setBusyItemId(null);
    if (team && isCaptain) void loadReview();
  }, [team?.id, isCaptain, loadReview]);

  const reviewId = review?.id;
  const reviewStatus = review?.status;
  const reviewRefTime = review ? Date.parse(review.started_at ?? review.created_at) : NaN;
  const isReviewStale =
    !!review &&
    (review.status === 'queued' || review.status === 'running') &&
    (pollExpired || (Number.isFinite(reviewRefTime) && Date.now() - reviewRefTime >= 3 * 60 * 1000));

  useEffect(() => {
    if (!isCaptain || !team?.id) return;
    if ((reviewStatus !== 'queued' && reviewStatus !== 'running') || isReviewStale) return;
    setPollExpired(false);
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      void loadReview();
      if (attempts >= 60) {
        window.clearInterval(timer);
        setPollExpired(true);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isCaptain, team?.id, reviewId, reviewStatus, isReviewStale, loadReview]);

  const startReview = useCallback(async () => {
    if (!team || !isCaptain) return;
    setStartingReview(true);
    setPollExpired(false);
    try {
      const { error } = await supabase.rpc('start_memory_review', { t: team.id });
      if (error) {
        toast(errText(error), 'error');
        return;
      }
      setDismissedPanel(false);
      await loadReview();
    } finally {
      setStartingReview(false);
    }
  }, [team, isCaptain, toast, loadReview]);

  const applyItem = useCallback(async (item: MemoryReviewItem) => {
    setBusyItemId(item.id);
    try {
      const { error } = await supabase.rpc('apply_memory_review_item', { item_id: item.id });
      if (error) {
        toast(errText(error), 'error');
        return;
      }
      toast('Öneri uygulandı');
      await Promise.all([loadReview(), load()]);
    } finally {
      setBusyItemId(null);
    }
  }, [toast, loadReview, load]);

  const dismissItem = useCallback(async (item: MemoryReviewItem) => {
    setBusyItemId(item.id);
    try {
      const { error } = await supabase.rpc('dismiss_memory_review_item', { item_id: item.id });
      if (error) {
        toast(errText(error), 'error');
        return;
      }
      toast('Öneri yoksayıldı');
      await loadReview();
    } finally {
      setBusyItemId(null);
    }
  }, [toast, loadReview]);

  const noteById = useMemo(() => new Map((notes ?? []).map(n => [n.id, n])), [notes]);
  const pendingItems = useMemo(() => reviewItems.filter(i => i.status === 'pending'), [reviewItems]);
  const scanning = startingReview || ((review?.status === 'queued' || review?.status === 'running') && !isReviewStale);

  const dueCount = useMemo(() => (notes ?? []).filter(isDue).length, [notes, today]);
  useEffect(() => {
    if (kind === '__due__' && dueCount === 0) setKind('');
  }, [kind, dueCount]);
  const shown = useMemo(() => {
    const query = q.trim().toLocaleLowerCase('tr');
    return (notes ?? []).filter(n => {
      if (kind === '__due__' ? !isDue(n) : (kind && n.kind !== kind)) return false;
      if (!query) return true;
      return [n.title, n.body, ...(n.tags ?? []), ...(n.aliases ?? [])].join(' ').toLocaleLowerCase('tr').includes(query);
    });
  }, [notes, q, kind, today]);
  const kinds = [...new Set((notes ?? []).map(n => n.kind))];

  return (
    <Card
      title="Hafıza"
      description="DerinAI sohbetlerden öğrendiği kalıcı bilgileri burada tutar. Hangi AI'a geçersen geç bu hafıza aynı kalır."
      actions={isCaptain ? (
        <Button size="sm" variant="secondary" loading={scanning} onClick={startReview}>
          {!scanning && <Sparkles className="size-4" />}
          {scanning ? 'Taranıyor…' : 'Hafızayı Gözden Geçir (Rüya)'}
        </Button>
      ) : undefined}
    >
      {isCaptain && review && (
        <div className="mb-4 min-w-0">
          {(review.status === 'queued' || review.status === 'running') && !isReviewStale && (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 p-3.5 text-sm text-ink min-w-0">
              <Spinner className="shrink-0" />
              <span className="break-words">DerinAI ortak hafıza notlarını ve açık görevleri inceliyor…</span>
            </div>
          )}

          {(review.status === 'queued' || review.status === 'running') && isReviewStale && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn-soft/40 p-3.5 text-sm min-w-0">
              <p className="min-w-0 flex-1 text-ink break-words">
                Önceki hafıza taraması zaman aşımına uğradı veya yanıt alınamadı.
              </p>
              <Button size="sm" variant="secondary" loading={startingReview} onClick={startReview}>Tekrar dene</Button>
            </div>
          )}

          {review.status === 'error' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft/40 p-3.5 text-sm min-w-0">
              <p className="min-w-0 flex-1 text-danger break-words">
                {review.error || 'Rüya incelemesi tamamlanamadı.'}
              </p>
              <Button size="sm" variant="secondary" loading={startingReview} onClick={startReview}>Tekrar dene</Button>
            </div>
          )}

          {review.status === 'done' && pendingItems.length > 0 && (
            <div className="rounded-xl border border-line bg-surface-2/40 p-3.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-ink break-words">
                    {review.summary || 'Hafıza ve görev önerileri hazır'}
                  </p>
                  <p className="text-xs text-muted">
                    Son tarama: {relative(review.finished_at ?? review.created_at)}
                  </p>
                </div>
                <Badge tone="brand">{pendingItems.length} bekleyen öneri</Badge>
              </div>

              <ul className="mt-3 grid gap-2.5">
                {pendingItems.map(item => {
                  const meta = ACTION_META[item.action];
                  const relatedIds = [...new Set([item.target_note_id, ...(item.secondary_note_ids ?? [])].filter((id): id is string => !!id))];
                  const relatedNotes = relatedIds
                    .map(id => {
                      const title = noteById.get(id)?.title;
                      return title ? { id, title } : null;
                    })
                    .filter((n): n is { id: string; title: string } => n !== null);
                  const isBusy = busyItemId === item.id;
                  const anyBusy = busyItemId !== null;

                  return (
                    <li key={item.id} className="rounded-xl border border-line bg-surface p-3.5 min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                            {relatedNotes.map(n => (
                              <span key={n.id} className="rounded-md bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink break-words">
                                {n.title}
                              </span>
                            ))}
                          </div>
                          <p className="mt-1.5 text-[13.5px] text-muted break-words">{item.reason}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.action === 'archive' ? (
                            <ConfirmButton
                              size="sm"
                              confirmText="Arşivlensin mi?"
                              loading={isBusy}
                              disabled={anyBusy}
                              onConfirm={() => applyItem(item)}
                            >
                              Uygula
                            </ConfirmButton>
                          ) : (
                            <Button size="sm" loading={isBusy} disabled={anyBusy} onClick={() => applyItem(item)}>
                              Uygula
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" disabled={anyBusy} onClick={() => dismissItem(item)}>
                            Yoksay
                          </Button>
                        </div>
                      </div>
                      <ReviewProposalPreview item={item} targetNote={item.target_note_id ? noteById.get(item.target_note_id) : undefined} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {review.status === 'done' && pendingItems.length === 0 && !dismissedPanel && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-sm min-w-0">
              <p className="min-w-0 flex-1 text-muted break-words">
                {review.summary || 'Hafıza temiz görünüyor; bekleyen öneri yok.'}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setDismissedPanel(true)}>Gizle</Button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:min-w-[200px] sm:flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            id="memory-search"
            name="memory-search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Notlarda ara"
            aria-label="Notlarda ara"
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
        <div className="flex flex-wrap gap-1" role="group" aria-label="Not türü filtresi">
          {dueCount > 0 && (
            <button
              type="button"
              aria-pressed={kind === '__due__'}
              onClick={() => setKind(kind === '__due__' ? '' : '__due__')}
              className={cx('min-h-11 sm:min-h-8 rounded-lg px-2.5 py-1.5 text-[13px] font-medium', kind === '__due__' ? 'bg-warn-soft text-warn' : 'text-warn hover:bg-warn-soft/50')}
            >
              Gözden geçir <span className="tabular-nums">({dueCount})</span>
            </button>
          )}
          {['', ...kinds].map(k => (
            <button
              key={k || 'all'}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={cx('min-h-11 sm:min-h-8 rounded-lg px-2.5 py-1.5 text-[13px] font-medium', kind === k ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2')}
            >
              {k ? KIND_LABEL[k] ?? k : 'Hepsi'}
            </button>
          ))}
        </div>
      </div>
      {notes === null ? (
        <div role="status" aria-label="Hafıza notları yükleniyor" className="mt-4 space-y-2.5">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : shown.length === 0 ? (
        (notes.length ?? 0) > 0 ? (
          <EmptyState
            icon={<Brain className="size-6" />}
            title="Eşleşen not bulunamadı"
            action={<Button variant="secondary" onClick={() => { setQ(''); setKind(''); }}>Filtreleri temizle</Button>}
          >
            Arama terimini veya seçili filtreyi değiştirmeyi dene.
          </EmptyState>
        ) : (
          <EmptyState icon={<Brain className="size-6" />} title="Henüz not yok">DerinAI ile konuştukça kararlar, tercihler ve proje bilgileri burada birikir.</EmptyState>
        )
      ) : (
        <ul className="mt-4 grid gap-2.5">
          {shown.map(n => {
            const canManage = n.user_id === session?.user.id || role === 'captain';
            return (
              <li key={n.id} className="rounded-xl border border-line p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={n.kind === 'decision' ? 'brand' : n.kind === 'core' ? 'ok' : 'neutral'}>{KIND_LABEL[n.kind] ?? n.kind}</Badge>
                  {isDue(n) && <Badge tone="warn">Gözden geçir · {n.review_at}</Badge>}
                  <p className="font-semibold break-words">{n.title}</p>
                  <span className="text-xs text-muted">{n.user_id ? (profiles[n.user_id]?.display_name ?? 'kişisel') : 'takım'} · {relative(n.updated_at)}</span>
                  {n.review_at && n.review_at > today && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted"><Calendar className="size-3" />Gözden geçirme: {n.review_at}</span>
                  )}
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    {n.review_at && canManage && (
                      <Button size="sm" variant="secondary" onClick={async () => {
                        const { error } = await supabase.rpc('set_memory_review', { note: n.id, next_review: null });
                        if (error) toast(errText(error), 'error');
                        else {
                          toast('Gözden geçirildi olarak işaretlendi');
                          if (kind === '__due__' && dueCount <= 1) setKind('');
                          load();
                        }
                      }}>Gözden geçirildi</Button>
                    )}
                    {n.kind !== 'core' && canManage && (
                      <ConfirmButton size="sm" variant="ghost" confirmText="Unutulsun mu?" onConfirm={async () => {
                        const { error } = await supabase.rpc('forget_memory', { note: n.id });
                        if (error) toast(errText(error), 'error'); else { toast('Not unutuldu'); load(); }
                      }}>Unut</ConfirmButton>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[14px] text-ink/90 break-words">{n.body}</p>
                {(n.links.length > 0 || n.tags.length > 0 || (n.aliases?.length ?? 0) > 0) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                    {n.aliases?.map(a => <span key={a} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-muted break-words">Takma ad: {a}</span>)}
                    {n.links.map(l => <span key={l} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-muted break-words"><Link2 className="size-3" />{l}</span>)}
                    {n.tags.map(t => <span key={t} className="text-brand break-words">#{t}</span>)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
