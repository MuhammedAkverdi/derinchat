import { supabaseConfig } from '@derinchat/core';

/** Bu kurulumun Supabase bağlantısı (kök dizindeki .env ya da Vercel ortam değişkenleri) */
export const SUPABASE = supabaseConfig(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
  '.env → VITE_SUPABASE_URL, VITE_SUPABASE_KEY',
);
