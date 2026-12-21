// DerinChat Ses-Metin (Transcribe) Edge Function'ı (Supabase Edge Function, Deno)
// Google Cloud Vertex AI (Gemini) ile ses kaydını Türkçe metne çevirir.
// KVKK: Ses verisi, base64 ve çevrilen metin asla DB'ye, Storage'a veya loglara yazılmaz.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  MAX_AUDIO_BYTES,
  VERTEX_DEFAULT_MODEL,
  buildVertexTranscribeRequest,
  bytesToBase64,
  cleanTranscriptText,
  extractVertexText,
  isThinkingConfigError,
  isValidVertexModel,
  normalizeAudioMime,
  normalizeTranscribeContext,
} from '../../../packages/core/src/index.ts';

const PROD_ORIGIN = 'https://derinchat.vercel.app';
const LOCALHOST_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
const GCP_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const TOKEN_TTL_MS = 50 * 60 * 1000;
const OAUTH_TIMEOUT_MS = 15_000;
const VERTEX_TRANSCRIBE_TIMEOUT_MS = 45_000;
const MAX_CONTENT_LENGTH_BYTES = 7 * 1024 * 1024;
const TRANSCRIBE_FAILED_MESSAGE = 'Ses metne çevrilemedi. Biraz sonra tekrar dene.';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

class VertexConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VertexConfigError';
  }
}

let cachedToken: { token: string; expiresAt: number } | null = null;
let cachedKey: { pem: string; key: CryptoKey } | null = null;

function getExtraAllowedOrigins(): Set<string> {
  const raw = Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('TRANSCRIBE_ALLOWED_ORIGINS');
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function isAllowedOrigin(origin: string): boolean {
  if (origin === PROD_ORIGIN) return true;
  if (LOCALHOST_ORIGIN_RE.test(origin)) return true;
  return getExtraAllowedOrigins().has(origin);
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string | null,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(origin),
      ...extraHeaders,
    },
  });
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

function loadVertexConfig(): {
  sa: ServiceAccount;
  project: string;
  location: string;
} {
  const rawSa = Deno.env.get('VERTEX_SA_JSON')?.trim();
  if (!rawSa) throw new VertexConfigError('VERTEX_SA_JSON tanımlı değil');

  let sa: ServiceAccount;
  try {
    sa = JSON.parse(rawSa) as ServiceAccount;
  } catch {
    throw new VertexConfigError('VERTEX_SA_JSON geçersiz JSON');
  }
  if (!sa?.client_email || !sa?.private_key) {
    throw new VertexConfigError('VERTEX_SA_JSON eksik alan içeriyor');
  }

  const project = Deno.env.get('VERTEX_PROJECT')?.trim() || sa.project_id?.trim() || '';
  const location = Deno.env.get('VERTEX_LOCATION')?.trim() || 'global';

  if (!GCP_ID_RE.test(project)) throw new VertexConfigError('Geçersiz VERTEX_PROJECT');
  if (!GCP_ID_RE.test(location)) throw new VertexConfigError('Geçersiz VERTEX_LOCATION');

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
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`OAuth token HTTP ${res.status}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('OAuth yanıtında access_token yok');
  }

  const ttl = Math.min(TOKEN_TTL_MS, Math.max(60_000, ((data.expires_in ?? 3600) - 600) * 1000));
  cachedToken = { token: data.access_token, expiresAt: Date.now() + ttl };
  return data.access_token;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  try {
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin),
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(
        { error: 'Yalnızca POST desteklenir.' },
        405,
        origin,
        { Allow: 'POST, OPTIONS' },
      );
    }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Sunucu yapılandırması eksik.' }, 500, origin);
  }

  const authHeader = req.headers.get('authorization') ?? '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = bearerMatch?.[1]?.trim() ?? '';
  if (!token) {
    return jsonResponse({ error: 'Oturum gerekli.' }, 401, origin);
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await db.auth.getUser(token);
  if (userErr || !userData?.user) {
    return jsonResponse({ error: 'Geçersiz veya süresi dolmuş oturum.' }, 401, origin);
  }

  const { data: member, error: memberErr } = await db
    .from('team_members')
    .select('team_id')
    .eq('user_id', userData.user.id)
    .order('joined_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (memberErr) {
    console.error('transcribe team lookup failed');
    return jsonResponse({ error: 'Takım bilgisi doğrulanamadı.' }, 500, origin);
  }

  if (!member?.team_id) {
    return jsonResponse({ error: 'Önce bir takıma katılmalısın.' }, 403, origin);
  }

  const { data: account, error: accountErr } = await db
    .from('ai_accounts')
    .select('model')
    .eq('team_id', member.team_id)
    .eq('kind', 'vertex')
    .order('is_main', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (accountErr) {
    console.error('transcribe ai_accounts lookup failed');
    return jsonResponse({ error: 'Yapay zeka hesabı doğrulanamadı.' }, 500, origin);
  }

  if (!account) {
    return jsonResponse(
      { error: "DerinAI (Vertex AI) bağlı değil. Kaptan Ayarlar → Bağlayıcılar'dan bağlayabilir." },
      503,
      origin,
    );
  }

  const candidateModel = typeof account.model === 'string' ? account.model.trim() : '';
  const model = isValidVertexModel(candidateModel) ? candidateModel : VERTEX_DEFAULT_MODEL;

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader !== null && contentLengthHeader.trim() !== '') {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_CONTENT_LENGTH_BYTES) {
      return jsonResponse({ error: 'Ses kaydı çok büyük (en fazla 6 MB).' }, 413, origin);
    }
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonResponse({ error: 'Geçersiz ses formu.' }, 400, origin);
  }

  const rawFile = form.get('audio');
  if (!(rawFile instanceof File) || rawFile.size <= 0) {
    return jsonResponse({ error: 'Ses kaydı boş.' }, 400, origin);
  }

  if (rawFile.size > MAX_AUDIO_BYTES) {
    return jsonResponse({ error: 'Ses kaydı 6 MB sınırını aşıyor.' }, 413, origin);
  }

  const mime = normalizeAudioMime(rawFile.type);
  if (!mime) {
    return jsonResponse({ error: 'Desteklenmeyen ses biçimi.' }, 415, origin);
  }

  const context = normalizeTranscribeContext(form.get('context'));

  let vertexConfig: { sa: ServiceAccount; project: string; location: string };
  try {
    vertexConfig = loadVertexConfig();
  } catch (err) {
    console.error('transcribe vertex config error:', err instanceof VertexConfigError ? err.message : 'invalid');
    return jsonResponse({ error: 'Ses tanıma servisi yapılandırılmamış.' }, 500, origin);
  }

  let audioBytes: Uint8Array;
  try {
    audioBytes = new Uint8Array(await rawFile.arrayBuffer());
  } catch {
    return jsonResponse({ error: 'Ses verisi okunamadı.' }, 400, origin);
  }
  if (audioBytes.byteLength <= 0) {
    return jsonResponse({ error: 'Ses kaydı boş.' }, 400, origin);
  }
  if (audioBytes.byteLength > MAX_AUDIO_BYTES) {
    return jsonResponse({ error: 'Ses kaydı 6 MB sınırını aşıyor.' }, 413, origin);
  }

  const audioBase64 = bytesToBase64(audioBytes);

  let accessToken: string;
  try {
    accessToken = await getAccessToken(vertexConfig.sa);
  } catch {
    console.error('transcribe oauth failed');
    return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 502, origin);
  }

  const host = vertexConfig.location === 'global'
    ? 'aiplatform.googleapis.com'
    : `${vertexConfig.location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${vertexConfig.project}/locations/${vertexConfig.location}/publishers/google/models/${model}:generateContent`;

  const sendVertex = async (includeThinking: boolean) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(buildVertexTranscribeRequest(audioBase64, mime, context, includeThinking)),
      signal: AbortSignal.timeout(VERTEX_TRANSCRIBE_TIMEOUT_MS),
    });
    const rawBody = await res.text();
    return { res, rawBody };
  };

  let res: Response;
  let rawBody: string;
  try {
    ({ res, rawBody } = await sendVertex(true));
    if (!res.ok && isThinkingConfigError(res.status, rawBody)) {
      ({ res, rawBody } = await sendVertex(false));
    }
  } catch {
    console.error('transcribe vertex fetch failed');
    return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 502, origin);
  }

  if (res.status === 401) {
    cachedToken = null;
  }

  if (!res.ok) {
    console.error('transcribe vertex status:', res.status);
    return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 502, origin);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    console.error('transcribe vertex invalid json');
    return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 502, origin);
  }

  let rawText = '';
  try {
    rawText = extractVertexText(parsed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/^Vertex AI boş yanıt döndürdü/.test(msg)) {
      rawText = '';
    } else {
      console.error('transcribe vertex extract failed');
      return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 502, origin);
    }
  }

    const text = cleanTranscriptText(rawText, context);
    return jsonResponse({ text }, 200, origin);
  } catch {
    console.error('transcribe unhandled error');
    return jsonResponse({ error: TRANSCRIBE_FAILED_MESSAGE }, 500, origin);
  }
});
