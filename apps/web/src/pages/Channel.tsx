// Takım sohbeti: kanal mesajları, @derinai ile AI çağırma, @kişi etiketleme
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { Hash, Lock, Users } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import type { AiJob, ChannelMessage } from '../lib/types';
import { PageHeader } from '../components/AppShell';
import { Composer, MessageList, MessageListSkeleton, OfflineBanner, Typing, type ChatMsg } from '../components/Chat';
import { Avatar, Badge, Modal, useToast } from '../components/ui';

const handle = (name: string) => name.toLocaleLowerCase('tr').replace(/\s+/g, '').replace(/[^\p{L}\p{N}_-]/gu, '');

export function ChannelPage() {
  const { name } = useParams();
  const loc = useLocation();
  const toast = useToast();
  const { channels, team, session, profiles, members, unitMembers, on, markRead } = useApp();
  const uid = session!.user.id;
  const channel = channels.find(c => c.name === name);
  const [msgs, setMsgs] = useState<ChannelMessage[] | null>(null);
  const [jobs, setJobs] = useState<string[]>([]);
  const [membersOpen, setMembersOpen] = useState(false);
  const highlightId = loc.hash.startsWith('#m-') ? loc.hash.slice(3) : null;

  useEffect(() => {
    if (!channel) return;
    setMembersOpen(false);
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

  const unitRoleByUser = useMemo(() => {
    if (!channel?.unit_id) return new Map<string, 'unit_captain' | 'member'>();
    return new Map(
      unitMembers
        .filter(um => um.unit_id === channel.unit_id)
        .map(um => [um.user_id, um.role] as const),
    );
  }, [channel?.unit_id, unitMembers]);

  const channelMembers = useMemo(() => {
    if (!channel?.unit_id) return members;
    return members.filter(m => m.role === 'captain' || unitRoleByUser.has(m.user_id));
  }, [channel?.unit_id, members, unitRoleByUser]);

  const mentions = useMemo(() => [
    { key: 'derinai', label: 'DerinAI', ai: true },
    ...channelMembers
      .filter(m => m.user_id !== uid && profiles[m.user_id])
      .map(m => ({ key: handle(profiles[m.user_id].display_name), label: profiles[m.user_id].display_name, color: profiles[m.user_id].avatar_color })),
  ], [channelMembers, profiles, uid]);

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => {
    const p = m.user_id ? profiles[m.user_id] : null;
    return { id: m.id, authorId: m.user_id, name: m.user_id ? p?.display_name ?? 'Eski üye' : 'DerinAI', color: p?.avatar_color,
      ai: !m.user_id, mine: m.user_id === uid, content: m.content, meta: m.meta ?? {}, created_at: m.created_at };
  }), [msgs, profiles, uid]);

  if (!channel) return channels.length ? <Navigate to={`/kanal/${channels[0].name}`} replace /> : null;
  const ChannelIcon = channel.unit_id ? Lock : Hash;

  async function send(text: string) {
    const tmp: ChannelMessage = { id: `tmp-${Date.now()}`, channel_id: channel!.id, team_id: team!.id, user_id: uid, content: text, meta: {}, created_at: new Date().toISOString() };
    setMsgs(l => [...(l ?? []), tmp]);
    const { error } = await supabase.from('channel_messages').insert({ channel_id: channel!.id, team_id: team!.id, user_id: uid, content: text });
    if (error) { toast(errText(error), 'error'); setMsgs(l => l?.filter(x => x.id !== tmp.id) ?? null); return false; }
    return true;
  }

  async function deleteMessage(msgId: string) {
    const { error } = await supabase.from('channel_messages').delete().eq('id', msgId).eq('user_id', uid);
    if (error) { toast(errText(error), 'error'); return; }
    setMsgs(l => l?.filter(m => m.id !== msgId) ?? null);
  }

  return (
    <>
      <PageHeader
        icon={<ChannelIcon className="size-[18px]" aria-hidden="true" />}
        title={channel.name}
        subtitle={channel.topic?.trim() || undefined}
        actions={
          <button
            type="button"
            onClick={() => setMembersOpen(true)}
            aria-label="Kanal üyelerini göster"
            title="Üyeler"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line/70 bg-surface px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink md:min-h-9"
          >
            <Users className="size-4" />
            <span className="tabular-nums">{channelMembers.length}</span>
          </button>
        }
      />
      <OfflineBanner />
      {msgs === null ? <MessageListSkeleton /> : (
        <MessageList
          messages={chat}
          highlightId={highlightId}
          resetKey={channel.id}
          onDelete={deleteMessage}
          footer={jobs.length ? <Typing label="DerinAI cevap yazıyor" /> : null}
          empty={
            <div className="fade-in mx-auto my-auto max-w-md py-12 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><ChannelIcon className="size-6" aria-hidden="true" /></div>
              <h2 className="mt-4 text-xl font-semibold tracking-[-0.015em]">#{channel.name} kanalına hoş geldin</h2>
              <p className="mt-2 text-sm text-muted">Takımınla burada yazış. Yardım gerektiğinde mesajında DerinAI&apos;ı etiketleyebilirsin.</p>
              <div className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-left text-[13px] text-muted">
                <span className="font-semibold text-brand">@derinai</span> yazarak özet, fikir veya yapılacak iş çıkarmasını isteyebilirsin.
              </div>
            </div>
          }
        />
      )}
      <Composer onSend={send} placeholder={`#${channel.name} kanalına yaz · AI için @derinai`} mentions={mentions} voiceContext="channel" autoFocus />
      <Modal open={membersOpen} onClose={() => setMembersOpen(false)} title={`#${channel.name} üyeleri (${channelMembers.length})`}>
        <div className="space-y-1">
          {channelMembers.map(m => {
            const profile = profiles[m.user_id];
            const displayName = profile?.display_name ?? 'Üye';
            const isMe = m.user_id === uid;
            const unitRole = unitRoleByUser.get(m.user_id);
            return (
              <div key={m.user_id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2/60">
                <Avatar name={displayName} color={profile?.avatar_color} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-medium text-ink">{displayName}</span>
                    {isMe && <Badge tone="neutral">Sen</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted">@{handle(displayName)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {unitRole === 'unit_captain' && <Badge tone="brand">Birim Kaptanı</Badge>}
                  {m.role === 'captain' && <Badge tone="brand">Kaptan</Badge>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-[12.5px] text-muted">
          Mesajlarda kişileri <span className="font-medium text-ink">@isim</span> ile, yapay zekayı ise{' '}
          <span className="font-semibold text-brand">@derinai</span> ile etiketleyebilirsin.
        </div>
      </Modal>
    </>
  );
}
