import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Moon, Sun, Monitor, LogOut, Shield, FileText } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { cx } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { ShortcutList } from '../../components/AppShell';
import { Avatar, Button, Card, Field, Input, useToast } from '../../components/ui';

const COLORS = [
  { hex: '#2563eb', name: 'Mavi' },
  { hex: '#7c3aed', name: 'Mor' },
  { hex: '#be185d', name: 'Pembe' },
  { hex: '#c2410c', name: 'Turuncu' },
  { hex: '#15803d', name: 'Yeşil' },
  { hex: '#0e7490', name: 'Turkuaz' },
  { hex: '#a16207', name: 'Altın' },
  { hex: '#4338ca', name: 'Çivit' },
  { hex: '#475569', name: 'Gri' },
] as const;

export function ProfileTab() {
  const { me, session, setProfile } = useApp();
  const toast = useToast();
  const [name, setName] = useState(me?.display_name ?? '');
  const [color, setColor] = useState<string>(me?.avatar_color ?? COLORS[0].hex);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useTheme();

  useEffect(() => {
    if (me?.display_name && !name) setName(me.display_name);
  }, [me?.display_name]);

  async function save() {
    if (!me || name.trim().length < 2) return toast('Ad en az 2 harf olmalı', 'error');
    setBusy(true);
    const { data, error } = await supabase.from('profiles').update({ display_name: name.trim(), avatar_color: color }).eq('id', me.id).select().single();
    setBusy(false);
    if (error) return toast(errText(error), 'error');
    setProfile(data); toast('Profil kaydedildi');
  }

  return (<>
    <Card title="Profil" description="Takım arkadaşların seni bu adla ve renkle görür.">
      <div className="flex items-center gap-4">
        <Avatar name={name || '?'} color={color} size={56} />
        <div className="flex flex-wrap gap-2">
          {COLORS.map(c => (
            <button key={c.hex} type="button" aria-label={`Avatar rengi: ${c.name}`} aria-pressed={color === c.hex} onClick={() => setColor(c.hex)} style={{ background: c.hex }}
              className={cx('size-9 rounded-lg ring-offset-2 ring-offset-surface transition-transform duration-150 hover:scale-105 active:scale-95', color === c.hex && 'ring-2 ring-brand')} />
          ))}
        </div>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Ad"><Input value={name} onChange={e => setName(e.target.value)} maxLength={60} /></Field>
        <Field label="E-posta"><Input value={session?.user.email ?? ''} disabled /></Field>
      </div>
      <Button className="mt-5" onClick={save} loading={busy}>Kaydet</Button>
    </Card>

    <Card title="Görünüm">
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        {([['light', 'Açık', Sun], ['dark', 'Koyu', Moon], ['system', 'Sistem', Monitor]] as const).map(([k, l, I]) => (
          <button key={k} aria-pressed={theme === k} onClick={() => setTheme(k)}
            className={cx('flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]', theme === k ? 'border-brand bg-brand-soft text-brand' : 'border-line hover:bg-surface-2')}>
            <I className="size-5" />{l}
          </button>
        ))}
      </div>
    </Card>

    <Card title="Klavye kısayolları" description="Uygulama içinde hızlı gezinmek için klavye kısayolları.">
      <ShortcutList />
    </Card>

    <Card title="Gizlilik ve KVKK">
      <div className="flex flex-wrap gap-3 text-sm">
        <Link to="/gizlilik" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 font-medium text-ink transition-colors hover:bg-surface-2">
          <Shield className="size-4 text-brand" />
          Gizlilik Politikası
        </Link>
        <Link to="/kvkk" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 font-medium text-ink transition-colors hover:bg-surface-2">
          <FileText className="size-4 text-brand" />
          KVKK Aydınlatma Metni
        </Link>
      </div>
    </Card>

    <Card title="Oturum">
      <Button variant="secondary" onClick={() => supabase.auth.signOut()}><LogOut className="size-4" />Çıkış yap</Button>
    </Card>
  </>);
}
