// Ayarlar (mobil): profil, takım ve davet kodu, AI durumu, çıkış. AI hesapları web'den yönetilir.
import { useState } from 'react';
import { Alert, Linking, ScrollView, Share, Text, View } from 'react-native';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { Avatar, Button, Card, Input } from '../../components/ui';

const WEB_URL = 'https://derinchat.vercel.app';

export default function Ayarlar() {
  const c = useColors();
  const { me, session, team, role, members, profiles, aiStatus, reloadTeam, signOut } = useApp();
  const [name, setName] = useState(me?.display_name ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!me || name.trim().length < 2) return;
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', me.id);
    setBusy(false);
    if (error) Alert.alert('Hata', errText(error)); else { reloadTeam(); Alert.alert('Kaydedildi'); }
  }

  const label = { color: c.muted, fontSize: 13 } as const;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={me?.display_name ?? '?'} color={me?.avatar_color} size={48} />
          <View><Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>{me?.display_name}</Text><Text style={label}>{session?.user.email}</Text></View>
        </View>
        <Input label="Ad" value={name} onChangeText={setName} />
        <Button title="Kaydet" onPress={save} loading={busy} disabled={name.trim() === me?.display_name} />
      </Card>

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{team?.name}</Text>
        <Text style={label}>{role === 'captain' ? 'Kaptansın' : 'Üyesin'} · {members.length} üye</Text>
        {members.map(m => profiles[m.user_id] && (
          <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={profiles[m.user_id].display_name} color={profiles[m.user_id].avatar_color} size={28} />
            <Text style={{ color: c.text, flex: 1 }}>{profiles[m.user_id].display_name}</Text>
            {m.role === 'captain' && <Text style={{ color: c.brand, fontSize: 12, fontWeight: '700' }}>KAPTAN</Text>}
          </View>
        ))}
        {role === 'captain' && team && (
          <Button title={`Davet et (kod: ${team.invite_code})`} variant="secondary"
            onPress={() => Share.share({ message: `DerinChat'te ${team.name} takımına katıl. Davet kodu: ${team.invite_code}` })} />
        )}
      </Card>

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>DerinAI</Text>
        <Text style={label}>{aiStatus?.online ? 'Çevrimiçi · Vertex AI (7/24)' : "Bağlı değil: kaptanın web Ayarlar → Bağlayıcılar bölümünden Vertex AI bağlaması gerekir."}</Text>
        <Text style={label}>AI bağlayıcıları web uygulamasındaki Ayarlar → Bağlayıcılar bölümünden yönetilir.</Text>
      </Card>

      <Card>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Gizlilik ve KVKK</Text>
        <Button title="Gizlilik Politikası" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/gizlilik`)} />
        <Button title="KVKK Aydınlatma Metni" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/kvkk`)} />
      </Card>

      <Button title="Çıkış yap" variant="secondary" onPress={signOut} />
    </ScrollView>
  );
}
