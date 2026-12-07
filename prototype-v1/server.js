// DerinChat sunucusu — tek Node süreci: API + canlı akış (SSE) + statik arayüz.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './src/db.js';
import { hashPassword, checkPassword, newToken, inviteCode, loadSecret, encrypt, decrypt } from './src/secure.js';
import { createMemory } from './src/memory.js';
import { createBrain } from './src/brain.js';
import { PRESETS, complete } from './src/providers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DERINCHAT_DATA || path.join(here, 'data');
const PORT = Number(process.env.PORT || 3000);

const db = openDb(DATA);
const secret = loadSecret(DATA);
const memory = createMemory(db, DATA);

// ---- Canlı akış: takım başına açık SSE bağlantıları
const streams = new Map();
function broadcast(teamId, event) {
  for (const res of streams.get(teamId) ?? []) res.write(`data: ${JSON.stringify(event)}\n\n`);
}
const brain = createBrain({ db, memory, secret, broadcast });

// ---- Yardımcılar
const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};
const fail = (res, code, message) => send(res, code, { error: message });

async function readJson(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 100_000) throw Object.assign(new Error('İstek çok büyük'), { code: 413 }); chunks.push(c); }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Geçersiz JSON'), { code: 400 }); }
}
const str = (v, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);
const sessionCookie = token => `dc_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 30}`;

const q = {
  userByEmail: db.prepare(`SELECT * FROM users WHERE email = ?`),
  userBySession: db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`),
  countUsers: db.prepare(`SELECT count(*) AS n FROM users`),
  addUser: db.prepare(`INSERT INTO users (name, email, pass_hash, is_admin) VALUES (?, ?, ?, ?)`),
  addSession: db.prepare(`INSERT INTO sessions (token, user_id) VALUES (?, ?)`),
  delSession: db.prepare(`DELETE FROM sessions WHERE token = ?`),
  team: db.prepare(`SELECT * FROM teams WHERE id = ?`),
  teamByCode: db.prepare(`SELECT * FROM teams WHERE invite_code = ?`),
  addTeam: db.prepare(`INSERT INTO teams (name, invite_code, captain_id) VALUES (?, ?, ?)`),
  setTeam: db.prepare(`UPDATE users SET team_id = ? WHERE id = ?`),
  members: db.prepare(`SELECT id, name, email FROM users WHERE team_id = ? ORDER BY name`),
  todos: db.prepare(`SELECT t.*, u.name AS author FROM todos t JOIN users u ON u.id = t.created_by WHERE t.team_id = ? ORDER BY t.done, t.id DESC`),
  todo: db.prepare(`SELECT * FROM todos WHERE id = ? AND team_id = ?`),
  addTodo: db.prepare(`INSERT INTO todos (team_id, text, source, created_by) VALUES (?, ?, 'manual', ?)`),
  setDone: db.prepare(`UPDATE todos SET done = ?, done_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END WHERE id = ?`),
  delTodo: db.prepare(`DELETE FROM todos WHERE id = ?`),
  aiMsgs: db.prepare(`SELECT id, role, content, meta, created_at FROM ai_messages WHERE user_id = ? ORDER BY id DESC LIMIT 100`),
  addAiMsg: db.prepare(`INSERT INTO ai_messages (user_id, team_id, role, content, meta) VALUES (?, ?, ?, ?, ?)`),
  teamMsgs: db.prepare(`SELECT m.id, m.user_id, m.content, m.meta, m.created_at, coalesce(u.name, 'DerinAI') AS who
                        FROM team_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND m.id > ? ORDER BY m.id DESC LIMIT 150`),
  addTeamMsg: db.prepare(`INSERT INTO team_messages (team_id, user_id, content, meta) VALUES (?, ?, ?, ?)`),
  providers: db.prepare(`SELECT id, kind, label, base_url, model, key_hint, is_main, created_at FROM providers WHERE team_id = ? ORDER BY id`),
  provider: db.prepare(`SELECT * FROM providers WHERE id = ? AND team_id = ?`),
  addProvider: db.prepare(`INSERT INTO providers (team_id, kind, label, base_url, model, api_key_enc, key_hint, is_main) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  clearMain: db.prepare(`UPDATE providers SET is_main = 0 WHERE team_id = ?`),
  setMain: db.prepare(`UPDATE providers SET is_main = 1 WHERE id = ?`),
  delProvider: db.prepare(`DELETE FROM providers WHERE id = ?`),
  note: db.prepare(`SELECT * FROM memory_notes WHERE id = ? AND team_id = ? AND status = 'active'`),
};

const isCaptain = (user, team) => Boolean(team && (team.captain_id === user.id || user.is_admin));

function login(res, userId) {
  const token = newToken();
  q.addSession.run(token, userId);
  return sessionCookie(token);
}

function todoView(t, user, team) {
  const canSeeAuthor = isCaptain(user, team) || t.created_by === user.id;
  return { id: t.id, text: t.text, raw_text: canSeeAuthor ? t.raw_text : null, source: t.source, done: !!t.done,
    created_at: t.created_at, mine: t.created_by === user.id, author: canSeeAuthor ? t.author : null };
}

// ---- API
async function api(req, res, url) {
  const p = url.pathname; const m = req.method;

  if (p === '/api/register' && m === 'POST') {
    const b = await readJson(req);
    const name = str(b.name, 60), email = str(b.email, 120).toLowerCase(), pw = typeof b.password === 'string' ? b.password : '';
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || pw.length < 6) return fail(res, 400, 'Ad, geçerli e-posta ve en az 6 karakterli şifre gerekli.');
    if (q.userByEmail.get(email)) return fail(res, 409, 'Bu e-posta zaten kayıtlı.');
    const first = q.countUsers.get().n === 0; // ilk kayıt olan kişi sistem yöneticisi
    const { lastInsertRowid } = q.addUser.run(name, email, hashPassword(pw), first ? 1 : 0);
    return send(res, 200, { ok: true }, { 'set-cookie': login(res, Number(lastInsertRowid)) });
  }
  if (p === '/api/login' && m === 'POST') {
    const b = await readJson(req);
    const u = q.userByEmail.get(str(b.email, 120).toLowerCase());
    if (!u || !checkPassword(String(b.password ?? ''), u.pass_hash)) return fail(res, 401, 'E-posta ya da şifre yanlış.');
    return send(res, 200, { ok: true }, { 'set-cookie': login(res, u.id) });
  }

  const token = cookie(req, 'dc_session');
  const user = token ? q.userBySession.get(token) : null;
  if (!user) return fail(res, 401, 'Giriş yapmalısın.');
  const team = user.team_id ? q.team.get(user.team_id) : null;

  if (p === '/api/logout' && m === 'POST') { q.delSession.run(token); return send(res, 200, { ok: true }, { 'set-cookie': 'dc_session=; Path=/; Max-Age=0' }); }

  if (p === '/api/me' && m === 'GET') {
    const captain = isCaptain(user, team);
    return send(res, 200, {
      user: { id: user.id, name: user.name, email: user.email, is_admin: !!user.is_admin },
      team: team && { id: team.id, name: team.name, captain_id: team.captain_id, invite_code: captain ? team.invite_code : null },
      captain, members: team ? q.members.all(team.id) : [],
    });
  }
  if (p === '/api/team' && m === 'POST') {
    if (team) return fail(res, 400, 'Zaten bir takımdasın.');
    const name = str((await readJson(req)).name, 60);
    if (!name) return fail(res, 400, 'Takım adı gerekli.');
    const { lastInsertRowid } = q.addTeam.run(name, inviteCode(), user.id);
    q.setTeam.run(Number(lastInsertRowid), user.id);
    memory.ensureCore(Number(lastInsertRowid), name, user);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/team/join' && m === 'POST') {
    if (team) return fail(res, 400, 'Zaten bir takımdasın.');
    const t = q.teamByCode.get(str((await readJson(req)).code, 20).toUpperCase());
    if (!t) return fail(res, 404, 'Bu davet kodu bulunamadı.');
    q.setTeam.run(t.id, user.id);
    memory.ensureCore(t.id, t.name, user);
    broadcast(t.id, { type: 'members' });
    return send(res, 200, { ok: true });
  }

  if (!team) return fail(res, 403, 'Önce bir takım kur ya da davet koduyla katıl.');

  // Canlı akış
  if (p === '/api/stream' && m === 'GET') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': bağlandı\n\n');
    if (!streams.has(team.id)) streams.set(team.id, new Set());
    streams.get(team.id).add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => { clearInterval(ping); streams.get(team.id)?.delete(res); });
    return;
  }

  // Todo'lar
  if (p === '/api/todos' && m === 'GET') return send(res, 200, q.todos.all(team.id).map(t => todoView(t, user, team)));
  if (p === '/api/todos' && m === 'POST') {
    const text = str((await readJson(req)).text, 200);
    if (!text) return fail(res, 400, 'Boş todo eklenemez.');
    q.addTodo.run(team.id, text, user.id); broadcast(team.id, { type: 'todos' });
    return send(res, 200, { ok: true });
  }
  const tm = p.match(/^\/api\/todos\/(\d+)$/);
  if (tm) {
    const t = q.todo.get(Number(tm[1]), team.id);
    if (!t) return fail(res, 404, 'Todo bulunamadı.');
    if (t.created_by !== user.id) return fail(res, 403, 'Yalnızca kendi todo\'larını değiştirebilirsin.');
    if (m === 'PATCH') { const done = (await readJson(req)).done ? 1 : 0; q.setDone.run(done, done, t.id); }
    else if (m === 'DELETE') q.delTodo.run(t.id);
    else return fail(res, 405, 'Desteklenmeyen işlem.');
    broadcast(team.id, { type: 'todos' });
    return send(res, 200, { ok: true });
  }

  // DerinAI ile özel sohbet
  if (p === '/api/ai/messages' && m === 'GET') return send(res, 200, q.aiMsgs.all(user.id).reverse().map(x => ({ ...x, meta: x.meta && JSON.parse(x.meta) })));
  if (p === '/api/ai/messages' && m === 'POST') {
    const text = str((await readJson(req)).text);
    if (!text) return fail(res, 400, 'Boş mesaj.');
    const out = await brain.chat(team, user, text);  // geçmişi bu mesajdan önce okur
    q.addAiMsg.run(user.id, team.id, 'user', text, null);
    const meta = { added: out.added, provider: out.provider, error: !!out.error };
    q.addAiMsg.run(user.id, team.id, 'assistant', out.reply, JSON.stringify(meta));
    brain.maybeSummarize(team, user);
    return send(res, 200, { reply: out.reply, meta });
  }

  // Takım sohbeti
  if (p === '/api/team/messages' && m === 'GET') {
    const after = Number(url.searchParams.get('after') || 0);
    return send(res, 200, q.teamMsgs.all(team.id, after).reverse().map(x => ({ ...x, meta: x.meta && JSON.parse(x.meta) })));
  }
  if (p === '/api/team/messages' && m === 'POST') {
    const text = str((await readJson(req)).text);
    if (!text) return fail(res, 400, 'Boş mesaj.');
    q.addTeamMsg.run(team.id, user.id, text, null);
    broadcast(team.id, { type: 'team_message' });
    if (/(^|\s)@derinai\b/i.test(text)) {
      broadcast(team.id, { type: 'ai_typing', on: true });
      brain.teamCall(team, user, text).then(out => {
        q.addTeamMsg.run(team.id, null, out.reply, JSON.stringify({ added: out.added, provider: out.provider, for: user.name, error: !!out.error }));
      }).finally(() => { broadcast(team.id, { type: 'ai_typing', on: false }); broadcast(team.id, { type: 'team_message' }); });
    }
    return send(res, 200, { ok: true });
  }

  // Hafıza (görüntüle / unut)
  if (p === '/api/memory' && m === 'GET') {
    const notes = memory.list(team.id).filter(n => n.user_id === null || n.user_id === user.id || isCaptain(user, team));
    return send(res, 200, notes.map(n => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, tags: JSON.parse(n.tags),
      links: JSON.parse(n.links), owner: n.owner_name, updated_at: n.updated_at, mine: n.user_id === user.id })));
  }
  const mm = p.match(/^\/api\/memory\/(\d+)$/);
  if (mm && m === 'DELETE') {
    const n = q.note.get(Number(mm[1]), team.id);
    if (!n) return fail(res, 404, 'Not bulunamadı.');
    if (!(isCaptain(user, team) || n.user_id === user.id)) return fail(res, 403, 'Bu notu silme yetkin yok.');
    memory.forget(team.id, n.user_id, n.title);
    memory.syncVault(team.id);
    return send(res, 200, { ok: true });
  }

  // AI sağlayıcıları — yalnızca kaptan ya da sistem yöneticisi
  if (p.startsWith('/api/providers') || p === '/api/presets') {
    if (!isCaptain(user, team)) return fail(res, 403, 'AI ayarlarını yalnızca takım kaptanı değiştirebilir.');
    if (p === '/api/presets') return send(res, 200, PRESETS);
    if (p === '/api/providers' && m === 'GET') return send(res, 200, q.providers.all(team.id));
    if (p === '/api/providers' && m === 'POST') {
      const b = await readJson(req);
      const preset = PRESETS[b.preset];
      if (!preset) return fail(res, 400, 'Bilinmeyen sağlayıcı.');
      const key = str(b.api_key, 400);
      if (preset.kind === 'anthropic' && !key) return fail(res, 400, 'API anahtarı gerekli.');
      const model = str(b.model, 100) || preset.model;
      const baseUrl = preset.kind === 'openai_compat' ? (str(b.base_url, 300) || preset.base_url) : null;
      const first = q.providers.all(team.id).length === 0;
      q.addProvider.run(team.id, preset.kind, str(b.label, 60) || preset.label, baseUrl, model,
        key ? encrypt(secret, key) : null, key ? `…${key.slice(-4)}` : null, first ? 1 : 0);
      return send(res, 200, { ok: true });
    }
    const pm = p.match(/^\/api\/providers\/(\d+)(\/main|\/test)?$/);
    const prov = pm && q.provider.get(Number(pm[1]), team.id);
    if (!prov) return fail(res, 404, 'Sağlayıcı bulunamadı.');
    if (pm[2] === '/main' && m === 'POST') { q.clearMain.run(team.id); q.setMain.run(prov.id); return send(res, 200, { ok: true }); }
    if (pm[2] === '/test' && m === 'POST') {
      const pv = { ...prov, apiKey: prov.api_key_enc ? decrypt(secret, prov.api_key_enc) : undefined };
      try {
        const reply = await complete(pv, { system: 'Kısa cevap ver.', messages: [{ role: 'user', content: 'Sadece "bağlantı tamam" yaz.' }], maxTokens: 2000 });
        return send(res, 200, { ok: true, reply: reply.slice(0, 200) });
      } catch (err) { return send(res, 200, { ok: false, error: err.message }); }
    }
    if (!pm[2] && m === 'DELETE') { q.delProvider.run(prov.id); return send(res, 200, { ok: true }); }
  }

  return fail(res, 404, 'Böyle bir uç yok.');
}

// ---- Statik dosyalar
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const PUBLIC = path.join(here, 'public');
function serveStatic(res, pathname) {
  const file = path.normalize(path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(200, { 'content-type': TYPES['.html'] });
    return fs.createReadStream(path.join(PUBLIC, 'index.html')).pipe(res);
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(res, url.pathname);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) fail(res, err.code && Number.isInteger(err.code) ? err.code : 500, err.message || 'Sunucu hatası');
  }
});

server.listen(PORT, () => console.log(`DerinChat çalışıyor: http://localhost:${PORT}`));
