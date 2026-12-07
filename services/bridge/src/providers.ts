// Köprünün AI sağlayıcıları. Hepsi aynı şeyi yapar: istem paketi → ham metin (JSON beklenir).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { RESULT_SCHEMA, type AccountKind, type PromptPack } from '@derinchat/core';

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
      resolve(line && !/not logged/i.test(line) ? { ok: true, detail: line } : { ok: false, detail: 'Codex girişli değil (codex login)' });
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
