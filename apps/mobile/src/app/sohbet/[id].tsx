// Tek DerinAI sohbeti ("yeni" = ilk mesajla oluşturulur)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { ChatView, type ChatMsg } from '../../components/ChatView';
import { Empty } from '../../components/ui';
import { Alert } from 'react-native';

export default function Sohbet() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { team, session, me, conversations, on, aiStatus, reloadConversations } = useApp();
  const uid = session?.user.id;
  const [msgs, setMsgs] = useState<any[]>([]);
  const [pending, setPending] = useState(false);
  const convId = id === 'yeni' ? null : id;
  const conv = conversations.find(c => c.id === convId);

  const load = useCallback(async () => {
    if (!convId) return;
    const [{ data }, { data: jobs }] = await Promise.all([
      supabase.from('ai_messages').select('*').eq('conversation_id', convId).order('created_at').limit(300),
      supabase.from('ai_jobs').select('id').eq('conversation_id', convId).in('status', ['queued', 'running']),
    ]);
    setMsgs(data ?? []); setPending(!!jobs?.length);
  }, [convId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const a = on('ai_messages', p => {
      if (p.eventType !== 'INSERT' || p.new.conversation_id !== convId) return;
      setMsgs(l => (l.some(x => x.id === p.new.id) ? l : [...l.filter(x => !String(x.id).startsWith('tmp-')), p.new]));
      if (p.new.role === 'assistant') setPending(false);
    });
    const b = on('ai_jobs', p => {
      if (p.new.conversation_id !== convId) return;
      setPending(p.new.status === 'queued' || p.new.status === 'running');
    });
    return () => { a(); b(); };
  }, [on, convId]);

  async function send(text: string) {
    if (!team || !uid) return false;
    let cid = convId;
    if (!cid) {
      const { data, error } = await supabase.from('conversations').insert({ team_id: team.id, user_id: uid }).select().single();
      if (error) { Alert.alert('Hata', errText(error)); return false; }
      cid = data.id;
    }
    setMsgs(l => [...l, { id: `tmp-${Date.now()}`, role: 'user', content: text, meta: {}, created_at: new Date().toISOString() }]);
    const { error } = await supabase.from('ai_messages').insert({ conversation_id: cid, team_id: team.id, user_id: uid, role: 'user', content: text });
    if (error) { Alert.alert('Hata', errText(error)); return false; }
    setPending(true);
    if (!convId) { reloadConversations(); router.setParams({ id: cid! }); }
    return true;
  }

  const chat: ChatMsg[] = useMemo(() => msgs.map(m => ({
    id: m.id, name: m.role === 'user' ? me?.display_name ?? 'Sen' : 'DerinAI', color: me?.avatar_color, ai: m.role === 'assistant',
    mine: m.role === 'user', content: m.content, meta: m.meta ?? {}, created_at: m.created_at,
  })), [msgs, me]);

  return (
    <>
      <Stack.Screen options={{ title: conv?.title ?? title ?? 'Yeni sohbet' }} />
      <ChatView messages={chat} typing={pending} onSend={send} placeholder="DerinAI'a yaz…" offline={aiStatus ? !aiStatus.online : false}
        empty={<Empty icon="sparkles-outline" title="Ne üzerinde çalışıyorsun?" text="Aklındakini yaz. Yapılacak bir iş geçerse düzgün bir cümleye çevirip takımın todo listesine eklerim." />} />
    </>
  );
}
