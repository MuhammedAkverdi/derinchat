import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@derinchat/core';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY || SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);

/** Supabase hatalarını kullanıcıya gösterilebilir Türkçe metne çevirir */
export function errText(e: unknown): string {
  const m = (e as any)?.message ?? String(e ?? 'Bilinmeyen hata');
  const map: [RegExp, string][] = [
    [/Invalid login credentials/i, 'E-posta ya da şifre yanlış.'],
    [/Email not confirmed/i, 'E-posta adresin henüz onaylanmamış. Gelen kutunu kontrol et.'],
    [/User already registered/i, 'Bu e-posta zaten kayıtlı. Giriş yapmayı dene.'],
    [/Password should be at least/i, 'Şifre en az 6 karakter olmalı.'],
    [/rate limit/i, 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.'],
    [/Failed to fetch|NetworkError/i, 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.'],
    [/row-level security|permission denied/i, 'Bu işlem için yetkin yok.'],
    [/provider is not enabled|Unsupported provider/i, 'Google ile giriş henüz etkinleştirilmedi. E-posta ile giriş yapabilirsin.'],
    [/access_denied/i, 'Google ile giriş iptal edildi.'],
  ];
  for (const [re, tr] of map) if (re.test(m)) return tr;
  return m;
}
