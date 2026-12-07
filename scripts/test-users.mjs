// Test hesapları: yoksa oluşturur, giriş yapılabiliyor mu bakar.
// Kimlik bilgileri scripts/test-users.local dosyasında durur (git'e girmez).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../packages/core/src/env.ts';

const file = new URL('./test-users.local', import.meta.url);
let users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
if (!users) {
  const pw = () => crypto.randomBytes(9).toString('base64url');
  users = [
    { name: 'Kaptan Deneme', email: 'kaptan@derinchat.test', password: pw() },
    { name: 'Üye Deneme', email: 'uye@derinchat.test', password: pw() },
  ];
  fs.writeFileSync(file, JSON.stringify(users, null, 2));
}

for (const u of users) {
  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  let { data, error } = await db.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error && /Invalid login/i.test(error.message)) {
    const r = await db.auth.signUp({ email: u.email, password: u.password, options: { data: { display_name: u.name } } });
    console.log(u.name, 'kayıt:', r.error?.message ?? (r.data.session ? 'oturum açıldı' : 'onay e-postası bekleniyor'));
    continue;
  }
  console.log(u.name, 'giriş:', error?.message ?? `tamam (${data.user.id})`);
}
