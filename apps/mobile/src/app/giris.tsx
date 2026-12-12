import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { Avatar, Button, Card, Input } from '../components/ui';

export default function Giris() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { session } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (session) return <Redirect href="/" />;

  async function submit() {
    if (busy) return;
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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingHorizontal: 20,
          paddingTop: Math.max(insets.top + 32, 56),
          paddingBottom: Math.max(insets.bottom + 24, 36),
          gap: 18,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 12, paddingHorizontal: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name="DerinChat" size={40} ai />
            <Text style={{ color: c.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 }}>
              Derin<Text style={{ color: c.brand }}>Chat</Text>
            </Text>
          </View>
          <Text style={{ color: c.muted, fontSize: 15, lineHeight: 22 }}>Konuş, DerinAI işleri listeye yazsın.</Text>
          <View
            style={{
              borderLeftWidth: 3,
              borderLeftColor: c.brandSolid,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 12,
              padding: 12,
              gap: 4,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="checkmark-circle" size={14} color={c.ok} />
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: c.brand }}>DerinAI · Görev eklendi</Text>
            </View>
            <Text style={{ fontSize: 14.5, fontWeight: '500', color: c.text, lineHeight: 20 }}>
              Cuma müşteri demosunu hazırla
            </Text>
          </View>
        </View>
        <Card>
          <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</Text>
          {mode === 'register' && <Input label="Adın" value={name} onChangeText={setName} autoComplete="name" />}
          <Input label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Input
            label="Şifre"
            value={pw}
            onChangeText={setPw}
            secureTextEntry={!showPw}
            autoComplete={mode === 'login' ? 'password' : 'new-password'}
            rightElement={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
                onPress={() => setShowPw(v => !v)}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 }}
              >
                <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.muted} />
              </Pressable>
            }
          />
          {msg && (
            <View accessibilityRole="alert" style={{ backgroundColor: msg.err ? c.dangerSoft : c.okSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: msg.err ? c.danger : c.ok, fontSize: 14, lineHeight: 20 }}>{msg.text}</Text>
            </View>
          )}
          <Button title={mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'} onPress={submit} loading={busy} />
          <Pressable
            accessibilityRole="button"
            onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setMsg(null); setShowPw(false); }}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}
          >
            <Text style={{ color: c.brand, fontWeight: '600' }}>{mode === 'login' ? 'Hesabın yok mu? Kayıt ol' : 'Hesabın var mı? Giriş yap'}</Text>
          </Pressable>
        </Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => { void Linking.openURL('https://derinchat.vercel.app/gizlilik'); }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <Text style={{ color: c.muted, fontSize: 13, textDecorationLine: 'underline' }}>Gizlilik Politikası</Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => { void Linking.openURL('https://derinchat.vercel.app/kvkk'); }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <Text style={{ color: c.muted, fontSize: 13, textDecorationLine: 'underline' }}>KVKK Aydınlatma Metni</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
