// Takım sohbeti: kanal mesajları, @derinai ile AI çağırma, @kişi etiketleme
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { Hash, Users } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import type { AiJob, ChannelMessage } from '../lib/types';
import { PageHeader } from '../components/AppShell';
import { Composer, MessageList, OfflineBanner, Typing, type ChatMsg } from '../components/Chat';
import { Spinner, useToast } from '../components/ui';

const handle = (name: string) => name.toLocaleLowerCase('tr').replace(/\s+/g, '').replace(/[^\p{L}\p{N}_-]/gu, '');

export function ChannelPage() {
  const { name } = useParams();
  const loc = useLocation();
  const toast = useToast();
  const { channels, team, session, profiles, members, on, markRead } = useApp();
  const uid = session!.user.id;
  const channel = channels.find(c => c.name === name);
  const [msgs, setMsgs] = useState<ChannelMessage[] | null>(null);
  const [jobs, setJobs] = useState<string[]>([]);
  const highlightId = loc.hash.startsWith('#m-') ? loc.hash.slice(3) : null;

  useEffect(() => {
    if (!channel) return;
    setMsgs(null);
    supabase.from('channel_messages').select('*').eq('channel_id', channel.id).order('created_at', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (error) toast(errText(error), 'error'); setMsgs((data ?? []).reverse()); });
    supabase.from('ai_jobs').select('id').eq('channel_id', channel.id).in('status', ['queued', 'running'])
      .then(({ data }) => setJobs((data ?? []).map(j => j.id)));
    markRead(channel.id);
    return () => markRead(null);
  }, [channel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!channel) return;
    const off1 = on('channel_messages', p => {
      if (p.eventType === 'DELETE') { setMsgs(l => l?.filter(m => m.id !== p.old.id) ?? null); return; }
      const m = p.new as ChannelMessage;
      if (m.channel_id !== channel.id) return;
      setMsgs(l => (l && !l.some(x => x.id === m.id) ? [...l.filter(x => !(x.id.startsWith('tmp-') && x.content === m.content && m.user_id === uid)), m] : l));
      markRead(channel.id);
    });
    const off2 = on('ai_jobs', p => {
      const j = p.new as AiJob;
      if (j.channel_id !== channel.id) return;
      setJobs(l => (j.status === 'queued' || j.status === 'running') ? [...new Set([...l, j.id])] : l.filter(x => x !== j.id));
    });
    return () => { off1(); off2(); };
  }, [on, channel, uid, markRead]);

  const mentions = useMemo(() => [
    { key: 'derinai', label: 'DerinAI', ai: true },
    ...members.filter(m => m.user_id !== uid && profiles[m.user_id]).map(m => ({ key: handle(profiles[m.user_id].display_name), label: profiles[m.user_id].display_name, color: profiles[m.user_id].avatar_color })),
  ], [members, profiles, uid]);

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => {
    const p = m.user_id ? profiles[m.user_id] : null;
    return { id: m.id, authorId: m.user_id, name: m.user_id ? p?.display_name ?? 'Eski üye' : 'DerinAI', color: p?.avatar_color,
      ai: !m.user_id, mine: m.user_id === uid, content: m.content, meta: m.meta ?? {}, created_at: m.created_at };
  }), [msgs, profiles, uid]);

  if (!channel) return channels.length ? <Navigate to={`/kanal/${channels[0].name}`} replace /> : null;

  async function send(text: string) {
    const tmp: ChannelMessage = { id: `tmp-${Date.now()}`, channel_id: channel!.id, team_id: team!.id, user_id: uid, content: text, meta: {}, created_at: new Date().toISOString() };
    setMsgs(l => [...(l ?? []), tmp]);
    const { error } = await supabase.from('channel_messages').insert({ channel_id: channel!.id, team_id: team!.id, user_id: uid, content: text });
    if (error) { toast(errText(error), 'error'); setMsgs(l => l?.filter(x => x.id !== tmp.id) ?? null); return false; }
    return true;
  }

  return (
    <>
      <PageHeader title={<span className="inline-flex items-center gap-1"><Hash className="size-4 text-muted" />{channel.name}</span>}
        subtitle={channel.topic || `${members.length} üye`}
        actions={<span className="hidden items-center gap-1 text-[13px] text-muted sm:inline-flex"><Users className="size-4" />{members.length}</span>} />
      <OfflineBanner />
      {msgs === null ? <div className="flex flex-1 items-center justify-center"><Spinner /></div> : (
        <MessageList messages={chat} highlightId={highlightId} footer={jobs.length ? <Typing label="DerinAI cevap yazıyor" /> : null}
          empty={
            <div className="mx-auto my-auto max-w-md py-12 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Hash className="size-6" /></div>
              <h2 className="mt-4 text-xl font-bold">#{channel.name} kanalına hoş geldin</h2>
              <p className="mt-2 text-sm text-muted">Takımınla burada yazış. DerinAI'dan yardım lazımsa mesajına <b className="text-brand">@derinai</b> yaz; cevap verir ve gerekiyorsa todo ekler.</p>
            </div>
          } />
      )}
      <Composer onSend={send} placeholder={`#${channel.name} kanalına yaz · AI için @derinai`} mentions={mentions} autoFocus />
    </>
  );
}
