// Davet bağlantısı: /katil/KOD
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { Button, Spinner } from '../components/ui';
import { Logo } from '../components/Brand';

export function JoinPage() {
  const { code = '' } = useParams();
  const { ready, session, team, reloadTeam } = useApp();
  const nav = useNavigate();
  const [info, setInfo] = useState<{ name: string; members: number } | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    supabase.rpc('preview_invite', { code }).then(({ data }) => setInfo(data ?? null));
  }, [session, code]);

  if (!ready) return <div className="flex h-full items-center justify-center"><Spinner /></div>;
  if (!session) return <Navigate to={`/giris?mod=kayit&sonra=${encodeURIComponent(`/katil/${code}`)}`} replace />;

  async function join() {
    setBusy(true); setErr('');
    try {
      const { error } = await supabase.rpc('join_team', { code });
      if (error) return setErr(errText(error));
      await reloadTeam(); nav('/kanal/genel');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-bg px-5 py-10 text-ink">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7 text-center shadow-card fade-in">
        <div className="flex justify-center"><Logo /></div>
        {info === undefined ? <Spinner className="mx-auto mt-8" /> : info === null ? (
          <><p className="mt-8 font-semibold text-ink">Bu davet geçersiz</p><p className="mt-1.5 text-sm text-muted">Kod değişmiş olabilir; kaptandan yeni bağlantı iste.</p>
            <Link to="/ai" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[10px] px-4 text-sm font-medium text-brand transition-colors hover:bg-surface-2">Uygulamaya dön</Link></>
        ) : team ? (
          <><p className="mt-8 text-sm leading-relaxed text-muted">Zaten <b className="text-ink">{team.name}</b> takımındasın. Şimdilik bir kişi tek takımda olabilir.</p>
            <Link to="/ai" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[10px] px-4 text-sm font-medium text-brand transition-colors hover:bg-surface-2">Uygulamaya dön</Link></>
        ) : (
          <>
            <div className="mx-auto mt-8 flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Users className="size-6" /></div>
            <h1 className="mt-4 text-xl font-bold tracking-[-0.015em] text-ink">{info.name}</h1>
            <p className="mt-1 text-sm text-muted">{info.members} üye seni bekliyor</p>
            {err && <p role="alert" className="mt-4 rounded-[10px] border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">{err}</p>}
            <Button className="mt-6 w-full" onClick={join} loading={busy}>Takıma katıl</Button>
          </>
        )}
      </div>
    </div>
  );
}
