import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runProvider, runOpenCode, opencodeStatus, parseOpenCodeOutput, type ResolvedAccount } from './providers.ts';
import { writeVault, type VaultNote } from './vault.ts';
import { chain, type Account } from './chain.ts';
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

function fakeSpawn(stdoutText: string, exitCode = 0, stderrText = '') {
  const calls: { cmd: string; args: string[]; opts: any; stdin: string }[] = [];
  const fn = ((cmd: string, args: string[], opts: any) => {
    const child: any = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    const call = { cmd, args, opts, stdin: '' };
    child.stdin = { end: (data: string) => { call.stdin = data; } };
    child.kill = () => {};
    calls.push(call);
    queueMicrotask(() => {
      if (stdoutText) child.stdout.emit('data', stdoutText);
      if (stderrText) child.stderr.emit('data', stderrText);
      child.emit('close', exitCode);
    });
    return child;
  }) as any;
  return { fn, calls };
}

test('parseOpenCodeOutput: boş, bozuk JSON ve geçerli çıktı', () => {
  assert.throws(() => parseOpenCodeOutput(''), /boş çıktı/);
  assert.throws(() => parseOpenCodeOutput('   \n  '), /boş çıktı/);
  assert.throws(() => parseOpenCodeOutput('{bozuk json'), /geçerli JSON değil/);
  assert.throws(() => parseOpenCodeOutput('sadece düz metin'), /geçerli JSON değil/);

  const direct = parseOpenCodeOutput('{"reply":"Selam","todos":[{"text":"Rapor yaz.","quote":"yaz"}],"memory":[],"title":"Test"}');
  const parsedDirect = parseResult(direct);
  assert.equal(parsedDirect.reply, 'Selam');
  assert.deepEqual(parsedDirect.todos, [{ text: 'Rapor yaz', quote: 'yaz' }]);

  const ndjson = [
    JSON.stringify({ type: 'step_start' }),
    JSON.stringify({ type: 'text', part: { type: 'text', text: '{"reply":"Tamam","todos":[],"memory":[],"title":null}' } }),
    JSON.stringify({ type: 'step_finish' }),
  ].join('\n');
  assert.equal(parseResult(parseOpenCodeOutput(ndjson)).reply, 'Tamam');

  const brokenInner = JSON.stringify({ type: 'text', part: { type: 'text', text: 'JSON olmayan cevap' } });
  assert.throws(() => parseOpenCodeOutput(brokenInner), /geçerli JSON yanıtı üretmedi/);

  const errEvent = JSON.stringify({ type: 'error', error: { message: 'Yetkisiz' } });
  assert.throws(() => parseOpenCodeOutput(errEvent), /Yetkisiz/);
});

test('runOpenCode: model doğrulama, kabuksuz çağrı ve fail-closed davranış', async () => {
  const baseAcc: ResolvedAccount = { id: 'o1', kind: 'opencode', label: 'Gemini Ultra', model: 'google/gemini-2.5-pro', base_url: null };

  const badSpawn = fakeSpawn('');
  await assert.rejects(() => runOpenCode({ ...baseAcc, model: '; rm -rf' }, 'merhaba', true, badSpawn.fn), /Geçersiz OpenCode model/);
  await assert.rejects(() => runOpenCode({ ...baseAcc, model: 'google/gemini 2.5' }, 'merhaba', true, badSpawn.fn), /Geçersiz OpenCode model/);
  assert.equal(badSpawn.calls.length, 0);

  const emptySpawn = fakeSpawn('', 0);
  await assert.rejects(() => runOpenCode(baseAcc, 'merhaba', true, emptySpawn.fn), /boş çıktı/);

  const ndjson = JSON.stringify({ type: 'text', part: { type: 'text', text: '{"reply":"Hazır","todos":[],"memory":[],"title":null}' } });
  const okSpawn = fakeSpawn(ndjson, 0);
  const raw = await runOpenCode(baseAcc, 'selam', true, okSpawn.fn);
  assert.equal(parseResult(raw).reply, 'Hazır');
  assert.equal(okSpawn.calls.length, 1);
  assert.equal(okSpawn.calls[0].opts.shell, false);
  assert.ok(String(okSpawn.calls[0].opts.cwd).endsWith('derinchat-opencode'));
  assert.ok(okSpawn.calls[0].args.includes('run'));
  assert.ok(okSpawn.calls[0].args.includes('--standalone'));
  assert.ok(okSpawn.calls[0].args.includes('google/gemini-2.5-pro'));
  assert.ok(okSpawn.calls[0].args.includes('json'));
  assert.ok(!okSpawn.calls[0].args.includes('--auto'));
  assert.equal(okSpawn.calls[0].stdin, 'selam');
});

test('opencodeStatus: girişli ve girişsiz durumlar', async () => {
  const noAuth = fakeSpawn('No authenticated integrations\n', 0);
  const r1 = await opencodeStatus(noAuth.fn);
  assert.equal(r1.ok, false);
  assert.match(r1.detail, /opencode auth login/);

  const withAuth = fakeSpawn('google (oauth)\n', 0);
  const r2 = await opencodeStatus(withAuth.fn);
  assert.equal(r2.ok, true);
  assert.match(r2.detail, /google/i);
});

test('chain: vertex ana hesap ve yedek davranışı', () => {
  const mk = (id: string, kind: Account['kind'], is_main: boolean, is_fallback: boolean): Account => ({
    id, kind, label: id, model: '', base_url: null, secret_enc: null, is_main, is_fallback,
  });

  // vertex ana + yedek yok -> hata (demo değil)
  const noFallback = chain([mk('v1', 'vertex', true, false)]);
  assert.deepEqual(noFallback, { ok: false, error: 'Bulut AI çalışmadı ve yedek hesap yok' });

  // vertex ana + codex yedek -> [codex]
  const codex = mk('c1', 'codex', false, true);
  const withCodex = chain([mk('v1', 'vertex', true, false), codex]);
  assert.equal(withCodex.ok, true);
  if (withCodex.ok) assert.deepEqual(withCodex.accounts, [codex]);

  // vertex yok -> eski davranış (ana + yedekler; hiç hesap yoksa demo)
  const openai = mk('o1', 'openai', true, false);
  const normal = chain([openai, codex]);
  assert.equal(normal.ok, true);
  if (normal.ok) assert.deepEqual(normal.accounts, [openai, codex]);

  const empty = chain([]);
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.accounts.length, 1);
    assert.equal(empty.accounts[0].kind, 'demo');
  }
});
