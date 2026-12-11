// Google Cloud Vertex AI (Gemini) yanıt gövdesinden metin çıkarma (saf fonksiyon, ağ çağrısı yok).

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
