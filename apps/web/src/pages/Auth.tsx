import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, MailCheck } from 'lucide-react';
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
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sentText, setSentText] = useState('');

  // Şifre sıfırlama bağlantısından gelindiyse yeni şifre iste; OAuth dönüş hatasını yakala
  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthErr = params.get('error_description') || params.get('error') || hashParams.get('error_description') || hashParams.get('error');
    if (oauthErr) setErr(errText(oauthErr));
    const { data } = supabase.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') { setMode('reset'); setShowPw(false); } });
    return () => data.subscription.unsubscribe();
  }, [params]);

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setShowPw(false);
    setErr('');
  }

  if (session && mode !== 'reset') return <Navigate to={next} replace />;

  async function signInWithGoogle() {
    if (mode === 'register' && !consent) return;
    setErr(''); setGoogleBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + '/' },
      });
      if (error) throw error;
    } catch (e) {
      setErr(errText(e));
      setGoogleBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      } else if (mode === 'register') {
        if (!consent) throw new Error('Devam etmek için gizlilik ve KVKK onayını işaretlemelisin.');
        if (name.trim().length < 2) throw new Error('Adını yaz (en az 2 harf).');
        const { data, error } = await supabase.auth.signUp({
          email, password: pw,
          options: { data: { display_name: name.trim() }, emailRedirectTo: `${location.origin}/giris?sonra=${encodeURIComponent(next)}` },
        });
        if (error) throw error;
        if (!data.session) { setSentText(`${email} adresine bir onay bağlantısı gönderdik. Bağlantıya tıkladıktan sonra giriş yapabilirsin.`); switchMode('sent'); }
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/giris` });
        if (error) throw error;
        setSentText(`${email} adresine şifre sıfırlama bağlantısı gönderdik.`); switchMode('sent');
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
    <div className="grid min-h-full bg-bg text-ink lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <main className="flex items-center justify-center bg-bg px-5 py-10 sm:px-8">
        <div className="w-full max-w-[388px]">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-ink">{titles[mode][0]}</h1>
          {titles[mode][1] && <p className="mt-1.5 text-sm text-muted">{titles[mode][1]}</p>}

          {mode === 'sent' ? (
            <div className="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-card fade-in">
              <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <MailCheck className="size-5" />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-ink">{sentText}</p>
              <Button variant="secondary" className="mt-5 w-full" onClick={() => switchMode('login')}>Girişe dön</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-7 grid gap-4">
              {mode === 'register' && <Field label="Adın"><Input name="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={60} required placeholder="Ali Yılmaz" /></Field>}
              {mode !== 'reset' && <Field label="E-posta"><Input name="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required placeholder="ornek@mail.com" /></Field>}
              {mode !== 'forgot' && (
                <Field label="Şifre">
                  <div className="relative">
                    <Input name="password" type={showPw ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} minLength={6} required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className="pr-11 sm:pr-10" />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      className="absolute right-0 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink sm:right-1 sm:size-8"
                    >
                      {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </Field>
              )}
              {mode === 'login' && <button type="button" onClick={() => switchMode('forgot')} className="-mt-2 inline-flex min-h-11 items-center justify-self-end text-[13px] text-brand hover:underline sm:min-h-9">Şifremi unuttum</button>}
              {mode === 'register' && (
                <label className="flex items-start gap-2.5 text-[13px] leading-snug text-muted cursor-pointer">
                  <input
                    name="consent"
                    type="checkbox"
                    checked={consent}
                    onChange={e => setConsent(e.target.checked)}
                    required
                    className="mt-0.5 size-4 shrink-0 rounded border-line accent-brand"
                  />
                  <span>
                    <Link to="/gizlilik" target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">Gizlilik politikasını</Link> ve{' '}
                    <Link to="/kvkk" target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">KVKK aydınlatma metnini</Link> okudum,
                    verilerimin yurt dışında işlenmesine açık rıza veriyorum.
                  </span>
                </label>
              )}
              {err && <p role="alert" className="rounded-[10px] border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">{err}</p>}
              <Button type="submit" loading={busy} disabled={googleBusy || (mode === 'register' && !consent)} className="w-full">
                {{ login: 'Giriş yap', register: 'Hesap oluştur', forgot: 'Bağlantı gönder', reset: 'Şifreyi kaydet', sent: '' }[mode]}
              </Button>
              {(mode === 'login' || mode === 'register') && (
                <>
                  <div className="relative flex items-center py-0.5 text-xs text-muted">
                    <div className="flex-1 border-t border-line" />
                    <span className="px-3">veya</span>
                    <div className="flex-1 border-t border-line" />
                  </div>
                  <Button type="button" variant="secondary" loading={googleBusy} disabled={busy || (mode === 'register' && !consent)} onClick={signInWithGoogle} className="w-full">
                    <GoogleIcon />
                    Google ile devam et
                  </Button>
                </>
              )}
              <p className="text-center text-[13px] text-muted">
                {mode === 'login' ? <>Hesabın yok mu? <button type="button" className="inline-flex min-h-11 items-center font-medium text-brand hover:underline sm:min-h-9" onClick={() => switchMode('register')}>Kayıt ol</button></>
                  : <>Hesabın var mı? <button type="button" className="inline-flex min-h-11 items-center font-medium text-brand hover:underline sm:min-h-9" onClick={() => switchMode('login')}>Giriş yap</button></>}
              </p>
            </form>
          )}
          <div className="mt-8 flex items-center justify-center gap-3 text-xs text-muted">
            <Link to="/gizlilik" className="inline-flex min-h-11 items-center py-1 hover:text-ink hover:underline sm:min-h-8">Gizlilik Politikası</Link>
            <span aria-hidden="true">·</span>
            <Link to="/kvkk" className="inline-flex min-h-11 items-center py-1 hover:text-ink hover:underline sm:min-h-8">KVKK Aydınlatma Metni</Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.86c2.26-2.08 3.58-5.15 3.58-8.85Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.88l-3.86-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.31A7.22 7.22 0 0 1 4.9 12c0-.8.14-1.58.37-2.31V6.6H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l3.99-3.09Z" />
      <path fill="#EA4335" d="M12 4.73c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.14 15.24 0 12 0A12 12 0 0 0 1.28 6.6l3.99 3.09C6.22 6.84 8.87 4.73 12 4.73Z" />
    </svg>
  );
}
