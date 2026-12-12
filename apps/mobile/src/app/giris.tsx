import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { Avatar, Button, Card, Input } from '../components/ui';

type Mode = 'login' | 'register' | 'forgot' | 'sent';

const WEB_URL = 'https://derinchat.vercel.app';

export default function Giris() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { session } = useApp();
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const inviteCode = (Array.isArray(invite) ? invite[0] : invite)?.trim().toUpperCase() || '';
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sentText, setSentText] = useState('');
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (session) return <Redirect href={inviteCode ? (`/katil/${encodeURIComponent(inviteCode)}` as any) : '/'} />;

  function switchMode(next: Mode) {
    setMode(next);
    setMsg(null);
    setShowPw(false);
  }

  async function submit() {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const trimmedEmail = email.trim();
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password: pw });
        if (error) throw error;
      } else if (mode === 'register') {
        if (!consent) throw new Error('Devam etmek için gizlilik ve KVKK onayını işaretlemelisin.');
        if (name.trim().length < 2) throw new Error('Adını yaz (en az 2 harf).');
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password: pw,
          options: {
            data: {
              display_name: name.trim(),
              kvkk_accepted_at: new Date().toISOString(),
            },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setSentText(`${trimmedEmail || 'E-posta'} adresine bir onay bağlantısı gönderdik. Onayladıktan sonra giriş yap.`);
          switchMode('sent');
        }
      } else if (mode === 'forgot') {
        if (!trimmedEmail) throw new Error('E-posta adresini yaz.');
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: `${WEB_URL}/giris`,
        });
        if (error) throw error;
        setSentText(`${trimmedEmail} adresine şifre sıfırlama bağlantısı gönderdik.`);
        switchMode('sent');
      }
    } catch (e) { setMsg({ text: errText(e), err: true }); } finally { setBusy(false); }
  }

  const cardTitles: Record<Exclude<Mode, 'sent'>, { title: string; subtitle?: string }> = {
    login: { title: 'Giriş yap' },
    register: { title: 'Hesap oluştur' },
    forgot: { title: 'Şifreni mi unuttun?', subtitle: 'E-postanı yaz, sıfırlama bağlantısı gönderelim.' },
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" automaticOffset>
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
        {mode === 'sent' ? (
          <Card>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="mail-outline" size={22} color={c.brand} />
            </View>
            <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>E-postanı kontrol et</Text>
            <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>{sentText}</Text>
            <Button title="Girişe dön" variant="secondary" onPress={() => switchMode('login')} />
          </Card>
        ) : (
          <Card>
            <View style={{ gap: 4 }}>
              <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{cardTitles[mode].title}</Text>
              {!!cardTitles[mode].subtitle && (
                <Text style={{ color: c.muted, fontSize: 13.5, lineHeight: 19 }}>{cardTitles[mode].subtitle}</Text>
              )}
            </View>
            {mode === 'register' && <Input label="Adın" value={name} onChangeText={setName} autoComplete="name" />}
            <Input label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
            {mode !== 'forgot' && (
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
            )}
            {mode === 'login' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => switchMode('forgot')}
                style={{ minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 4, marginTop: -4 }}
              >
                <Text style={{ color: c.brand, fontSize: 13.5, fontWeight: '600' }}>Şifremi unuttum</Text>
              </Pressable>
            )}
            {mode === 'register' && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: consent }}
                  accessibilityLabel="Gizlilik politikası ve KVKK aydınlatma metni onayı"
                  onPress={() => setConsent(v => !v)}
                  style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginTop: -8 }}
                >
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      borderWidth: 1.5,
                      borderColor: consent ? c.brandSolid : c.border,
                      backgroundColor: consent ? c.brandSolid : c.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {consent && <Ionicons name="checkmark" size={14} color="#fff" />}
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => setConsent(v => !v)}
                  style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
                    Gizlilik politikasını ve KVKK aydınlatma metnini okudum, verilerimin yurt dışında işlenmesine açık rıza veriyorum. (Bağlantılar aşağıdadır.)
                  </Text>
                </Pressable>
              </View>
            )}
            {msg && (
              <View accessibilityRole="alert" style={{ backgroundColor: msg.err ? c.dangerSoft : c.okSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
                <Text style={{ color: msg.err ? c.danger : c.ok, fontSize: 14, lineHeight: 20 }}>{msg.text}</Text>
              </View>
            )}
            <Button
              title={
                mode === 'login'
                  ? 'Giriş yap'
                  : mode === 'register'
                    ? 'Hesap oluştur'
                    : 'Sıfırlama bağlantısı gönder'
              }
              onPress={submit}
              loading={busy}
              disabled={mode === 'register' && !consent}
            />
            {mode === 'register' && !consent && (
              <Text style={{ color: c.muted, fontSize: 12.5, textAlign: 'center' }}>
                Devam etmek için gizlilik ve KVKK onayını işaretle.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => switchMode(mode === 'login' ? 'register' : 'login')}
              style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text style={{ color: c.brand, fontWeight: '600' }}>
                {mode === 'login' ? 'Hesabın yok mu? Kayıt ol' : mode === 'register' ? 'Hesabın var mı? Giriş yap' : 'Girişe dön'}
              </Text>
            </Pressable>
          </Card>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => { void Linking.openURL(`${WEB_URL}/gizlilik`); }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <Text style={{ color: c.muted, fontSize: 13, textDecorationLine: 'underline' }}>Gizlilik Politikası</Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => { void Linking.openURL(`${WEB_URL}/kvkk`); }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <Text style={{ color: c.muted, fontSize: 13, textDecorationLine: 'underline' }}>KVKK Aydınlatma Metni</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
