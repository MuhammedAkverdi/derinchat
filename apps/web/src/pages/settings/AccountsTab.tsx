// AI hesapları: bağla, ana AI seç, yedek belirle
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Star, ShieldCheck, Trash2, KeyRound, LogIn, Laptop, FlaskConical, AlertTriangle, Info, Check, Cloud } from 'lucide-react';
import { ACCOUNT_KINDS, accountInfo, isValidOpenCodeModel, isValidVertexModel, type AccountKind } from '@derinchat/core';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { addAccount } from '../../lib/accounts';
import { startOpenRouterLogin } from '../../lib/openrouter';
import { cx, relative } from '../../lib/format';
import type { AiAccount, Bridge } from '../../lib/types';
import { Badge, Button, Card, ConfirmButton, Field, Input, Modal, Spinner, useToast } from '../../components/ui';

const connectIcon = { cloud: Cloud, subscription: LogIn, oauth: LogIn, key: KeyRound, local: Laptop, none: FlaskConical } as const;
const connectText = { cloud: 'Bulut (7/24)', subscription: 'Abonelik hesabı', oauth: 'Tek tıkla bağlan', key: 'API anahtarı', local: 'Yerel', none: 'Test' } as const;

export function AccountsTab() {
  const { team, on, aiStatus } = useApp();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [accounts, setAccounts] = useState<AiAccount[] | null>(null);
  const [bridges, setBridges] = useState<Bridge[]>([]);
  const [adding, setAdding] = useState<AccountKind | null>(null);

  const load = useCallback(async () => {
    if (!team) return;
    const [{ data: a }, { data: b }] = await Promise.all([
      supabase.from('ai_accounts').select('*').eq('team_id', team.id).order('created_at'),
      supabase.from('bridges').select('id, team_id, name, public_key, providers, version, last_seen, created_at').eq('team_id', team.id),
    ]);
    setAccounts(a ?? []); setBridges((b ?? []) as Bridge[]);
  }, [team]);
  useEffect(() => { load(); return on('ai_accounts', () => load()); }, [load, on]);
  useEffect(() => {
    if (params.get('baglandi') === 'openrouter') { toast('OpenRouter hesabın bağlandı'); setParams({}, { replace: true }); }
  }, [params, setParams, toast]);

  const hasBridge = bridges.some(b => b.public_key);
  const codexReady = bridges.some(b => b.providers?.some(p => p.kind === 'codex' && p.ok));
  const opencodeReady = bridges.some(b => b.providers?.some(p => p.kind === 'opencode' && p.ok));

  async function setMain(id: string) {
    const { error } = await supabase.rpc('set_main_account', { acc: id });
    if (error) toast(errText(error), 'error'); else toast('Ana AI değişti'); load();
  }
  async function patch(id: string, p: Partial<AiAccount>) {
    const { error } = await supabase.from('ai_accounts').update(p).eq('id', id);
    if (error) toast(errText(error), 'error'); load();
  }
  async function remove(id: string) {
    const { error } = await supabase.from('ai_accounts').delete().eq('id', id);
    if (error) toast(errText(error), 'error'); else toast('Hesap kaldırıldı'); load();
  }

  if (!accounts) return <Spinner />;

  const hasCloudMain = accounts.some(a => a.is_main && a.kind === 'vertex');

  return (<>
    {!hasBridge && !hasCloudMain && (
      <div className="flex items-start gap-3 rounded-xl border border-warn/30 bg-warn-soft p-4 text-sm">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" />
        <div><p className="font-semibold text-ink">Önce AI köprüsünü kur</p>
          <p className="mt-0.5 text-muted">Köprü tabanlı hesaplar için AI köprüsü gerekir; bulut (Vertex AI) hesabı ise köprü olmadan 7/24 çalışır. <Link to="/ayarlar/kopru" className="font-medium text-brand underline">Köprüyü kur</Link></p></div>
      </div>
    )}

    <Card title="Bağlı hesaplar" description={hasCloudMain ? 'Bulut AI etkin (7/24). Bilgisayar açık olmasa da cevap verir; sorun olursa köprüdeki yedekler denenir.' : aiStatus?.online ? 'Köprü çevrimiçi. Ana AI her mesajda kullanılır; çalışmazsa yedekler sırayla denenir.' : 'Köprü şu an çevrimdışı; mesajlar sıraya alınır.'}>
      {accounts.length === 0 ? (
        <p className="text-sm text-muted">Henüz hesap yok. Hesap eklenene kadar DerinAI deneme modunda çalışır (gerçek AI değil, sadece "lazım/gerek" gibi kalıpları yakalar).</p>
      ) : (
        <ul className="space-y-2">
          {accounts.map(a => {
            const info = accountInfo(a.kind);
            return (
              <li key={a.id} className={cx('rounded-xl border p-3.5', a.is_main ? 'border-brand bg-brand-soft/40' : 'border-line')}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{a.label}</p>
                  {a.is_main && <Badge tone="brand"><Star className="size-3" />Ana AI</Badge>}
                  {a.is_fallback && <Badge tone="ok"><ShieldCheck className="size-3" />Yedek</Badge>}
                  <span className="text-xs text-muted">{connectText[info.connect]}{a.key_hint ? ` · anahtar ${a.key_hint}` : ''}</span>
                  <div className="ml-auto flex flex-wrap gap-1.5">
                    {!a.is_main && <Button size="sm" variant="secondary" onClick={() => setMain(a.id)}>Ana AI yap</Button>}
                    {!a.is_main && <Button size="sm" variant="ghost" onClick={() => patch(a.id, { is_fallback: !a.is_fallback })}>{a.is_fallback ? 'Yedekten çıkar' : 'Yedek yap'}</Button>}
                    <ConfirmButton size="sm" variant="ghost" onConfirm={() => remove(a.id)}><Trash2 className="size-3.5" /></ConfirmButton>
                  </div>
                </div>
                <ModelEditor account={a} onSave={model => patch(a.id, { model })} />
                {a.last_error && <p className="mt-2 flex items-start gap-1.5 text-[12.5px] text-danger"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />Son hata: {a.last_error}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>

    <Card title="Hesap bağla" description="Hesaplar takım için bir kez bağlanır; üyeler anahtarları hiçbir zaman görmez.">
      <div className="grid gap-2.5 sm:grid-cols-2">
        {ACCOUNT_KINDS.map(k => {
          const I = connectIcon[k.connect];
          const disabled = k.connect !== 'none' && k.connect !== 'cloud' && !hasBridge;
          return (
            <button key={k.kind} disabled={disabled} onClick={() => k.kind === 'openrouter' ? startOpenRouterLogin() : setAdding(k.kind)}
              className="flex items-start gap-3 rounded-xl border border-line p-3.5 text-left transition hover:border-brand/40 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><I className="size-4" /></span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold">{k.label}
                  {k.kind === 'codex' && codexReady && <Badge tone="ok"><Check className="size-3" />köprüde hazır</Badge>}
                  {k.kind === 'opencode' && opencodeReady && <Badge tone="ok"><Check className="size-3" />köprüde hazır</Badge>}
                </span>
                <span className="mt-0.5 block text-[12.5px] text-muted">{k.note}</span>
                {k.kind === 'codex' && !codexReady && (
                  <span className="mt-1 block text-[12px] text-warn">Giriş için: <code>codex login</code> (ChatGPT ile)</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-4 flex items-start gap-2 text-[12.5px] text-muted"><Info className="mt-0.5 size-3.5 shrink-0" />
        Claude Pro/Max ve Google AI Pro abonelikleri, sağlayıcıların kuralları gereği üçüncü taraf uygulamalara bağlanamıyor; bağlamak hesabın kapatılmasına yol açabilir. ChatGPT Plus/Pro resmi Codex CLI üzerinden, Google AI Ultra ise OpenCode pilotu (9 Ocak 2027'ye kadar) üzerinden kullanılabiliyor.
      </p>
    </Card>

    <AddAccountModal kind={adding} codexReady={codexReady} opencodeReady={opencodeReady} onClose={() => setAdding(null)} onDone={() => { setAdding(null); load(); toast('Hesap bağlandı'); }} />
    <p className="text-xs text-muted">Köprü en son {relative(bridges.map(b => b.last_seen).filter(Boolean).sort().pop() ?? null)} görüldü.</p>
  </>);
}

function ModelEditor({ account, onSave }: { account: AiAccount; onSave: (m: string) => void }) {
  const [v, setV] = useState(account.model);
  useEffect(() => setV(account.model), [account.model]);
  if (account.kind === 'demo') return null;
  return (
    <div className="mt-2 flex items-center gap-2 text-[13px]">
      <span className="text-muted">Model:</span>
      <input value={v} onChange={e => setV(e.target.value)} placeholder={account.kind === 'codex' ? 'Codex varsayılanı' : 'model adı'}
        onBlur={() => v.trim() !== account.model && onSave(v.trim())} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="h-7 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 font-mono text-[12.5px] hover:border-line focus:border-brand focus:outline-none sm:max-w-xs" />
    </div>
  );
}

function AddAccountModal({ kind, codexReady, opencodeReady, onClose, onDone }: { kind: AccountKind | null; codexReady: boolean; opencodeReady: boolean; onClose: () => void; onDone: () => void }) {
  const { team } = useApp();
  const info = kind ? accountInfo(kind) : null;
  const [label, setLabel] = useState(''); const [model, setModel] = useState(''); const [url, setUrl] = useState(''); const [secret, setSecret] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (info) { setLabel(info.label); setModel(info.defaultModel); setUrl(info.baseUrl ?? ''); setSecret(''); setErr(''); } }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info || !kind || !team) return null;

  async function save() {
    setBusy(true); setErr('');
    try {
      if (info!.connect === 'key' && !secret.trim()) throw new Error('API anahtarını yapıştır.');
      if (kind === 'opencode' && !isValidOpenCodeModel((model || info!.defaultModel).trim())) {
        throw new Error('Geçersiz OpenCode model kimliği (örn: google/gemini-2.5-pro).');
      }
      if (kind === 'vertex' && !isValidVertexModel((model || info!.defaultModel).trim())) {
        throw new Error('Geçersiz Vertex AI model adı (örn: gemini-3.8-flash).');
      }
      await addAccount(team!.id, { kind: kind!, label, model, base_url: url, secret });
      onDone();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={`${info.label} bağla`}
      footer={<><Button variant="secondary" onClick={onClose}>Vazgeç</Button><Button onClick={save} loading={busy}>Bağla</Button></>}>
      <div className="grid gap-4">
        <p className="text-[13px] text-muted">{info.note}</p>
        {kind === 'vertex' && (
          <div className="rounded-lg bg-ok-soft px-3 py-2 text-[13px] text-ok">
            Bulutta çalışır, bilgisayar açık olmasa da cevap verir. API anahtarı istenmez; servis hesabı Supabase Edge Function gizli ayarlarında saklanır.
          </div>
        )}
        {kind === 'codex' && (
          <div className={cx('rounded-lg px-3 py-2 text-[13px]', codexReady ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
            {codexReady ? 'Köprü bilgisayarında Codex, ChatGPT hesabıyla girişli görünüyor.' : <>Köprü Codex girişini göremedi. Terminalde <code>codex login</code> (ChatGPT ile) çalıştırıp köprüyü yeniden başlat.</>}
          </div>
        )}
        {kind === 'opencode' && (
          <div className={cx('rounded-lg px-3 py-2 text-[13px]', opencodeReady ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
            {opencodeReady
              ? 'Köprü bilgisayarında OpenCode, Google hesabıyla girişli görünüyor.'
              : <>1) OpenCode kur, 2) terminalde <code>opencode auth login</code> → Google ile giriş yap, 3) köprüyü yeniden başlat. Pilot 9 Ocak 2027&apos;de bitebilir; yedek AI olarak ChatGPT önerilir.</>}
          </div>
        )}
        <Field label="Görünen ad"><Input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} /></Field>
        {kind !== 'demo' && <Field label="Model" hint={kind === 'codex' ? 'Boş bırakırsan Codex\'in varsayılan modeli kullanılır.' : kind === 'opencode' ? 'Örn: google/gemini-2.5-pro' : kind === 'vertex' ? "Örn. gemini-3.8-flash (Model Garden'daki model kimliği)" : undefined}><Input value={model} onChange={e => setModel(e.target.value)} className="font-mono text-[13px]" /></Field>}
        {(kind === 'ollama' || kind === 'openai' || kind === 'gemini') && <Field label="Adres (base URL)"><Input value={url} onChange={e => setUrl(e.target.value)} className="font-mono text-[13px]" /></Field>}
        {info.connect === 'key' && (
          <Field label="API anahtarı" hint="Tarayıcında köprünün açık anahtarıyla şifrelenir; düz hali hiçbir yere kaydedilmez ve bir daha gösterilmez.">
            <Input type="password" value={secret} onChange={e => setSecret(e.target.value)} autoComplete="off" placeholder="sk-..." />
          </Field>
        )}
        {err && <p className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
