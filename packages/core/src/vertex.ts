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
