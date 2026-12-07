import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { Button, Card, Input } from '../components/ui';

export default function Baslangic() {
  const c = useColors();
  const { session, team, reloadTeam } = useApp();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  if (!session) return <Redirect href="/giris" />;
  if (team) return <Redirect href="/" />;

  async function run(kind: 'join' | 'create') {
    setBusy(kind); setErr('');
    const { error } = kind === 'join' ? await supabase.rpc('join_team', { code }) : await supabase.rpc('create_team', { team_name: name });
    setBusy(null);
    if (error) setErr(errText(error)); else reloadTeam();
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: c.muted, fontSize: 15 }}>Bir takıma davet koduyla katıl ya da yeni takım kur.</Text>
      <Card>
        <Input label="Davet kodu" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="Ör. 7F3A9C2B" />
        <Button title="Katıl" onPress={() => run('join')} loading={busy === 'join'} disabled={!code.trim()} />
      </Card>
      <Card>
        <Input label="Yeni takım adı" value={name} onChangeText={setName} placeholder="Ör. DerinMavi" />
        <Button title="Takımı kur (kaptan sen olursun)" variant="secondary" onPress={() => run('create')} loading={busy === 'create'} disabled={!name.trim()} />
      </Card>
      {!!err && <Text style={{ color: c.danger }}>{err}</Text>}
      <Button title="Çıkış yap" variant="secondary" onPress={() => supabase.auth.signOut()} />
    </ScrollView>
  );
}
