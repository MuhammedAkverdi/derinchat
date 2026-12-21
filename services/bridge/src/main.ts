#!/usr/bin/env node
// DerinAI köprüsü
//   İlk kurulum:  npm run bridge -- --token dcb_...   (jeton: web → Ayarlar → AI köprüsü)
//   Sonra:        npm run bridge
// Ne yapar: Supabase'deki AI işlerini alır, takımın ana AI hesabıyla cevaplar, sonucu geri yazar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  supabaseConfig, SUMMARY_PROMPT, buildPrompt, buildFlatPrompt, parseResult,
  generateBridgeKeys, decryptSecret, type ClaimedJob,
} from '@derinchat/core';
import { runProvider, codexStatus, opencodeStatus, ollamaStatus, type ResolvedAccount } from './providers.ts';
import { writeVault } from './vault.ts';
import { chain, type Account } from './chain.ts';

const VERSION = '0.2.0';
const ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
const HOME = process.env.DERINCHAT_BRIDGE_HOME || path.join(os.homedir(), '.derinchat-bridge');
const CONFIG = path.join(HOME, 'config.json');
const log = (...a: unknown[]) => console.log(new Date().toLocaleTimeString('tr-TR'), ...a);

interface Config { token: string; publicJwk: JsonWebKey; privateJwk: JsonWebKey; url: string; key: string }

async function loadConfig(): Promise<Config> {
  fs.mkdirSync(HOME, { recursive: true });
  let cfg: Partial<Config> = fs.existsSync(CONFIG) ? JSON.parse(fs.readFileSync(CONFIG, 'utf8')) : {};
  const i = process.argv.indexOf('--token');
  if (i !== -1 && process.argv[i + 1]) cfg.token = process.argv[i + 1].trim();
  if (process.env.DERINCHAT_BRIDGE_TOKEN) cfg.token = process.env.DERINCHAT_BRIDGE_TOKEN;
  // Önce köprüye özel değişken, sonra kök .env, en son önceki çalıştırmada kaydedilen değer
  try {
    Object.assign(cfg, supabaseConfig(
      process.env.DERINCHAT_URL || process.env.VITE_SUPABASE_URL || cfg.url,
      process.env.DERINCHAT_KEY || process.env.VITE_SUPABASE_KEY || cfg.key,
      '.env → VITE_SUPABASE_URL, VITE_SUPABASE_KEY'));
  } catch (e: any) {
    console.error(e.message);
    process.exit(1);
  }
  if (!cfg.privateJwk || !cfg.publicJwk) Object.assign(cfg, await generateBridgeKeys());
  if (!cfg.token) {
    console.error('Köprü jetonu yok. Web\'de Ayarlar → AI köprüsü → "Köprü ekle" ile jeton al, sonra:\n  npm run bridge -- --token dcb_...');
    process.exit(1);
  }
  fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  return cfg as Config;
}

const cfg = await loadConfig();
const db = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });

let accounts: Account[] = [];
let teamName = '';
let teamId = '';
let providers: unknown[] = [];
const secretCache = new Map<string, string>();

async function detectProviders() {
  const [codex, opencode, ollama] = await Promise.all([codexStatus(), opencodeStatus(), ollamaStatus()]);
  providers = [{ kind: 'codex', ...codex }, { kind: 'opencode', ...opencode }, { kind: 'ollama', ...ollama }];
  log(`Codex: ${codex.detail} · OpenCode: ${opencode.detail} · Ollama: ${ollama.detail}`);
  if (!codex.ok) log('ChatGPT bağlamak için: codex login (ChatGPT ile)');
}

async function heartbeat() {
  const { data, error } = await db.rpc('bridge_heartbeat', {
    tok: cfg.token, info: { public_key: cfg.publicJwk, providers, version: VERSION },
  });
  if (error) throw new Error(error.message);
  accounts = data.accounts;
  if (teamName !== data.team_name) log(`Bağlandı: takım "${data.team_name}"`);
  teamName = data.team_name; teamId = data.team_id;
}

async function resolve(acc: Account): Promise<ResolvedAccount> {
  let secret: string | undefined;
  if (acc.secret_enc) {
    secret = secretCache.get(acc.secret_enc);
    if (!secret) {
      try { secret = await decryptSecret(cfg.privateJwk, acc.secret_enc); }
      catch { throw new Error(`${acc.label}: anahtar bu köprüyle çözülemedi. Hesabı Ayarlar'dan yeniden ekle.`); }
      secretCache.set(acc.secret_enc, secret);
    }
  }
  return { id: acc.id, kind: acc.kind, label: acc.label, model: acc.model, base_url: acc.base_url, secret };
}

async function handle(job: ClaimedJob) {
  const t0 = Date.now();
  const pack = buildPrompt(job);
  const flat = buildFlatPrompt(job);
  const resolved = chain(accounts);
  if (!resolved.ok) {
    log(`✗ ${resolved.error}`);
    await db.rpc('bridge_complete_job', {
      tok: cfg.token,
      job: job.job.id,
      result: { reply: resolved.error, todos: [], memory: [], provider: 'köprü', error: true },
    });
    return;
  }
  let lastErr = '';
  for (const acc of resolved.accounts) {
    try {
      const raw = await runProvider(await resolve(acc), pack, flat);
      const res = parseResult(raw);
      // AI başlık önermediyse yeni sohbete ilk mesajdan kısa bir başlık ver
      if (!res.title && job.job.kind === 'ai_chat' && !(job.context.history ?? []).length) res.title = shortTitle(job.message);
      const { data, error } = await db.rpc('bridge_complete_job', {
        tok: cfg.token, job: job.job.id,
        result: { ...res, provider: acc.label, error: false },
      });
      if (error) throw new Error(`Sonuç yazılamadı: ${error.message}`);
      log(`✓ ${job.job.kind} · ${job.user.name} · ${acc.label} · ${((Date.now() - t0) / 1000).toFixed(1)} sn · ${data.added.length} todo`);
      if (job.job.kind === 'ai_chat') maybeSummarize(job, acc).catch(e => log('özet hatası:', e.message));
      return;
    } catch (e: any) {
      lastErr = e.message;
      log(`✗ ${acc.label}: ${lastErr}`);
      if (acc.id !== 'demo') await db.rpc('bridge_report_account', { tok: cfg.token, account: acc.id, err: lastErr });
      if (/Sonuç yazılamadı/.test(lastErr)) break;
    }
  }
  // Hiçbir hesap çalışmadı: güvenli tarafta kal, todo/hafıza yazma
  await db.rpc('bridge_complete_job', { tok: cfg.token, job: job.job.id,
    result: { reply: `Şu an cevap veremiyorum: ${lastErr}`, todos: [], memory: [], provider: 'köprü', error: true } });
}

function shortTitle(msg: string): string {
  const words = msg.replace(/@derinai/gi, '').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
  return words ? words.charAt(0).toLocaleUpperCase('tr') + words.slice(1) : 'Sohbet';
}

// Her 8 kullanıcı mesajında bir kişinin sohbet özetini (devir notu) tazeler
async function maybeSummarize(job: ClaimedJob, acc: Account) {
  const n = Number(job.context.user_message_count ?? 0);
  if (n === 0 || n % 8 !== 0 || acc.kind === 'demo') return;
  const recent = (job.context.history ?? []).map(m => `${m.role === 'user' ? job.user.name : 'DerinAI'}: ${m.content}`).join('\n');
  const content = `ESKİ ÖZET:\n${job.context.summary || '(yok)'}\n\nYENİ MESAJLAR:\n${recent}\n${job.user.name}: ${job.message}`;
  const text = await runProvider(await resolve(acc), { system: SUMMARY_PROMPT, messages: [{ role: 'user', content }] },
    `${SUMMARY_PROMPT}\n\n${content}`, { json: false });
  const body = text.split('\n').filter(l => l.trim().startsWith('-')).join('\n') || text.trim();
  if (body) await db.rpc('bridge_set_summary', { tok: cfg.token, target_user: job.user.id, body });
  log(`özet güncellendi: ${job.user.name}`);
}

async function exportVault() {
  const { data, error } = await db.rpc('bridge_export_memory', { tok: cfg.token });
  if (error || !teamName) return;
  const dir = writeVault(teamName, data);
  log(`hafıza kasası yazıldı: ${dir} (${data.length} not)`);
}

// ---------- Ana döngü
let running = 0;
const MAX_PARALLEL = Number(process.env.DERINCHAT_PARALLEL || 2);
let stopping = false;

async function poll() {
  while (!stopping && running < MAX_PARALLEL) {
    const { data, error } = await db.rpc('bridge_claim_job', { tok: cfg.token });
    if (error) { log('iş alınamadı:', error.message); break; }
    if (!data) break;
    running++;
    handle(data as ClaimedJob).catch(e => log('iş hatası:', e.message)).finally(() => { running--; });
  }
}

log(`DerinAI köprüsü ${VERSION} başlıyor… (ayarlar: ${CONFIG})`);
await detectProviders();
try { await heartbeat(); } catch (e: any) { console.error('Bağlanamadı:', e.message); process.exit(1); }
const main = accounts.find(a => a.is_main);
log(`Ana AI: ${main ? `${main.label}${main.model ? ` (${main.model})` : ''}` : 'yok → deneme modu'}`);
await exportVault().catch(() => {});

setInterval(() => heartbeat().catch(e => log('nabız hatası:', e.message)), 15_000);
setInterval(() => detectProviders().catch(() => {}), 5 * 60_000);
setInterval(() => exportVault().catch(() => {}), 5 * 60_000);
setInterval(() => poll().catch(e => log('döngü hatası:', e.message)), 1_500);
void teamId;

const shutdown = () => { stopping = true; log('kapanıyor…'); setTimeout(() => process.exit(0), running ? 5000 : 0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
