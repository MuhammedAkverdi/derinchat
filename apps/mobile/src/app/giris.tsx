import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { Button, Input } from '../components/ui';

export default function Giris() {
  const c = useColors();
  const { session } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (session) return <Redirect href="/" />;

  async function submit() {
    setBusy(true); setMsg(null);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
        if (error) throw error;
      } else {
        if (name.trim().length < 2) throw new Error('Adını yaz (en az 2 harf).');
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password: pw, options: { data: { display_name: name.trim() } } });
        if (error) throw error;
        if (!data.session) setMsg({ text: 'E-postana bir onay bağlantısı gönderdik. Onayladıktan sonra giriş yap.' });
      }
    } catch (e) { setMsg({ text: errText(e), err: true }); } finally { setBusy(false); }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.header }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled">
        <View style={{ padding: 28, paddingTop: 80, gap: 10 }}>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -0.5 }}>Derin<Text style={{ color: '#8fb2ff' }}>Chat</Text></Text>
          <Text style={{ color: '#c7d3f0', fontSize: 16, lineHeight: 22 }}>Konuş, DerinAI işleri listeye yazsın.</Text>
        </View>
        <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, gap: 14, paddingBottom: 48 }}>
          <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</Text>
          {mode === 'register' && <Input label="Adın" value={name} onChangeText={setName} autoComplete="name" />}
          <Input label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Input label="Şifre" value={pw} onChangeText={setPw} secureTextEntry autoComplete={mode === 'login' ? 'password' : 'new-password'} />
          {msg && <Text style={{ color: msg.err ? c.danger : c.ok, fontSize: 14 }}>{msg.text}</Text>}
          <Button title={mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'} onPress={submit} loading={busy} />
          <Pressable onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setMsg(null); }} style={{ alignItems: 'center', padding: 8 }}>
            <Text style={{ color: c.brand, fontWeight: '600' }}>{mode === 'login' ? 'Hesabın yok mu? Kayıt ol' : 'Hesabın var mı? Giriş yap'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
