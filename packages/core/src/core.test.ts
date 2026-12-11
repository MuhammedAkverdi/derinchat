import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResult } from './parse.ts';
import { alternate, buildPrompt, buildFlatPrompt } from './prompt.ts';
import { generateBridgeKeys, encryptSecret, decryptSecret } from './crypto.ts';
import { ACTIVE_CONNECTOR_KINDS, accountInfo, isValidOpenCodeModel, isValidVertexModel, VERTEX_DEFAULT_MODEL } from './accounts.ts';
import { extractVertexText, isThinkingConfigError, resolveThinkingLevel } from './vertex.ts';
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

test('vertex hesap türü ve model adı doğrulama', () => {
  const info = accountInfo('vertex');
  assert.deepEqual(ACTIVE_CONNECTOR_KINDS, ['vertex']);
  assert.equal(info.label, 'Vertex AI (Bulut)');
  assert.equal(info.connect, 'cloud');
  assert.equal(VERTEX_DEFAULT_MODEL, 'gemini-3.8-flash');
  assert.equal(info.defaultModel, 'gemini-3.8-flash');
  assert.ok(isValidVertexModel(info.defaultModel));
  for (const ok of ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash-001', 'gemini-2.5-flash-lite-preview-06-17', 'gemini_2.5']) {
    assert.equal(isValidVertexModel(ok), true, ok);
  }
  for (const bad of ['', '   ', 'google/gemini-2.5-flash', '../evil', 'a..b', 'gemini-2.5?x=1', 'gemini 2.5', 'GEMINI-2.5', '-leading', 'a'.repeat(101)]) {
    assert.equal(isValidVertexModel(bad), false, bad);
  }
});

test('resolveThinkingLevel: geçerli, küçük harf, geçersiz ve boş değerler', () => {
  assert.deepEqual(resolveThinkingLevel('LOW'), { level: 'LOW', invalid: false });
  assert.deepEqual(resolveThinkingLevel('MEDIUM'), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel('HIGH'), { level: 'HIGH', invalid: false });
  assert.deepEqual(resolveThinkingLevel('low'), { level: 'LOW', invalid: false });
  assert.deepEqual(resolveThinkingLevel(' medium '), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel('High'), { level: 'HIGH', invalid: false });
  assert.deepEqual(resolveThinkingLevel(undefined), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel(null), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel(''), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel('   '), { level: 'MEDIUM', invalid: false });
  assert.deepEqual(resolveThinkingLevel('MINIMAL'), { level: 'MEDIUM', invalid: true });
  assert.deepEqual(resolveThinkingLevel('off'), { level: 'MEDIUM', invalid: true });
});

test('isThinkingConfigError: yalnızca 400 ve thinking/thinkingLevel içeren hatalar', () => {
  assert.equal(isThinkingConfigError(400, 'Unknown name "thinkingLevel" at generationConfig.thinkingConfig'), true);
  assert.equal(isThinkingConfigError(400, 'Thinking is not supported for this model'), true);
  assert.equal(isThinkingConfigError(400, 'Invalid argument: contents is empty'), false);
  assert.equal(isThinkingConfigError(500, 'thinkingLevel error'), false);
});

test('extractVertexText: geçerli, çok parçalı, düşünce parçalı, boş ve engellenmiş yanıtlar', () => {
  assert.equal(
    extractVertexText({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"reply":"merhaba"}' }] } }] }),
    '{"reply":"merhaba"}',
  );
  assert.equal(
    extractVertexText({
      candidates: [{
        finishReason: 'STOP',
        content: { parts: [{ thought: true, text: 'iç düşünce' }, { text: '{"reply":' }, { text: '"tamam"}' }] },
      }],
    }),
    '{"reply":"tamam"}',
  );
  assert.throws(() => extractVertexText(null), /geçersiz yanıt/i);
  assert.throws(() => extractVertexText({ candidates: [] }), /aday/i);
  assert.throws(() => extractVertexText({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '   ' }] } }] }), /boş yanıt/i);
  assert.throws(
    () => extractVertexText({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'kısmi' }] } }] }),
    /SAFETY/,
  );
  assert.throws(
    () => extractVertexText({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }),
    /SAFETY/,
  );
});
