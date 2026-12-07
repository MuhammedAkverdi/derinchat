import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { Button, Field, Input } from '../components/ui';
import { BrandPanel, Logo } from '../components/Brand';

type Mode = 'login' | 'register' | 'forgot' | 'sent' | 'reset';

export function AuthPage() {
  const { session } = useApp();
  const [params] = useSearchParams();
  const next = params.get('sonra') || '/ai';
  const [mode, setMode] = useState<Mode>(params.get('mod') === 'kayit' ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentText, setSentText] = useState('');

  // Şifre sıfırlama bağlantısından gelindiyse yeni şifre iste
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') setMode('reset'); });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session && mode !== 'reset') return <Navigate to={next} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      } else if (mode === 'register') {
        if (name.trim().length < 2) throw new Error('Adını yaz (en az 2 harf).');
        const { data, error } = await supabase.auth.signUp({
          email, password: pw,
          options: { data: { display_name: name.trim() }, emailRedirectTo: `${location.origin}/giris?sonra=${encodeURIComponent(next)}` },
        });
        if (error) throw error;
        if (!data.session) { setSentText(`${email} adresine bir onay bağlantısı gönderdik. Bağlantıya tıkladıktan sonra giriş yapabilirsin.`); setMode('sent'); }
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/giris` });
        if (error) throw error;
        setSentText(`${email} adresine şifre sıfırlama bağlantısı gönderdik.`); setMode('sent');
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.updateUser({ password: pw });
        if (error) throw error;
        location.assign(next);
      }
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ['Tekrar hoş geldin', 'Hesabına giriş yap.'],
    register: ['Hesap oluştur', 'Bir dakikada takımını kur ya da davetle katıl.'],
    forgot: ['Şifreni mi unuttun?', 'E-postanı yaz, sıfırlama bağlantısı gönderelim.'],
    sent: ['E-postanı kontrol et', ''],
    reset: ['Yeni şifre belirle', 'En az 6 karakter.'],
  };

  return (
    <div className="grid min-h-full lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-[26px] font-bold tracking-tight">{titles[mode][0]}</h1>
          {titles[mode][1] && <p className="mt-1 text-sm text-muted">{titles[mode][1]}</p>}

          {mode === 'sent' ? (
            <div className="mt-6 rounded-xl border border-line bg-surface p-5">
              <MailCheck className="size-6 text-brand" />
              <p className="mt-3 text-sm">{sentText}</p>
              <Button variant="secondary" className="mt-5 w-full" onClick={() => setMode('login')}>Girişe dön</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-7 grid gap-4">
              {mode === 'register' && <Field label="Adın"><Input value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={60} required placeholder="Ali Yılmaz" /></Field>}
              {mode !== 'reset' && <Field label="E-posta"><Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required placeholder="ornek@mail.com" /></Field>}
              {mode !== 'forgot' && (
                <Field label="Şifre">
                  <Input type="password" value={pw} onChange={e => setPw(e.target.value)} minLength={6} required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
                </Field>
              )}
              {mode === 'login' && <button type="button" onClick={() => setMode('forgot')} className="-mt-2 justify-self-end text-[13px] text-brand hover:underline">Şifremi unuttum</button>}
              {err && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p>}
              <Button type="submit" loading={busy} className="w-full">
                {{ login: 'Giriş yap', register: 'Hesap oluştur', forgot: 'Bağlantı gönder', reset: 'Şifreyi kaydet', sent: '' }[mode]}
              </Button>
              <p className="text-center text-[13px] text-muted">
                {mode === 'login' ? <>Hesabın yok mu? <button type="button" className="font-medium text-brand hover:underline" onClick={() => { setMode('register'); setErr(''); }}>Kayıt ol</button></>
                  : <>Hesabın var mı? <button type="button" className="font-medium text-brand hover:underline" onClick={() => { setMode('login'); setErr(''); }}>Giriş yap</button></>}
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
