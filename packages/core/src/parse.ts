// Model çıktısını güvenli biçimde ayrıştırır. JSON değilse metni cevap sayar, todo/hafıza yazmaz.
import type { AiResult, MemoryOp, TodoSuggestion } from './types.ts';

const MEMORY_KINDS = new Set(['fact', 'preference', 'decision', 'project', 'person']);

/** Yalnızca YYYY-MM-DD biçiminde ve gerçek takvim tarihi olan değeri döndürür; aksi hâlde null. */
export function isValidIsoDate(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const v = s.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return v;
}

function cleanAliases(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const val = item.trim().slice(0, 60).trim();
    if (val.length < 3 || /[%_\\]/.test(val)) continue;
    const key = val.toLocaleLowerCase('tr');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= 8) break;
  }
  return out;
}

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
      aliases: cleanAliases(m.aliases),
      review_at: isValidIsoDate(m.review_at),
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
