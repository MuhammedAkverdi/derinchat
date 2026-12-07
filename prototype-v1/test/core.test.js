import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseReply } from '../src/brain.js';
import { openDb } from '../src/db.js';
import { createMemory } from '../src/memory.js';
import { complete } from '../src/providers.js';
import { encrypt, decrypt, hashPassword, checkPassword } from '../src/secure.js';

test('parseReply: geçerli JSON', () => {
  const r = parseReply('{"reply":"tamam","todos":[{"text":"Giriş ekranını gözden geçir","quote":"bakmam lazım"}],"memory":[]}');
  assert.equal(r.reply, 'tamam');
  assert.deepEqual(r.todos, [{ text: 'Giriş ekranını gözden geçir', quote: 'bakmam lazım' }]);
});

test('parseReply: kod bloğu ve çevresinde metin', () => {
  const r = parseReply('Tabii!\n```json\n{"reply":"ok","todos":["Rapor yaz"]}\n```');
  assert.equal(r.reply, 'ok');
  assert.equal(r.todos[0].text, 'Rapor yaz');
});

test('parseReply: JSON değilse todo eklenmez', () => {
  const r = parseReply('Sadece düz bir cevap.');
  assert.equal(r.reply, 'Sadece düz bir cevap.');
  assert.deepEqual(r.todos, []);
});

test('parseReply: bozuk todo öğeleri ayıklanır', () => {
  const r = parseReply('{"reply":"x","todos":[{"text":""},{"nope":1},null,{"text":"Test yaz"}]}');
  assert.deepEqual(r.todos.map(t => t.text), ['Test yaz']);
});

test('deneme modu cümleden todo çıkarır', async () => {
  const raw = await complete({ kind: 'demo' }, { system: '', messages: [{ role: 'user', content: 'BAĞLAM\n\nKULLANICI MESAJI (Ali):\nselam. yarın giriş ekranına bi bakmam lazım galiba. hava güzel.' }] });
  const r = parseReply(raw);
  assert.equal(r.todos.length, 1);
  assert.match(r.todos[0].text, /^Yarın giriş ekranına bakmam lazım$/);
});

test('şifreleme ve şifre özeti', () => {
  const key = Buffer.alloc(32, 7);
  assert.equal(decrypt(key, encrypt(key, 'sk-gizli')), 'sk-gizli');
  const h = hashPassword('derin123');
  assert.ok(checkPassword('derin123', h));
  assert.ok(!checkPassword('yanlis', h));
});

test('hafıza: yaz, yerine geç, unut, ara, kasaya yansıt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'derinchat-'));
  const db = openDb(dir);
  db.prepare(`INSERT INTO users (id, name, email, pass_hash) VALUES (1, 'Ali', 'a@x.co', 'x')`).run();
  db.prepare(`INSERT INTO teams (id, name, invite_code, captain_id) VALUES (1, 'DerinMavi', 'ABC123', 1)`).run();
  const mem = createMemory(db, dir);
  mem.ensureCore(1, 'DerinMavi', { id: 1, name: 'Ali' });

  mem.applyOps(1, 1, [{ op: 'add', kind: 'decision', title: 'Veritabanı', body: 'SQLite kullanıyoruz.', tags: ['teknik'], links: ['Takım profili'] }], 't');
  mem.applyOps(1, 1, [{ op: 'update', kind: 'decision', title: 'Veritabanı', body: 'Postgres e geçiyoruz.', links: ['Takım profili'] }], 't');
  const rows = db.prepare(`SELECT status, body, supersedes FROM memory_notes WHERE title = 'Veritabanı' ORDER BY id`).all();
  assert.deepEqual(rows.map(r => r.status), ['superseded', 'active']);
  assert.ok(rows[1].supersedes);

  const hits = mem.recall(1, 1, 'hangi veritabanı kullanıyoruz');
  assert.equal(hits[0].title, 'Veritabanı');
  assert.match(mem.contextPacket(1, 1, 'veritabanı'), /Postgres/);
  assert.doesNotMatch(mem.contextPacket(1, 1, 'veritabanı'), /SQLite kullanıyoruz/);

  const vault = path.join(dir, 'vault', 'takim-1');
  assert.ok(fs.existsSync(path.join(vault, 'decision', 'Veritabanı.md')));
  assert.match(fs.readFileSync(path.join(vault, 'core', 'Takım profili.md'), 'utf8'), /Geri bağlantılar: .*\[\[Veritabanı\]\]/);

  mem.applyOps(1, 1, [{ op: 'forget', title: 'Veritabanı' }], 't');
  assert.equal(mem.recall(1, 1, 'veritabanı').some(n => n.title === 'Veritabanı'), false);
  db.close();
});
