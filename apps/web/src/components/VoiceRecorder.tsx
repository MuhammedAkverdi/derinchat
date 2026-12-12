// Sesle yazma arayüz parçaları: mikrofon düğmesi ve canlı kayıt/çeviri çubuğu
import { useEffect, useRef } from 'react';
import { Check, Loader2, Mic, X } from 'lucide-react';
import { MAX_RECORDING_MS, formatRecordingTime } from '@derinchat/core';
import { cx } from '../lib/format';
import type { VoiceState } from '../lib/voice';
import { useToast } from './ui';

export function VoiceButton({
  state,
  supported,
  disabled,
  aiOffline,
  onStart,
  compact,
}: {
  state: VoiceState;
  supported: boolean;
  disabled?: boolean;
  aiOffline?: boolean;
  onStart: () => void;
  compact?: boolean;
}) {
  const toast = useToast();
  if (!supported) return null;

  return (
    <button
      type="button"
      aria-label="Sesle yaz"
      title={aiOffline ? 'Sesle yazmak için Vertex AI gerekli' : 'Sesle yaz'}
      disabled={disabled || state !== 'idle'}
      onClick={() => {
        if (aiOffline) {
          toast("Sesle yazmak için kaptanın Ayarlar → Bağlayıcılar'dan Vertex AI bağlaması gerekir.", 'info');
          return;
        }
        onStart();
      }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center text-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-2 hover:text-ink active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40',
        compact ? 'size-11 rounded-lg sm:size-8' : 'size-11 rounded-xl sm:size-9',
      )}
    >
      <Mic className={compact ? 'size-4' : 'size-[18px]'} />
    </button>
  );
}

export function VoiceRecordingBar({
  state,
  elapsedMs,
  levels,
  onStop,
  onCancel,
  compact,
}: {
  state: VoiceState;
  elapsedMs: number;
  levels: number[];
  onStop: () => void;
  onCancel: () => void;
  compact?: boolean;
}) {
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const barRef = useRef<HTMLDivElement>(null);
  const stopBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (state === 'recording') {
      requestAnimationFrame(() => stopBtnRef.current?.focus());
    }
  }, [state]);

  useEffect(() => {
    if (state === 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      const topDialog = dialogs[dialogs.length - 1];
      if (topDialog && (!barRef.current || !topDialog.contains(barRef.current))) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onCancelRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [state]);

  if (state === 'idle') return null;

  if (state === 'transcribing') {
    return (
      <div ref={barRef} className="flex min-w-0 flex-1 items-center gap-2">
        <Loader2 className="size-4 shrink-0 animate-spin text-brand" />
        <span role="status" aria-live="polite" className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-muted">
          Metne çevriliyor…
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Çeviriyi iptal et"
          title="İptal (Esc)"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-[background-color,color,transform] duration-150 hover:bg-danger-soft hover:text-danger active:scale-[0.95] sm:size-8"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  const bars = compact ? levels.slice(0, 6) : levels;

  return (
    <div ref={barRef} className="dc-pop flex min-w-0 flex-1 items-center gap-2">
      <span role="status" aria-live="polite" className="sr-only">
        Ses kaydı başladı.
      </span>
      <span aria-hidden="true" className="dc-rec-dot size-2.5 shrink-0 rounded-full bg-danger-solid" />
      <span aria-live="off" className="shrink-0 text-[13px] font-medium tabular-nums text-ink">
        {formatRecordingTime(elapsedMs)}
        {!compact && <span className="text-muted"> / {formatRecordingTime(MAX_RECORDING_MS)}</span>}
      </span>
      <div aria-hidden="true" className="flex h-6 min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
        {bars.map((lvl, i) => {
          const height = Math.round(Math.max(0.14, Math.min(1, lvl)) * 18) + 4;
          return (
            <span
              key={i}
              className="w-1 shrink-0 rounded-full bg-brand transition-[height] duration-75"
              style={{ height: `${height}px` }}
            />
          );
        })}
      </div>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Kaydı iptal et"
        title="İptal (Esc)"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-[background-color,color,transform] duration-150 hover:bg-danger-soft hover:text-danger active:scale-[0.95] sm:size-8"
      >
        <X className="size-4" />
      </button>
      <button
        ref={stopBtnRef}
        type="button"
        onClick={onStop}
        aria-label="Kaydı bitir ve metne çevir"
        title="Metne çevir"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-solid text-white transition-[background-color,transform] duration-150 hover:bg-brand-solid-hover active:scale-[0.95] sm:size-8"
      >
        <Check className="size-4" strokeWidth={2.5} />
      </button>
    </div>
  );
}
