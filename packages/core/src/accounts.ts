// AI hesap türleri: ayarlar ekranı ve köprü aynı listeyi kullanır.
import type { AccountKind } from './types.ts';

export interface AccountKindInfo {
  kind: AccountKind;
  label: string;
  /** Nasıl bağlanır: bulut (7/24 sunucusuz), abonelik (köprü bilgisayarındaki oturum), oauth (tek tık), anahtar, yerel */
  connect: 'cloud' | 'subscription' | 'oauth' | 'key' | 'local' | 'none';
  defaultModel: string;
  baseUrl?: string;
  note: string;
}

export const VERTEX_DEFAULT_MODEL = 'gemini-3.8-flash';
export const VERTEX_MODEL_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;
export const isValidVertexModel = (model: string): boolean => VERTEX_MODEL_RE.test(model) && !model.includes('..');

export const OPENCODE_DEFAULT_MODEL = 'google/gemini-2.5-pro';
export const OPENCODE_MODEL_RE = /^[a-z0-9-]+\/[A-Za-z0-9._-]+$/;
export const isValidOpenCodeModel = (model: string): boolean => OPENCODE_MODEL_RE.test(model);

export const ACCOUNT_KINDS: AccountKindInfo[] = [
  { kind: 'vertex', label: 'Vertex AI (Bulut)', connect: 'cloud', defaultModel: VERTEX_DEFAULT_MODEL,
    note: 'Google Cloud Vertex AI (Gemini) ile 7/24 bulutta çalışır. Bilgisayar açık olmasa da cevap verir; API anahtarı gerekmez.' },
  { kind: 'codex', label: 'ChatGPT hesabı (Codex)', connect: 'subscription', defaultModel: '',
    note: 'Köprünün çalıştığı bilgisayarda Codex CLI ChatGPT Plus/Pro hesabınla girişli olmalı (codex login). Ek ücret yok, aboneliğinden düşer.' },
  { kind: 'opencode', label: 'Gemini – Google AI Ultra (OpenCode)', connect: 'subscription', defaultModel: OPENCODE_DEFAULT_MODEL,
    note: '1) OpenCode kur, 2) opencode auth login → Google ile giriş yap, 3) köprüyü yeniden başlat. Pilot 9 Ocak 2027\'de bitebilir; yedek AI olarak ChatGPT önerilir.' },
  { kind: 'openrouter', label: 'OpenRouter', connect: 'oauth', defaultModel: 'anthropic/claude-sonnet-4.5', baseUrl: 'https://openrouter.ai/api/v1',
    note: 'OpenRouter hesabınla tek tıkla bağlan. Claude, GPT, Gemini dahil yüzlerce model; kullandıkça ödenir.' },
  { kind: 'anthropic', label: 'Claude (Anthropic API)', connect: 'key', defaultModel: 'claude-opus-5-5',
    note: 'Claude Pro/Max aboneliği üçüncü taraf uygulamalarda kullanılamıyor (Anthropic yasağı). Console\'dan API anahtarı gerekir.' },
  { kind: 'openai', label: 'OpenAI API', connect: 'key', defaultModel: 'gpt-5', baseUrl: 'https://api.openai.com/v1',
    note: 'platform.openai.com API anahtarı.' },
  { kind: 'gemini', label: 'Google Gemini (AI Studio)', connect: 'key', defaultModel: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    note: 'Google AI Pro aboneliği üçüncü taraf uygulamalarda kullanılamıyor. aistudio.google.com\'dan ücretsiz anahtar alınır.' },
  { kind: 'ollama', label: 'Ollama (yerel)', connect: 'local', defaultModel: 'llama3.1', baseUrl: 'http://localhost:11434/v1',
    note: 'Köprü bilgisayarında çalışan yerel model. Hesap gerekmez.' },
  { kind: 'demo', label: 'Deneme modu', connect: 'none', defaultModel: 'kural-tabanli',
    note: 'Gerçek AI değil; "lazım/gerek/-malı" gibi kalıpları yakalayan test modu.' },
];

export const ACTIVE_CONNECTOR_KINDS: AccountKind[] = ['vertex'];

export const accountInfo = (k: AccountKind) => ACCOUNT_KINDS.find(a => a.kind === k)!;
