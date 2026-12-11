// DerinAI ile kişisel sohbet: birden çok sohbet, yazıyor göstergesi, eklenen todo'lar
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Sparkles, MoreHorizontal, Pencil, Trash2, ListTodo, Lightbulb, CalendarClock } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import type { AiJob, AiMessage } from '../lib/types';
import { PageHeader } from '../components/AppShell';
import { Composer, MessageList, OfflineBanner, Typing, type ChatMsg } from '../components/Chat';
import { Avatar, Button, EmptyState, Input, Menu, MenuItem, Modal, Spinner, useToast } from '../components/ui';

const SUGGESTIONS = [
  { icon: ListTodo, text: 'Bu hafta giriş ekranını bitirmem, cuma da müşteriye demo hazırlamam lazım.' },
  { icon: Lightbulb, text: 'Yeni bir özellik fikrim var, birlikte adımlara bölelim mi?' },
  { icon: CalendarClock, text: 'Açık todo\'larıma bakıp bugün neye odaklanmam gerektiğini söyler misin?' },
];

export function AiChatPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const { team, session, me, conversations, conversationsReady, on, reloadConversations } = useApp();
  const uid = session!.user.id;
  const [msgs, setMsgs] = useState<AiMessage[] | null>(null);
  const [jobs, setJobs] = useState<AiJob[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');
  const conv = conversations.find(c => c.id === id);
  const highlightId = loc.hash.startsWith('#m-') ? loc.hash.slice(3) : null;

  const load = useCallback(async () => {
    if (!id) { setMsgs([]); setJobs([]); return; }
    const [{ data: m, error }, { data: j }] = await Promise.all([
      supabase.from('ai_messages').select('*').eq('conversation_id', id).order('created_at').limit(300),
      supabase.from('ai_jobs').select('*').eq('conversation_id', id).in('status', ['queued', 'running']),
    ]);
    if (error) toast(errText(error), 'error');
    setMsgs(m ?? []); setJobs(j ?? []);
  }, [id, toast]);

  useEffect(() => { setMsgs(null); load(); }, [load]);

  useEffect(() => {
    const off1 = on('ai_messages', p => {
      const m = p.new as AiMessage;
      if (p.eventType !== 'INSERT' || m.conversation_id !== id) return;
      setMsgs(list => (list && !list.some(x => x.id === m.id) ? [...list.filter(x => !x.id.startsWith('tmp-')), m] : list));
    });
    const off2 = on('ai_jobs', p => {
      const j = p.new as AiJob;
      if (j.conversation_id !== id) return;
      setJobs(list => (j.status === 'queued' || j.status === 'running') ? [...list.filter(x => x.id !== j.id), j] : list.filter(x => x.id !== j.id));
    });
    return () => { off1(); off2(); };
  }, [on, id]);

  async function send(text: string) {
    if (!team) return false;
    let cid = id;
    if (!cid) {
      const { data, error } = await supabase.from('conversations').insert({ team_id: team.id, user_id: uid }).select().single();
      if (error) { toast(errText(error), 'error'); return false; }
      cid = data.id;
    }
    const tmp: AiMessage = { id: `tmp-${Date.now()}`, conversation_id: cid!, team_id: team.id, user_id: uid, role: 'user', content: text, meta: {}, created_at: new Date().toISOString() };
    if (cid === id) setMsgs(l => [...(l ?? []), tmp]);
    const { data: saved, error } = await supabase.from('ai_messages').insert({ conversation_id: cid, team_id: team.id, user_id: uid, role: 'user', content: text }).select().single();
    if (error) { toast(errText(error), 'error'); setMsgs(l => l?.filter(x => x.id !== tmp.id) ?? null); return false; }
    if (cid === id) {
      setMsgs(l => l?.map(x => (x.id === tmp.id ? saved : x)) ?? null);
      setJobs(j => [...j, { id: `pending-${saved.id}`, kind: 'ai_chat', message_id: saved.id, conversation_id: cid!, channel_id: null, status: 'queued', error: null, created_at: saved.created_at }]);
    } else {
      reloadConversations(); nav(`/ai/${cid}`);
    }
    return true;
  }

  // Sunucudaki gerçek iş kaydı gelince geçici bekleme kaydını kaldır; cevap gelince hepsini temizle
  useEffect(() => {
    if (!msgs?.length) return;
    const last = msgs[msgs.length - 1];
    if (last.role === 'assistant') setJobs(j => j.filter(x => !x.id.startsWith('pending-')));
  }, [msgs]);

  async function rename() {
    if (!id || !title.trim()) return;
    const { error } = await supabase.from('conversations').update({ title: title.trim() }).eq('id', id);
    if (error) toast(errText(error), 'error'); else { setRenaming(false); reloadConversations(); }
  }
  async function remove() {
    if (!id) return;
    const { error } = await supabase.from('conversations').delete().eq('id', id);
    if (error) return toast(errText(error), 'error');
    toast('Sohbet silindi'); reloadConversations(); nav('/ai');
  }

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => ({
    id: m.id, authorId: m.role === 'user' ? uid : null, name: m.role === 'user' ? me?.display_name ?? 'Sen' : 'DerinAI',
    color: me?.avatar_color, ai: m.role === 'assistant', mine: m.role === 'user', content: m.content, meta: m.meta ?? {}, created_at: m.created_at,
  })), [msgs, uid, me]);

  const thinking = jobs.length > 0;
  const notFound = Boolean(id && conversationsReady && !conv && msgs !== null && msgs.length === 0);

  return (
    <>
      <PageHeader title={notFound ? 'Sohbet bulunamadı' : id ? conv?.title ?? 'Sohbet' : 'DerinAI'} subtitle={notFound ? undefined : id ? 'DerinAI ile kişisel sohbet' : 'Yeni sohbet'} icon={<Sparkles className="size-[18px]" />}
        actions={id && !notFound && (
          <Menu trigger={open => <button onClick={open} aria-label="Sohbet seçenekleri" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-ink"><MoreHorizontal className="size-[18px]" /></button>}>
            {close => (<>
              <MenuItem onClick={() => { close(); setTitle(conv?.title ?? ''); setRenaming(true); }}><Pencil className="size-4" />Yeniden adlandır</MenuItem>
              <MenuItem danger onClick={() => { close(); remove(); }}><Trash2 className="size-4" />Sohbeti sil</MenuItem>
            </>)}
          </Menu>
        )} />
      <OfflineBanner />
      {msgs === null ? <div className="flex flex-1 items-center justify-center"><Spinner /></div> : notFound ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState icon={<Sparkles className="size-6" />} title="Sohbet bulunamadı"
            action={<Button onClick={() => nav('/ai')}>Yeni sohbet başlat</Button>}>
            Bu sohbet bulunamadı veya yalnızca oluşturan kişiye özel.
          </EmptyState>
        </div>
      ) : (
        <MessageList messages={chat} highlightId={highlightId} footer={thinking ? <Typing /> : null}
          empty={!id && (
            <div className="mx-auto my-auto w-full max-w-xl py-10 text-center">
              <div className="mx-auto w-fit"><Avatar name="DerinAI" ai size={52} /></div>
              <h2 className="mt-4 text-2xl font-bold tracking-tight">Merhaba {me?.display_name?.split(' ')[0]}, ne üzerinde çalışıyorsun?</h2>
              <p className="mt-2 text-sm text-muted">Aklındakini yaz. Yapılacak bir iş geçerse düzgün bir cümleye çevirip takımın todo listesine eklerim.</p>
              <div className="mt-6 grid gap-2 text-left">
                {SUGGESTIONS.map(s => (
                  <button key={s.text} onClick={() => send(s.text)} className="flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left text-[14px] hover:border-brand/40 hover:bg-surface-2">
                    <s.icon className="mt-0.5 size-4 shrink-0 text-brand" />{s.text}
                  </button>
                ))}
              </div>
            </div>
          )} />
      )}
      {!notFound && <Composer onSend={send} placeholder="DerinAI'a yaz…" autoFocus />}
      <Modal open={renaming} onClose={() => setRenaming(false)} title="Sohbeti yeniden adlandır"
        footer={<><Button variant="secondary" onClick={() => setRenaming(false)}>Vazgeç</Button><Button onClick={rename}>Kaydet</Button></>}>
        <Input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} autoFocus onKeyDown={e => e.key === 'Enter' && rename()} />
      </Modal>
    </>
  );
}
