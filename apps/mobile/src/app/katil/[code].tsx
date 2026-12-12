// Davet derin bağlantısı: derinchat://katil/<KOD>
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { Avatar, Button, Card } from '../../components/ui';

interface InviteInfo {
  name: string;
  members: number;
}

export default function Katil() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { ready, session, team, reloadTeam } = useApp();
  const rawCode = Array.isArray(code) ? code[0] : code;
  const candidateCode = (rawCode ?? '').trim().toUpperCase();
  const normalizedCode = /^[A-Z0-9]{4,16}$/.test(candidateCode) ? candidateCode : '';

  const [info, setInfo] = useState<InviteInfo | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !session || team) return;
    if (!normalizedCode) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    setInfo(undefined);
    setErr('');
    (async () => {
      try {
        const { data, error } = await supabase.rpc('preview_invite', { code: normalizedCode });
        if (!cancelled) setInfo(error ? null : ((data as InviteInfo | null) ?? null));
      } catch {
        if (!cancelled) setInfo(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, session, team, normalizedCode]);

  async function join() {
    if (busy || !normalizedCode) return;
    setBusy(true);
    setErr('');
    try {
      const { error } = await supabase.rpc('join_team', { code: normalizedCode });
      if (error) {
        setErr(errText(error));
        return;
      }
      await reloadTeam();
      router.replace('/takim');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator color={c.brand} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        paddingHorizontal: 20,
        paddingTop: Math.max(insets.top + 16, 24),
        paddingBottom: Math.max(insets.bottom + 24, 32),
      }}
    >
      {!session ? (
        <Card style={{ alignItems: 'center' }}>
          <Avatar name="DerinChat" size={44} ai />
          <Text style={{ color: c.text, fontSize: 19, fontWeight: '700', textAlign: 'center' }}>
            Takım daveti
          </Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
            Daveti görmek ve takıma katılmak için önce giriş yap.
          </Text>
          <Button
            title="Giriş yap"
            onPress={() => router.replace(normalizedCode ? { pathname: '/giris', params: { invite: normalizedCode } } : '/giris')}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      ) : team ? (
        <Card style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: c.brandSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="people" size={24} color={c.brand} />
          </View>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
            Zaten {team.name} takımındasın
          </Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
            Şimdilik bir kişi tek takımda olabilir.
          </Text>
          <Button
            title="Uygulamaya dön"
            onPress={() => router.replace('/')}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      ) : info === undefined ? (
        <Card style={{ alignItems: 'center', paddingVertical: 32 }}>
          <ActivityIndicator color={c.brand} />
          <Text style={{ color: c.muted, fontSize: 14 }}>Davet kontrol ediliyor...</Text>
        </Card>
      ) : info === null ? (
        <Card style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: c.dangerSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="alert-circle-outline" size={24} color={c.danger} />
          </View>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
            Bu davet geçersiz
          </Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
            Kod değişmiş olabilir; kaptandan yeni bağlantı iste.
          </Text>
          <Button
            title="Uygulamaya dön"
            variant="secondary"
            onPress={() => router.replace('/')}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      ) : (
        <Card style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: c.brandSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="people" size={24} color={c.brand} />
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ color: c.text, fontSize: 21, fontWeight: '700', textAlign: 'center' }}>
              {info.name}
            </Text>
            <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center' }}>
              {info.members} üye seni bekliyor
            </Text>
          </View>
          {!!err && (
            <View
              accessibilityRole="alert"
              style={{
                alignSelf: 'stretch',
                backgroundColor: c.dangerSoft,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: c.danger, fontSize: 14, lineHeight: 20 }}>{err}</Text>
            </View>
          )}
          <Button
            title="Takıma katıl"
            onPress={join}
            loading={busy}
            style={{ alignSelf: 'stretch' }}
          />
          <Button
            title="Uygulamaya dön"
            variant="secondary"
            onPress={() => router.replace('/')}
            disabled={busy}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      )}
    </ScrollView>
  );
}
