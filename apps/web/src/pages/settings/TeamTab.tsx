import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RefreshCw, Crown, UserMinus, LogOut, PartyPopper } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { Avatar, Badge, Button, Card, ConfirmButton, Field, Input, Menu, MenuItem, useToast } from '../../components/ui';

export function TeamTab({ isNew }: { isNew?: boolean }) {
  const { team, role, members, profiles, session, reloadTeam } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [name, setName] = useState(team?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const uid = session?.user.id;
  const captain = role === 'captain';

  useEffect(() => {
    if (team?.name) setName(team.name);
  }, [team?.name]);

  if (!team) return null;
  const link = `${location.origin}/katil/${team.invite_code}`;

  const copy = async (s: string, what: string) => { try { await navigator.clipboard.writeText(s); toast(`${what} kopyalandı`); } catch { toast('Kopyalanamadı; elle seç', 'error'); } };
  const rpc = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await supabase.rpc(fn, args);
    if (error) { toast(errText(error), 'error'); return false; }
    toast(ok); await reloadTeam(); return true;
  };

  return (<>
    {isNew && captain && (
      <div className="fade-in flex items-start gap-3 rounded-xl border-l-[3px] border-brand-solid bg-brand-soft/60 p-4 text-sm">
        <PartyPopper className="mt-0.5 size-5 shrink-0 text-brand" />
        <div><p className="font-semibold text-ink">Takımın hazır!</p><p className="mt-0.5 text-muted">Aşağıdaki bağlantıyı takım arkadaşlarına gönder. Sonra <button type="button" className="font-medium text-brand underline" onClick={() => nav('/ayarlar/ai')}>Bağlayıcılardan Vertex AI&apos;ı bağla</button>, böylece DerinAI cevap vermeye başlar.</p></div>
      </div>
    )}

    <Card title="Takım" description={captain ? 'Takım adını yalnızca kaptan değiştirebilir.' : undefined}>
      <div className="max-w-md">
        <Field label="Takım adı"><Input name="team-name" value={name} onChange={e => setName(e.target.value)} disabled={!captain} maxLength={60} /></Field>
      </div>
      {captain && name.trim() && name.trim() !== team.name && (
        <Button className="mt-3" loading={savingName} onClick={async () => {
          setSavingName(true);
          try {
            const { error } = await supabase.from('teams').update({ name: name.trim() }).eq('id', team.id);
            if (error) toast(errText(error), 'error'); else { toast('Takım adı güncellendi'); await reloadTeam(); }
          } finally {
            setSavingName(false);
          }
        }}>Kaydet</Button>
      )}
    </Card>

    {captain && (
      <Card title="Davet et" description="Bağlantıyı açan kişi hesabıyla takıma katılır.">
        <div className="flex flex-wrap gap-2">
          <Input name="invite-link" aria-label="Davet bağlantısı" readOnly value={link} className="flex-1 font-mono text-[13px]" onFocus={e => e.currentTarget.select()} />
          <Button variant="secondary" onClick={() => copy(link, 'Bağlantı')}><Copy className="size-4" />Kopyala</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-xl bg-surface-2/60 px-3.5 py-2.5 text-sm">
          <span className="text-muted">Davet kodu:</span>
          <code className="rounded-lg bg-surface px-2.5 py-1 font-mono text-[13.5px] font-medium tracking-widest text-ink shadow-xs">{team.invite_code}</code>
          <button type="button" className="min-h-11 sm:min-h-8 rounded-md px-2 text-[13px] font-medium text-brand transition-colors hover:bg-surface hover:underline" onClick={() => copy(team.invite_code, 'Kod')}>Kopyala</button>
          <ConfirmButton size="sm" variant="ghost" confirmText="Eski kod çalışmaz olur, emin misin?"
            onConfirm={() => { rpc('regenerate_invite', { t: team.id }, 'Yeni davet kodu oluşturuldu'); }}>
            <RefreshCw className="size-3.5" />Kodu yenile
          </ConfirmButton>
        </div>
      </Card>
    )}

    <Card title={`Üyeler (${members.length})`}>
      <ul className="divide-y divide-line">
        {[...members].sort((a, b) => (a.role === b.role ? 0 : a.role === 'captain' ? -1 : 1)).map(m => {
          const p = profiles[m.user_id];
          return (
            <li key={m.user_id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <Avatar name={p?.display_name ?? '?'} color={p?.avatar_color} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{p?.display_name ?? 'Üye'}{m.user_id === uid && <span className="text-muted"> (sen)</span>}</p>
                <p className="text-xs text-muted">{new Date(m.joined_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} katıldı</p>
              </div>
              {m.role === 'captain' && <Badge tone="brand"><Crown className="size-3" />Kaptan</Badge>}
              {captain && m.user_id !== uid && (
                <Menu trigger={(open, isOpen) => <Button size="sm" variant="ghost" onClick={open} aria-haspopup="menu" aria-expanded={isOpen}>Yönet</Button>}>
                  {close => (<>
                    {m.role !== 'captain' && <MenuItem onClick={() => { close(); rpc('transfer_captain', { t: team.id, u: m.user_id }, `${p?.display_name} artık kaptan`); }}><Crown className="size-4" />Kaptanlığı devret</MenuItem>}
                    <MenuItem danger onClick={() => { close(); rpc('remove_member', { t: team.id, u: m.user_id }, `${p?.display_name} takımdan çıkarıldı`); }}><UserMinus className="size-4" />Takımdan çıkar</MenuItem>
                  </>)}
                </Menu>
              )}
            </li>
          );
        })}
      </ul>
    </Card>

    <Card title="Takımdan ayrıl" description={captain ? 'Kaptan ayrılmadan önce kaptanlığı başka bir üyeye devretmeli.' : 'Ayrılırsan takımın sohbetlerine ve todo\'larına erişemezsin.'}>
      <ConfirmButton confirmText="Evet, ayrıl" onConfirm={async () => {
        if (await rpc('remove_member', { t: team.id, u: uid }, 'Takımdan ayrıldın')) nav('/baslangic');
      }}><LogOut className="size-4" />Takımdan ayrıl</ConfirmButton>
    </Card>
  </>);
}
