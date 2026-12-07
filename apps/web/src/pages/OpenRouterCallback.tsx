import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/app';
import { errText } from '../lib/supabase';
import { finishOpenRouterLogin } from '../lib/openrouter';
import { addAccount } from '../lib/accounts';
import { Button, Spinner } from '../components/ui';

export function OpenRouterCallback() {
  const [params] = useSearchParams();
  const { team } = useApp();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  const once = useRef(false);

  useEffect(() => {
    const code = params.get('code');
    if (!team || once.current) return;
    once.current = true;
    if (!code) { setErr('OpenRouter onay kodu gelmedi.'); return; }
    (async () => {
      try {
        const key = await finishOpenRouterLogin(code);
        await addAccount(team.id, { kind: 'openrouter', secret: key });
        nav('/ayarlar/ai?baglandi=openrouter', { replace: true });
      } catch (e) { setErr(errText(e)); }
    })();
  }, [team, params, nav]);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      {err ? (<><p className="max-w-sm text-sm text-danger">{err}</p><Button variant="secondary" onClick={() => nav('/ayarlar/ai')}>Ayarlara dön</Button></>)
        : (<><Spinner className="size-6" /><p className="text-sm text-muted">OpenRouter hesabın bağlanıyor…</p></>)}
    </div>
  );
}
