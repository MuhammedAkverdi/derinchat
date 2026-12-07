// DerinChat hafızası — modelden bağımsız. Tasarım ve dersler: HAFIZA.md
//
// Katmanlar:
//  1. Çekirdek (core): her istekte modele giden kısa notlar — takım profili + kişi kartı.
//  2. Devir notu (summary): kişi başına kayan sohbet özeti, en fazla ~40 satır.
//  3. Arşiv (fact/decision/preference/project/person): FTS5 ile mesaja göre aranıp çağrılır.
// Kurallar:
//  - Not silinmez, yerine yenisi yazılır (supersedes); "unut" = status 'forgotten'.
//  - Her not başlık + gövde + [[bağlantılar]] + etiket: data/vault altına Obsidian kasası olarak yansıtılır.
import fs from 'node:fs';
import path from 'node:path';

const KINDS = new Set(['core', 'person', 'fact', 'preference', 'decision', 'project', 'summary']);
const MAX_BODY = 1500;
const MAX_SUMMARY_LINES = 40;

export function createMemory(db, dataDir) {
  const vaultRoot = path.join(dataDir, 'vault');

  const q = {
    byTitle: db.prepare(`SELECT * FROM memory_notes WHERE team_id = ? AND status = 'active' AND lower(title) = lower(?)
                         AND (user_id IS ? OR user_id IS NULL) ORDER BY user_id DESC LIMIT 1`),
    insert: db.prepare(`INSERT INTO memory_notes (team_id, user_id, kind, title, body, tags, links, supersedes, source, created_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    setStatus: db.prepare(`UPDATE memory_notes SET status = ?, updated_at = datetime('now') WHERE id = ?`),
    ftsIns: db.prepare(`INSERT INTO memory_fts (rowid, title, body, tags) VALUES (?, ?, ?, ?)`),
    ftsDel: db.prepare(`DELETE FROM memory_fts WHERE rowid = ?`),
    core: db.prepare(`SELECT * FROM memory_notes WHERE team_id = ? AND status = 'active'
                      AND ((kind = 'core' AND user_id IS NULL) OR (kind IN ('person','summary') AND user_id = ?))
                      ORDER BY kind`),
    search: db.prepare(`SELECT n.* FROM memory_fts f JOIN memory_notes n ON n.id = f.rowid
                        WHERE memory_fts MATCH ? AND n.team_id = ? AND n.status = 'active'
                        AND n.kind NOT IN ('core','summary') AND (n.user_id IS NULL OR n.user_id = ?)
                        ORDER BY bm25(memory_fts) LIMIT ?`),
    recent: db.prepare(`SELECT * FROM memory_notes WHERE team_id = ? AND status = 'active' AND kind NOT IN ('core','summary')
                        AND (user_id IS NULL OR user_id = ?) ORDER BY updated_at DESC LIMIT ?`),
    list: db.prepare(`SELECT n.*, u.name AS owner_name FROM memory_notes n LEFT JOIN users u ON u.id = n.user_id
                      WHERE n.team_id = ? AND n.status = 'active' ORDER BY n.kind, n.title`),
    allTeam: db.prepare(`SELECT * FROM memory_notes WHERE team_id = ? ORDER BY id`),
  };

  /** Yeni not yaz ya da aynı başlıklı notun yerine geç. */
  function write(teamId, userId, { kind, title, body, tags = [], links = [] }, source, createdBy) {
    kind = KINDS.has(kind) ? kind : 'fact';
    title = String(title || '').trim().slice(0, 120);
    body = String(body || '').trim();
    if (!title || !body) return null;
    if (kind === 'summary') body = body.split('\n').slice(-MAX_SUMMARY_LINES).join('\n');
    body = body.slice(0, MAX_BODY);
    // Kişiye özel türler o kişiye, gerisi takıma ait
    const owner = (kind === 'person' || kind === 'summary' || kind === 'preference') ? userId : null;
    const old = q.byTitle.get(teamId, title, owner);
    if (old && old.body === body) return old.id;
    if (old) { q.setStatus.run('superseded', old.id); q.ftsDel.run(old.id); }
    const cleanTags = [...new Set((tags || []).map(t => String(t).replace(/^#/, '').trim()).filter(Boolean))].slice(0, 8);
    const cleanLinks = [...new Set((links || []).map(l => String(l).trim()).filter(Boolean))].slice(0, 12);
    const { lastInsertRowid: id } = q.insert.run(teamId, owner, kind, title, body,
      JSON.stringify(cleanTags), JSON.stringify(cleanLinks), old?.id ?? null, source ?? null, createdBy ?? null);
    q.ftsIns.run(id, title, body, cleanTags.join(' '));
    return Number(id);
  }

  function forget(teamId, userId, title) {
    const old = q.byTitle.get(teamId, title, userId);
    if (!old) return false;
    q.setStatus.run('forgotten', old.id); q.ftsDel.run(old.id);
    return true;
  }

  /** Modelin döndürdüğü hafıza işlemlerini uygular. Geçersiz olanları sessizce atlar. */
  function applyOps(teamId, userId, ops, source) {
    let changed = 0;
    for (const op of Array.isArray(ops) ? ops.slice(0, 5) : []) {
      if (!op || typeof op !== 'object') continue;
      if (op.op === 'forget' && op.title) { if (forget(teamId, userId, op.title)) changed++; continue; }
      if ((op.op === 'add' || op.op === 'update') && op.kind !== 'summary' && op.kind !== 'core') {
        if (write(teamId, userId, op, source, userId)) changed++;
      }
    }
    if (changed) syncVault(teamId);
    return changed;
  }

  /** Mesaja göre ilgili notları getirir (FTS); hiç eşleşme yoksa en yeni notlar. */
  function recall(teamId, userId, text, k = 6) {
    const words = String(text).toLocaleLowerCase('tr').match(/[\p{L}\p{N}]{3,}/gu) || [];
    const uniq = [...new Set(words)].slice(0, 12);
    let hits = [];
    if (uniq.length) {
      try { hits = q.search.all(uniq.map(w => `"${w}"*`).join(' OR '), teamId, userId, k); } catch { hits = []; }
    }
    return hits.length ? hits : q.recent.all(teamId, userId, Math.min(k, 3));
  }

  /** Her isteğin başına giden "bağlam paketi" — orkestrasyondaki tek okumalık lider paketi gibi. */
  function contextPacket(teamId, userId, text) {
    const core = q.core.all(teamId, userId);
    const related = recall(teamId, userId, text);
    const fmt = n => `### ${n.title} (${n.kind})\n${n.body}` +
      (JSON.parse(n.links).length ? `\nBağlantılar: ${JSON.parse(n.links).map(l => `[[${l}]]`).join(' ')}` : '');
    return [
      core.length ? `## Çekirdek hafıza\n${core.map(fmt).join('\n\n')}` : '',
      related.length ? `## İlgili notlar\n${related.map(fmt).join('\n\n')}` : '',
    ].filter(Boolean).join('\n\n') || '(Henüz hafıza notu yok.)';
  }

  function ensureCore(teamId, teamName, user) {
    if (!q.byTitle.get(teamId, 'Takım profili', null))
      write(teamId, null, { kind: 'core', title: 'Takım profili', body: `Takımın adı: ${teamName}.`, tags: ['takım'] }, 'sistem', user.id);
    if (!q.byTitle.get(teamId, `Kişi: ${user.name}`, user.id))
      write(teamId, user.id, { kind: 'person', title: `Kişi: ${user.name}`, body: `${user.name} takımın üyesi.`, links: ['Takım profili'] }, 'sistem', user.id);
    syncVault(teamId);
  }

  const setSummary = (teamId, user, body) => { write(teamId, user.id, { kind: 'summary', title: `Sohbet özeti: ${user.name}`, body, links: [`Kişi: ${user.name}`] }, 'özet', user.id); syncVault(teamId); };
  const getSummary = (teamId, user) => q.byTitle.get(teamId, `Sohbet özeti: ${user.name}`, user.id)?.body ?? '';

  /** Takımın hafızasını Obsidian kasası olarak diske yansıtır: data/vault/takim-<id>/ */
  function syncVault(teamId) {
    const dir = path.join(vaultRoot, `takim-${teamId}`);
    fs.rmSync(dir, { recursive: true, force: true });
    const notes = q.allTeam.all(teamId);
    const active = notes.filter(n => n.status === 'active');
    const slug = t => t.replace(/[\\/:*?"<>|#^[\]]/g, '-').slice(0, 100);
    for (const n of notes) {
      const backlinks = active.filter(o => JSON.parse(o.links).some(l => l.toLowerCase() === n.title.toLowerCase())).map(o => o.title);
      const md = [
        '---',
        `id: ${n.id}`, `tur: ${n.kind}`, `durum: ${n.status}`,
        `etiketler: [${JSON.parse(n.tags).join(', ')}]`,
        n.supersedes ? `yerine_gecti: ${n.supersedes}` : null,
        `olusturuldu: ${n.created_at}`, `kaynak: ${n.source ?? ''}`,
        '---', '', `# ${n.title}`, '', n.body, '',
        JSON.parse(n.links).length ? `Bağlantılar: ${JSON.parse(n.links).map(l => `[[${l}]]`).join(' ')}` : null,
        backlinks.length ? `Geri bağlantılar: ${backlinks.map(l => `[[${l}]]`).join(' ')}` : null,
      ].filter(x => x !== null).join('\n');
      const sub = n.status === 'active' ? n.kind : path.join('_arsiv', n.kind);
      fs.mkdirSync(path.join(dir, sub), { recursive: true });
      fs.writeFileSync(path.join(dir, sub, `${slug(n.title)}${n.status === 'active' ? '' : `.${n.id}`}.md`), md + '\n');
    }
  }

  return { write, forget, applyOps, recall, contextPacket, ensureCore, setSummary, getSummary, list: teamId => q.list.all(teamId), syncVault };
}
