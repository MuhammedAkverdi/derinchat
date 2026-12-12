// Geri bildirim sayfası: kullanıcıların kendi gönderdikleri ve (uygulama yöneticisi için) tüm geri bildirimlerin yönetim kutusu.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Check,
  Image as ImageIcon,
  Lightbulb,
  ListTodo,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_META,
  FEEDBACK_MAX_ADMIN_NOTE_LEN,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_META,
  type FeedbackKind,
  type FeedbackRow,
  type FeedbackStatus,
} from '@derinchat/core';
import { useApp } from '../state/app';
import { cx, relative } from '../lib/format';
import { errText } from '../lib/supabase';
import {
  convertFeedbackToTodo,
  fetchFeedbackList,
  getSignedScreenshotUrls,
  updateFeedbackAdmin,
} from '../lib/feedback';
import { PageHeader, useShell } from '../components/AppShell';
import { Avatar, Badge, Button, EmptyState, Input, Modal, Select, SkeletonCard, useToast } from '../components/ui';

type FeedbackScope = 'mine' | 'all';

const KIND_ICON: Record<FeedbackKind, typeof Bug> = {
  bug: Bug,
  idea: Lightbulb,
  other: MessageSquare,
};

const KIND_TONE: Record<FeedbackKind, 'danger' | 'brand' | 'neutral'> = {
  bug: 'danger',
  idea: 'brand',
  other: 'neutral',
};

const META_KEYS = ['platform', 'route', 'viewport', 'theme'] as const;

function readMetaBadges(meta: Record<string, unknown> | null | undefined): { key: string; value: string }[] {
  if (!meta || typeof meta !== 'object') return [];
  const out: { key: string; value: string }[] = [];
  for (const key of META_KEYS) {
    const raw = meta[key];
    if (typeof raw === 'string' && raw.trim()) {
      out.push({ key, value: raw.trim() });
    }
  }
  return out;
}

function AdminFeedbackControls({
  row,
  canConvertToTodo,
  converted,
  onUpdated,
  onConvertToTodo,
}: {
  row: FeedbackRow;
  canConvertToTodo: boolean;
  converted: boolean;
  onUpdated: (updated: FeedbackRow) => void;
  onConvertToTodo: (row: FeedbackRow) => Promise<void>;
}) {
  const toast = useToast();
  const [statusDraft, setStatusDraft] = useState<FeedbackStatus>(row.status);
  const [noteDraft, setNoteDraft] = useState(row.admin_note ?? '');
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);

  useEffect(() => {
    setStatusDraft(row.status);
    setNoteDraft(row.admin_note ?? '');
  }, [row.id, row.status, row.admin_note]);

  const normalizedDraftNote = noteDraft.trim();
  const normalizedCurrentNote = (row.admin_note ?? '').trim();
  const dirty = statusDraft !== row.status || normalizedDraftNote !== normalizedCurrentNote;

  async function handleSave() {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      const updated = await updateFeedbackAdmin(row.id, statusDraft, normalizedDraftNote);
      onUpdated({ ...row, ...updated });
      toast('Geri bildirim güncellendi.');
    } catch (err) {
      toast(errText(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConvert() {
    if (!canConvertToTodo || converted || converting) return;
    setConverting(true);
    try {
      await onConvertToTodo(row);
    } finally {
      setConverting(false);
    }
  }

  return (
    <div className="mt-4 grid gap-2.5 rounded-xl bg-surface-2/70 p-3 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-center">
      <Select
        name={`feedback_status_${row.id}`}
        aria-label="Geri bildirim durumu"
        value={statusDraft}
        disabled={saving}
        onChange={(e) => setStatusDraft(e.target.value as FeedbackStatus)}
        className="h-11 text-[13px] md:h-9"
      >
        {FEEDBACK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {FEEDBACK_STATUS_META[s].label}
          </option>
        ))}
      </Select>

      <Input
        name={`feedback_admin_note_${row.id}`}
        aria-label="Yönetici notu"
        value={noteDraft}
        disabled={saving}
        onChange={(e) => setNoteDraft(e.target.value)}
        maxLength={FEEDBACK_MAX_ADMIN_NOTE_LEN}
        placeholder="Kısa not (isteğe bağlı)..."
        className="h-11 text-[13px] md:h-9"
      />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          loading={saving}
          disabled={!dirty || saving}
          onClick={handleSave}
          className="min-h-11 md:min-h-9"
        >
          Kaydet
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={converting}
          disabled={!canConvertToTodo || converted || converting}
          title={!canConvertToTodo ? 'Todo eklemek için bir takıma bağlı olmalısın' : undefined}
          onClick={handleConvert}
          className="min-h-11 md:min-h-9"
        >
          {converted ? (
            <>
              <Check className="size-3.5 text-ok" />
              Todo&apos;ya eklendi
            </>
          ) : (
            <>
              <ListTodo className="size-3.5" />
              Todo&apos;ya çevir
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function FeedbackPage() {
  const { team, isAppAdmin, reloadTodos } = useApp();
  const { openFeedback } = useShell();
  const toast = useToast();

  const [scope, setScope] = useState<FeedbackScope>(() => (isAppAdmin ? 'all' : 'mine'));
  const adminInitRef = useRef(isAppAdmin);
  useEffect(() => {
    if (isAppAdmin && !adminInitRef.current) {
      adminInitRef.current = true;
      setScope('all');
    } else if (!isAppAdmin) {
      adminInitRef.current = false;
      setScope('mine');
    }
  }, [isAppAdmin]);

  const effectiveScope: FeedbackScope = isAppAdmin ? scope : 'mine';
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | ''>('');
  const [kindFilter, setKindFilter] = useState<FeedbackKind | ''>('');
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [convertedIds, setConvertedIds] = useState<Set<string>>(() => new Set());
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);

  const reqSeqRef = useRef(0);

  const loadFeedback = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    try {
      const filters =
        effectiveScope === 'all'
          ? { status: statusFilter, kind: kindFilter }
          : undefined;
      const list = await fetchFeedbackList(effectiveScope, filters);
      if (seq !== reqSeqRef.current) return;

      setRows(list);
      const uniquePaths = Array.from(
        new Set(list.flatMap((r) => r.screenshot_paths ?? []).filter(Boolean)),
      );
      if (uniquePaths.length > 0) {
        const urls = await getSignedScreenshotUrls(uniquePaths);
        if (seq !== reqSeqRef.current) return;
        setSignedUrls(urls);
      } else {
        setSignedUrls({});
      }
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      toast(errText(err), 'error');
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [effectiveScope, statusFilter, kindFilter, toast]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  useEffect(() => {
    const onCreated = () => {
      void loadFeedback();
    };
    window.addEventListener('dc-feedback-created', onCreated);
    return () => window.removeEventListener('dc-feedback-created', onCreated);
  }, [loadFeedback]);

  const handleRowUpdated = useCallback((updated: FeedbackRow) => {
    setRows((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const handleConvertToTodo = useCallback(
    async (row: FeedbackRow) => {
      if (!team) return;
      try {
        await convertFeedbackToTodo(team.id, row);
        await reloadTodos();
        setConvertedIds((prev) => {
          const next = new Set(prev);
          next.add(row.id);
          return next;
        });
        toast('Todo listesine eklendi');
      } catch (err) {
        toast(errText(err), 'error');
      }
    },
    [team, reloadTodos, toast],
  );

  const subtitle = useMemo(() => {
    if (effectiveScope === 'all') {
      return loading ? 'Yönetim kutusu yükleniyor...' : `${rows.length} geri bildirim`;
    }
    return loading ? 'Geri bildirimlerin yükleniyor...' : `${rows.length} kaydın`;
  }, [effectiveScope, loading, rows.length]);

  const hasFilters = effectiveScope === 'all' && Boolean(statusFilter || kindFilter);

  return (
    <>
      <PageHeader
        title="Geri bildirim"
        subtitle={<span className="tabular-nums">{subtitle}</span>}
        icon={<MessageSquarePlus className="size-[18px]" />}
        actions={
          <Button type="button" size="sm" onClick={openFeedback} className="min-h-11 md:min-h-9">
            <Plus className="size-4" />
            Yeni geri bildirim
          </Button>
        }
        noPanelToggle
      />

      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[860px] space-y-5 px-4 py-6 md:px-6">
          {(isAppAdmin || effectiveScope === 'all') && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {isAppAdmin && (
                <div
                  role="group"
                  aria-label="Geri bildirim görünümü"
                  className="inline-flex w-fit items-center rounded-xl bg-surface-2 p-1"
                >
                  {(
                    [
                      { key: 'all', label: 'Yönetim kutusu' },
                      { key: 'mine', label: 'Geri bildirimlerim' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      aria-pressed={effectiveScope === t.key}
                      onClick={() => setScope(t.key)}
                      className={cx(
                        'min-h-11 md:min-h-8 rounded-lg px-3 text-[13px] font-medium transition-colors',
                        effectiveScope === t.key
                          ? 'bg-brand-solid text-white shadow-xs'
                          : 'text-muted hover:text-ink',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {effectiveScope === 'all' && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    name="feedback_filter_status"
                    aria-label="Durum filtresi"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as FeedbackStatus | '')}
                    className="h-11 w-auto min-w-[140px] text-[13px] md:h-9"
                  >
                    <option value="">Tüm durumlar</option>
                    {FEEDBACK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {FEEDBACK_STATUS_META[s].label}
                      </option>
                    ))}
                  </Select>

                  <Select
                    name="feedback_filter_kind"
                    aria-label="Tür filtresi"
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value as FeedbackKind | '')}
                    className="h-11 w-auto min-w-[140px] text-[13px] md:h-9"
                  >
                    <option value="">Tüm türler</option>
                    {FEEDBACK_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {FEEDBACK_KIND_META[k].label}
                      </option>
                    ))}
                  </Select>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void loadFeedback()}
                    disabled={loading}
                    className="min-h-11 md:min-h-9"
                  >
                    <RefreshCw className={cx('size-3.5', loading && 'animate-spin')} />
                    Yenile
                  </Button>
                </div>
              )}
            </div>
          )}

          {loading && rows.length === 0 ? (
            <div className="space-y-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface">
              <EmptyState
                icon={<MessageSquarePlus className="size-6" />}
                title={
                  hasFilters
                    ? 'Filtrelerle eşleşen geri bildirim yok'
                    : effectiveScope === 'all'
                      ? 'Henüz geri bildirim gelmedi'
                      : 'Henüz geri bildirim göndermedin'
                }
                action={
                  hasFilters ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setStatusFilter('');
                        setKindFilter('');
                      }}
                    >
                      Filtreleri temizle
                    </Button>
                  ) : (
                    <Button type="button" onClick={openFeedback}>
                      Yeni geri bildirim gönder
                    </Button>
                  )
                }
              >
                {hasFilters
                  ? 'Farklı bir durum veya tür seçerek yeniden arayabilirsin.'
                  : 'Karşılaştığın bir hatayı ya da ürün fikrini tek tıkla ekibe iletebilirsin.'}
              </EmptyState>
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((row) => {
                const KindIcon = KIND_ICON[row.kind];
                const statusMeta = FEEDBACK_STATUS_META[row.status];
                const metaBadges = effectiveScope === 'all' ? readMetaBadges(row.meta) : [];
                const showAdminControls = effectiveScope === 'all' && isAppAdmin;

                return (
                  <article
                    key={row.id}
                    className="rounded-xl border border-line bg-surface p-4 md:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={KIND_TONE[row.kind]}>
                          <KindIcon className="size-3" />
                          {FEEDBACK_KIND_META[row.kind].label}
                        </Badge>
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      </div>
                      <time
                        dateTime={row.created_at}
                        title={new Date(row.created_at).toLocaleString('tr-TR')}
                        className="text-xs text-muted"
                      >
                        {relative(row.created_at)}
                      </time>
                    </div>

                    {effectiveScope === 'all' && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-line pb-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar
                            name={row.author_name || row.author_email || '?'}
                            color={row.author_color || undefined}
                            size={30}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px]">
                              <span className="truncate font-medium text-ink">
                                {row.author_name || row.author_email || 'Kullanıcı'}
                              </span>
                              {row.author_email && row.author_name && (
                                <span className="truncate text-xs text-muted">{row.author_email}</span>
                              )}
                            </div>
                            {row.team_name && (
                              <p className="truncate text-xs text-muted">Takım: {row.team_name}</p>
                            )}
                          </div>
                        </div>

                        {metaBadges.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {metaBadges.map((m) => (
                              <Badge key={m.key} tone="neutral" className="font-mono text-[11px]">
                                {m.key}: {m.value}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <p className="mt-3 whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-ink">
                      {row.message}
                    </p>

                    {row.screenshot_paths?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2.5">
                        {row.screenshot_paths.map((path, idx) => {
                          const url = signedUrls[path];
                          if (!url) {
                            return (
                              <div
                                key={path}
                                className="flex h-20 w-32 items-center justify-center rounded-lg bg-surface-2 text-xs text-muted"
                              >
                                <ImageIcon className="mr-1.5 size-4" />
                                Görsel
                              </div>
                            );
                          }
                          return (
                            <button
                              key={path}
                              type="button"
                              aria-label={`Ekran görüntüsü ${idx + 1} büyüt`}
                              onClick={() =>
                                setLightbox({ url, label: `Ekran görüntüsü ${idx + 1}` })
                              }
                              className="group relative min-h-11 min-w-11 overflow-hidden rounded-lg border border-line bg-surface-2 transition hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                            >
                              <img
                                src={url}
                                alt={`Ekran görüntüsü ${idx + 1}`}
                                className="h-20 w-32 object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {!showAdminControls && row.admin_note?.trim() && (
                      <div className="mt-3.5 rounded-xl border-l-[3px] border-brand-solid bg-brand-soft/45 px-3.5 py-2.5">
                        <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-brand">
                          <ShieldCheck className="size-3.5 shrink-0" />
                          <span>Kurucu / Yönetici notu</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words text-[13.5px] text-ink">
                          {row.admin_note}
                        </p>
                      </div>
                    )}

                    {showAdminControls && (
                      <AdminFeedbackControls
                        row={row}
                        canConvertToTodo={Boolean(team)}
                        converted={convertedIds.has(row.id)}
                        onUpdated={handleRowUpdated}
                        onConvertToTodo={handleConvertToTodo}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        title={lightbox?.label || 'Ekran görüntüsü'}
        wide
        footer={
          <Button type="button" variant="secondary" onClick={() => setLightbox(null)}>
            Kapat
          </Button>
        }
      >
        {lightbox && (
          <div className="flex justify-center rounded-xl bg-surface-2 p-2">
            <img
              src={lightbox.url}
              alt={lightbox.label}
              className="max-h-[58vh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        )}
      </Modal>
    </>
  );
}
