// scripts/ için Supabase ayarı: kök dizindeki .env
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { supabaseConfig } from '../packages/core/src/env.ts';

const file = fileURLToPath(new URL('../.env', import.meta.url));
if (fs.existsSync(file)) process.loadEnvFile(file);

export const { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY } = supabaseConfig(
  process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_KEY, '.env → VITE_SUPABASE_URL, VITE_SUPABASE_KEY');
