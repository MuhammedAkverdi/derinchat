import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResult } from './parse.ts';
import { alternate, buildPrompt, buildFlatPrompt } from './prompt.ts';
import { generateBridgeKeys, encryptSecret, decryptSecret } from './crypto.ts';
import { accountInfo, isValidOpenCodeModel } from './accounts.ts';
import type { ClaimedJob } from './types.ts';

test('parseResult: geçerli JSON', () => {
  const r = parseResult('{"reply":"tamam","todos":[{"text":"Giriş ekranını gözden geçir.","quote":"bakmam lazım"}],"memory":[],"title":"Giriş ekranı"}');
  assert.equal(r.reply, 'tamam');
  assert.deepEqual(r.todos, [{ text: 'Giriş ekranını gözden geçir', quote: 'bakmam lazım' }]);
  assert.equal(r.title, 'Giriş ekranı');
});

test('parseResult: kod bloğu, düz metin, bozuk öğeler', () => {
  assert.equal(parseResult('Tabii!\n```json\n{"reply":"ok","todos":["Rapor yaz"]}\n```').todos[0].text, 'Rapor yaz');
  const plain = parseResult('Sadece düz cevap.');
  assert.equal(plain.reply, 'Sadece düz cevap.');
  assert.deepEqual(plain.todos, []);
  const bad = parseResult('{"reply":"x","todos":[{"text":""},null,{"text":"Test yaz"}],"memory":[{"op":"add","title":"T"},{"op":"zap","title":"Y","body":"b"},{"op":"add","title":"Z","body":"b","kind":"core"}]}');
  assert.deepEqual(bad.todos.map(t => t.text), ['Test yaz']);
  assert.equal(bad.memory.length, 1);
  assert.equal(bad.memory[0].kind, 'fact'); // core'a yazılamaz, fact'e düşer
});

test('alternate: aynı rolleri birleştirir, user ile başlar', () => {
  const r = alternate([{ role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'd' }]);
  assert.deepEqual(r, [{ role: 'user', content: 'b\n\nc' }, { role: 'assistant', content: 'd' }]);
});

const job: ClaimedJob = {
  job: { id: '1', kind: 'ai_chat', attempt: 1 },
  user: { id: 'u', name: 'Ali' },
  team: { id: 't', name: 'DerinMavi', members: ['Ali', 'Zeynep'] },
  message: 'yarın sunumu hazırlamam lazım',
  context: { history: [{ role: 'user', content: 'selam' }, { role: 'assistant', content: 'merhaba' }], summary: '- Ali giriş ekranıyla uğraşıyor' },
  open_todos: ['Logo dosyalarını yükle'],
  core_notes: [{ kind: 'core', title: 'Takım profili', body: 'Takımın adı: DerinMavi.' }],
  related_notes: [{ kind: 'decision', title: 'Veritabanı', body: 'Supabase kullanıyoruz.', links: ['Takım profili'] }],
};

test('buildPrompt: bağlam son kullanıcı turunda', () => {
  const p = buildPrompt(job);
  assert.equal(p.messages.length, 3);
  const last = p.messages[2].content;
  for (const s of ['DerinMavi', 'Supabase kullanıyoruz', '[[Takım profili]]', 'Logo dosyalarını yükle', 'giriş ekranıyla', 'yarın sunumu hazırlamam lazım']) assert.ok(last.includes(s), s);
  assert.ok(buildFlatPrompt(job).includes('=== KONUŞMA ==='));
});

test('anahtar şifreleme: köprü anahtarıyla şifrele, çöz', async () => {
  const { publicJwk, privateJwk } = await generateBridgeKeys();
  const enc = await encryptSecret(publicJwk, 'sk-or-v1-gizli');
  assert.ok(enc.startsWith('v1:'));
  assert.equal(await decryptSecret(privateJwk, enc), 'sk-or-v1-gizli');
});

test('opencode hesap türü ve model kimliği doğrulama', () => {
  const info = accountInfo('opencode');
  assert.equal(info.connect, 'subscription');
  assert.ok(isValidOpenCodeModel(info.defaultModel));
  for (const ok of ['google/gemini-2.5-pro', 'google/gemini-2.5-flash', 'opencode/beam-free']) {
    assert.equal(isValidOpenCodeModel(ok), true, ok);
  }
  for (const bad of ['', '   ', '; rm -rf', 'google/gemini 2.5', 'gemini-2.5-pro', 'google/gemini;rm', 'google/', '/gemini', 'GOOGLE/gemini-2.5']) {
    assert.equal(isValidOpenCodeModel(bad), false, bad);
  }
});
