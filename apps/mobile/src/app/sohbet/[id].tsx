// Tek DerinAI sohbeti ("yeni" = ilk mesajla oluşturulur)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { ChatView, type ChatMsg } from '../../components/ChatView';
import { Avatar, Empty } from '../../components/ui';

const SUGGESTIONS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'checkbox-outline', text: 'Bu hafta giriş ekranını bitirmem, cuma da müşteriye demo hazırlamam lazım.' },
  { icon: 'bulb-outline', text: 'Yeni bir özellik fikrim var, birlikte adımlara bölelim mi?' },
  { icon: 'calendar-outline', text: "Açık todo'larıma bakıp bugün neye odaklanmam gerektiğini söyler misin?" },
];

export default function Sohbet() {
  const c = useColors();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { team, session, me, conversations, on, aiStatus, reloadConversations } = useApp();
  const uid = session?.user.id;
  const convId = id === 'yeni' ? null : id;
  const [msgs, setMsgs] = useState<any[] | null>(() => (convId ? null : []));
  const [pending, setPending] = useState(false);
  const [sendingSuggestion, setSendingSuggestion] = useState(false);
  const prevConvIdRef = useRef<string | null>(convId);
  const activeConvIdRef = useRef<string | null>(convId);
  const sendLockRef = useRef(false);
  const tmpSeqRef = useRef(0);
  const conv = conversations.find(x => x.id === convId);

  useEffect(() => {
    activeConvIdRef.current = convId;
    if (convId && prevConvIdRef.current && prevConvIdRef.current !== convId) {
      setMsgs(null);
    } else if (!convId) {
      setMsgs([]);
      setPending(false);
    }
    prevConvIdRef.current = convId;
  }, [convId]);

  const load = useCallback(async () => {
    if (!convId) return;
    const [{ data }, { data: jobs }] = await Promise.all([
      supabase.from('ai_messages').select('*').eq('conversation_id', convId).order('created_at').limit(300),
      supabase.from('ai_jobs').select('id').eq('conversation_id', convId).in('status', ['queued', 'running']),
    ]);
    setMsgs(data ?? []);
    setPending(!!jobs?.length);
  }, [convId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const a = on('ai_messages', p => {
      if (p.eventType !== 'INSERT' || p.new.conversation_id !== convId) return;
      setMsgs(l => {
        const list = l ?? [];
        return list.some(x => x.id === p.new.id)
          ? list
          : [
              ...list.filter(
                x => !(String(x.id).startsWith('tmp-') && p.new.role === 'user' && x.content === p.new.content),
              ),
              p.new,
            ];
      });
      if (p.new.role === 'assistant') setPending(false);
    });
    const b = on('ai_jobs', p => {
      if (p.new.conversation_id !== convId) return;
      setPending(p.new.status === 'queued' || p.new.status === 'running');
    });
    return () => { a(); b(); };
  }, [on, convId]);

  async function send(text: string) {
    if (!team || !uid || sendLockRef.current) return false;
    sendLockRef.current = true;
    let tmpId: string | null = null;
    try {
      const startedNew = !activeConvIdRef.current;
      let cid = activeConvIdRef.current;
      if (!cid) {
        const { data, error } = await supabase.from('conversations').insert({ team_id: team.id, user_id: uid }).select().single();
        if (error || !data) {
          Alert.alert('Hata', error ? errText(error) : 'Sohbet oluşturulamadı.');
          return false;
        }
        cid = data.id;
        activeConvIdRef.current = cid;
      }
      tmpId = `tmp-${Date.now()}-${++tmpSeqRef.current}`;
      setMsgs(l => [...(l ?? []), { id: tmpId, role: 'user', content: text, meta: {}, created_at: new Date().toISOString() }]);
      const { error } = await supabase.from('ai_messages').insert({ conversation_id: cid, team_id: team.id, user_id: uid, role: 'user', content: text });
      if (error) {
        setMsgs(l => (l ? l.filter(x => x.id !== tmpId) : []));
        Alert.alert('Hata', errText(error));
        return false;
      }
      setPending(true);
      if (startedNew) { reloadConversations(); router.setParams({ id: cid! }); }
      return true;
    } catch (e) {
      if (tmpId) setMsgs(l => (l ? l.filter(x => x.id !== tmpId) : []));
      Alert.alert('Hata', errText(e));
      return false;
    } finally {
      sendLockRef.current = false;
    }
  }

  async function sendSuggestion(text: string) {
    if (sendingSuggestion) return;
    setSendingSuggestion(true);
    try {
      await send(text);
    } finally {
      setSendingSuggestion(false);
    }
  }

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => ({
    id: m.id, name: m.role === 'user' ? me?.display_name ?? 'Sen' : 'DerinAI', color: me?.avatar_color, ai: m.role === 'assistant',
    mine: m.role === 'user', content: m.content, meta: m.meta ?? {}, created_at: m.created_at,
  })), [msgs, me]);

  const emptyState = !convId ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20, gap: 16 }}
    >
      <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 8 }}>
        <Avatar name="DerinAI" ai size={52} />
        <Text style={{ color: c.text, fontSize: 19, fontWeight: '700', textAlign: 'center', marginTop: 4 }}>
          {me?.display_name ? `Merhaba ${me.display_name.split(' ')[0]}, ne üzerinde çalışıyorsun?` : 'Ne üzerinde çalışıyorsun?'}
        </Text>
        <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
          Aklındakini yaz. Yapılacak bir iş geçerse düzgün bir cümleye çevirip takımın todo listesine eklerim.
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        {SUGGESTIONS.map(s => (
          <Pressable
            key={s.text}
            disabled={sendingSuggestion}
            onPress={() => sendSuggestion(s.text)}
            accessibilityRole="button"
            accessibilityState={{ disabled: sendingSuggestion, busy: sendingSuggestion }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 14,
              paddingVertical: 12,
              minHeight: 48,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: pressed ? c.brand : c.border,
              backgroundColor: pressed ? c.surface2 : c.surface,
              opacity: sendingSuggestion ? 0.6 : 1,
            })}
          >
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={s.icon} size={17} color={c.brand} />
            </View>
            <Text style={{ flex: 1, color: c.text, fontSize: 13.5, lineHeight: 19 }}>{s.text}</Text>
            <Ionicons name="arrow-up-outline" size={16} color={c.muted} style={{ transform: [{ rotate: '45deg' }] }} />
          </Pressable>
        ))}
      </View>
    </ScrollView>
  ) : (
    <Empty
      icon="sparkles-outline"
      title="Ne üzerinde çalışıyorsun?"
      text="Aklındakini yaz. Yapılacak bir iş geçerse düzgün bir cümleye çevirip takımın todo listesine eklerim."
    />
  );

  return (
    <>
      <Stack.Screen options={{ title: conv?.title ?? title ?? 'Yeni sohbet' }} />
      <ChatView
        messages={chat}
        typing={pending}
        onSend={send}
        placeholder="DerinAI'a yaz…"
        offline={aiStatus ? !aiStatus.online : false}
        hasTabBar={false}
        loading={msgs === null}
        empty={emptyState}
        voiceContext="ai_chat"
      />
    </>
  );
}
