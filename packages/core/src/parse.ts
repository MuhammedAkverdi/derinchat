// Model çıktısını güvenli biçimde ayrıştırır. JSON değilse metni cevap sayar, todo/hafıza yazmaz.
import type { AiResult, MemoryOp, TodoSuggestion } from './types.ts';

const MEMORY_KINDS = new Set(['fact', 'preference', 'decision', 'project', 'person']);

export function parseResult(raw: unknown): AiResult {
  const text = String(raw ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let obj: any = null;
  try { obj = JSON.parse(text); } catch {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a !== -1 && b > a) { try { obj = JSON.parse(text.slice(a, b + 1)); } catch { obj = null; } }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { reply: text || '…', todos: [], memory: [], title: null };
  }

  const todos: TodoSuggestion[] = (Array.isArray(obj.todos) ? obj.todos : [])
    .map((t: any) => (typeof t === 'string' ? { text: t } : t))
    .filter((t: any) => t && typeof t.text === 'string' && t.text.trim().length >= 3)
    .map((t: any) => ({ text: t.text.trim().replace(/\.$/, '').slice(0, 300), quote: typeof t.quote === 'string' && t.quote.trim() ? t.quote.slice(0, 1000) : null }))
    .slice(0, 10);

  const memory: MemoryOp[] = (Array.isArray(obj.memory) ? obj.memory : [])
    .filter((m: any) => m && typeof m === 'object' && ['add', 'update', 'forget'].includes(m.op) && typeof m.title === 'string' && m.title.trim())
    .filter((m: any) => m.op === 'forget' || (typeof m.body === 'string' && m.body.trim()))
    .map((m: any) => ({
      op: m.op, title: m.title.trim().slice(0, 120),
      kind: MEMORY_KINDS.has(m.kind) ? m.kind : 'fact',
      body: typeof m.body === 'string' ? m.body.trim().slice(0, 4000) : undefined,
      tags: Array.isArray(m.tags) ? m.tags.filter((x: any) => typeof x === 'string').slice(0, 8) : [],
      links: Array.isArray(m.links) ? m.links.filter((x: any) => typeof x === 'string').slice(0, 12) : [],
    }))
    .slice(0, 5);

  return {
    reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '…',
    todos, memory,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : null,
  };
}

/** Basit karşılaştırma için normalleştirme (Türkçe küçük harf, noktalama yok) */
export const normalize = (s: string) => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
