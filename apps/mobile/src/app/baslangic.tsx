import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { Button, Card, Input } from '../components/ui';

export default function Baslangic() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { session, team, reloadTeam, signOut } = useApp();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'join' | 'create' | null>(null);
  if (!session) return <Redirect href="/giris" />;
  if (team) return <Redirect href="/" />;

  async function run(kind: 'join' | 'create') {
    if (busy !== null) return;
    setBusy(kind); setErr('');
    try {
      const { error } = kind === 'join'
        ? await supabase.rpc('join_team', { code: code.trim() })
        : await supabase.rpc('create_team', { team_name: name.trim() });
      if (error) setErr(errText(error)); else await reloadTeam();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  function confirmSignOut() {
    Alert.alert('Çıkış yapılsın mı?', 'Mevcut oturumundan çıkış yapılacak.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: () => { void signOut(); } },
    ]);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom + 24, 32), gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 4, paddingHorizontal: 2 }}>
          <Text style={{ color: c.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>Takımını seç</Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>
            Bir takıma davet koduyla katıl ya da yeni bir takım kur.
          </Text>
        </View>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="people-outline" size={18} color={c.brand} />
            <Text style={{ color: c.text, fontSize: 15.5, fontWeight: '600' }}>Davet koduyla katıl</Text>
          </View>
          <Input label="Davet kodu" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="Ör. 7F3A9C2B" />
          <Button title="Katıl" onPress={() => run('join')} loading={busy === 'join'} disabled={!code.trim() || busy !== null} />
        </Card>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="add-circle-outline" size={18} color={c.brand} />
            <Text style={{ color: c.text, fontSize: 15.5, fontWeight: '600' }}>Yeni takım kur</Text>
          </View>
          <Input label="Yeni takım adı" value={name} onChangeText={setName} placeholder="Ör. DerinMavi" />
          <Button title="Takımı kur (kaptan sen olursun)" variant="secondary" onPress={() => run('create')} loading={busy === 'create'} disabled={!name.trim() || busy !== null} />
        </Card>
        {!!err && (
          <View accessibilityRole="alert" style={{ backgroundColor: c.dangerSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ color: c.danger, fontSize: 14 }}>{err}</Text>
          </View>
        )}
        <Button title="Çıkış yap" variant="secondary" onPress={confirmSignOut} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
