// Uygulama içi geri bildirim gönderme penceresi: tür seçimi, açıklama, ekran görüntüsü (seç/sürükle/yapıştır) ve teknik bağlam.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bug, ImagePlus, Lightbulb, MessageSquare, Upload, X } from 'lucide-react';
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_META,
  FEEDBACK_MAX_MESSAGE_LEN,
  FEEDBACK_MAX_SCREENSHOTS,
  FEEDBACK_MIN_MESSAGE_LEN,
  validateFeedbackImage,
  validateFeedbackMessage,
  validateFeedbackScreenshotCount,
  type FeedbackKind,
} from '@derinchat/core';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { collectWebFeedbackMeta, submitFeedback } from '../lib/feedback';
import { errText } from '../lib/supabase';
import { Button, Modal, Textarea, useToast } from './ui';

interface ScreenshotItem {
  id: string;
  file: File;
  url: string;
}

const KIND_ICON: Record<FeedbackKind, typeof Bug> = {
  bug: Bug,
  idea: Lightbulb,
  other: MessageSquare,
};

const THEME_LABEL: Record<string, string> = {
  light: 'Açık tema',
  dark: 'Koyu tema',
  system: 'Sistem teması',
};

function makeScreenshotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function FeedbackModal({
  open,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const { session, team, isAppAdmin } = useApp();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeUrlsRef = useRef<Set<string>>(new Set());
  const busyRef = useRef(false);

  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [screenshots, setScreenshots] = useState<ScreenshotItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const revokeUrl = useCallback((url: string) => {
    if (activeUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      activeUrlsRef.current.delete(url);
    }
  }, []);

  const revokeAllUrls = useCallback(() => {
    activeUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    activeUrlsRef.current.clear();
  }, []);

  const resetForm = useCallback(() => {
    revokeAllUrls();
    setKind('bug');
    setMessage('');
    setScreenshots([]);
    setDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [revokeAllUrls]);

  // Bileşen kaldırıldığında tüm object URL'leri serbest bırak
  useEffect(() => () => revokeAllUrls(), [revokeAllUrls]);

  // Modal kapandığında formu ve object URL'leri sıfırla
  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open, resetForm]);

  const meta = useMemo(
    () => (open ? collectWebFeedbackMeta(loc.pathname) : null),
    [open, loc.pathname],
  );

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (busy || incoming.length === 0) return;

      const countCheck = validateFeedbackScreenshotCount(screenshots.length, incoming.length);
      if (!countCheck.ok) {
        toast(countCheck.error, 'error');
        return;
      }

      const nextItems: ScreenshotItem[] = [];
      for (const file of incoming) {
        const imgCheck = validateFeedbackImage(file);
        if (!imgCheck.ok) {
          toast(imgCheck.error, 'error');
          continue;
        }
        const url = URL.createObjectURL(file);
        activeUrlsRef.current.add(url);
        nextItems.push({ id: makeScreenshotId(), file, url });
      }

      if (nextItems.length > 0) {
        setScreenshots((prev) => [...prev, ...nextItems]);
      }
    },
    [busy, screenshots.length, toast],
  );

  const removeScreenshot = useCallback(
    (id: string) => {
      if (busy) return;
      setScreenshots((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target) {
          revokeUrl(target.url);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [busy, revokeUrl],
  );

  const handlePaste = useCallback(
    (e: ClipboardEvent<HTMLElement>) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imageFiles: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            imageFiles.push(file);
          }
        }
      }
      // Yalnızca panoda görsel varsa varsayılan yapıştırmayı kes; normal metin yapıştırmayı asla engelleme
      if (imageFiles.length === 0) return;
      e.preventDefault();
      addFiles(imageFiles);
    },
    [addFiles],
  );

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragging(false);
      if (busy) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      addFiles(files);
    },
    [addFiles, busy],
  );

  const handleClose = useCallback(() => {
    if (busyRef.current || busy) return;
    resetForm();
    onClose();
  }, [busy, onClose, resetForm]);

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const uid = session?.user.id;
    if (busyRef.current || busy || !uid) return;

    const msgCheck = validateFeedbackMessage(message);
    if (!msgCheck.ok) {
      toast(msgCheck.error, 'error');
      return;
    }

    const countCheck = validateFeedbackScreenshotCount(0, screenshots.length);
    if (!countCheck.ok) {
      toast(countCheck.error, 'error');
      return;
    }

    const currentMeta = meta ?? collectWebFeedbackMeta(loc.pathname);
    busyRef.current = true;
    setBusy(true);
    try {
      await submitFeedback({
        userId: uid,
        teamId: team?.id ?? null,
        kind,
        message: msgCheck.text,
        files: screenshots.map((s) => s.file),
        meta: currentMeta,
      });
      toast('Geri bildirimin iletildi, teşekkürler!');
      window.dispatchEvent(new CustomEvent('dc-feedback-created'));
      resetForm();
      onSubmitted?.();
      onClose();
    } catch (err) {
      toast(errText(err), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const trimmedLen = message.trim().length;
  const canSubmit = !busy && Boolean(session?.user.id) && trimmedLen >= FEEDBACK_MIN_MESSAGE_LEN && trimmedLen <= FEEDBACK_MAX_MESSAGE_LEN;
  const themeLabel = THEME_LABEL[meta?.theme ?? 'system'] ?? 'Sistem teması';

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Geri bildirim gönder"
      wide
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2" onPaste={handlePaste}>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (busy) return;
              resetForm();
              onClose();
              nav('/geri-bildirim');
            }}
            className="min-h-11 md:min-h-9 rounded-lg px-2 text-[13px] font-medium text-brand transition-colors hover:bg-brand-soft disabled:opacity-50"
          >
            {isAppAdmin ? 'Yönetim kutusuna git' : 'Geri bildirimlerim'}
          </button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={handleClose} disabled={busy} className="min-h-11 md:min-h-9">
              Vazgeç
            </Button>
            <Button type="submit" form={formId} loading={busy} disabled={!canSubmit} className="min-h-11 md:min-h-9">
              Gönder
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} onPaste={handlePaste} className="grid gap-4">
        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium text-ink">Tür</span>
          <div role="group" aria-label="Geri bildirim türü" className="grid grid-cols-1 gap-1.5 rounded-xl bg-surface-2 p-1 sm:grid-cols-3">
            {FEEDBACK_KINDS.map((k) => {
              const Icon = KIND_ICON[k];
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => setKind(k)}
                  className={cx(
                    'flex min-h-11 md:min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors',
                    active
                      ? 'bg-brand-solid text-white shadow-xs'
                      : 'text-muted hover:bg-surface/70 hover:text-ink',
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{FEEDBACK_KIND_META[k].label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium text-ink">Açıklama</span>
          <Textarea
            name="feedback_message"
            aria-label="Geri bildirim açıklaması"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={FEEDBACK_KIND_META[kind].placeholder}
            maxLength={FEEDBACK_MAX_MESSAGE_LEN}
            rows={4}
            autoFocus
            disabled={busy}
          />
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              {trimmedLen < FEEDBACK_MIN_MESSAGE_LEN
                ? `En az ${FEEDBACK_MIN_MESSAGE_LEN} karakter yaz (${FEEDBACK_MIN_MESSAGE_LEN - trimmedLen} karakter kaldı)`
                : `En az ${FEEDBACK_MIN_MESSAGE_LEN} karakter kuralı sağlandı`}
            </span>
            <span className="tabular-nums">
              {trimmedLen}/{FEEDBACK_MAX_MESSAGE_LEN}
            </span>
          </div>
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-ink">
              Ekran görüntüsü <span className="font-normal text-muted">(isteğe bağlı, en fazla {FEEDBACK_MAX_SCREENSHOTS})</span>
            </span>
            <span className="text-xs tabular-nums text-muted">
              {screenshots.length}/{FEEDBACK_MAX_SCREENSHOTS}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            name="feedback_screenshots"
            aria-label="Ekran görüntüsü seç"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              addFiles(files);
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragging(false);
              }
            }}
            onDrop={handleDrop}
            className={cx(
              'flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3.5 text-center transition-colors sm:flex-row sm:text-left',
              dragging ? 'border-brand bg-brand-soft/60' : 'border-line bg-surface-2/60',
            )}
          >
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-muted shadow-xs">
                {dragging ? <Upload className="size-4 text-brand" /> : <ImagePlus className="size-4" />}
              </div>
              <div className="text-xs leading-relaxed text-muted">
                <p className="font-medium text-ink">Görselleri sürükleyip bırak veya seç</p>
                <p>
                  <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">Ctrl+V</kbd>
                  {' / '}
                  <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">⌘V</kbd>
                  {' ile panodan görsel yapıştırabilirsin (PNG, JPG, WebP · maks. 5 MB)'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || screenshots.length >= FEEDBACK_MAX_SCREENSHOTS}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-11 md:min-h-9 shrink-0"
            >
              Görsel seç
            </Button>
          </div>

          {screenshots.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-3">
              {screenshots.map((item, idx) => (
                <div
                  key={item.id}
                  className="relative aspect-video overflow-hidden rounded-lg border border-line bg-surface-2"
                >
                  <img
                    src={item.url}
                    alt={item.file.name || `Ekran görüntüsü ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Görseli kaldır"
                    title="Görseli kaldır"
                    disabled={busy}
                    onClick={() => removeScreenshot(item.id)}
                    className="group/rm absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-bl-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50 md:right-1.5 md:top-1.5 md:size-7 md:rounded-full"
                  >
                    <span className="inline-flex size-7 items-center justify-center rounded-full bg-black/75 text-white shadow-xs transition group-hover/rm:bg-black/90">
                      <X className="size-3.5" />
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {meta && (
          <p className="rounded-lg bg-surface-2/70 px-3 py-2 text-xs text-muted">
            Otomatik eklenen bilgi: {meta.route || loc.pathname} · {meta.viewport || '—'} · {themeLabel}
          </p>
        )}
      </form>
    </Modal>
  );
}
