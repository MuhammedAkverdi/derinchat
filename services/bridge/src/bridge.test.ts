import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runProvider } from './providers.ts';
import { writeVault, type VaultNote } from './vault.ts';
import { parseResult } from '@derinchat/core';

test('deneme modu mesajdan todo çıkarır', async () => {
  const raw = await runProvider({ id: 'd', kind: 'demo', label: 'Deneme', model: '', base_url: null },
    { system: '', messages: [{ role: 'user', content: 'BAĞLAM\n\n## KULLANICI MESAJI (Ali)\nselam. yarın giriş ekranına bi bakmam lazım galiba. hava güzel.' }] }, '');
  const r = parseResult(raw);
  assert.equal(r.todos.length, 1);
  assert.equal(r.todos[0].text, 'Yarın giriş ekranına bakmam lazım');
});

test('Obsidian kasası: aktif notlar, arşiv, geri bağlantılar', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-vault-'));
  const base = { tags: [], status: 'active', supersedes: null, owner: null, source: 'test', created_at: '2026-12-08', updated_at: '2026-12-08' };
  const notes: VaultNote[] = [
    { ...base, id: 'a1', kind: 'core', title: 'Takım profili', body: 'DerinMavi', links: [] },
    { ...base, id: 'b1', kind: 'decision', title: 'Veritabanı', body: 'SQLite', links: [], status: 'superseded' },
    { ...base, id: 'b2', kind: 'decision', title: 'Veritabanı', body: 'Supabase', links: ['Takım profili'], supersedes: 'b1' },
  ];
  const dir = writeVault('DerinMavi', notes, root);
  assert.match(fs.readFileSync(path.join(dir, 'decision', 'Veritabanı.md'), 'utf8'), /Supabase[\s\S]*\[\[Takım profili\]\]/);
  assert.match(fs.readFileSync(path.join(dir, 'core', 'Takım profili.md'), 'utf8'), /Geri bağlantılar: \[\[Veritabanı\]\]/);
  assert.ok(fs.existsSync(path.join(dir, '_arsiv', 'decision', 'Veritabanı.b1.md')));
});
