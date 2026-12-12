// Bağlayıcılar: şimdilik yalnızca Vertex AI (7/24 bulut)
import { useCallback, useEffect, useState } from 'react';
import { Cloud, Star, Trash2, AlertTriangle, Info, SlidersHorizontal } from 'lucide-react';
import { VERTEX_DEFAULT_MODEL, accountInfo, isValidVertexModel } from '@derinchat/core';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { addAccount } from '../../lib/accounts';
import { cx } from '../../lib/format';
import type { AiAccount } from '../../lib/types';
import { Badge, Button, Card, ConfirmButton, Field, Input, Modal, SkeletonCard, useToast } from '../../components/ui';

const VERTEX_MODEL_PRESETS = [VERTEX_DEFAULT_MODEL, 'gemini-3.5-flash'] as const;

export function AccountsTab() {
  const { team, on, refreshAiStatus } = useApp();
  const toast = useToast();
  const [accounts, setAccounts] = useState<AiAccount[] | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const vertexInfo = accountInfo('vertex');

  const load = useCallback(async () => {
    if (!team) return;
    const { data, error } = await supabase.from('ai_accounts').select('*').eq('team_id', team.id).order('created_at');
    if (error) toast(errText(error), 'error');
    setAccounts(data ?? []);
  }, [team, toast]);

  useEffect(() => { load(); return on('ai_accounts', () => load()); }, [load, on]);

  async function connectDefault() {
    if (!team || connecting) return;
    setConnecting(true);
    try {
      await addAccount(team.id, { kind: 'vertex', model: VERTEX_DEFAULT_MODEL });
      toast('Vertex AI bağlandı');
      await Promise.all([load(), refreshAiStatus()]);
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setConnecting(false);
    }
  }

  async function setMain(id: string) {
    const { error } = await supabase.rpc('set_main_account', { acc: id });
    if (error) { toast(errText(error), 'error'); return; }
    toast('Ana AI güncellendi');
    await Promise.all([load(), refreshAiStatus()]);
  }

  async function updateModel(id: string, model: string): Promise<boolean> {
    const { error } = await supabase.from('ai_accounts').update({ model }).eq('id', id);
    if (error) { toast(errText(error), 'error'); return false; }
    toast(`Model ${model} olarak güncellendi`);
    await Promise.all([load(), refreshAiStatus()]);
    return true;
  }

  async function remove(id: string) {
    const { error } = await supabase.from('ai_accounts').delete().eq('id', id);
    if (error) { toast(errText(error), 'error'); return; }
    toast('Bağlantı kaldırıldı');
    await Promise.all([load(), refreshAiStatus()]);
  }

  if (!accounts) return <div role="status" aria-label="Bağlayıcılar yükleniyor"><SkeletonCard /></div>;

  const vertexAccounts = accounts.filter(a => a.kind === 'vertex');
  const legacyAccounts = accounts.filter(a => a.kind !== 'vertex');

  return (
    <>
      {vertexAccounts.length > 0 ? (
        <Card title="Aktif Bağlayıcı" description={vertexInfo.note}>
          <ul className="space-y-3">
            {vertexAccounts.map(a => (
              <li key={a.id} className={cx('rounded-xl border p-4', a.is_main ? 'border-brand bg-brand-soft/40' : 'border-line')}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Cloud className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-ink">{a.label}</p>
                      <Badge tone="ok">7/24 Bulut</Badge>
                      {a.is_main && <Badge tone="brand"><Star className="size-3" />Ana AI</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {vertexAccounts.length > 1 && !a.is_main && (
                      <Button size="sm" variant="secondary" onClick={() => setMain(a.id)}>Ana AI yap</Button>
                    )}
                    <ConfirmButton size="sm" variant="ghost" confirmText="Kaldırılsın mı?" onConfirm={() => remove(a.id)}>
                      <Trash2 className="size-3.5" />Bağlantıyı kaldır
                    </ConfirmButton>
                  </div>
                </div>

                <VertexModelEditor account={a} onSave={model => updateModel(a.id, model)} />

                {a.last_error && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span><strong>Son hata:</strong> {a.last_error}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card title="Vertex AI Bağla" description={vertexInfo.note}>
          <div className="rounded-xl border border-brand/25 bg-brand-soft/40 p-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-solid text-white shadow-sm">
                <Cloud className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[15px] font-semibold text-ink">{vertexInfo.label}</p>
                  <Badge tone="ok">7/24 Bulut</Badge>
                </div>
                <p className="mt-1 text-[13.5px] text-muted">
                  Takımın için DerinAI&apos;ı tek tıkla etkinleştir. Varsayılan model{' '}
                  <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[12.5px] text-ink">{VERTEX_DEFAULT_MODEL}</code>{' '}
                  ile hemen cevap vermeye başlar.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button onClick={connectDefault} loading={connecting}>
                    <Cloud className="size-4" />Vertex AI&apos;ı Bağla
                  </Button>
                  <Button variant="secondary" onClick={() => setCustomOpen(true)} disabled={connecting}>
                    <SlidersHorizontal className="size-4" />Modeli özelleştirerek bağla
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {legacyAccounts.length > 0 && (
        <Card title="Eski bağlayıcılar" description="Bu bağlayıcılar şu an devre dışıdır; istersen tek tıkla kaldırabilirsin.">
          <ul className="space-y-2">
            {legacyAccounts.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3.5 py-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <p className="truncate text-[14px] font-medium text-ink">{a.label}</p>
                  <Badge tone="neutral">Devre dışı</Badge>
                  {a.model && <span className="font-mono text-xs text-muted">{a.model}</span>}
                </div>
                <ConfirmButton size="sm" variant="ghost" confirmText="Kaldırılsın mı?" onConfirm={() => remove(a.id)}>
                  <Trash2 className="size-3.5" />Kaldır
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="flex items-start gap-2 text-[12.5px] text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>Diğer AI bağlayıcıları (ChatGPT, OpenRouter, yerel modeller vb.) ileride sırayla eklenecektir.</span>
      </p>

      <CustomizeVertexModal
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onDone={async () => {
          setCustomOpen(false);
          toast('Vertex AI bağlandı');
          await Promise.all([load(), refreshAiStatus()]);
        }}
      />
    </>
  );
}

function VertexModelEditor({ account, onSave }: { account: AiAccount; onSave: (model: string) => Promise<boolean> }) {
  const toast = useToast();
  const [value, setValue] = useState(account.model || VERTEX_DEFAULT_MODEL);

  useEffect(() => {
    setValue(account.model || VERTEX_DEFAULT_MODEL);
  }, [account.model]);

  async function commit(raw: string) {
    const next = raw.trim();
    if (next === account.model) {
      setValue(account.model);
      return;
    }
    if (!isValidVertexModel(next)) {
      toast(`Geçersiz Vertex AI model adı (örn: ${VERTEX_DEFAULT_MODEL}).`, 'error');
      setValue(account.model);
      return;
    }
    const ok = await onSave(next);
    if (!ok) setValue(account.model);
  }

  return (
    <div className="mt-3 space-y-2 border-t border-line/70 pt-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">Model:</span>
        <input
          name="vertex-model"
          aria-label="Vertex AI model adı"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={VERTEX_DEFAULT_MODEL}
          onBlur={() => commit(value)}
          onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="min-h-11 sm:min-h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 font-mono text-[12.5px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15 sm:max-w-xs"
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {VERTEX_MODEL_PRESETS.map(preset => {
          const active = account.model === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onMouseDown={e => e.preventDefault()}
              onClick={() => commit(preset)}
              className={cx(
                'min-h-11 sm:min-h-7 rounded-md border px-2.5 py-0.5 font-mono text-[11.5px] transition-colors',
                active
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-surface text-muted hover:border-brand/40 hover:text-ink',
              )}
            >
              {preset}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CustomizeVertexModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const { team } = useApp();
  const info = accountInfo('vertex');
  const [label, setLabel] = useState(info.label);
  const [model, setModel] = useState(VERTEX_DEFAULT_MODEL);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLabel(info.label);
    setModel(VERTEX_DEFAULT_MODEL);
    setErr('');
  }, [open, info.label]);

  if (!open || !team) return null;

  async function save() {
    if (!team) return;
    setBusy(true);
    setErr('');
    try {
      const normalizedModel = (model || VERTEX_DEFAULT_MODEL).trim();
      if (!isValidVertexModel(normalizedModel)) {
        throw new Error(`Geçersiz Vertex AI model adı (örn: ${VERTEX_DEFAULT_MODEL}).`);
      }
      await addAccount(team.id, { kind: 'vertex', label, model: normalizedModel });
      await onDone();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Vertex AI bağla"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Vazgeç</Button>
          <Button onClick={save} loading={busy}>Bağla</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p className="text-[13px] text-muted">{info.note}</p>
        <Field label="Görünen ad">
          <Input name="vertex-label" value={label} onChange={e => setLabel(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Model" hint={`Örn. ${VERTEX_DEFAULT_MODEL} (Model Garden'daki model kimliği)`}>
          <Input name="vertex-custom-model" value={model} onChange={e => setModel(e.target.value)} className="font-mono text-[13px]" />
        </Field>
        {err && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
