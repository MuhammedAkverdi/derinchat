// Ayarlar (mobil): profil, görünüm, takım yönetimi, AI durumu, destek ve hesap işlemleri.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { KeyboardSpacer } from '../../components/KeyboardSpacer';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors, useThemePref, type ThemePref } from '../../lib/theme';
import { hapticLight, hapticSuccess } from '../../lib/haptics';
import { enableNotificationsOrOpenSettings, getPushPermissionState, registerPushToken, type PushPermState } from '../../lib/notifications';
import { checkAndFetchOtaUpdate, getAppVersionLabel, reloadForOtaUpdate } from '../../lib/updates';
import { AVATAR_COLORS, Avatar, Badge, Button, Card, Input } from '../../components/ui';

const WEB_URL = 'https://derinchat.vercel.app';
const THEME_OPTIONS: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'Sistem' },
  { key: 'light', label: 'Açık' },
  { key: 'dark', label: 'Koyu' },
];

type UnitRoleChoice = 'unit_captain' | 'member' | 'none';
const UNIT_ROLE_OPTIONS: { key: UnitRoleChoice; label: string }[] = [
  { key: 'none', label: 'Yok' },
  { key: 'member', label: 'Üye' },
  { key: 'unit_captain', label: 'B. Kaptanı' },
];

function UnitRoleChips({
  value,
  onChange,
  disabled,
  labelPrefix,
}: {
  value: UnitRoleChoice;
  onChange: (next: UnitRoleChoice) => void;
  disabled?: boolean;
  labelPrefix: string;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {UNIT_ROLE_OPTIONS.map(opt => {
        const selected = value === opt.key;
        const bg = !selected
          ? c.sidebar
          : opt.key === 'unit_captain'
            ? c.okSoft
            : opt.key === 'member'
              ? c.brandSoft
              : c.surface2;
        const borderColor = !selected
          ? c.border
          : opt.key === 'unit_captain'
            ? c.ok
            : opt.key === 'member'
              ? c.brand
              : c.muted;
        const fg = !selected
          ? c.muted
          : opt.key === 'unit_captain'
            ? c.ok
            : opt.key === 'member'
              ? c.brand
              : c.text;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`${labelPrefix}: ${opt.label}`}
            accessibilityState={{ selected, disabled: Boolean(disabled) }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              minWidth: 44,
              paddingHorizontal: 8,
              borderRadius: 9,
              borderWidth: 1,
              borderColor,
              backgroundColor: bg,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
            })}
          >
            <Text
              numberOfLines={1}
              style={{ color: fg, fontSize: 12.5, fontWeight: selected ? '700' : '600' }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Ayarlar() {
  const c = useColors();
  const { pref, setPref } = useThemePref();
  const insets = useSafeAreaInsets();
  const { me, session, team, role, members, profiles, units, unitMembers, aiStatus, reloadTeam, signOut, deleteAccount } = useApp();
  const [name, setName] = useState(me?.display_name ?? '');
  const [color, setColor] = useState<string>(me?.avatar_color ?? AVATAR_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [teamName, setTeamName] = useState(team?.name ?? '');
  const [savingTeamName, setSavingTeamName] = useState(false);
  const [teamRpcBusy, setTeamRpcBusy] = useState(false);
  const [delModal, setDelModal] = useState(false);
  const [delConfirm, setDelConfirm] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitModalUser, setUnitModalUser] = useState<{ id: string; name: string } | null>(null);
  const [unitSel, setUnitSel] = useState<Record<string, UnitRoleChoice>>({});
  const [manageUnitId, setManageUnitId] = useState<string | null>(null);
  const [pushPerm, setPushPerm] = useState<PushPermState>('undetermined');
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const refreshPushPerm = useCallback(async (isActive?: () => boolean) => {
    try {
      const next = await getPushPermissionState();
      if (!isActive || isActive()) setPushPerm(next);
      if (next === 'granted' && session?.user.id) {
        void registerPushToken(session.user.id);
      }
    } catch {
      // İzin durumu okunamazsa sessizce atla
    }
  }, [session?.user.id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const isActive = () => active;
      void refreshPushPerm(isActive);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refreshPushPerm(isActive);
      });
      return () => {
        active = false;
        sub.remove();
      };
    }, [refreshPushPerm]),
  );

  async function handleCheckUpdate() {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const result = await checkAndFetchOtaUpdate();
      if (result === 'updated') {
        hapticSuccess();
        Alert.alert(
          'Güncelleme hazır',
          'Yeni sürüm indirildi. Şimdi uygulansın mı?',
          [
            { text: 'Sonra', style: 'cancel' },
            { text: 'Şimdi yenile', onPress: () => { void reloadForOtaUpdate().catch((err) => Alert.alert('Yenilenemedi', errText(err))); } },
          ],
        );
      } else if (result === 'up-to-date') {
        Alert.alert('Güncel', 'Uygulama en son sürümde.');
      } else {
        Alert.alert('Bilgi', 'Otomatik güncelleme yalnızca kurulu mobil uygulamada aktif.');
      }
    } catch (e) {
      Alert.alert('Kontrol edilemedi', errText(e));
    } finally {
      setCheckingUpdate(false);
    }
  }

  useEffect(() => {
    setName(me?.display_name ?? '');
    setColor(me?.avatar_color ?? AVATAR_COLORS[0]);
  }, [me?.display_name, me?.avatar_color]);

  useEffect(() => {
    setTeamName(team?.name ?? '');
  }, [team?.name]);

  const teamBusy = savingTeamName || teamRpcBusy;

  async function save() {
    const trimmed = name.trim();
    if (!me || trimmed.length < 2 || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: trimmed, avatar_color: color })
        .eq('id', me.id);
      if (error) Alert.alert('Hata', errText(error));
      else {
        await reloadTeam();
        hapticSuccess();
        Alert.alert('Kaydedildi');
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveTeamName() {
    const trimmed = teamName.trim();
    if (!team || !trimmed || trimmed === team.name || teamBusy) return;
    setSavingTeamName(true);
    try {
      const { error } = await supabase.from('teams').update({ name: trimmed }).eq('id', team.id);
      if (error) Alert.alert('Hata', errText(error));
      else {
        await reloadTeam();
        hapticSuccess();
        Alert.alert('Kaydedildi', 'Takım adı güncellendi.');
      }
    } finally {
      setSavingTeamName(false);
    }
  }

  async function runTeamRpc(
    fn: string,
    args: Record<string, unknown>,
    successTitle: string,
    successMessage?: string,
    errorTitle = 'Hata',
  ) {
    if (teamBusy) return;
    setTeamRpcBusy(true);
    try {
      const { error } = await supabase.rpc(fn, args);
      if (error) {
        Alert.alert(errorTitle, errText(error));
        return;
      }
      await reloadTeam();
      Alert.alert(successTitle, successMessage);
    } finally {
      setTeamRpcBusy(false);
    }
  }

  function confirmRegenerateInvite() {
    if (!team || teamBusy) return;
    Alert.alert(
      'Davet kodunu yenile?',
      'Eski davet kodu ve bağlantısı artık çalışmaz.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Yenile',
          style: 'destructive',
          onPress: () => runTeamRpc('regenerate_invite', { t: team.id }, 'Yenilendi', 'Yeni davet kodu oluşturuldu.'),
        },
      ],
    );
  }

  function confirmTransferCaptain(userId: string, displayName: string) {
    if (!team || teamBusy) return;
    Alert.alert(
      'Kaptanlığı devret',
      `${displayName} takımın yeni kaptanı olacak.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Devret',
          onPress: () => runTeamRpc('transfer_captain', { t: team.id, u: userId }, 'Güncellendi', `${displayName} artık kaptan.`),
        },
      ],
    );
  }

  function confirmRemoveMember(userId: string, displayName: string) {
    if (!team || teamBusy) return;
    Alert.alert(
      'Üyeyi çıkar',
      `${displayName} takımdan çıkarılacak.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Takımdan çıkar',
          style: 'destructive',
          onPress: () => runTeamRpc('remove_member', { t: team.id, u: userId }, 'Çıkarıldı', `${displayName} takımdan çıkarıldı.`),
        },
      ],
    );
  }

  function openMemberMenu(userId: string, displayName: string, memberRole: 'captain' | 'member') {
    if (!team || teamBusy) return;
    const buttons: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (memberRole !== 'captain') {
      buttons.push({ text: 'Kaptanlığı devret', onPress: () => confirmTransferCaptain(userId, displayName) });
    }
    buttons.push({ text: 'Takımdan çıkar', style: 'destructive', onPress: () => confirmRemoveMember(userId, displayName) });
    buttons.push({ text: 'Vazgeç', style: 'cancel' });
    Alert.alert(displayName, 'Üye işlemleri', buttons);
  }

  // Birim işlemleri (yalnızca kaptan RPC'leri); başarıda sessizce yenile
  async function runUnitRpc(fn: string, args: Record<string, unknown>): Promise<boolean> {
    if (teamBusy) return false;
    setTeamRpcBusy(true);
    try {
      const { error } = await supabase.rpc(fn, args);
      if (error) {
        Alert.alert('Hata', errText(error));
        return false;
      }
      await reloadTeam();
      return true;
    } catch (e) {
      Alert.alert('Hata', errText(e));
      return false;
    } finally {
      setTeamRpcBusy(false);
    }
  }

  async function addUnit() {
    const trimmed = unitName.trim();
    if (!team || !trimmed) return;
    if (await runUnitRpc('create_unit', { t: team.id, unit_name: trimmed })) {
      hapticSuccess();
      setUnitName('');
    }
  }

  function confirmDeleteUnit(unitId: string, name: string) {
    if (teamBusy) return;
    Alert.alert(
      'Birimi sil',
      `"${name}" birimi, özel kanalı ve mesajları kalıcı olarak silinecek.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Sil', style: 'destructive', onPress: () => { void runUnitRpc('delete_unit', { unit: unitId }); } },
      ],
    );
  }

  function openUnitModal(userId: string, displayName: string) {
    const initial: Record<string, UnitRoleChoice> = {};
    for (const u of units) {
      const existing = unitMembers.find(um => um.unit_id === u.id && um.user_id === userId);
      initial[u.id] = existing ? (existing.role === 'unit_captain' ? 'unit_captain' : 'member') : 'none';
    }
    setUnitSel(initial);
    setUnitModalUser({ id: userId, name: displayName });
  }

  function setUnitChoice(unitId: string, choice: UnitRoleChoice) {
    setUnitSel(prev => ({ ...prev, [unitId]: choice }));
  }

  async function saveMemberUnits() {
    if (!team || !unitModalUser || teamBusy) return;
    const changes: { unitId: string; nextRole: UnitRoleChoice }[] = [];
    for (const u of units) {
      const existing = unitMembers.find(um => um.unit_id === u.id && um.user_id === unitModalUser.id);
      const prevRole: UnitRoleChoice = existing ? (existing.role === 'unit_captain' ? 'unit_captain' : 'member') : 'none';
      const nextRole: UnitRoleChoice = unitSel[u.id] ?? 'none';
      if (nextRole !== prevRole) {
        changes.push({ unitId: u.id, nextRole });
      }
    }
    if (changes.length === 0) {
      setUnitModalUser(null);
      return;
    }
    // 10 birim sınırına takılmamak için önce çıkarmaları ('none') uygula
    changes.sort((a, b) => (a.nextRole === 'none' ? -1 : 1) - (b.nextRole === 'none' ? -1 : 1));
    setTeamRpcBusy(true);
    try {
      let hadSuccess = false;
      for (const ch of changes) {
        const { error } = await supabase.rpc('set_unit_member', {
          unit: ch.unitId,
          u: unitModalUser.id,
          member_role: ch.nextRole,
        });
        if (error) {
          if (hadSuccess) await reloadTeam();
          Alert.alert('Hata', errText(error));
          return;
        }
        hadSuccess = true;
      }
      await reloadTeam();
      hapticSuccess();
      setUnitModalUser(null);
    } catch (e) {
      Alert.alert('Hata', errText(e));
    } finally {
      setTeamRpcBusy(false);
    }
  }

  async function setUnitMemberRole(unitId: string, userId: string, memberRole: UnitRoleChoice) {
    if (await runUnitRpc('set_unit_member', { unit: unitId, u: userId, member_role: memberRole })) {
      hapticSuccess();
    }
  }

  function memberUnits(userId: string): { id: string; name: string; role: 'unit_captain' | 'member' }[] {
    const roleMap = new Map(
      unitMembers
        .filter(um => um.user_id === userId)
        .map(um => [um.unit_id, um.role === 'unit_captain' ? ('unit_captain' as const) : ('member' as const)]),
    );
    return units
      .filter(u => roleMap.has(u.id))
      .map(u => ({ id: u.id, name: u.name, role: roleMap.get(u.id)! }));
  }

  function confirmLeaveTeam() {
    if (!team || !session?.user.id || teamBusy) return;
    const uid = session.user.id;
    Alert.alert(
      'Takımdan ayrıl',
      role === 'captain'
        ? 'Kaptansın; başka üyeler varsa ayrılmadan önce kaptanlığı devretmen gerekir.'
        : 'Ayrılırsan takımın sohbetlerine ve görevlerine erişemezsin.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Takımdan ayrıl',
          style: 'destructive',
          onPress: () => runTeamRpc('remove_member', { t: team.id, u: uid }, 'Takımdan ayrıldın', undefined, 'Ayrılamazsın'),
        },
      ],
    );
  }

  function confirmSignOut() {
    Alert.alert('Çıkış yapılsın mı?', 'Tekrar giriş yapman gerekecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: signOut },
    ]);
  }

  function openDeleteModal() {
    setDelConfirm('');
    setDelErr('');
    setDelModal(true);
  }

  function closeDeleteModal() {
    if (!delBusy) setDelModal(false);
  }

  const canConfirmDelete = delConfirm.trim().replace(/[İı]/g, 'I').toUpperCase() === 'SIL';

  async function handleDeleteAccount() {
    if (!canConfirmDelete || delBusy) return;
    setDelBusy(true);
    setDelErr('');
    try {
      const res = await deleteAccount();
      if (!res.ok) {
        setDelErr(res.error || 'Hesap silinemedi.');
      } else {
        setDelModal(false);
      }
    } catch (e) {
      setDelErr(errText(e));
    } finally {
      setDelBusy(false);
    }
  }

  const unchanged = name.trim() === (me?.display_name ?? '') && color === (me?.avatar_color ?? AVATAR_COLORS[0]);
  const canSaveTeamName = Boolean(team && teamName.trim() && teamName.trim() !== team.name);
  const label = { color: c.muted, fontSize: 13 } as const;
  const sectionLabel = { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.6, color: c.muted } as const;
  const visibleMembers = members.filter(m => Boolean(profiles[m.user_id]));
  const uid = session?.user.id;
  const isTeamCaptain = role === 'captain';
  const myCaptainUnitIds = new Set(
    uid ? unitMembers.filter(um => um.user_id === uid && um.role === 'unit_captain').map(um => um.unit_id) : [],
  );
  const visibleUnits = isTeamCaptain ? units : units.filter(u => myCaptainUnitIds.has(u.id));
  const manageUnit = visibleUnits.find(u => u.id === manageUnitId) ?? null;
  const supportRows: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle?: string;
    onPress: () => void;
  }[] = [
    {
      key: 'feedback',
      icon: 'chatbox-ellipses-outline',
      title: 'Geri bildirim gönder',
      subtitle: 'Hata bildir, fikir paylaş veya ekran görüntüsü ilet.',
      onPress: () => router.push('/geri-bildirim'),
    },
    {
      key: 'privacy',
      icon: 'shield-checkmark-outline',
      title: 'Gizlilik Politikası',
      onPress: () => Linking.openURL(`${WEB_URL}/gizlilik`),
    },
    {
      key: 'kvkk',
      icon: 'document-text-outline',
      title: 'KVKK Aydınlatma Metni',
      onPress: () => Linking.openURL(`${WEB_URL}/kvkk`),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: Math.max(24, insets.bottom + 12) }}
      >
        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>PROFİL</Text>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={name.trim() || me?.display_name || '?'} color={color} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>{me?.display_name}</Text>
                <Text style={label}>{session?.user.email}</Text>
              </View>
            </View>
            <Input label="Ad" value={name} onChangeText={setName} />
            <View style={{ gap: 6 }}>
              <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Profil rengi</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {AVATAR_COLORS.map(swatch => {
                  const selected = color === swatch;
                  return (
                    <Pressable
                      key={swatch}
                      onPress={() => setColor(swatch)}
                      accessibilityRole="button"
                      accessibilityLabel={`Profil rengi ${swatch}`}
                      accessibilityState={{ selected }}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        backgroundColor: swatch,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: selected ? 2.5 : 0,
                        borderColor: c.text,
                      }}
                    >
                      {selected && <Ionicons name="checkmark" size={18} color="#fff" />}
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Button title="Kaydet" onPress={save} loading={busy} disabled={name.trim().length < 2 || unchanged} />
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>GÖRÜNÜM</Text>
          <Card>
            <View style={{ backgroundColor: c.sidebar, borderRadius: 10, padding: 3, flexDirection: 'row', gap: 4 }}>
              {THEME_OPTIONS.map(opt => {
                const selected = pref === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => { hapticLight(); setPref(opt.key); }}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected }}
                    style={{
                      minHeight: 44,
                      flex: 1,
                      borderRadius: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: 8,
                      backgroundColor: selected ? c.brandSolid : 'transparent',
                    }}
                  >
                    <Text style={{ color: selected ? '#fff' : c.muted, fontWeight: '600', fontSize: 14 }}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>TAKIM</Text>
          <Card>
            <View style={{ gap: 2 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{team?.name ?? 'Takım yok'}</Text>
              <Text style={label}>
                {team ? `${role === 'captain' ? 'Kaptansın' : 'Üyesin'} · ${members.length} üye` : 'Henüz bir takıma bağlı değilsin.'}
              </Text>
            </View>

            {role === 'captain' && team && (
              <View style={{ gap: 10 }}>
                <Input label="Takım adı" value={teamName} onChangeText={setTeamName} maxLength={60} />
                {canSaveTeamName && (
                  <Button
                    title="Takım adını kaydet"
                    onPress={saveTeamName}
                    loading={savingTeamName}
                    disabled={!canSaveTeamName || teamRpcBusy}
                  />
                )}
              </View>
            )}

            {visibleMembers.length > 0 && (
              <View style={{ gap: 8 }}>
                {visibleMembers.map((m, idx) => (
                  <View
                    key={m.user_id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      borderTopWidth: idx > 0 ? 1 : 0,
                      borderTopColor: c.border,
                      paddingTop: idx > 0 ? 8 : 0,
                    }}
                  >
                    <Avatar name={profiles[m.user_id].display_name} color={profiles[m.user_id].avatar_color} size={28} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ color: c.text }}>{profiles[m.user_id].display_name}</Text>
                      {(m.role === 'captain' || memberUnits(m.user_id).length > 0) && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                          {m.role === 'captain' && <Badge tone="brand" label="KAPTAN" />}
                          {memberUnits(m.user_id).map(u => (
                            <Badge
                              key={u.id}
                              tone={u.role === 'unit_captain' ? 'ok' : 'neutral'}
                              label={u.role === 'unit_captain' ? `${u.name} · Kaptan` : u.name}
                            />
                          ))}
                        </View>
                      )}
                    </View>
                    {role === 'captain' && (
                      <Pressable
                        onPress={() => openUnitModal(m.user_id, profiles[m.user_id].display_name)}
                        disabled={teamBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`${profiles[m.user_id].display_name} birimlerini düzenle`}
                        style={({ pressed }) => ({
                          minHeight: 44,
                          minWidth: 44,
                          paddingHorizontal: 8,
                          justifyContent: 'center',
                          alignItems: 'center',
                          borderRadius: 8,
                          opacity: teamBusy ? 0.5 : pressed ? 0.7 : 1,
                        })}
                      >
                        <Text style={{ color: c.brand, fontSize: 13.5, fontWeight: '600' }}>Birimler</Text>
                      </Pressable>
                    )}
                    {role === 'captain' && m.user_id !== session?.user.id && (
                      <Pressable
                        onPress={() => openMemberMenu(m.user_id, profiles[m.user_id].display_name, m.role)}
                        disabled={teamBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`${profiles[m.user_id].display_name} üyesini yönet`}
                        style={({ pressed }) => ({
                          minHeight: 44,
                          paddingHorizontal: 10,
                          justifyContent: 'center',
                          alignItems: 'center',
                          borderRadius: 8,
                          opacity: teamBusy ? 0.5 : pressed ? 0.7 : 1,
                        })}
                      >
                        <Text style={{ color: c.brand, fontSize: 13.5, fontWeight: '600' }}>Yönet</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            )}

            {role === 'captain' && team && (
              <View style={{ gap: 8 }}>
                <View style={{ backgroundColor: c.sidebar, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={label}>Davet kodu</Text>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 14, letterSpacing: 1 }}>{team.invite_code}</Text>
                </View>
                <Button
                  title="Davet paylaş"
                  variant="secondary"
                  onPress={() => Share.share({
                    message: `DerinChat'te ${team.name} takımına katıl. Davet kodu: ${team.invite_code}\n${WEB_URL}/katil/${team.invite_code}`,
                  })}
                />
                <Button
                  title="Davet kodunu yenile"
                  variant="secondary"
                  disabled={teamBusy}
                  onPress={confirmRegenerateInvite}
                />
              </View>
            )}

            {team && session?.user.id && (
              <Button
                title="Takımdan ayrıl"
                variant="secondary"
                disabled={teamBusy}
                onPress={confirmLeaveTeam}
              />
            )}
          </Card>
        </View>

        {team && (isTeamCaptain || visibleUnits.length > 0) && (
          <View style={{ gap: 6 }}>
            <Text style={sectionLabel}>BİRİMLER</Text>
            <Card>
              <Text style={label}>
                {isTeamCaptain
                  ? 'Elektronik, Yazılım gibi birimler oluştur; her biri için otomatik özel kanal açılır.'
                  : 'Kaptanı olduğun birimlerin üyelerini yönetebilirsin.'}
              </Text>
              {isTeamCaptain && (
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Input label="Birim adı" value={unitName} onChangeText={setUnitName} maxLength={40} />
                  </View>
                  <Button
                    title="Ekle"
                    style={{ minHeight: 44 }}
                    loading={teamRpcBusy}
                    disabled={!unitName.trim() || teamBusy}
                    onPress={addUnit}
                  />
                </View>
              )}
              {visibleUnits.length === 0 ? (
                <Text style={label}>Henüz birim yok.</Text>
              ) : visibleUnits.map((u, idx) => (
                <View
                  key={u.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    borderTopWidth: idx > 0 ? 1 : 0,
                    borderTopColor: c.border,
                    paddingTop: idx > 0 ? 6 : 0,
                  }}
                >
                  <Text style={{ color: c.text, flex: 1, fontWeight: '500' }}>{u.name}</Text>
                  <Pressable
                    onPress={() => setManageUnitId(u.id)}
                    disabled={teamBusy}
                    accessibilityRole="button"
                    accessibilityLabel={`${u.name} birimi üyelerini yönet`}
                    style={({ pressed }) => ({
                      minHeight: 44,
                      minWidth: 44,
                      paddingHorizontal: 10,
                      justifyContent: 'center',
                      alignItems: 'center',
                      borderRadius: 8,
                      opacity: teamBusy ? 0.5 : pressed ? 0.7 : 1,
                    })}
                  >
                    <Text style={{ color: c.brand, fontSize: 13.5, fontWeight: '600' }}>Üyeler</Text>
                  </Pressable>
                  {isTeamCaptain && (
                    <Pressable
                      onPress={() => confirmDeleteUnit(u.id, u.name)}
                      disabled={teamBusy}
                      accessibilityRole="button"
                      accessibilityLabel={`${u.name} birimini sil`}
                      style={({ pressed }) => ({
                        minHeight: 44,
                        minWidth: 44,
                        paddingHorizontal: 10,
                        justifyContent: 'center',
                        alignItems: 'center',
                        borderRadius: 8,
                        opacity: teamBusy ? 0.5 : pressed ? 0.7 : 1,
                      })}
                    >
                      <Text style={{ color: c.danger, fontSize: 13.5, fontWeight: '600' }}>Sil</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </Card>
          </View>
        )}

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>DERİNAI</Text>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>DerinAI</Text>
              <Badge tone={aiStatus?.online ? 'ok' : 'neutral'} label={aiStatus?.online ? 'Çevrimiçi' : 'Bağlı değil'} />
            </View>
            <Text style={label}>{aiStatus?.online ? 'Çevrimiçi · Vertex AI (7/24)' : "Bağlı değil: kaptanın web Ayarlar → Bağlayıcılar bölümünden Vertex AI bağlaması gerekir."}</Text>
            <Text style={label}>AI bağlayıcıları web uygulamasındaki Ayarlar → Bağlayıcılar bölümünden yönetilir.</Text>
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>BİLDİRİMLER</Text>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            <Pressable
              onPress={async () => {
                hapticLight();
                const next = await enableNotificationsOrOpenSettings(session?.user.id);
                setPushPerm(next);
              }}
              accessibilityRole="button"
              accessibilityLabel="Anlık bildirim ayarları"
              style={({ pressed }) => ({
                minHeight: 52,
                paddingHorizontal: 16,
                paddingVertical: 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: pressed ? c.surface2 : 'transparent',
              })}
            >
              <Ionicons name="notifications-outline" size={20} color={c.muted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>Anlık bildirimler</Text>
                <Text style={{ color: c.muted, fontSize: 12.5 }}>
                  {pushPerm === 'granted'
                    ? 'DerinAI ve görev bildirimleri açık · Ayarlar için dokun'
                    : pushPerm === 'unsupported'
                      ? 'Yalnızca fiziksel cihazda desteklenir'
                      : 'Kapalı · Dokunarak izin ver veya ayarları aç'}
                </Text>
              </View>
              <Badge
                tone={pushPerm === 'granted' ? 'ok' : pushPerm === 'unsupported' ? 'neutral' : 'warn'}
                label={pushPerm === 'granted' ? 'Açık' : pushPerm === 'unsupported' ? 'Cihaz yok' : 'Kapalı'}
              />
            </Pressable>
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>DESTEK & GİZLİLİK</Text>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {supportRows.map((row, idx) => (
              <Pressable
                key={row.key}
                onPress={row.onPress}
                accessibilityRole="button"
                accessibilityLabel={row.title}
                style={({ pressed }) => ({
                  minHeight: 48,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: c.border,
                  backgroundColor: pressed ? c.surface2 : 'transparent',
                })}
              >
                <Ionicons name={row.icon} size={20} color={c.muted} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{row.title}</Text>
                  {!!row.subtitle && (
                    <Text style={{ color: c.muted, fontSize: 12.5 }}>{row.subtitle}</Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              </Pressable>
            ))}
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>UYGULAMA</Text>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            <Pressable
              onPress={handleCheckUpdate}
              disabled={checkingUpdate}
              accessibilityRole="button"
              accessibilityLabel="Güncellemeleri kontrol et"
              style={({ pressed }) => ({
                minHeight: 48,
                paddingHorizontal: 16,
                paddingVertical: 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: pressed ? c.surface2 : 'transparent',
                opacity: checkingUpdate ? 0.75 : 1,
              })}
            >
              <Ionicons name="cloud-download-outline" size={20} color={c.muted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>
                  {checkingUpdate ? 'Kontrol ediliyor…' : 'Güncellemeleri kontrol et'}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12.5 }}>
                  Sürüm {getAppVersionLabel()} · APK indirmeden güncellenir
                </Text>
              </View>
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={c.brand} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              )}
            </Pressable>
          </Card>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={sectionLabel}>HESAP</Text>
          <Card>
            <Button title="Çıkış yap" variant="secondary" onPress={confirmSignOut} />
            <Pressable
              onPress={openDeleteModal}
              accessibilityRole="button"
              accessibilityLabel="Hesabı kalıcı olarak sil"
              style={({ pressed }) => ({
                minHeight: 46,
                borderRadius: 10,
                paddingHorizontal: 16,
                backgroundColor: c.dangerSoft,
                borderWidth: 1,
                borderColor: c.danger,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.85 : 1,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <Text style={{ color: c.danger, fontWeight: '600', fontSize: 15 }}>Hesabı kalıcı olarak sil</Text>
            </Pressable>
          </Card>
        </View>
      </ScrollView>
      <KeyboardSpacer />

      <Modal visible={unitModalUser !== null} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!teamRpcBusy) setUnitModalUser(null); }}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
          behavior="padding"
          automaticOffset
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
          >
            <Card style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}>
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{unitModalUser?.name} · Birimler</Text>
              {units.length === 0 ? (
                <Text style={label}>Önce BİRİMLER bölümünden birim oluştur.</Text>
              ) : units.map((u, idx) => (
                <View
                  key={u.id}
                  style={{
                    gap: 8,
                    borderTopWidth: idx > 0 ? 1 : 0,
                    borderTopColor: c.border,
                    paddingTop: idx > 0 ? 10 : 0,
                  }}
                >
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{u.name}</Text>
                  <UnitRoleChips
                    value={unitSel[u.id] ?? 'none'}
                    disabled={teamRpcBusy}
                    labelPrefix={u.name}
                    onChange={next => setUnitChoice(u.id, next)}
                  />
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Vazgeç"
                  variant="secondary"
                  style={{ flex: 1, minHeight: 44 }}
                  disabled={teamRpcBusy}
                  onPress={() => setUnitModalUser(null)}
                />
                <Button
                  title="Kaydet"
                  style={{ flex: 1, minHeight: 44 }}
                  loading={teamRpcBusy}
                  disabled={units.length === 0}
                  onPress={saveMemberUnits}
                />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={manageUnit !== null} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!teamRpcBusy) setManageUnitId(null); }}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
          behavior="padding"
          automaticOffset
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
          >
            <Card style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', flex: 1 }}>
                  {manageUnit?.name} · Üyeler
                </Text>
                <Pressable
                  onPress={() => setManageUnitId(null)}
                  disabled={teamRpcBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
                >
                  <Ionicons name="close" size={20} color={c.muted} />
                </Pressable>
              </View>
              {manageUnit && visibleMembers.map((m, idx) => {
                const profile = profiles[m.user_id];
                const existing = unitMembers.find(um => um.unit_id === manageUnit.id && um.user_id === m.user_id);
                const currentRole: UnitRoleChoice = existing
                  ? (existing.role === 'unit_captain' ? 'unit_captain' : 'member')
                  : 'none';
                return (
                  <View
                    key={m.user_id}
                    style={{
                      gap: 8,
                      borderTopWidth: idx > 0 ? 1 : 0,
                      borderTopColor: c.border,
                      paddingTop: idx > 0 ? 10 : 0,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Avatar name={profile.display_name} color={profile.avatar_color} size={30} />
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{profile.display_name}</Text>
                        {m.role === 'captain' && <Badge tone="brand" label="KAPTAN" />}
                      </View>
                      {!isTeamCaptain && (
                        currentRole === 'unit_captain' ? (
                          <Badge tone="ok" label="B. Kaptanı" />
                        ) : (
                          <Pressable
                            onPress={() => {
                              const nextRole: UnitRoleChoice = currentRole === 'member' ? 'none' : 'member';
                              void setUnitMemberRole(manageUnit.id, m.user_id, nextRole);
                            }}
                            disabled={teamBusy}
                            accessibilityRole="button"
                            accessibilityLabel={`${profile.display_name} ${currentRole === 'member' ? 'çıkar' : 'ekle'}`}
                            style={({ pressed }) => ({
                              minHeight: 44,
                              minWidth: 68,
                              paddingHorizontal: 14,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: currentRole === 'member' ? c.danger : c.brand,
                              backgroundColor: currentRole === 'member' ? c.dangerSoft : c.brandSoft,
                              alignItems: 'center',
                              justifyContent: 'center',
                              opacity: teamBusy ? 0.5 : pressed ? 0.8 : 1,
                            })}
                          >
                            <Text
                              style={{
                                color: currentRole === 'member' ? c.danger : c.brand,
                                fontSize: 13.5,
                                fontWeight: '600',
                              }}
                            >
                              {currentRole === 'member' ? 'Çıkar' : 'Ekle'}
                            </Text>
                          </Pressable>
                        )
                      )}
                    </View>
                    {isTeamCaptain && (
                      <UnitRoleChips
                        value={currentRole}
                        disabled={teamBusy}
                        labelPrefix={profile.display_name}
                        onChange={next => {
                          if (next !== currentRole) {
                            void setUnitMemberRole(manageUnit.id, m.user_id, next);
                          }
                        }}
                      />
                    )}
                  </View>
                );
              })}
              <Button
                title="Kapat"
                variant="secondary"
                style={{ minHeight: 44 }}
                disabled={teamRpcBusy}
                onPress={() => setManageUnitId(null)}
              />
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={delModal} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={closeDeleteModal}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
          behavior="padding"
          automaticOffset
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
          >
            <Card style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}>
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Hesabı kalıcı olarak sil</Text>
              <Text style={{ color: c.muted, fontSize: 13.5, lineHeight: 19 }}>
                Bu işlem geri alınamaz. Profilin, özel DerinAI sohbetlerin, geri bildirim kayıtların ve tek üyesi olduğun takım verileri kalıcı olarak silinir. Birden fazla üyesi olan bir takımın tek kaptanıysan önce kaptanlığı devretmelisin.
              </Text>
              {!!delErr && (
                <View
                  accessibilityRole="alert"
                  style={{
                    backgroundColor: c.dangerSoft,
                    borderRadius: 10,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: c.danger,
                  }}
                >
                  <Text style={{ color: c.danger, fontSize: 13.5, lineHeight: 19 }}>{delErr}</Text>
                </View>
              )}
              <Input
                label='Onaylamak için "SİL" yaz'
                value={delConfirm}
                onChangeText={setDelConfirm}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!delBusy}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Vazgeç"
                  variant="secondary"
                  style={{ flex: 1, minHeight: 44 }}
                  disabled={delBusy}
                  onPress={closeDeleteModal}
                />
                <Button
                  title="Hesabı sil"
                  variant="danger"
                  style={{ flex: 1, minHeight: 44 }}
                  loading={delBusy}
                  disabled={!canConfirmDelete}
                  onPress={handleDeleteAccount}
                />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
