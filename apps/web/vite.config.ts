import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { supabaseConfig } from '../../packages/core/src/env.ts';

// Tek .env dosyası kök dizinde durur
const envDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  // Ayar eksikse boş bir site üretmek yerine burada dur
  const env = loadEnv(mode, envDir, 'VITE_');
  supabaseConfig(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, '.env → VITE_SUPABASE_URL, VITE_SUPABASE_KEY');
  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: { port: 5173, strictPort: true },
  };
});
