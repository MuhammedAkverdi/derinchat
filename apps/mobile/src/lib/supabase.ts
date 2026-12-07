import 'expo-sqlite/localStorage/install';
import { AppState } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@derinchat/core';

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL || SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY,
  { auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } },
);

// Uygulama ön plandayken oturum yenilensin, arka plandayken dursun
AppState.addEventListener('change', s => {
  if (s === 'active') supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh();
});

export function errText(e: unknown): string {
  const m = (e as any)?.message ?? String(e ?? 'Bilinmeyen hata');
  if (/Invalid login credentials/i.test(m)) return 'E-posta ya da şifre yanlış.';
  if (/Email not confirmed/i.test(m)) return 'E-posta adresin henüz onaylanmamış.';
  if (/User already registered/i.test(m)) return 'Bu e-posta zaten kayıtlı.';
  if (/Network request failed|Failed to fetch/i.test(m)) return 'Sunucuya ulaşılamadı.';
  if (/row-level security|permission denied/i.test(m)) return 'Bu işlem için yetkin yok.';
  return m;
}
