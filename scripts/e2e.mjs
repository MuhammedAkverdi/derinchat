// Uçtan uca test (gerçek Supabase projesine karşı). Kullanım:
//   node scripts/e2e.mjs setup      → takım + köprü jetonu (jetonu scripts/bridge-token.local'a yazar)
//   node scripts/e2e.mjs run        → köprü çalışırken: AI sohbeti, @derinai, todo, yetki kontrolleri
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../packages/core/src/env.ts';

const users = JSON.parse(fs.readFileSync(new URL('./test-users.local', import.meta.url), 'utf8'));
const tokenFile = new URL('./bridge-token.local', import.meta.url);
const TAG = 'Proje-' + Math.random().toString(36).slice(2, 6).toUpperCase();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function login(u) {
  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await db.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw new Error(`${u.email}: ${error.message}`);
  return { db, id: data.user.id, name: u.name };
}
const ok = (label, v = '') => console.log(`✔ ${label}${v ? ` — ${v}` : ''}`);

const cap = await login(users[0]);
const mem = await login(users[1]);
const mode = process.argv[2] ?? 'run';

if (mode === 'setup') {
  let { data: tm } = await cap.db.from('team_members').select('team_id').eq('user_id', cap.id);
  let teamId = tm?.[0]?.team_id;
  if (!teamId) { const r = await cap.db.rpc('create_team', { team_name: 'DerinMavi Test' }); if (r.error) throw r.error; teamId = r.data; }
  ok('takım', teamId);
  const { data: team } = await cap.db.from('teams').select('*').eq('id', teamId).single();
  const j = await mem.db.rpc('join_team', { code: team.invite_code }); if (j.error) throw j.error;
  ok('üye davet koduyla katıldı');
  const tok = await cap.db.rpc('create_bridge', { t: teamId, bridge_name: 'Test köprüsü' }); if (tok.error) throw tok.error;
  fs.writeFileSync(tokenFile, tok.data);
  // üye köprü oluşturamaz
  const bad = await mem.db.rpc('create_bridge', { t: teamId, bridge_name: 'x' });
  assert.ok(bad.error, 'üye köprü oluşturabilmemeli'); ok('üye köprü oluşturamıyor');
  // üye jeton özetini göremez, kaptan köprüyü görür ama özet sütununu göremez
  const leak = await cap.db.from('bridges').select('token_hash');
  assert.ok(leak.error, 'token_hash okunamamalı'); ok('jeton özeti istemciye kapalı');
  process.exit(0);
}

// ---------- run
const { data: tm } = await cap.db.from('team_members').select('team_id').eq('user_id', cap.id);
const teamId = tm[0].team_id;
const { data: ch } = await cap.db.from('channels').select('*').eq('team_id', teamId).eq('name', 'genel').single();

async function waitFor(fn, label, ms = 180_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(1500); }
  throw new Error(`Zaman aşımı: ${label}`);
}

// 1) Kişisel AI sohbeti
const { data: conv } = await cap.db.from('conversations').insert({ team_id: teamId, user_id: cap.id }).select().single();
const t0 = Date.now();
const ins = await cap.db.from('ai_messages').insert({ conversation_id: conv.id, team_id: teamId, user_id: cap.id, role: 'user',
  content: `Selam! Yarın ${TAG} raporunun taslağına bi bakmam lazım galiba. Bir de veritabanı olarak Supabase kullanmaya karar verdik, bunu aklında tut.` }).select().single();
if (ins.error) throw ins.error;
const reply = await waitFor(async () => {
  const { data } = await cap.db.from('ai_messages').select('*').eq('conversation_id', conv.id).eq('role', 'assistant');
  return data?.[0];
}, 'AI cevabı');
ok('AI cevap verdi', `${((Date.now() - t0) / 1000).toFixed(1)} sn, ${reply.meta.provider}: "${reply.content.slice(0, 90)}"`);
assert.ok(!reply.meta.error, `AI hata döndü: ${reply.content}`);
assert.ok(reply.meta.added?.length >= 1, 'en az bir todo eklenmeliydi');
ok('todo eklendi', reply.meta.added.map(a => a.text).join(' | '));
const { data: convAfter } = await cap.db.from('conversations').select('title').eq('id', conv.id).single();
ok('sohbet başlığı', convAfter.title);
const { data: notes } = await cap.db.from('memory_notes').select('kind,title,body').eq('team_id', teamId).eq('status', 'active');
ok('hafıza notları', notes.map(n => `${n.kind}:${n.title}`).join(', '));

// 2) Yetkiler
const capTodo = reply.meta.added[0].id;
const { data: memAuthors } = await mem.db.from('todo_authors').select('*').eq('todo_id', capTodo);
assert.equal(memAuthors.length, 0); ok('üye, kaptanın todo\'sunu kimin eklediğini göremiyor');
const { data: capAuthors } = await cap.db.from('todo_authors').select('*').eq('todo_id', capTodo);
assert.equal(capAuthors.length, 1); ok('kaptan ekleyeni görüyor');
const upd = await mem.db.from('todos').update({ done: true }).eq('id', capTodo).select();
assert.equal(upd.data?.length ?? 0, 0); ok('üye başkasının todo\'sunu işaretleyemiyor');
const del = await mem.db.from('todos').delete().eq('id', capTodo).select();
assert.equal(del.data?.length ?? 0, 0); ok('üye başkasının todo\'sunu silemiyor');
const { data: memSees } = await mem.db.from('ai_messages').select('id').eq('conversation_id', conv.id);
assert.equal(memSees.length, 0); ok('üye kaptanın özel AI sohbetini göremiyor');

// 3) Takım sohbeti + @derinai (üye çağırıyor)
const m1 = await mem.db.from('channel_messages').insert({ channel_id: ch.id, team_id: teamId, user_id: mem.id, content: 'Selam ekip, ben de geldim.' }).select().single();
if (m1.error) throw m1.error;
const m2 = await mem.db.from('channel_messages').insert({ channel_id: ch.id, team_id: teamId, user_id: mem.id,
  content: `@derinai ${TAG} logo dosyalarını cuma gününe kadar drive a yüklemem lazım, listeye ekler misin?` }).select().single();
const aiMsg = await waitFor(async () => {
  const { data } = await cap.db.from('channel_messages').select('*').eq('channel_id', ch.id).is('user_id', null).gt('created_at', m2.data.created_at);
  return data?.[0];
}, '@derinai cevabı');
ok('@derinai cevap verdi', `"${aiMsg.content.slice(0, 90)}"`);
assert.ok(aiMsg.meta.added?.length >= 1, '@derinai todo eklemeliydi');
const memTodo = aiMsg.meta.added[0].id;
const own = await mem.db.from('todos').update({ done: true }).eq('id', memTodo).select();
assert.equal(own.data?.length, 1); ok('üye kendi todo\'sunu işaretleyebiliyor');
const { data: memOwnAuthor } = await mem.db.from('todo_authors').select('*').eq('todo_id', memTodo);
assert.equal(memOwnAuthor.length, 1); ok('üye kendi eklediğini görüyor');

// 4) Elle todo + atama + kaptan silme yetkisi yok (yalnızca ekleyen)
const add = await mem.db.rpc('add_todo', { t: teamId, todo_text: 'Test: elle eklenen todo', assignee: cap.id });
if (add.error) throw add.error;
const capToggle = await cap.db.from('todos').update({ done: true }).eq('id', add.data).select();
assert.equal(capToggle.data?.length, 1); ok('atanan kişi (kaptan) todo\'yu işaretleyebiliyor');
await mem.db.from('todos').delete().eq('id', add.data);

console.log('\nTüm uçtan uca kontroller geçti.');
