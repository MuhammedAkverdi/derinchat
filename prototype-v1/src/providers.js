// AI sağlayıcı katmanı: uygulamanın geri kalanı yalnızca complete({system, messages}) görür.
// Model ne olursa olsun hafıza bizde durduğu için, ana AI istenen an değiştirilebilir.
import Anthropic from '@anthropic-ai/sdk';

// Ayarlar ekranındaki hazır seçenekler
export const PRESETS = {
  anthropic:  { kind: 'anthropic',     label: 'Claude (Anthropic)', base_url: null, model: 'claude-opus-5-5' },
  openai:     { kind: 'openai_compat', label: 'OpenAI',             base_url: 'https://api.openai.com/v1', model: 'gpt-5' },
  gemini:     { kind: 'openai_compat', label: 'Google Gemini',      base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  openrouter: { kind: 'openai_compat', label: 'OpenRouter',         base_url: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4.5' },
  ollama:     { kind: 'openai_compat', label: 'Ollama (yerel)',     base_url: 'http://localhost:11434/v1', model: 'llama3.1' },
  demo:       { kind: 'demo',          label: 'Deneme modu (AI yok)', base_url: null, model: 'kural-tabanli' },
};

/**
 * @param {{kind:string, base_url?:string, model:string, apiKey?:string}} p
 * @param {{system:string, messages:{role:'user'|'assistant', content:string}[], json?:boolean, maxTokens?:number}} req
 * @returns {Promise<string>} modelin metin cevabı
 */
export async function complete(p, req) {
  if (p.kind === 'anthropic') return anthropicComplete(p, req);
  if (p.kind === 'openai_compat') return openaiCompatComplete(p, req);
  if (p.kind === 'demo') return demoComplete(req);
  throw new Error(`Bilinmeyen sağlayıcı türü: ${p.kind}`);
}

async function anthropicComplete(p, req) {
  const client = new Anthropic({ apiKey: p.apiKey, ...(p.base_url ? { baseURL: p.base_url } : {}) });
  const res = await client.messages.create({
    model: p.model,
    max_tokens: req.maxTokens ?? 16000,
    system: req.system,
    messages: req.messages,
    output_config: { effort: 'low' }, // sohbet + çıkarım için düşük efor yeterli
  });
  if (res.stop_reason === 'refusal') throw new Error('Model bu isteği yanıtlamadı (refusal).');
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

async function openaiCompatComplete(p, req) {
  const url = `${String(p.base_url).replace(/\/$/, '')}/chat/completions`;
  const body = {
    model: p.model,
    messages: [{ role: 'system', content: req.system }, ...req.messages],
    ...(req.json ? { response_format: { type: 'json_object' } } : {}),
  };
  const headers = { 'content-type': 'application/json' };
  if (p.apiKey) headers.authorization = `Bearer ${p.apiKey}`;
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`Sağlayıcı hatası ${r.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  return data.choices?.[0]?.message?.content ?? '';
}

// Anahtar girilmeden de uygulama denenebilsin diye: basit kural tabanlı todo yakalayıcı.
// Gerçek AI değildir; arayüzde açıkça "Deneme modu" yazar.
const TODO_HINTS = /(lazım|gerek|gerekiyor|yapmalı|yapmalıyım|yapmamız|yapacağım|yapılacak|unutma|hatırlat|bakmam|bakmalı|eklemeli|düzelt|bitirmeli|hazırla|todo|-meli|-malı|meliyim|malıyım|meliyiz|malıyız)/i;

function demoComplete(req) {
  const last = [...req.messages].reverse().find(m => m.role === 'user')?.content ?? '';
  const userText = last.split(/KULLANICI MESAJI[^\n]*\n/).pop().trim();
  const sentences = userText.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const todos = sentences.filter(s => TODO_HINTS.test(s)).map(s => {
    let t = s.replace(/^@derinai\s*/i, '').replace(/[.!?]+$/, '');
    t = t.replace(/\b(galiba|sanırım|herhalde|ya|ya da işte|işte|bi|bir ara)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    return { text: t.charAt(0).toLocaleUpperCase('tr') + t.slice(1), quote: s };
  });
  const reply = todos.length
    ? `Deneme modundayım (gerçek AI bağlı değil). Mesajında ${todos.length} iş buldum ve listeye ekledim.`
    : 'Deneme modundayım (gerçek AI bağlı değil). Ayarlar > AI sağlayıcıları kısmından bir hesap ekleyip ana AI seçince gerçekten sohbet edebilirim.';
  return Promise.resolve(JSON.stringify({ reply, todos, memory: [] }));
}
