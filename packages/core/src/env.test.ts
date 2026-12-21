import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseConfig } from './env.ts';

const URL_OK = 'https://ornek.supabase.co';
const KEY_OK = 'sb_publishable_ornek';

test('supabaseConfig: geçerli ayarı temizleyip döndürür', () => {
  assert.deepEqual(supabaseConfig(` ${URL_OK}/ `, ` ${KEY_OK} `, '.env'), { url: URL_OK, key: KEY_OK });
  assert.equal(supabaseConfig('http://127.0.0.1:54321', KEY_OK, '.env').url, 'http://127.0.0.1:54321');
});

test('supabaseConfig: eksik ayarda varsayılana düşmez, hata verir', () => {
  for (const [u, k] of [[undefined, KEY_OK], [URL_OK, undefined], ['', ''], ['  ', KEY_OK]] as const) {
    assert.throws(() => supabaseConfig(u, k, 'apps/x/.env'), /ayarı eksik: apps\/x\/\.env.*KURULUM\.md/);
  }
});

test('supabaseConfig: bozuk adres, örnek değer ve gizli anahtar reddedilir', () => {
  assert.throws(() => supabaseConfig('ornek.supabase.co', KEY_OK, '.env'), /adresi geçersiz/);
  assert.throws(() => supabaseConfig('https://<proje>.supabase.co', KEY_OK, '.env'), /adresi geçersiz/);
  assert.throws(() => supabaseConfig(URL_OK, '<anahtar>', '.env'), /anahtarı geçersiz/);
  assert.throws(() => supabaseConfig(URL_OK, 'sb_secret_abc', '.env'), /Gizli anahtar/);
});
