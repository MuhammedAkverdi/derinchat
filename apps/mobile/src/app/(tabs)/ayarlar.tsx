// Ayarlar (mobil): profil, takım ve davet kodu, AI durumu, çıkış. AI hesapları web'den yönetilir.
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { AVATAR_COLORS, Avatar, Badge, Button, Card, Input } from '../../components/ui';

const WEB_URL = 'https://derinchat.vercel.app';

export default function Ayarlar() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me, session, team, role, members, profiles, aiStatus, reloadTeam, signOut } = useApp();
  const [name, setName] = useState(me?.display_name ?? '');
  const [color, setColor] = useState<string>(me?.avatar_color ?? AVATAR_COLORS[0]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(me?.display_name ?? '');
    setColor(me?.avatar_color ?? AVATAR_COLORS[0]);
  }, [me?.display_name, me?.avatar_color]);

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
        Alert.alert('Kaydedildi');
      }
    } finally {
      setBusy(false);
    }
  }

  function confirmSignOut() {
    Alert.alert('Çıkış yapılsın mı?', 'Tekrar giriş yapman gerekecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: signOut },
    ]);
  }

  const unchanged = name.trim() === (me?.display_name ?? '') && color === (me?.avatar_color ?? AVATAR_COLORS[0]);
  const label = { color: c.muted, fontSize: 13 } as const;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: Math.max(24, insets.bottom + 12) }}
      >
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

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{team?.name}</Text>
        <Text style={label}>{role === 'captain' ? 'Kaptansın' : 'Üyesin'} · {members.length} üye</Text>
        {members.map(m => profiles[m.user_id] && (
          <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={profiles[m.user_id].display_name} color={profiles[m.user_id].avatar_color} size={28} />
            <Text style={{ color: c.text, flex: 1 }}>{profiles[m.user_id].display_name}</Text>
            {m.role === 'captain' && <Badge tone="brand" label="KAPTAN" />}
          </View>
        ))}
        {role === 'captain' && team && (
          <Button title={`Davet et (kod: ${team.invite_code})`} variant="secondary"
            onPress={() => Share.share({ message: `DerinChat'te ${team.name} takımına katıl. Davet kodu: ${team.invite_code}` })} />
        )}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>DerinAI</Text>
          <Badge tone={aiStatus?.online ? 'ok' : 'neutral'} label={aiStatus?.online ? 'Çevrimiçi' : 'Bağlı değil'} />
        </View>
        <Text style={label}>{aiStatus?.online ? 'Çevrimiçi · Vertex AI (7/24)' : "Bağlı değil: kaptanın web Ayarlar → Bağlayıcılar bölümünden Vertex AI bağlaması gerekir."}</Text>
        <Text style={label}>AI bağlayıcıları web uygulamasındaki Ayarlar → Bağlayıcılar bölümünden yönetilir.</Text>
      </Card>

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Geri bildirim</Text>
        <Text style={label}>Hata bildir, fikir paylaş veya ekran görüntüsü ilet.</Text>
        <Button title="Geri bildirim gönder / Bildirimlerim" variant="secondary" onPress={() => router.push('/geri-bildirim')} />
      </Card>

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Gizlilik ve KVKK</Text>
        <Button title="Gizlilik Politikası" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/gizlilik`)} />
        <Button title="KVKK Aydınlatma Metni" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/kvkk`)} />
      </Card>

      <Button title="Çıkış yap" variant="secondary" onPress={confirmSignOut} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
