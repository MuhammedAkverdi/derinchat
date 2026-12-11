// Google Cloud Vertex AI (Gemini) yardımcıları (saf fonksiyonlar, ağ çağrısı yok).

export type VertexThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export const VERTEX_DEFAULT_THINKING_LEVEL: VertexThinkingLevel = 'MEDIUM';
const VALID_THINKING_LEVELS = new Set<string>(['LOW', 'MEDIUM', 'HIGH']);

export function resolveThinkingLevel(raw: string | undefined | null): {
  level: VertexThinkingLevel;
  invalid: boolean;
} {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { level: VERTEX_DEFAULT_THINKING_LEVEL, invalid: false };
  }
  const upper = trimmed.toUpperCase();
  if (VALID_THINKING_LEVELS.has(upper)) {
    return { level: upper as VertexThinkingLevel, invalid: false };
  }
  return { level: VERTEX_DEFAULT_THINKING_LEVEL, invalid: true };
}

export function isThinkingConfigError(status: number, errorText: string): boolean {
  return status === 400 && /thinking(?:level)?/i.test(errorText);
}

const BLOCKED_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'IMAGE_SAFETY',
  'MALFORMED_FUNCTION_CALL',
]);

export function extractVertexText(body: unknown): string {
  if (!body || typeof body !== 'object') {
    throw new Error('Vertex AI geçersiz yanıt döndürdü');
  }

  const res = body as {
    promptFeedback?: { blockReason?: string };
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: unknown; thought?: unknown }> };
    }>;
  };

  const blockReason = res.promptFeedback?.blockReason;
  if (typeof blockReason === 'string' && blockReason.trim()) {
    throw new Error(`Vertex AI isteği engelledi (${blockReason})`);
  }

  if (!Array.isArray(res.candidates) || res.candidates.length === 0) {
    throw new Error('Vertex AI yanıt adayı döndürmedi');
  }

  const cand = res.candidates[0];
  const finishReason = typeof cand?.finishReason === 'string' ? cand.finishReason : '';
  if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
    throw new Error(`Vertex AI yanıtı engellendi (${finishReason})`);
  }

  const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
  const text = parts
    .filter((p) => p && typeof p.text === 'string' && p.thought !== true)
    .map((p) => p.text as string)
    .join('')
    .trim();

  if (!text) {
    throw new Error(finishReason ? `Vertex AI boş yanıt döndürdü (${finishReason})` : 'Vertex AI boş yanıt döndürdü');
  }

  return text;
}

export const VERTEX_DEFAULT_EMBED_MODEL = 'gemini-embedding-001';
export const VERTEX_DEFAULT_EMBED_LOCATION = 'us-central1';
export const VERTEX_EMBED_DIMENSIONS = 768;

export type VertexEmbedTaskType = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT';

export const GCP_REGION_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

const MAX_EMBED_CONTENT_CHARS = 6000;
const MAX_EMBED_TITLE_CHARS = 200;
const MAX_NOTE_EMBED_CHARS = 3000;
const MIN_VECTOR_NORM = 1e-12;

function isValidRegionalLocation(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'global') return null;
  return GCP_REGION_RE.test(trimmed) ? trimmed : null;
}

/** Embedding modeli için bölgesel Vertex AI konumunu çözer; 'global' asla döndürülmez. */
export function resolveEmbedLocation(
  embedLocation?: string | null,
  chatLocation?: string | null,
): string {
  return (
    isValidRegionalLocation(embedLocation) ??
    isValidRegionalLocation(chatLocation) ??
    VERTEX_DEFAULT_EMBED_LOCATION
  );
}

/** UTF-16 high-surrogate çiftini bölmeden metni en fazla maxChars karaktere keser. */
export function sliceSurrogateSafe(text: string, maxChars: number): string {
  if (!text || !Number.isFinite(maxChars) || maxChars <= 0) return '';
  const limit = Math.floor(maxChars);
  if (limit <= 0) return '';
  if (text.length <= limit) return text;
  let end = limit;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xD800 && code <= 0xDBFF) {
    end -= 1;
  }
  return text.slice(0, end);
}

/** Vertex AI predict endpoint'i için embedding istek gövdesini oluşturur. */
export function buildVertexEmbedRequest(
  content: string,
  taskType: VertexEmbedTaskType,
  options?: { title?: string; outputDimensionality?: number },
): Record<string, unknown> {
  const cleaned = typeof content === 'string' ? content.trim() : '';
  if (!cleaned) {
    throw new Error('Embedding için metin boş olamaz');
  }

  const bounded = sliceSurrogateSafe(cleaned, MAX_EMBED_CONTENT_CHARS);
  const instance: Record<string, unknown> = {
    content: bounded,
    task_type: taskType,
  };

  if (taskType === 'RETRIEVAL_DOCUMENT' && typeof options?.title === 'string') {
    const title = sliceSurrogateSafe(options.title.trim(), MAX_EMBED_TITLE_CHARS).trim();
    if (title) {
      instance.title = title;
    }
  }

  const outputDimensionality = options?.outputDimensionality ?? VERTEX_EMBED_DIMENSIONS;
  return {
    instances: [instance],
    parameters: {
      outputDimensionality,
      autoTruncate: true,
    },
  };
}

/** Sayı dizisini L2 birim vektöre normalize eder; boş, NaN/Inf veya sıfır vektörleri reddeder. */
export function normalizeVector(values: number[]): number[] {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Embedding vektörü boş olamaz');
  }

  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`Embedding vektöründe geçersiz sayı bulundu (indeks ${i})`);
    }
    sumSq += v * v;
  }

  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm < MIN_VECTOR_NORM) {
    throw new Error('Sıfır veya normu çok küçük embedding vektörü normalize edilemez');
  }

  const normalized = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i] / norm;
    normalized[i] = v === 0 ? 0 : v;
  }
  return normalized;
}

/** Vertex AI embedding yanıtından vektörü çıkarır, boyutunu doğrular ve normalize eder. */
export function extractVertexEmbedding(
  body: unknown,
  expectedDims = VERTEX_EMBED_DIMENSIONS,
): number[] {
  if (!body || typeof body !== 'object') {
    throw new Error('Vertex AI embedding geçersiz yanıt döndürdü');
  }

  const res = body as {
    predictions?: Array<{
      embeddings?: { values?: unknown };
    }>;
  };

  if (!Array.isArray(res.predictions) || res.predictions.length === 0) {
    throw new Error('Vertex AI embedding yanıtında predictions dizisi bulunamadı veya boş');
  }

  const values = res.predictions[0]?.embeddings?.values;
  if (!Array.isArray(values)) {
    throw new Error('Vertex AI embedding yanıtında embeddings.values dizisi bulunamadı');
  }

  if (values.length !== expectedDims) {
    throw new Error(
      `Vertex AI embedding boyutu beklenenden farklı (beklenen=${expectedDims}, gelen=${values.length})`,
    );
  }

  return normalizeVector(values as number[]);
}

/** Vektörü pgvector metin biçimine ('[0.123,-0.456,...]') dönüştürür. */
export function formatPgVector(
  values: number[],
  expectedDims = VERTEX_EMBED_DIMENSIONS,
): string {
  if (!Array.isArray(values) || values.length !== expectedDims) {
    const actual = Array.isArray(values) ? values.length : 'geçersiz';
    throw new Error(
      `pgvector biçimleme için vektör boyutu hatalı (beklenen=${expectedDims}, gelen=${actual})`,
    );
  }

  const formatted = new Array<string>(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`pgvector vektöründe geçersiz sayı bulundu (indeks ${i})`);
    }
    const s = v.toFixed(7).replace(/\.?0+$/, '');
    formatted[i] = s === '-0' || s === '' ? '0' : s;
  }

  return `[${formatted.join(',')}]`;
}

/** Hafıza notu için embedding oluşturulacak birleşik metni üretir. */
export function buildNoteEmbeddingText(note: {
  title: string;
  body: string;
  tags?: string[] | null;
  aliases?: string[] | null;
}): string {
  const parts: string[] = [];

  const title = typeof note.title === 'string' ? note.title.trim() : '';
  if (title) {
    parts.push(title);
  }

  const aliases = Array.isArray(note.aliases)
    ? note.aliases.map((a) => (typeof a === 'string' ? a.trim() : '')).filter(Boolean)
    : [];
  if (aliases.length > 0) {
    parts.push(`Diğer adlar: ${aliases.join(', ')}`);
  }

  const tags = Array.isArray(note.tags)
    ? note.tags.map((t) => (typeof t === 'string' ? t.trim() : '')).filter(Boolean)
    : [];
  if (tags.length > 0) {
    parts.push(`Etiketler: ${tags.join(', ')}`);
  }

  const body = typeof note.body === 'string' ? note.body.trim() : '';
  if (body) {
    parts.push(body);
  }

  return sliceSurrogateSafe(parts.join('\n'), MAX_NOTE_EMBED_CHARS);
}
