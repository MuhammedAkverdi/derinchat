import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RefreshCw, Crown, UserMinus, LogOut, PartyPopper, Plus, Trash2, Layers, Users } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { cx } from '../../lib/format';
import type { Unit } from '../../lib/types';
import { useApp } from '../../state/app';
import { Avatar, Badge, Button, Card, ConfirmButton, Field, Input, Menu, MenuItem, Modal, useToast } from '../../components/ui';

type UnitRoleChoice = 'unit_captain' | 'member' | 'none';

const UNIT_ROLE_OPTIONS: ReadonlyArray<{ value: UnitRoleChoice; label: string }> = [
  { value: 'none', label: 'Yok' },
  { value: 'member', label: 'Üye' },
  { value: 'unit_captain', label: 'B. Kaptanı' },
];

function UnitRoleGroup({
  value,
  busy,
  ariaLabel,
  onChange,
}: {
  value: UnitRoleChoice;
  busy: boolean;
  ariaLabel: string;
  onChange: (next: UnitRoleChoice) => void;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex shrink-0 items-center rounded-[10px] border border-line bg-surface-2/60 p-0.5"
    >
      {UNIT_ROLE_OPTIONS.map(opt => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={busy}
            aria-pressed={active}
            onClick={() => { if (!active) onChange(opt.value); }}
            className={cx(
              'inline-flex min-h-11 items-center justify-center rounded-lg px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9',
              active
                ? (opt.value === 'none' ? 'bg-surface text-ink shadow-xs' : 'bg-brand-solid text-white shadow-xs')
                : 'text-muted hover:text-ink',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function TeamTab({ isNew }: { isNew?: boolean }) {
  const { team, role, members, units, unitMembers, profiles, session, reloadTeam } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [name, setName] = useState(team?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);
  const [editUser, setEditUser] = useState<string | null>(null);
  const [manageUnitId, setManageUnitId] = useState<string | null>(null);
  const [busyRoleKey, setBusyRoleKey] = useState<string | null>(null);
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

  const captainUnitIds = new Set(
    unitMembers.filter(um => um.user_id === uid && um.role === 'unit_captain').map(um => um.unit_id),
  );
  const visibleUnits = captain ? units : units.filter(u => captainUnitIds.has(u.id));
  const showUnitsCard = captain || visibleUnits.length > 0;
  const manageUnit: Unit | null = visibleUnits.find(u => u.id === manageUnitId) ?? null;

  const unitRoleOf = (unitId: string, userId: string): UnitRoleChoice =>
    unitMembers.find(um => um.unit_id === unitId && um.user_id === userId)?.role ?? 'none';

  const setUnitMemberRole = async (
    unitId: string,
    userId: string,
    memberRole: UnitRoleChoice,
    userName: string,
    unitLabel: string,
  ) => {
    const key = `${unitId}:${userId}`;
    if (busyRoleKey === key) return;
    setBusyRoleKey(key);
    try {
      const msg = memberRole === 'unit_captain'
        ? `${userName} · ${unitLabel} birim kaptanı yapıldı`
        : memberRole === 'member'
          ? `${userName} · ${unitLabel} birimine eklendi`
          : `${userName} · ${unitLabel} biriminden çıkarıldı`;
      await rpc('set_unit_member', { unit: unitId, u: userId, member_role: memberRole }, msg);
    } finally {
      setBusyRoleKey(k => (k === key ? null : k));
    }
  };

  const addUnit = async () => {
    const n = unitName.trim();
    if (!n) return;
    setAddingUnit(true);
    try { if (await rpc('create_unit', { t: team.id, unit_name: n }, `“${n}” birimi eklendi`)) setUnitName(''); }
    finally { setAddingUnit(false); }
  };

  const sortedMembers = [...members].sort((a, b) => (a.role === b.role ? 0 : a.role === 'captain' ? -1 : 1));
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

    {showUnitsCard && (
      <Card
        title={`Birimler (${visibleUnits.length})`}
        description={captain
          ? 'Elektronik, Yazılım gibi birimler oluştur; her biri için otomatik özel kanal açılır. Üyeler ve birim kaptanını yönet.'
          : 'Kaptanı olduğun birimlere üye ekleyip çıkarabilirsin.'}
      >
        {captain && (
          <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); addUnit(); }}>
            <Input name="unit-name" aria-label="Yeni birim adı" placeholder="Birim adı" value={unitName} onChange={e => setUnitName(e.target.value)} maxLength={40} className="min-w-0 flex-1 sm:max-w-xs" />
            <Button type="submit" loading={addingUnit} disabled={!unitName.trim()}><Plus className="size-4" />Birim ekle</Button>
          </form>
        )}
        {visibleUnits.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Henüz birim yok.</p>
        ) : (
          <ul className={captain ? 'mt-3 divide-y divide-line' : 'divide-y divide-line'}>
            {visibleUnits.map(u => (
              <li key={u.id} className="flex items-center gap-2 sm:gap-3 py-2 first:pt-0 last:pb-0">
                <Layers className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{u.name}</span>
                <span className="text-xs text-muted">{unitMembers.filter(x => x.unit_id === u.id).length} üye</span>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`${u.name} birim üyelerini yönet`}
                  onClick={() => setManageUnitId(u.id)}
                >
                  <Users className="size-4" />Üyeler
                </Button>
                {captain && (
                  <ConfirmButton size="sm" variant="ghost" aria-label={`${u.name} birimini sil`} confirmText="Kanalıyla silinsin mi?"
                    onConfirm={() => { rpc('delete_unit', { unit: u.id }, `“${u.name}” birimi silindi`); }}>
                    <Trash2 className="size-4" />Sil
                  </ConfirmButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    )}

    <Card title={`Üyeler (${members.length})`}>
      <ul className="divide-y divide-line">
        {sortedMembers.map(m => {
          const p = profiles[m.user_id];
          const userUnits = units
            .map(u => ({ unit: u, role: unitRoleOf(u.id, m.user_id) }))
            .filter((x): x is { unit: Unit; role: 'unit_captain' | 'member' } => x.role !== 'none');
          return (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <Avatar name={p?.display_name ?? '?'} color={p?.avatar_color} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{p?.display_name ?? 'Üye'}{m.user_id === uid && <span className="text-muted"> (sen)</span>}</p>
                <p className="text-xs text-muted">{new Date(m.joined_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} katıldı</p>
              </div>
              {userUnits.length > 0 && (
                <div className="flex flex-wrap justify-end gap-1" aria-label="Birimler">
                  {userUnits.map(({ unit: u, role: unitRole }) =>
                    unitRole === 'unit_captain'
                      ? <Badge key={u.id} tone="brand">{u.name} · Kaptan</Badge>
                      : <Badge key={u.id}>{u.name}</Badge>,
                  )}
                </div>
              )}
              {m.role === 'captain' && <Badge tone="brand"><Crown className="size-3" />Kaptan</Badge>}
              {captain && m.user_id === uid && (
                <Button size="sm" variant="ghost" onClick={() => setEditUser(m.user_id)}>
                  <Layers className="size-4" />Birimler
                </Button>
              )}
              {captain && m.user_id !== uid && (
                <Menu trigger={(open, isOpen) => <Button size="sm" variant="ghost" onClick={open} aria-haspopup="menu" aria-expanded={isOpen}>Yönet</Button>}>
                  {close => (<>
                    <MenuItem onClick={() => { close(); setEditUser(m.user_id); }}><Layers className="size-4" />Birimleri düzenle</MenuItem>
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

    <Modal
      open={!!manageUnit}
      onClose={() => setManageUnitId(null)}
      title={manageUnit ? `${manageUnit.name} — üyeler` : ''}
      wide
      footer={<Button variant="secondary" onClick={() => setManageUnitId(null)}>Kapat</Button>}
    >
      {manageUnit && (
        <ul className="divide-y divide-line">
          {sortedMembers.map(m => {
            const p = profiles[m.user_id];
            const displayName = p?.display_name ?? 'Üye';
            const currentRole = unitRoleOf(manageUnit.id, m.user_id);
            const busy = busyRoleKey === `${manageUnit.id}:${m.user_id}`;
            return (
              <li key={m.user_id} className="flex flex-col gap-2.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={displayName} color={p?.avatar_color} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium text-ink">
                        {displayName}
                        {m.user_id === uid && <span className="text-muted"> (sen)</span>}
                      </span>
                      {m.role === 'captain' && <Badge tone="brand"><Crown className="size-3" />Kaptan</Badge>}
                    </div>
                  </div>
                </div>
                {captain ? (
                  <UnitRoleGroup
                    value={currentRole}
                    busy={busy}
                    ariaLabel={`${displayName} birim rolü`}
                    onChange={next => setUnitMemberRole(manageUnit.id, m.user_id, next, displayName, manageUnit.name)}
                  />
                ) : currentRole === 'unit_captain' ? (
                  <Badge tone="brand" className="self-start sm:self-auto">Birim Kaptanı</Badge>
                ) : currentRole === 'member' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy}
                    disabled={busy}
                    className="self-start sm:self-auto"
                    aria-label={`${displayName} kişisini ${manageUnit.name} biriminden çıkar`}
                    onClick={() => setUnitMemberRole(manageUnit.id, m.user_id, 'none', displayName, manageUnit.name)}
                  >
                    Çıkar
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    disabled={busy}
                    className="self-start sm:self-auto"
                    aria-label={`${displayName} kişisini ${manageUnit.name} birimine ekle`}
                    onClick={() => setUnitMemberRole(manageUnit.id, m.user_id, 'member', displayName, manageUnit.name)}
                  >
                    Ekle
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>

    <Modal
      open={!!editUser}
      onClose={() => setEditUser(null)}
      title={`${editName} — birimler`}
      wide
      footer={<Button variant="secondary" onClick={() => setEditUser(null)}>Kapat</Button>}
    >
      {units.length === 0 ? (
        <p className="text-sm text-muted">Önce yukarıdan bir birim ekle.</p>
      ) : editUser && (
        <ul className="divide-y divide-line">
          {units.map(u => (
            <li key={u.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Layers className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate text-sm font-medium text-ink">{u.name}</span>
              </div>
              <UnitRoleGroup
                value={unitRoleOf(u.id, editUser)}
                busy={busyRoleKey === `${u.id}:${editUser}`}
                ariaLabel={`${editName} · ${u.name} rolü`}
                onChange={next => setUnitMemberRole(u.id, editUser, next, editName, u.name)}
              />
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
