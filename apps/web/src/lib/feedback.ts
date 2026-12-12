// Web uygulaması için geri bildirim gönderme, listeleme, imzalı görsel URL'i alma ve admin işlemleri.
import {
  FEEDBACK_BUCKET,
  buildFeedbackStoragePath,
  formatFeedbackTodoText,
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
import { getTheme } from './theme';

export function collectWebFeedbackMeta(pathname: string): FeedbackMeta {
  return {
    platform: 'web',
    route: pathname.slice(0, 200),
    viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
    theme: getTheme(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 200) : undefined,
  };
}

export async function submitFeedback(input: {
  userId: string;
  teamId: string | null;
  kind: FeedbackKind;
  message: string;
  files: File[];
  meta: FeedbackMeta;
}): Promise<{ id: string }> {
  const msgCheck = validateFeedbackMessage(input.message);
  if (!msgCheck.ok) {
    throw new Error(msgCheck.error);
  }

  const cntCheck = validateFeedbackScreenshotCount(0, input.files.length);
  if (!cntCheck.ok) {
    throw new Error(cntCheck.error);
  }

  const validatedFiles: { file: File; mime: FeedbackMime }[] = [];
  for (const file of input.files) {
    const imgCheck = validateFeedbackImage(file);
    if (!imgCheck.ok) {
      throw new Error(imgCheck.error);
    }
    validatedFiles.push({ file, mime: imgCheck.mime });
  }

  const feedbackId = crypto.randomUUID();
  const uploadedPaths: string[] = [];

  try {
    for (const { file, mime } of validatedFiles) {
      const path = buildFeedbackStoragePath(input.userId, feedbackId, crypto.randomUUID(), mime);
      const { error: uploadError } = await supabase.storage
        .from(FEEDBACK_BUCKET)
        .upload(path, file, { contentType: mime, upsert: false });
      if (uploadError) {
        throw uploadError;
      }
      uploadedPaths.push(path);
    }

    const { error: insertError } = await supabase.from('feedback').insert({
      id: feedbackId,
      user_id: input.userId,
      team_id: input.teamId,
      kind: input.kind,
      message: msgCheck.text,
      screenshot_paths: uploadedPaths,
      meta: input.meta,
    });
    if (insertError) {
      throw insertError;
    }

    return { id: feedbackId };
  } catch (err) {
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(FEEDBACK_BUCKET).remove(uploadedPaths).catch(() => {});
    }
    throw new Error(errText(err));
  }
}

export async function fetchFeedbackList(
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

export async function updateFeedbackAdmin(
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

export async function getSignedScreenshotUrls(paths: string[]): Promise<Record<string, string>> {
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

export async function convertFeedbackToTodo(teamId: string, row: FeedbackRow): Promise<void> {
  const todo_text = formatFeedbackTodoText(row.kind, row.message);
  const { error } = await supabase.rpc('add_todo', { t: teamId, todo_text });
  if (error) {
    throw new Error(errText(error));
  }
}
