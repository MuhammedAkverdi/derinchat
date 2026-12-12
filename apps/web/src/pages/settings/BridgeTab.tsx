// AI köprüsü: jeton oluştur, kurulum komutu, durum
import { useCallback, useEffect, useState } from 'react';
import { Cable, Copy, Trash2, CheckCircle2, XCircle, Terminal } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { relative } from '../../lib/format';
import type { Bridge } from '../../lib/types';
import { Badge, Button, Card, ConfirmButton, Field, Input, Modal, SkeletonCard, useToast } from '../../components/ui';

const online = (b: Bridge) => !!b.last_seen && Date.now() - new Date(b.last_seen).getTime() < 45_000;

export function BridgeTab() {
  const { team, refreshAiStatus } = useApp();
  const toast = useToast();
  const [bridges, setBridges] = useState<Bridge[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('Ana bilgisayar');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!team) return;
    const { data } = await supabase.from('bridges').select('id, team_id, name, public_key, providers, version, last_seen, created_at').eq('team_id', team.id).order('created_at');
    setBridges((data ?? []) as Bridge[]);
  }, [team]);
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);

  async function create() {
    if (!team) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('create_bridge', { t: team.id, bridge_name: name });
      if (error) return toast(errText(error), 'error');
      setToken(data); load();
    } finally {
      setBusy(false);
    }
  }
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); toast('Kopyalandı'); } catch { toast('Kopyalanamadı; elle seç', 'error'); } };
  const cmd = `npm run bridge -- --token ${token}`;

  return (<>
    <Card title="AI köprüsü nedir?">
      <div className="grid gap-4 text-sm text-muted sm:grid-cols-3">
        {[
          ['1', 'Mesaj gelir', 'DerinAI\'a yazılan her mesaj ve @derinai etiketi bir AI işi olarak sıraya girer.'],
          ['2', 'Köprü cevaplar', 'Senin bilgisayarında çalışan köprü işi alır, takımın ana AI hesabıyla cevabı üretir.'],
          ['3', 'Herkese düşer', 'Cevap, eklenen todo\'lar ve hafıza notları anında herkese görünür.'],
        ].map(([n, t, d]) => (
          <div key={n} className="rounded-xl bg-surface-2 p-3.5">
            <span className="flex size-6 items-center justify-center rounded-md bg-brand-solid text-[12px] font-bold text-white">{n}</span>
            <p className="mt-2 font-semibold text-ink">{t}</p><p className="mt-0.5 text-[13px]">{d}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[13px] text-muted">Köprü, ChatGPT aboneliğin gibi sadece o bilgisayarda oturumu açık olan hesapları kullanabildiği için gerekli. Bilgisayar kapalıyken mesajlar sıraya alınır, açılınca cevaplanır.</p>
    </Card>

    <Card title="Köprüler" actions={<Button size="sm" onClick={() => { setToken(''); setCreating(true); }}><Cable className="size-4" />Köprü ekle</Button>}>
      {bridges === null ? <div role="status" aria-label="Köprüler yükleniyor"><SkeletonCard /></div> : bridges.length === 0 ? <p className="text-sm text-muted">Henüz köprü yok.</p> : (
        <ul className="space-y-2">
          {bridges.map(b => (
            <li key={b.id} className="rounded-xl border border-line p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`size-2.5 rounded-full ${online(b) ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
                <p className="font-semibold">{b.name}</p>
                <Badge tone={online(b) ? 'ok' : 'neutral'}>{online(b) ? 'Çevrimiçi' : `Son görülme: ${relative(b.last_seen)}`}</Badge>
                {b.version && <span className="text-xs text-muted">v{b.version}</span>}
                <ConfirmButton size="sm" variant="ghost" aria-label="Köprüyü sil" className="ml-auto" onConfirm={async () => {
                  const { error } = await supabase.from('bridges').delete().eq('id', b.id);
                  if (error) toast(errText(error), 'error'); else { toast('Köprü silindi'); load(); refreshAiStatus(); }
                }}><Trash2 className="size-3.5" /></ConfirmButton>
              </div>
              {b.providers?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
                  {b.providers.map(p => (
                    <span key={p.kind} className={`inline-flex items-center gap-1 ${p.ok ? 'text-ok' : 'text-muted'}`}>
                      {p.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
                      {p.kind === 'codex' ? 'ChatGPT (Codex)' : p.kind === 'ollama' ? 'Ollama' : p.kind}: {p.detail}
                    </span>
                  ))}
                </div>
              )}
              {!b.public_key && <p className="mt-2 text-[12.5px] text-warn">Bu köprü henüz hiç çalıştırılmadı.</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>

    <Modal open={creating} onClose={() => setCreating(false)} title="Köprü ekle" wide
      footer={token ? <Button onClick={() => setCreating(false)}>Tamam</Button> : <><Button variant="secondary" onClick={() => setCreating(false)}>Vazgeç</Button><Button onClick={create} loading={busy}>Jeton oluştur</Button></>}>
      {!token ? (
        <Field label="Köprünün adı" hint="Hangi bilgisayarda çalışacağını hatırlaman için."><Input name="bridge-name" value={name} onChange={e => setName(e.target.value)} maxLength={60} autoFocus /></Field>
      ) : (
        <div className="grid gap-4 text-sm">
          <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">Bu jeton yalnızca şimdi gösteriliyor. Kimseyle paylaşma; jetonu bilen biri takımın AI işlerini alabilir.</p>
          <div>
            <p className="mb-1.5 font-medium">1. DerinChat klasöründe bir terminal aç ve şunu çalıştır:</p>
            <div className="flex items-start gap-2 rounded-lg bg-[#0b1220] p-3 font-mono text-[12.5px] text-[#d6e2ff]">
              <Terminal className="mt-0.5 size-4 shrink-0 text-[#7aa2ff]" /><code className="flex-1 break-all">{cmd}</code>
              <button type="button" onClick={() => copy(cmd)} aria-label="Komutu kopyala" className="inline-flex size-11 sm:size-8 shrink-0 items-center justify-center rounded hover:bg-white/10"><Copy className="size-4" /></button>
            </div>
          </div>
          <p><span className="font-medium">2.</span> İlk çalıştırmadan sonra jeton kaydedilir; bir dahaki sefere sadece <code className="rounded bg-surface-2 px-1.5 py-0.5">npm run bridge</code> yeterli.</p>
          <p><span className="font-medium">3.</span> ChatGPT hesabını kullanmak için o bilgisayarda bir kez <code className="rounded bg-surface-2 px-1.5 py-0.5">codex login</code> çalıştır, sonra AI hesapları sekmesinden "ChatGPT hesabı (Codex)" ekle.</p>
        </div>
      )}
    </Modal>
  </>);
}
