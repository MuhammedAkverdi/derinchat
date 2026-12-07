// DerinAI'ın tek işi: cevap ver + mesajdaki işleri düzgün todo'ya çevir + kalıcı bilgiyi hafızaya yaz.
// Hangi model olursa olsun aynı sözleşme: model JSON döndürür, uygulama doğrular ve kaydeder.
import { complete, PRESETS } from './providers.js';
import { decrypt } from './secure.js';

const SYSTEM = `Sen DerinAI'sın: DerinChat adlı takım uygulamasının yardımcısısın. Türkçe, kısa ve samimi konuşursun.

Görevlerin:
1. Kullanıcıya doğal bir cevap ver.
2. Kullanıcının mesajında yapılacak bir iş varsa (niyet, görev, hatırlatma, "lazım/gerek/yapmalıyız" gibi) onu todo'ya çevir:
   - Kısa, net, emir kipinde bir cümle yaz (en fazla 80 karakter). Örnek: "yarın giriş ekranına bi bakmam lazım galiba" → "Giriş ekranını gözden geçir".
   - Dolgu kelimeleri at; isim, tarih ve sayıları koru ("yarın", "cuma", "3 tane" gibi).
   - "AÇIK TODO'LAR" listesinde aynısı varsa tekrar ekleme.
   - İş yoksa todos boş liste olsun. Soru sormak, sohbet etmek iş değildir.
3. Kalıcı ve işe yarar bir bilgi öğrendiysen (tercih, karar, proje bilgisi, kimin ne iş yaptığı) hafızaya yaz.
   Önemsiz ayrıntıyı yazma. Var olan bir notu değiştirmek için aynı başlıkla "update" kullan.
   Kullanıcı bir şeyi unutmanı isterse "forget" kullan.

Bağlamdaki "Çekirdek hafıza" ve "İlgili notlar" senin uzun süreli hafızandır; ona güvenerek konuş ama uydurma.

Cevabını YALNIZCA şu biçimde, geçerli bir JSON nesnesi olarak ver, başka hiçbir şey yazma:
{"reply": "kullanıcıya cevap",
 "todos": [{"text": "düzgün todo cümlesi", "quote": "mesajdaki orijinal cümle"}],
 "memory": [{"op": "add|update|forget", "kind": "fact|preference|decision|project|person", "title": "kısa başlık", "body": "not", "tags": ["etiket"], "links": ["ilgili not başlığı"]}]}`;

const SUMMARY_SYSTEM = `Sen bir sohbet özetleyicisisin. Eski özeti ve yeni mesajları birleştirip en fazla 25 maddelik,
güncel bir Türkçe özet yaz: kullanıcının neyle uğraştığı, aldığı kararlar, bekleyen konular. Sadece maddeleri yaz ("- " ile).`;

export function createBrain({ db, memory, secret, broadcast }) {
  const q = {
    main: db.prepare(`SELECT * FROM providers WHERE team_id = ? AND is_main = 1 LIMIT 1`),
    openTodos: db.prepare(`SELECT id, text FROM todos WHERE team_id = ? AND done = 0 ORDER BY id DESC LIMIT 40`),
    addTodo: db.prepare(`INSERT INTO todos (team_id, text, raw_text, source, created_by) VALUES (?, ?, ?, ?, ?)`),
    aiHistory: db.prepare(`SELECT role, content FROM ai_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?`),
    aiCount: db.prepare(`SELECT count(*) AS n FROM ai_messages WHERE user_id = ? AND role = 'user'`),
    teamHistory: db.prepare(`SELECT m.content, coalesce(u.name, 'DerinAI') AS who FROM team_messages m
                             LEFT JOIN users u ON u.id = m.user_id WHERE m.team_id = ? ORDER BY m.id DESC LIMIT ?`),
  };

  function providerFor(teamId) {
    const row = q.main.get(teamId);
    if (!row) return { ...PRESETS.demo, label: PRESETS.demo.label };
    return { ...row, apiKey: row.api_key_enc ? decrypt(secret, row.api_key_enc) : undefined };
  }

  function buildUserTurn(team, user, text, extra = '') {
    const open = q.openTodos.all(team.id);
    return [
      `BAĞLAM (uzun süreli hafıza):\n${memory.contextPacket(team.id, user.id, text)}`,
      `AÇIK TODO'LAR:\n${open.length ? open.map(t => `- ${t.text}`).join('\n') : '(yok)'}`,
      extra,
      `KULLANICI MESAJI (${user.name}):\n${text}`,
    ].filter(Boolean).join('\n\n');
  }

  // Sağlayıcılar art arda aynı rolü sevmez: sırayı user/assistant olarak düzelt
  function alternate(msgs) {
    const out = [];
    for (const m of msgs) {
      if (out.length && out.at(-1).role === m.role) out.at(-1).content += `\n\n${m.content}`;
      else out.push({ role: m.role, content: m.content });
    }
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }

  async function think(team, user, messages) {
    const provider = providerFor(team.id);
    try {
      const raw = await complete(provider, { system: SYSTEM, messages: alternate(messages), json: true });
      return { ...parseReply(raw), provider: provider.label };
    } catch (err) {
      console.error('[derinai]', err.message);
      // Hata olursa hiçbir todo ya da hafıza yazılmaz (güvenli tarafta kal)
      return { reply: `AI'a ulaşamadım: ${err.message}`, todos: [], memory: [], provider: provider.label, error: true };
    }
  }

  function saveTodos(team, user, todos, source) {
    const open = q.openTodos.all(team.id).map(t => norm(t.text));
    const added = [];
    for (const t of todos) {
      if (open.includes(norm(t.text))) continue;
      const { lastInsertRowid } = q.addTodo.run(team.id, t.text, t.quote || null, source, user.id);
      open.push(norm(t.text));
      added.push({ id: Number(lastInsertRowid), text: t.text });
    }
    if (added.length) broadcast(team.id, { type: 'todos' });
    return added;
  }

  /** Kişinin DerinAI ile özel sohbeti */
  async function chat(team, user, text) {
    const history = q.aiHistory.all(user.id, 12).reverse();
    const summary = memory.getSummary(team.id, user);
    const extra = summary ? `ÖNCEKİ SOHBETLERİN ÖZETİ:\n${summary}` : '';
    const out = await think(team, user, [...history, { role: 'user', content: buildUserTurn(team, user, text, extra) }]);
    const added = out.error ? [] : saveTodos(team, user, out.todos, 'ai_chat');
    if (!out.error) memory.applyOps(team.id, user.id, out.memory, `ai_chat:${user.id}`);
    return { ...out, added };
  }

  /** Takım sohbetinde @derinai ile çağrılınca */
  async function teamCall(team, user, text) {
    const lines = q.teamHistory.all(team.id, 20).reverse().map(m => `${m.who}: ${m.content}`).join('\n');
    const extra = `TAKIM SOHBETİNİN SON MESAJLARI:\n${lines}\n\nNot: ${user.name} seni @derinai ile çağırdı. Sadece bu mesaja cevap ver.`;
    const out = await think(team, user, [{ role: 'user', content: buildUserTurn(team, user, text, extra) }]);
    const added = out.error ? [] : saveTodos(team, user, out.todos, 'team_chat');
    if (!out.error) memory.applyOps(team.id, user.id, out.memory, `team_chat:${user.id}`);
    return { ...out, added };
  }

  /** Her 8 kullanıcı mesajında bir devir notunu (sohbet özeti) tazeler. Arka planda çalışır. */
  async function maybeSummarize(team, user) {
    const { n } = q.aiCount.get(user.id);
    if (n === 0 || n % 8 !== 0) return;
    const provider = providerFor(team.id);
    if (provider.kind === 'demo') return;
    const recent = q.aiHistory.all(user.id, 16).reverse().map(m => `${m.role === 'user' ? user.name : 'DerinAI'}: ${m.content}`).join('\n');
    try {
      const text = await complete(provider, { system: SUMMARY_SYSTEM, maxTokens: 4000,
        messages: [{ role: 'user', content: `ESKİ ÖZET:\n${memory.getSummary(team.id, user) || '(yok)'}\n\nYENİ MESAJLAR:\n${recent}` }] });
      if (text.trim()) memory.setSummary(team.id, user, text.trim());
    } catch (err) { console.error('[özet]', err.message); }
  }

  return { chat, teamCall, maybeSummarize, providerFor };
}

const norm = s => String(s).toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Model çıktısını güvenli biçimde ayrıştırır; JSON değilse metni cevap sayar, todo eklemez. */
export function parseReply(raw) {
  let obj = null;
  const text = String(raw ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  try { obj = JSON.parse(text); } catch {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a !== -1 && b > a) { try { obj = JSON.parse(text.slice(a, b + 1)); } catch { obj = null; } }
  }
  if (!obj || typeof obj !== 'object') return { reply: text || '…', todos: [], memory: [] };
  const todos = (Array.isArray(obj.todos) ? obj.todos : [])
    .map(t => (typeof t === 'string' ? { text: t } : t))
    .filter(t => t && typeof t.text === 'string' && t.text.trim().length >= 3)
    .map(t => ({ text: t.text.trim().slice(0, 200), quote: typeof t.quote === 'string' ? t.quote.slice(0, 500) : null }))
    .slice(0, 10);
  return { reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '…', todos, memory: Array.isArray(obj.memory) ? obj.memory : [] };
}
