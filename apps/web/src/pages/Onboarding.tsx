import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Users, Plus, LogOut } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { Button, Field, Input } from '../components/ui';
import { BrandPanel, Logo } from '../components/Brand';

export function Onboarding() {
  const { team, me, reloadTeam } = useApp();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'join' | 'create' | null>(null);
  const [err, setErr] = useState('');
  if (team) return <Navigate to="/ai" replace />;

  async function join(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy('join');
    try {
      const { error } = await supabase.rpc('join_team', { code });
      if (error) return setErr(errText(error));
      await reloadTeam(); nav('/kanal/genel');
    } catch (error) {
      setErr(errText(error));
    } finally {
      setBusy(null);
    }
  }
  async function create(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy('create');
    try {
      const { error } = await supabase.rpc('create_team', { team_name: name });
      if (error) return setErr(errText(error));
      await reloadTeam(); nav('/ayarlar/takim?yeni=1');
    } catch (error) {
      setErr(errText(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid min-h-full bg-bg text-ink lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <main className="flex items-center justify-center bg-bg px-5 py-10 sm:px-8">
        <div className="w-full max-w-[408px]">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-ink">Merhaba{me?.display_name ? ` ${me.display_name}` : ''}</h1>
          <p className="mt-1.5 text-sm text-muted">Bir takıma katıl ya da yeni bir takım kur.</p>

          <form onSubmit={join} className="mt-7 rounded-2xl border border-line bg-surface p-5 shadow-card fade-in">
            <div className="mb-3.5 flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Users className="size-4" />
              </span>
              Davet koduyla katıl
            </div>
            <div className="flex gap-2">
              <Input name="invite-code" aria-label="Davet kodu" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Ör. 7F3A9C2B" maxLength={12} required className="font-mono tracking-wider" />
              <Button type="submit" loading={busy === 'join'} disabled={busy !== null}>Katıl</Button>
            </div>
          </form>

          <form onSubmit={create} className="mt-4 rounded-2xl border border-line bg-surface p-5 shadow-card fade-in">
            <div className="mb-3.5 flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Plus className="size-4" />
              </span>
              Yeni takım kur
            </div>
            <Field label="Takım adı" hint="Takımı kuran kişi kaptan olur; AI hesaplarını ve üyeleri kaptan yönetir.">
              <Input name="team-name" value={name} onChange={e => setName(e.target.value)} placeholder="Ör. DerinMavi" maxLength={60} required />
            </Field>
            <Button type="submit" variant="secondary" className="mt-4 w-full" loading={busy === 'create'} disabled={busy !== null}>Takımı kur</Button>
          </form>

          {err && <p role="alert" className="mt-4 rounded-[10px] border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">{err}</p>}
          <button type="button" onClick={() => supabase.auth.signOut()} className="mx-auto mt-6 flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink sm:min-h-9"><LogOut className="size-3.5" />Çıkış yap</button>
        </div>
      </main>
    </div>
  );
}
