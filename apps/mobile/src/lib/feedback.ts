// Mobil uygulama için geri bildirim gönderme, görsel seçimi, listeleme, imzalı URL alma ve admin işlemleri.
import { Appearance, Platform } from 'react-native';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import {
  FEEDBACK_BUCKET,
  FEEDBACK_MAX_SCREENSHOTS,
  buildFeedbackStoragePath,
  validateFeedbackImage,
  validateFeedbackMessage,
  validateFeedbackScreenshotCount,
  type FeedbackKind,
  type FeedbackMeta,
  type FeedbackMime,
  type FeedbackRow,
  type FeedbackStatus,
} from '@derinchat/core';
import { errText, supabase } from './supabase';

/** Çapraz platform güvenli RFC4122 v4 UUID üretir (`[a-z0-9-]` segment kuralına uygundur). */
function createUuid(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (typeof randomUuid === 'string' && randomUuid.length > 0) {
    return randomUuid.toLowerCase();
  }

  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface PickedFeedbackImage {
  id: string;
  uri: string;
  mime: FeedbackMime;
  fileName: string;
  size: number;
}

/** Mobil cihaz ve tema bağlamını geri bildirim meta verisi olarak toplar. */
export function collectMobileFeedbackMeta(): FeedbackMeta {
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: Constants.expoConfig?.version ?? undefined,
    theme: Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',
  };
}

/** Cihaz galerisinden kalan kontenjan kadar ekran görüntüsü seçer ve doğrular. */
export async function pickFeedbackImages(
  existingCount: number,
): Promise<{ items: PickedFeedbackImage[]; error?: string }> {
  const remaining = FEEDBACK_MAX_SCREENSHOTS - existingCount;
  if (remaining <= 0) {
    return { items: [], error: `En fazla ${FEEDBACK_MAX_SCREENSHOTS} ekran görüntüsü ekleyebilirsin.` };
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return { items: [], error: 'Galeri erişim izni verilmedi.' };
  }

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: remaining,
    quality: 0.85,
  });

  if (res.canceled || !res.assets?.length) {
    return { items: [] };
  }

  const items: PickedFeedbackImage[] = [];
  let firstError: string | undefined;

  for (const asset of res.assets.slice(0, remaining)) {
    const fileName =
      asset.fileName || asset.uri.split('/').pop()?.split('?')[0] || 'ekran-goruntusu.jpg';
    const mimeInput = asset.mimeType ?? null;
    let size = typeof asset.fileSize === 'number' && asset.fileSize > 0 ? asset.fileSize : 0;
    if (size <= 0) {
      const buf = await (await fetch(asset.uri)).arrayBuffer();
      size = buf.byteLength;
    }

    const check = validateFeedbackImage({ type: mimeInput, size, name: fileName });
    if (!check.ok) {
      if (!firstError) {
        firstError = check.error;
      }
      continue;
    }

    items.push({
      id: createUuid(),
      uri: asset.uri,
      mime: check.mime,
      fileName,
      size,
    });
  }

  return { items, ...(firstError ? { error: firstError } : {}) };
}

/** Geri bildirim metnini ve seçilen görselleri doğrulayıp Storage + DB kaydını atomik biçimde oluşturur. */
export async function submitMobileFeedback(input: {
  userId: string;
  teamId: string | null;
  kind: FeedbackKind;
  message: string;
  images: PickedFeedbackImage[];
  meta: FeedbackMeta;
}): Promise<{ id: string }> {
  const msgCheck = validateFeedbackMessage(input.message);
  if (!msgCheck.ok) {
    throw new Error(msgCheck.error);
  }

  const countCheck = validateFeedbackScreenshotCount(0, input.images.length);
  if (!countCheck.ok) {
    throw new Error(countCheck.error);
  }

  const validatedImages: { img: PickedFeedbackImage; mime: FeedbackMime }[] = [];
  for (const img of input.images) {
    const check = validateFeedbackImage({ type: img.mime, size: img.size, name: img.fileName });
    if (!check.ok) {
      throw new Error(check.error);
    }
    validatedImages.push({ img, mime: check.mime });
  }

  const feedbackId = createUuid();
  const uploadedPaths: string[] = [];

  try {
    for (const { img, mime } of validatedImages) {
      let ab: ArrayBuffer;
      if (Platform.OS === 'web') {
        ab = await (await fetch(img.uri)).arrayBuffer();
      } else {
        try {
          ab = await new File(img.uri).arrayBuffer();
        } catch {
          ab = await (await fetch(img.uri)).arrayBuffer();
        }
      }
      if (ab.byteLength <= 0) {
        throw new Error('Görsel dosyası boş veya okunamıyor.');
      }

      const path = buildFeedbackStoragePath(input.userId, feedbackId, createUuid(), mime);
      const { error: upErr } = await supabase.storage
        .from(FEEDBACK_BUCKET)
        .upload(path, ab, { contentType: mime, upsert: false });
      if (upErr) {
        throw upErr;
      }
      uploadedPaths.push(path);
    }

    const { error: insErr } = await supabase.from('feedback').insert({
      id: feedbackId,
      user_id: input.userId,
      team_id: input.teamId,
      kind: input.kind,
      message: msgCheck.text,
      screenshot_paths: uploadedPaths,
      meta: input.meta,
    });
    if (insErr) {
      throw insErr;
    }

    return { id: feedbackId };
  } catch (err) {
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(FEEDBACK_BUCKET).remove(uploadedPaths).catch(() => {});
    }
    throw new Error(errText(err));
  }
}

/** Kullanıcının kendi veya (admin ise) tüm geri bildirimlerini listeler. */
export async function fetchMobileFeedbackList(
  scope: 'mine' | 'all',
  filters?: { status?: FeedbackStatus | ''; kind?: FeedbackKind | '' },
): Promise<FeedbackRow[]> {
  const { data, error } = await supabase.rpc('list_feedback', {
    p_scope: scope,
    p_status: filters?.status || null,
    p_kind: filters?.kind || null,
  });
  if (error) {
    throw new Error(errText(error));
  }
  return (data ?? []) as FeedbackRow[];
}

/** Admin olarak bir geri bildirimin durumunu ve admin notunu günceller. */
export async function updateMobileFeedbackAdmin(
  id: string,
  status: FeedbackStatus,
  adminNote?: string,
): Promise<FeedbackRow> {
  const { data, error } = await supabase.rpc('update_feedback_admin', {
    p_id: id,
    p_status: status,
    p_admin_note: adminNote ?? null,
  });
  if (error) {
    throw new Error(errText(error));
  }
  return data as FeedbackRow;
}

/** Geri bildirim ekran görüntüleri için kısa ömürlü imzalı indirme URL'lerini döndürür. */
export async function getMobileSignedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) {
    return {};
  }
  const { data, error } = await supabase.storage.from(FEEDBACK_BUCKET).createSignedUrls(paths, 600);
  if (error || !data) {
    return {};
  }
  const urls: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) {
      urls[item.path] = item.signedUrl;
    }
  }
  return urls;
}
