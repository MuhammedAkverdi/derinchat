import { supabaseConfig } from '@derinchat/core';

// Expo bu değişkenleri derleme sırasında metin olarak yerleştirir; adları burada açıkça yazılmalı.

/** Bu kurulumun Supabase bağlantısı (apps/mobile/.env ya da EAS ortam değişkenleri) */
export const SUPABASE = supabaseConfig(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  'apps/mobile/.env → EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
);

const webUrl = (process.env.EXPO_PUBLIC_WEB_URL ?? '').trim().replace(/\/+$/, '');
if (!webUrl) throw new Error('Web adresi eksik: apps/mobile/.env → EXPO_PUBLIC_WEB_URL. Kurulum adımları: KURULUM.md');

/** Web sitesinin adresi: davet bağlantısı, gizlilik ve KVKK sayfaları */
export const WEB_URL = webUrl;
