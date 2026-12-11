// Takım sohbeti: kanal seçici + mesajlar; @derinai ile AI çağrılır
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { ChatView, type ChatMsg } from '../../components/ChatView';
import { Empty } from '../../components/ui';

export default function Takim() {
  const c = useColors();
  const { channels, team, session, profiles, on, aiStatus } = useApp();
  const uid = session?.user.id;
  const { channel: paramChannelId } = useLocalSearchParams<{ channel?: string }>();
  const [chId, setChId] = useState<string | null>(paramChannelId ?? null);
  useEffect(() => {
    if (paramChannelId) setChId(paramChannelId);
  }, [paramChannelId]);
  const channel = channels.find(x => x.id === chId) ?? channels[0];
  const [msgs, setMsgs] = useState<any[]>([]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!channel) return;
    supabase.from('channel_messages').select('*').eq('channel_id', channel.id).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => setMsgs((data ?? []).reverse()));
    supabase.from('ai_jobs').select('id').eq('channel_id', channel.id).in('status', ['queued', 'running']).then(({ data }) => setPending(!!data?.length));
    if (uid) supabase.from('channel_reads').upsert({ channel_id: channel.id, user_id: uid, last_read_at: new Date().toISOString() }).then(() => {});
  }, [channel?.id, uid]);

  useEffect(() => {
    if (!channel) return;
    const a = on('channel_messages', p => {
      if (p.eventType === 'DELETE') { setMsgs(l => l.filter(m => m.id !== p.old.id)); return; }
      if (p.new.channel_id !== channel.id) return;
      setMsgs(l => (l.some(x => x.id === p.new.id) ? l : [...l.filter(x => !(String(x.id).startsWith('tmp-') && x.content === p.new.content)), p.new]));
      if (p.new.user_id === null) setPending(false);
    });
    const b = on('ai_jobs', p => { if (p.new.channel_id === channel.id) setPending(p.new.status === 'queued' || p.new.status === 'running'); });
    return () => { a(); b(); };
  }, [on, channel]);

  const chat: ChatMsg[] = useMemo(() => msgs.map(m => {
    const p = m.user_id ? profiles[m.user_id] : null;
    return { id: m.id, name: m.user_id ? p?.display_name ?? 'Eski üye' : 'DerinAI', color: p?.avatar_color, ai: !m.user_id,
      mine: m.user_id === uid, content: m.content, meta: m.meta ?? {}, created_at: m.created_at, forName: m.meta?.for };
  }), [msgs, profiles, uid]);

  if (!channel || !team) return null;

  async function send(text: string) {
    setMsgs(l => [...l, { id: `tmp-${Date.now()}`, user_id: uid, content: text, meta: {}, created_at: new Date().toISOString() }]);
    const { error } = await supabase.from('channel_messages').insert({ channel_id: channel.id, team_id: team!.id, user_id: uid, content: text });
    if (error) { Alert.alert('Hata', errText(error)); return false; }
    return true;
  }

  return (
    <View style={{ flex: 1 }}>
      {channels.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface }}
          contentContainerStyle={{ padding: 8, gap: 6 }}>
          {channels.map(x => (
            <Pressable key={x.id} onPress={() => setChId(x.id)}
              style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: x.id === channel.id ? c.brandSoft : 'transparent' }}>
              <Text style={{ color: x.id === channel.id ? c.brand : c.muted, fontWeight: '600' }}>#{x.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <ChatView messages={chat} typing={pending} onSend={send} placeholder={`#${channel.name} · AI için @derinai`} offline={aiStatus ? !aiStatus.online : false}
        empty={<Empty icon="chatbubbles-outline" title={`#${channel.name}`} text="Takımınla burada yazış. DerinAI'dan yardım için mesajına @derinai yaz." />} />
    </View>
  );
}
