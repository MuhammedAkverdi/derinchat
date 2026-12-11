// DerinAI Bulut İşçisi (Supabase Edge Function, Deno)
// Google Cloud Vertex AI (Gemini) ile 7/24 sunucusuz yanıt üretir.
// Kimlik doğrulama: x-worker-secret başlığı (fail-closed).
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buildPrompt,
  parseResult,
  extractVertexText,
  isValidVertexModel,
  VERTEX_DEFAULT_MODEL,
  type ClaimedJob,
  type PromptPack,
} from '../../../packages/core/src/index.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GCP_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const TOKEN_TTL_MS = 50 * 60 * 1000;
const VERTEX_TIMEOUT_MS = 90_000;

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;
let cachedKey: { pem: string; key: CryptoKey } | null = null;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): Uint8Array {
  const b64 = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  if (cachedKey && cachedKey.pem === pem) return cachedKey.key;
  const der = pemToDer(pem);
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der.buffer as ArrayBuffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  cachedKey = { pem, key };
  return key;
}

function loadVertexConfig(): { sa: ServiceAccount; project: string; location: string } {
  const rawSa = Deno.env.get('VERTEX_SA_JSON')?.trim();
  if (!rawSa) throw new Error('VERTEX_SA_JSON ortam değişkeni tanımlı değil');

  let sa: ServiceAccount;
  try {
    sa = JSON.parse(rawSa) as ServiceAccount;
  } catch {
    throw new Error('VERTEX_SA_JSON geçerli JSON değil');
  }
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('VERTEX_SA_JSON içinde client_email veya private_key eksik');
  }

  const project = (Deno.env.get('VERTEX_PROJECT')?.trim() || sa.project_id?.trim() || '');
  const location = (Deno.env.get('VERTEX_LOCATION')?.trim() || 'europe-west4');

  if (!GCP_ID_RE.test(project)) throw new Error('Geçersiz VERTEX_PROJECT değeri');
  if (!GCP_ID_RE.test(location)) throw new Error('Geçersiz VERTEX_LOCATION değeri');

  return { sa, project, location };
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const enc = new TextEncoder();
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));

  const signingInput = `${header}.${payload}`;
  const key = await importPrivateKey(sa.private_key);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(signingInput));
  const assertion = `${signingInput}.${b64url(new Uint8Array(sig))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Google OAuth jetonu alınamadı (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = JSON.parse(text) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error('Google OAuth yanıtında access_token yok');

  const ttl = Math.min(TOKEN_TTL_MS, Math.max(60_000, ((data.expires_in ?? 3600) - 600) * 1000));
  cachedToken = { token: data.access_token, expiresAt: Date.now() + ttl };
  return data.access_token;
}

async function callVertex(pack: PromptPack, model: string): Promise<string> {
  if (!isValidVertexModel(model)) {
    throw new Error(`Geçersiz Vertex AI model adı: ${model}`);
  }
  const { sa, project, location } = loadVertexConfig();
  const token = await getAccessToken(sa);

  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:generateContent`;

  const body = {
    systemInstruction: {
      parts: [{ text: pack.system }],
    },
    contents: pack.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(VERTEX_TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401) cachedToken = null;
    throw new Error(`Vertex AI hatası ${res.status}: ${text.slice(0, 300)}`);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Vertex AI yanıtı geçerli JSON değil');
  }
  return extractVertexText(data);
}

function shortTitle(msg: string): string {
  const words = msg.replace(/@derinai/gi, '').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
  return words ? words.charAt(0).toLocaleUpperCase('tr') + words.slice(1) : 'Sohbet';
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  // Fail-closed sır kontrolü: ortam değişkeni yoksa 500 ve hiçbir iş yapma
  const expectedSecret = Deno.env.get('AI_WORKER_SECRET')?.trim();
  if (!expectedSecret) {
    return jsonResponse({ error: 'Worker secret not configured' }, 500);
  }

  const providedSecret = req.headers.get('x-worker-secret') ?? '';
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let jobId = '';
  try {
    const body = await req.json() as { job_id?: unknown };
    jobId = typeof body?.job_id === 'string' ? body.job_id.trim() : '';
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }
  if (!UUID_RE.test(jobId)) {
    return jsonResponse({ error: 'Invalid job_id' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase credentials not configured' }, 500);
  }

  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: claimedRaw, error: claimErr } = await db.rpc('cloud_claim_job', { job: jobId });
  if (claimErr) {
    return jsonResponse({ error: `Claim failed: ${claimErr.message}` }, 500);
  }
  if (!claimedRaw) {
    return jsonResponse({ ok: true, skipped: true }, 200);
  }

  const claimed = claimedRaw as ClaimedJob;
  const { data: acc } = await db
    .from('ai_accounts')
    .select('id, label, model')
    .eq('team_id', claimed.team.id)
    .eq('is_main', true)
    .eq('kind', 'vertex')
    .maybeSingle();

  const providerLabel = acc?.label || 'Vertex AI';
  const model = (acc?.model?.trim() || VERTEX_DEFAULT_MODEL);

  try {
    const pack = buildPrompt(claimed);
    const raw = await callVertex(pack, model);
    const res = parseResult(raw);
    if (!res.title && claimed.job.kind === 'ai_chat' && !(claimed.context.history ?? []).length) {
      res.title = shortTitle(claimed.message);
    }

    const { data: completed, error: compErr } = await db.rpc('cloud_complete_job', {
      job: jobId,
      result: { ...res, provider: providerLabel, error: false },
    });
    if (compErr) throw new Error(`Sonuç yazılamadı: ${compErr.message}`);

    if (acc?.id) {
      await db.from('ai_accounts').update({ last_error: null }).eq('id', acc.id);
    }
    return jsonResponse({ ok: true, added: completed?.added?.length ?? 0 }, 200);
  } catch (e: unknown) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (acc?.id) {
      await db.from('ai_accounts').update({ last_error: errMsg.slice(0, 500) }).eq('id', acc.id);
    }

    // Yedek hesap varsa işi queued'a geri bırak ki köprü yedek hesapla alabilsin
    const { data: fallback } = await db
      .from('ai_accounts')
      .select('id')
      .eq('team_id', claimed.team.id)
      .eq('is_fallback', true)
      .neq('kind', 'vertex')
      .limit(1)
      .maybeSingle();

    if (fallback && !/Sonuç yazılamadı/.test(errMsg)) {
      await db
        .from('ai_jobs')
        .update({ status: 'queued', error: errMsg.slice(0, 500) })
        .eq('id', jobId)
        .eq('status', 'running');
      return jsonResponse({ ok: false, requeued: true, error: errMsg.slice(0, 300) }, 200);
    }

    await db.rpc('cloud_complete_job', {
      job: jobId,
      result: {
        reply: `Şu an cevap veremiyorum: ${errMsg}`,
        todos: [],
        memory: [],
        provider: providerLabel,
        error: true,
      },
    });
    return jsonResponse({ ok: false, error: errMsg.slice(0, 300) }, 200);
  }
});
