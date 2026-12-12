// Geri bildirim (feedback) modülü için tipler, sabitler ve saf iş mantığı yardımcıları.

import { sliceSurrogateSafe } from './vertex.ts';

export type FeedbackKind = 'bug' | 'idea' | 'other';
export type FeedbackStatus = 'open' | 'planned' | 'done' | 'closed';
export type FeedbackMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type FeedbackExt = 'png' | 'jpg' | 'webp';
export type FeedbackStatusTone = 'brand' | 'warn' | 'ok' | 'neutral';

export interface FeedbackMeta {
  platform: 'web' | 'ios' | 'android';
  route?: string;
  viewport?: string;
  theme?: 'light' | 'dark' | 'system';
  userAgent?: string;
  appVersion?: string;
}

export interface FeedbackRow {
  id: string;
  user_id: string;
  team_id: string | null;
  kind: FeedbackKind;
  message: string;
  screenshot_paths: string[];
  meta: Record<string, unknown>;
  status: FeedbackStatus;
  admin_note: string;
  created_at: string;
  updated_at: string;
  author_name?: string | null;
  author_email?: string | null;
  author_color?: string | null;
  team_name?: string | null;
}

export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['bug', 'idea', 'other'] as const;
export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = ['open', 'planned', 'done', 'closed'] as const;

export const FEEDBACK_MIN_MESSAGE_LEN = 5;
export const FEEDBACK_MAX_MESSAGE_LEN = 2000;
export const FEEDBACK_MAX_ADMIN_NOTE_LEN = 500;
export const FEEDBACK_MAX_SCREENSHOTS = 3;
export const FEEDBACK_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const FEEDBACK_ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const FEEDBACK_BUCKET = 'feedback-attachments';

const FEEDBACK_MAX_TODO_LEN = 300;
const SAFE_STORAGE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export const FEEDBACK_KIND_META: Record<
  FeedbackKind,
  { label: string; shortLabel: string; placeholder: string }
> = {
  bug: {
    label: 'Hata bildir',
    shortLabel: 'Hata',
    placeholder: 'Ne oldu, hangi ekranda oldu ve nasıl tekrar edebiliriz?',
  },
  idea: {
    label: 'Yeni fikir',
    shortLabel: 'Fikir',
    placeholder: 'Nasıl bir özellik veya iyileştirme işini kolaylaştırır?',
  },
  other: {
    label: 'Genel yorum',
    shortLabel: 'Yorum',
    placeholder: 'DerinChat hakkında paylaşmak istediğin notları yaz...',
  },
};

export const FEEDBACK_STATUS_META: Record<
  FeedbackStatus,
  { label: string; tone: FeedbackStatusTone }
> = {
  open: { label: 'Alındı', tone: 'brand' },
  planned: { label: 'Planlandı', tone: 'warn' },
  done: { label: 'Çözüldü', tone: 'ok' },
  closed: { label: 'Kapatıldı', tone: 'neutral' },
};

const MIME_TO_CANONICAL = new Map<string, FeedbackMime>([
  ['image/png', 'image/png'],
  ['image/jpeg', 'image/jpeg'],
  ['image/jpg', 'image/jpeg'],
  ['image/webp', 'image/webp'],
]);

const EXT_TO_MIME = new Map<string, FeedbackMime>([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp'],
]);

const MIME_TO_EXT = new Map<FeedbackMime, FeedbackExt>([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
]);

function extractFileExtension(fileName: string): string {
  const withoutQueryOrHash = fileName.split(/[?#]/)[0]?.trim().toLowerCase() ?? '';
  if (!withoutQueryOrHash) return '';
  const baseName = withoutQueryOrHash.split(/[\\/]/).pop() ?? '';
  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx < 0 || dotIdx === baseName.length - 1) return '';
  return baseName.slice(dotIdx + 1);
}

/** Görsel MIME türünü ve gerekirse dosya uzantısını kanonik geri bildirim MIME türüne normalleştirir. */
export function normalizeFeedbackMime(
  mime: string | null | undefined,
  fileName?: string,
): FeedbackMime | null {
  const baseMime = typeof mime === 'string' ? mime.split(';')[0]?.trim().toLowerCase() ?? '' : '';

  if (baseMime && baseMime !== 'application/octet-stream') {
    return MIME_TO_CANONICAL.get(baseMime) ?? null;
  }

  if (typeof fileName === 'string' && fileName.trim()) {
    const ext = extractFileExtension(fileName);
    return EXT_TO_MIME.get(ext) ?? null;
  }

  return null;
}

/** Kanonik geri bildirim MIME türü için dosya uzantısını döndürür. */
export function extensionForFeedbackMime(mime: FeedbackMime): FeedbackExt {
  const ext = MIME_TO_EXT.get(mime);
  if (!ext) {
    throw new Error(`Desteklenmeyen görsel türü: ${String(mime)}`);
  }
  return ext;
}

/** Geri bildirim mesajını kırpar ve uzunluk kurallarına göre doğrular. */
export function validateFeedbackMessage(
  raw: string,
): { ok: true; text: string } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length < FEEDBACK_MIN_MESSAGE_LEN) {
    return { ok: false, error: `En az ${FEEDBACK_MIN_MESSAGE_LEN} karakterlik bir açıklama yaz.` };
  }
  if (text.length > FEEDBACK_MAX_MESSAGE_LEN) {
    return { ok: false, error: `Açıklama en fazla ${FEEDBACK_MAX_MESSAGE_LEN} karakter olabilir.` };
  }
  return { ok: true, text };
}

/** Yüklenmek istenen ekran görüntüsü dosyasının boyutunu ve biçimini doğrular. */
export function validateFeedbackImage(file: {
  type?: string | null;
  size: number;
  name?: string;
}): { ok: true; mime: FeedbackMime; ext: FeedbackExt } | { ok: false; error: string } {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Görsel dosyası boş veya okunamıyor.' };
  }
  if (file.size > FEEDBACK_MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Her ekran görüntüsü en fazla 5 MB olabilir.' };
  }
  const mime = normalizeFeedbackMime(file.type, file.name);
  if (!mime) {
    return { ok: false, error: 'Yalnızca PNG, JPG veya WebP görselleri eklenebilir.' };
  }
  return { ok: true, mime, ext: extensionForFeedbackMime(mime) };
}

/** Mevcut ve yeni eklenecek ekran görüntüsü sayısının üst sınırı aşıp aşmadığını doğrular. */
export function validateFeedbackScreenshotCount(
  existingCount: number,
  incomingCount: number,
): { ok: true; allowedToAdd: number } | { ok: false; error: string } {
  if (
    !Number.isInteger(existingCount) ||
    existingCount < 0 ||
    !Number.isInteger(incomingCount) ||
    incomingCount < 0
  ) {
    return { ok: false, error: 'Geçersiz ekran görüntüsü sayısı.' };
  }
  if (existingCount >= FEEDBACK_MAX_SCREENSHOTS) {
    return { ok: false, error: `En fazla ${FEEDBACK_MAX_SCREENSHOTS} ekran görüntüsü ekleyebilirsin.` };
  }
  if (incomingCount <= 0) {
    return { ok: true, allowedToAdd: 0 };
  }
  if (existingCount + incomingCount > FEEDBACK_MAX_SCREENSHOTS) {
    return { ok: false, error: `En fazla ${FEEDBACK_MAX_SCREENSHOTS} ekran görüntüsü ekleyebilirsin.` };
  }
  return { ok: true, allowedToAdd: incomingCount };
}

function assertSafeStorageSegment(value: string, label: string): void {
  if (typeof value !== 'string' || !SAFE_STORAGE_SEGMENT_RE.test(value)) {
    throw new Error(`Geçersiz depolama yolu segmenti (${label})`);
  }
}

/** Geri bildirim eki için güvenli depolama nesne yolu üretir. */
export function buildFeedbackStoragePath(
  userId: string,
  feedbackId: string,
  fileId: string,
  mime: FeedbackMime,
): string {
  assertSafeStorageSegment(userId, 'userId');
  assertSafeStorageSegment(feedbackId, 'feedbackId');
  assertSafeStorageSegment(fileId, 'fileId');
  return `${userId}/${feedbackId}/${fileId}.${extensionForFeedbackMime(mime)}`;
}

/** Geri bildirim kaydını en fazla 300 karakterlik tek satır todo metnine biçimlendirir. */
export function formatFeedbackTodoText(kind: FeedbackKind, message: string): string {
  const prefix = `[${FEEDBACK_KIND_META[kind].shortLabel}] `;
  const normalized = (typeof message === 'string' ? message : '').replace(/\s+/g, ' ').trim();
  const full = normalized ? `${prefix}${normalized}` : prefix.trim();
  if (full.length <= FEEDBACK_MAX_TODO_LEN) {
    return full;
  }
  const truncated = sliceSurrogateSafe(full, FEEDBACK_MAX_TODO_LEN - 1).trimEnd();
  return `${truncated}…`;
}
