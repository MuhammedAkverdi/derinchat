import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RefreshCw, Crown, UserMinus, LogOut, PartyPopper, Plus, Trash2, Layers } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { Avatar, Badge, Button, Card, ConfirmButton, Field, Input, Menu, MenuItem, Modal, useToast } from '../../components/ui';

export function TeamTab({ isNew }: { isNew?: boolean }) {
  const { team, role, members, units, unitMembers, profiles, session, reloadTeam } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [name, setName] = useState(team?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);
  const [editUser, setEditUser] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [savingUnits, setSavingUnits] = useState(false);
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

  const unitsOf = (userId: string) => {
    const ids = new Set(unitMembers.filter(x => x.user_id === userId).map(x => x.unit_id));
    return units.filter(u => ids.has(u.id));
  };
  const openUnitEditor = (userId: string) => { setPicked(unitsOf(userId).map(u => u.id)); setEditUser(userId); };
  const addUnit = async () => {
    const n = unitName.trim();
    if (!n) return;
    setAddingUnit(true);
    try { if (await rpc('create_unit', { t: team.id, unit_name: n }, `“${n}” birimi eklendi`)) setUnitName(''); }
    finally { setAddingUnit(false); }
  };
  const saveUnits = async () => {
    if (!editUser) return;
    setSavingUnits(true);
    const validIds = picked.filter(id => units.some(u => u.id === id));
    try { if (await rpc('set_member_units', { t: team.id, u: editUser, unit_ids: validIds }, 'Birimler güncellendi')) setEditUser(null); }
    finally { setSavingUnits(false); }
  };
  const editName = editUser ? profiles[editUser]?.display_name ?? 'Üye' : '';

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

    {captain && (
      <Card title={`Birimler (${units.length})`} description="Elektronik, Yazılım gibi birimler oluştur; üye satırından ata.">
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); addUnit(); }}>
          <Input name="unit-name" aria-label="Yeni birim adı" placeholder="Birim adı" value={unitName} onChange={e => setUnitName(e.target.value)} maxLength={40} className="min-w-0 flex-1 sm:max-w-xs" />
          <Button type="submit" loading={addingUnit} disabled={!unitName.trim()}><Plus className="size-4" />Birim ekle</Button>
        </form>
        {units.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Henüz birim yok.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {units.map(u => (
              <li key={u.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                <Layers className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{u.name}</span>
                <span className="text-xs text-muted">{unitMembers.filter(x => x.unit_id === u.id).length} üye</span>
                <ConfirmButton size="sm" variant="ghost" aria-label={`${u.name} birimini sil`} confirmText="Birim silinsin mi?"
                  onConfirm={() => { rpc('delete_unit', { unit: u.id }, `“${u.name}” birimi silindi`); }}>
                  <Trash2 className="size-4" />Sil
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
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
              {unitsOf(m.user_id).length > 0 && (
                <div className="flex flex-wrap justify-end gap-1" aria-label="Birimler">
                  {unitsOf(m.user_id).map(u => <Badge key={u.id}>{u.name}</Badge>)}
                </div>
              )}
              {m.role === 'captain' && <Badge tone="brand"><Crown className="size-3" />Kaptan</Badge>}
              {captain && m.user_id === uid && (
                <Button size="sm" variant="ghost" onClick={() => openUnitEditor(m.user_id)}>
                  <Layers className="size-4" />Birimler
                </Button>
              )}
              {captain && m.user_id !== uid && (
                <Menu trigger={(open, isOpen) => <Button size="sm" variant="ghost" onClick={open} aria-haspopup="menu" aria-expanded={isOpen}>Yönet</Button>}>
                  {close => (<>
                    <MenuItem onClick={() => { close(); openUnitEditor(m.user_id); }}><Layers className="size-4" />Birimleri düzenle</MenuItem>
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

    <Modal open={!!editUser} onClose={() => setEditUser(null)} title={`${editName} — birimler`}
      footer={<><Button variant="ghost" onClick={() => setEditUser(null)}>Vazgeç</Button><Button loading={savingUnits} disabled={units.length === 0} onClick={saveUnits}>Kaydet</Button></>}>
      {units.length === 0 ? (
        <p className="text-sm text-muted">Önce yukarıdan bir birim ekle.</p>
      ) : (
        <ul className="space-y-1">
          {units.map(u => (
            <li key={u.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-ink hover:bg-surface-2">
                <input type="checkbox" className="size-4" checked={picked.includes(u.id)}
                  onChange={e => setPicked(p => e.target.checked ? [...p, u.id] : p.filter(id => id !== u.id))} />
                {u.name}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Modal>

    <Card title="Takımdan ayrıl" description={captain ? 'Kaptan ayrılmadan önce kaptanlığı başka bir üyeye devretmeli.' : 'Ayrılırsan takımın sohbetlerine ve todo\'larına erişemezsin.'}>
      <ConfirmButton confirmText="Evet, ayrıl" onConfirm={async () => {
        if (await rpc('remove_member', { t: team.id, u: uid }, 'Takımdan ayrıldın')) nav('/baslangic');
      }}><LogOut className="size-4" />Takımdan ayrıl</ConfirmButton>
    </Card>
  </>);
}
