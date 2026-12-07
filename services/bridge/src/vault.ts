// Takımın hafızasını Obsidian kasası olarak diske yazar: ~/DerinChat-Hafiza/<takım>/
// Aktif notlar türlerine göre klasörlenir; eski sürümler ve unutulanlar _arsiv/ altında kalır.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface VaultNote {
  id: string; kind: string; title: string; body: string; tags: string[]; links: string[];
  status: string; supersedes: string | null; owner: string | null; source: string | null;
  created_at: string; updated_at: string;
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]/g, '-').trim().slice(0, 100) || 'not';

export function renderNote(n: VaultNote, all: VaultNote[]): string {
  const active = all.filter(o => o.status === 'active');
  const back = active.filter(o => o.links.some(l => l.toLowerCase() === n.title.toLowerCase())).map(o => o.title);
  return [
    '---',
    `id: ${n.id}`,
    `tur: ${n.kind}`,
    `durum: ${n.status}`,
    `sahibi: ${n.owner ?? 'takım'}`,
    `etiketler: [${n.tags.join(', ')}]`,
    n.supersedes ? `yerine_gecti: ${n.supersedes}` : null,
    `olusturuldu: ${n.created_at}`,
    `kaynak: ${n.source ?? ''}`,
    '---',
    '',
    `# ${n.title}`,
    '',
    n.body,
    '',
    n.links.length ? `Bağlantılar: ${n.links.map(l => `[[${l}]]`).join(' ')}` : null,
    back.length ? `Geri bağlantılar: ${[...new Set(back)].map(l => `[[${l}]]`).join(' ')}` : null,
  ].filter(x => x !== null).join('\n') + '\n';
}

export function writeVault(teamName: string, notes: VaultNote[], root = process.env.DERINCHAT_VAULT || path.join(os.homedir(), 'DerinChat-Hafiza')): string {
  const dir = path.join(root, safe(teamName));
  fs.rmSync(dir, { recursive: true, force: true });
  for (const n of notes) {
    const sub = n.status === 'active' ? n.kind : path.join('_arsiv', n.kind);
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
    const name = n.status === 'active' ? safe(n.title) : `${safe(n.title)}.${n.id.slice(0, 8)}`;
    fs.writeFileSync(path.join(dir, sub, `${name}.md`), renderNote(n, notes));
  }
  fs.writeFileSync(path.join(dir, 'BENİOKU.md'),
    `# ${teamName} — DerinAI hafızası\n\nBu klasör DerinChat köprüsü tarafından 5 dakikada bir yeniden yazılır; burada yapılan değişiklikler korunmaz.\n` +
    `Obsidian'da "Open folder as vault" ile açabilirsin.\n`);
  return dir;
}
