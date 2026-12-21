// DerinChat Hesap Silme Edge Function'ı (Supabase Edge Function, Deno)
// Kimliği doğrulanan kullanıcının takım/köprü/depolama ön temizliğini yapar ve auth.users kaydını siler.
import { createClient } from 'npm:@supabase/supabase-js@2';

const PROD_ORIGIN = 'https://derinchat.vercel.app';
const LOCALHOST_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

function isAllowedOrigin(origin: string): boolean {
  if (origin === PROD_ORIGIN) return true;
  if (LOCALHOST_ORIGIN_RE.test(origin)) return true;
  // Kendi alan adın: ALLOWED_ORIGINS (virgülle ayrılmış)
  return (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').some((o) => o.trim() === origin);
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

    const authHeader = req.headers.get('authorization') ?? '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = bearerMatch?.[1]?.trim() ?? '';
    if (!token) {
      return jsonResponse({ error: 'Oturum gerekli.' }, 401, origin);
    }

    const url = Deno.env.get('SUPABASE_URL')?.trim();
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
    if (!url || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Sunucu yapılandırması eksik.' }, 500, origin);
    }

    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await authClient.auth.getUser(token);
    const user = userData?.user;
    if (userErr || !user) {
      return jsonResponse({ error: 'Geçersiz veya süresi dolmuş oturum.' }, 401, origin);
    }

    const adminClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error: prepErr } = await adminClient.rpc(
      'prepare_account_deletion_for_service',
      { p_user_id: user.id },
    );
    if (prepErr) {
      const msg = prepErr.message || '';
      if (prepErr.code === 'P0409' || msg.toLowerCase().includes('tek kaptan')) {
        return jsonResponse({ error: msg }, 409, origin);
      }
      console.error('delete-account prepare failed:', prepErr.code ?? 'unknown');
      return jsonResponse({ error: 'Hesap silme işlemi hazırlanamadı.' }, 500, origin);
    }

    const rawPaths = (data as { screenshot_paths?: unknown } | null)?.screenshot_paths;
    const dbPaths = Array.isArray(rawPaths)
      ? rawPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [];

    // Önce Auth kaydını sil; başarısız olursa geri bildirim dosyaları erken silinmesin
    const { error: delErr } = await adminClient.auth.admin.deleteUser(user.id);
    if (delErr) {
      console.error('delete-account auth delete failed:', delErr.status ?? 'unknown');
      return jsonResponse({ error: 'Hesap silinemedi. Lütfen tekrar dene.' }, 500, origin);
    }

    // Auth silindikten sonra feedback-attachments içindeki tüm kullanıcı dosyalarını temizle
    const bucket = adminClient.storage.from('feedback-attachments');
    const pathsToRemove = new Set<string>(dbPaths);
    const { data: userFolders, error: listErr } = await bucket.list(user.id, { limit: 100 });
    if (listErr) {
      console.error('delete-account storage list failed:', listErr.message);
    } else if (Array.isArray(userFolders)) {
      for (const entry of userFolders) {
        if (!entry?.name) continue;
        const subPrefix = `${user.id}/${entry.name}`;
        if (entry.id) {
          pathsToRemove.add(subPrefix);
        } else {
          const { data: files, error: subErr } = await bucket.list(subPrefix, { limit: 100 });
          if (subErr) {
            console.error('delete-account storage sub-list failed:', subErr.message);
          } else if (Array.isArray(files)) {
            for (const f of files) {
              if (f?.name) pathsToRemove.add(`${subPrefix}/${f.name}`);
            }
          }
        }
      }
    }

    const allPaths = Array.from(pathsToRemove);
    if (allPaths.length > 0) {
      const { error: rmErr } = await bucket.remove(allPaths);
      if (rmErr) {
        console.error('delete-account storage remove failed:', rmErr.message);
      }
    }

    return jsonResponse({ ok: true }, 200, origin);
  } catch {
    console.error('delete-account unhandled error');
    return jsonResponse({ error: 'Hesap silinemedi. Lütfen tekrar dene.' }, 500, origin);
  }
});
