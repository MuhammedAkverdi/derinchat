// Köprünün AI sağlayıcıları. Hepsi aynı şeyi yapar: istem paketi → ham metin (JSON beklenir).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { RESULT_SCHEMA, parseResult, type AccountKind, type PromptPack } from '@derinchat/core';

export interface ResolvedAccount {
  id: string;
  kind: AccountKind;
  label: string;
  model: string;
  base_url: string | null;
  secret?: string;
}

export async function runProvider(acc: ResolvedAccount, pack: PromptPack, flat: string, opts: { json?: boolean } = { json: true }): Promise<string> {
  switch (acc.kind) {
    case 'codex': return runCodex(acc, flat, opts.json !== false);
    case 'opencode': return runOpenCode(acc, flat, opts.json !== false);
    case 'anthropic': return runAnthropic(acc, pack);
    case 'openai': case 'gemini': case 'openrouter': case 'ollama': return runOpenAiCompatible(acc, pack, opts.json !== false);
    case 'demo': return runDemo(pack);
    default: throw new Error(`Bilinmeyen hesap türü: ${acc.kind}`);
  }
}

// ---------- ChatGPT hesabı: resmi Codex CLI (codex login ile ChatGPT'ye girişli olmalı)
const codexDir = path.join(os.tmpdir(), 'derinchat-codex');

/** Codex'i kabuk (shell) olmadan çalıştırmak için: Windows'ta npm kabuğu yerine doğrudan node + codex.js */
function codexCommand(): { cmd: string; pre: string[] } {
  if (process.env.DERINCHAT_CODEX_JS) return { cmd: process.execPath, pre: [process.env.DERINCHAT_CODEX_JS] };
  if (process.platform === 'win32') {
    for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
      const js = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
      if (dir && fs.existsSync(js)) return { cmd: process.execPath, pre: [js] };
    }
  }
  return { cmd: 'codex', pre: [] };
}
const codex = codexCommand();
const SAFE_MODEL = /^[\w.:/-]{1,100}$/;

function runCodex(acc: ResolvedAccount, prompt: string, json: boolean): Promise<string> {
  fs.mkdirSync(codexDir, { recursive: true });
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schemaFile = path.join(codexDir, 'schema.json');
  const outFile = path.join(codexDir, `out-${id}.txt`);
  fs.writeFileSync(schemaFile, JSON.stringify(RESULT_SCHEMA));
  const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules',
    '--sandbox', 'read-only', '--color', 'never', '-C', codexDir, '-o', outFile];
  if (json) args.push('--output-schema', schemaFile);
  if (acc.model) {
    if (!SAFE_MODEL.test(acc.model)) return Promise.reject(new Error(`Geçersiz model adı: ${acc.model}`));
    args.push('-m', acc.model);
  }
  args.push('-');
  return new Promise((resolve, reject) => {
    const child = spawn(codex.cmd, [...codex.pre, ...args], { cwd: codexDir, windowsHide: true });
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Codex 150 saniyede cevap vermedi')); }, 150_000);
    child.stderr.on('data', d => { err += d; if (err.length > 20_000) err = err.slice(-10_000); });
    child.stdout.on('data', d => { err += d; if (err.length > 20_000) err = err.slice(-10_000); });
    child.on('error', e => { clearTimeout(timer); reject(new Error(`Codex çalıştırılamadı: ${e.message}`)); });
    child.on('close', code => {
      clearTimeout(timer);
      try {
        const out = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
        fs.rmSync(outFile, { force: true });
        if (code === 0 && out.trim()) return resolve(out);
        const msg = (err.match(/ERROR: (.*)/g) ?? []).pop() ?? err.split('\n').filter(Boolean).pop() ?? '';
        reject(new Error(`Codex hata verdi (${code}): ${msg.replace(/^ERROR: /, '').slice(0, 300)}`));
      } catch (e) { reject(e); }
    });
    child.stdin.end(prompt, 'utf8');
  });
}

export function codexStatus(): Promise<{ ok: boolean; detail: string }> {
  return new Promise(resolve => {
    const child = spawn(codex.cmd, [...codex.pre, 'login', 'status'], { windowsHide: true });
    let out = '';
    child.stdout.on('data', d => (out += d)); child.stderr.on('data', d => (out += d));
    child.on('error', () => resolve({ ok: false, detail: 'Codex CLI kurulu değil (npm i -g @openai/codex)' }));
    child.on('close', () => {
      const line = out.split('\n').find(l => /logged in/i.test(l))?.trim();
      resolve(line && !/not logged/i.test(line) ? { ok: true, detail: line } : { ok: false, detail: 'Codex girişli değil — `codex login` (ChatGPT ile)' });
    });
  });
}

// ---------- Gemini (Google AI Ultra): resmi OpenCode CLI (opencode auth login → Google)
const opencodeDir = path.join(os.tmpdir(), 'derinchat-opencode');
const OPENCODE_LOGIN_HINT = 'Bu bilgisayarda `opencode auth login` ile Google hesabına (AI Ultra) giriş yapın';
const OPENCODE_DEFAULT_MODEL = 'google/gemini-2.5-pro';
const OPENCODE_MODEL_RE = /^[a-z0-9-]+\/[A-Za-z0-9._-]+$/;
const isValidOpenCodeModel = (m: string) => OPENCODE_MODEL_RE.test(m);

/** OpenCode'u kabuk (shell) olmadan çalıştırmak için: Windows'ta .cmd yerine node + js girişi veya doğrudan .exe */
function opencodeCommand(): { cmd: string; pre: string[] } {
  if (process.env.DERINCHAT_OPENCODE_JS) return { cmd: process.execPath, pre: [process.env.DERINCHAT_OPENCODE_JS] };
  if (process.env.DERINCHAT_OPENCODE_BIN) return { cmd: process.env.DERINCHAT_OPENCODE_BIN, pre: [] };
  if (process.platform === 'win32') {
    for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
      if (!dir) continue;
      for (const rel of [['node_modules', 'opencode-ai', 'bin', 'opencode.js'], ['node_modules', 'opencode', 'bin', 'opencode.js']]) {
        const js = path.join(dir, ...rel);
        if (fs.existsSync(js)) return { cmd: process.execPath, pre: [js] };
      }
      const exe = path.join(dir, 'opencode.exe');
      if (fs.existsSync(exe)) return { cmd: exe, pre: [] };
    }
  }
  return { cmd: 'opencode', pre: [] };
}
const opencode = opencodeCommand();

export function hasGoogleAuth(output: string): boolean {
  const lines = output.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  return lines.some(l => /\bgoogle\b/i.test(l) && !/\b(not|no|unauthenticated|expired|error)\b/i.test(l));
}

export function parseOpenCodeOutput(raw: string, expectJson = true): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) throw new Error('OpenCode boş çıktı döndürdü');

  const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let items: unknown[] | null = null;
  try {
    items = lines.map(l => JSON.parse(l));
  } catch {
    try {
      items = [JSON.parse(trimmed)];
    } catch {
      throw new Error('OpenCode çıktısı geçerli JSON değil');
    }
  }

  let modelText = '';
  if (items.length === 1 && items[0] && typeof items[0] === 'object' && !Array.isArray(items[0]) && typeof (items[0] as any).reply === 'string' && !(items[0] as any).type) {
    modelText = trimmed;
  } else if (items.every(it => it && typeof it === 'object' && !Array.isArray(it) && typeof (it as any).type === 'string')) {
    const chunks: string[] = [];
    for (const ev of items as Record<string, any>[]) {
      if (ev.type === 'error') {
        const msg = ev.error?.message ?? ev.message ?? 'OpenCode hatası';
        throw new Error(`OpenCode hatası: ${String(msg).slice(0, 300)}`);
      }
      if (ev.type === 'text') {
        const t = ev.part?.text ?? ev.text ?? ev.content;
        if (typeof t === 'string') chunks.push(t);
      } else if (ev.type === 'message' && typeof ev.content === 'string') {
        chunks.push(ev.content);
      }
    }
    modelText = chunks.join('');
  } else {
    throw new Error('OpenCode çıktısı beklenmeyen JSON biçiminde');
  }

  if (!modelText.trim()) throw new Error('OpenCode çıktısında yanıt metni yok');
  if (!expectJson) return modelText.trim();

  const cleaned = modelText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsedObj: unknown;
  try {
    parsedObj = JSON.parse(cleaned);
  } catch {
    throw new Error('OpenCode modeli geçerli JSON yanıtı üretmedi');
  }
  if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj) || typeof (parsedObj as any).reply !== 'string' || !(parsedObj as any).reply.trim()) {
    throw new Error('OpenCode modeli geçerli JSON yanıtı üretmedi');
  }
  return JSON.stringify(parseResult(cleaned));
}

export function runOpenCode(acc: ResolvedAccount, prompt: string, json = true, spawnImpl: typeof spawn = spawn): Promise<string> {
  const model = (acc.model || OPENCODE_DEFAULT_MODEL).trim();
  if (!isValidOpenCodeModel(model)) {
    return Promise.reject(new Error(`Geçersiz OpenCode model kimliği: ${model}`));
  }
  fs.mkdirSync(opencodeDir, { recursive: true });
  const args = ['run', '--standalone', '-m', model, '--format', 'json'];
  return new Promise((resolve, reject) => {
    const child = spawnImpl(opencode.cmd, [...opencode.pre, ...args], { cwd: opencodeDir, shell: false, windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('OpenCode 120 saniyede cevap vermedi')); }, 120_000);
    child.stdout?.on('data', d => { out += d; });
    child.stderr?.on('data', d => { err += d; if (err.length > 20_000) err = err.slice(-10_000); });
    child.on('error', e => { clearTimeout(timer); reject(new Error(`OpenCode çalıştırılamadı: ${e.message}`)); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) {
        const msg = err.split(/\r?\n/).filter(Boolean).pop() ?? out.split(/\r?\n/).filter(Boolean).pop() ?? '';
        return reject(new Error(`OpenCode hata verdi (${code}): ${msg.slice(0, 300)}`));
      }
      try {
        resolve(parseOpenCodeOutput(out, json));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin?.end(prompt, 'utf8');
  });
}

export function opencodeStatus(spawnImpl: typeof spawn = spawn): Promise<{ ok: boolean; detail: string }> {
  return new Promise(resolve => {
    const child = spawnImpl(opencode.cmd, [...opencode.pre, 'auth', 'list'], { shell: false, windowsHide: true });
    let out = '';
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, detail: OPENCODE_LOGIN_HINT }); }, 15_000);
    child.stdout?.on('data', d => (out += d));
    child.stderr?.on('data', d => (out += d));
    child.on('error', () => { clearTimeout(timer); resolve({ ok: false, detail: OPENCODE_LOGIN_HINT }); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && hasGoogleAuth(out)) {
        const line = out.split(/\r?\n/).find(l => /\bgoogle\b/i.test(l))?.trim() ?? 'Google girişi hazır';
        return resolve({ ok: true, detail: line });
      }
      resolve({ ok: false, detail: OPENCODE_LOGIN_HINT });
    });
  });
}

// ---------- Claude (Anthropic API anahtarı)
async function runAnthropic(acc: ResolvedAccount, pack: PromptPack): Promise<string> {
  if (!acc.secret) throw new Error('Claude için API anahtarı gerekli');
  const client = new Anthropic({ apiKey: acc.secret });
  const res = await client.messages.create({
    model: acc.model || 'claude-opus-5-5',
    max_tokens: 16000,
    system: pack.system,
    messages: pack.messages,
    output_config: { effort: 'low' },
  } as any);
  if (res.stop_reason === 'refusal') throw new Error('Model bu isteği yanıtlamadı (refusal)');
  return res.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
}

// ---------- OpenAI uyumlu uçlar: OpenAI, Gemini (AI Studio), OpenRouter, Ollama
async function runOpenAiCompatible(acc: ResolvedAccount, pack: PromptPack, json: boolean): Promise<string> {
  const base = (acc.base_url || '').replace(/\/$/, '');
  if (!base) throw new Error('Adres (base URL) eksik');
  if (acc.kind !== 'ollama' && !acc.secret) throw new Error(`${acc.label} için anahtar gerekli`);
  const strict = acc.kind === 'openai' || acc.kind === 'openrouter';
  const body: any = {
    model: acc.model,
    messages: [{ role: 'system', content: pack.system }, ...pack.messages],
  };
  if (json) body.response_format = strict
    ? { type: 'json_schema', json_schema: { name: 'derinai_result', strict: true, schema: RESULT_SCHEMA } }
    : { type: 'json_object' };
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (acc.secret) headers.authorization = `Bearer ${acc.secret}`;
  if (acc.kind === 'openrouter') { headers['HTTP-Referer'] = 'https://derinchat.app'; headers['X-Title'] = 'DerinChat'; }
  const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(150_000) });
  const text = await r.text();
  if (!r.ok) {
    // Bazı modeller json_schema desteklemez: bir kez json_object ile dene
    if (json && strict && r.status === 400 && /response_format|json_schema/i.test(text)) {
      body.response_format = { type: 'json_object' };
      const r2 = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(150_000) });
      const t2 = await r2.text();
      if (r2.ok) return JSON.parse(t2).choices?.[0]?.message?.content ?? '';
    }
    throw new Error(`${acc.label} hatası ${r.status}: ${text.slice(0, 300)}`);
  }
  return JSON.parse(text).choices?.[0]?.message?.content ?? '';
}

export async function ollamaStatus(base = 'http://localhost:11434'): Promise<{ ok: boolean; detail: string }> {
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const d: any = await r.json();
    return { ok: true, detail: `${d.models?.length ?? 0} yerel model` };
  } catch { return { ok: false, detail: 'Ollama çalışmıyor' }; }
}

// ---------- Deneme modu: gerçek AI değil, kalıp yakalayıcı
const TODO_HINTS = /(lazım|gerek|gerekiyor|yapmalı|yapacağım|yapılacak|unutma|hatırlat|bakmam|eklemeli|düzelt|bitirmeli|hazırla|todo|meliyim|malıyım|meliyiz|malıyız)/i;
function runDemo(pack: PromptPack): Promise<string> {
  const last = pack.messages[pack.messages.length - 1]?.content ?? '';
  const userText = last.split(/## KULLANICI MESAJI[^\n]*\n/).pop()!.trim();
  const todos = userText.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => TODO_HINTS.test(s)).map(s => {
    const t = s.replace(/@derinai\s*/i, '').replace(/[.!?]+$/, '').replace(/\b(galiba|sanırım|herhalde|işte|bi)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    return { text: t.charAt(0).toLocaleUpperCase('tr') + t.slice(1), quote: s };
  });
  const reply = todos.length
    ? `Deneme modundayım (gerçek AI bağlı değil). Mesajında ${todos.length} iş buldum ve listeye ekledim.`
    : 'Deneme modundayım (gerçek AI bağlı değil). Ayarlar → AI hesapları kısmından bir hesap bağlayınca gerçekten sohbet edebilirim.';
  return Promise.resolve(JSON.stringify({ reply, todos, memory: [], title: null }));
}
