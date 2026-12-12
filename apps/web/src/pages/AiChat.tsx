// DerinAI ile kişisel sohbet: birden çok sohbet, yazıyor göstergesi, eklenen todo'lar
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Sparkles, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import type { AiJob, AiMessage } from '../lib/types';
import { PageHeader } from '../components/AppShell';
import { Composer, MessageList, MessageListSkeleton, OfflineBanner, Typing, type ChatMsg } from '../components/Chat';
import { Avatar, Button, EmptyState, Field, IconButton, Input, Menu, MenuItem, Modal, useToast } from '../components/ui';

const SUGGESTIONS = [
  { label: 'Bugünkü odak planım', prompt: 'Açık todo\'larıma bakıp bugün neye odaklanmam gerektiğini söyler misin?' },
  { label: 'Konuşmadan görev çıkar', prompt: 'Bu hafta giriş ekranını bitirmem, cuma da müşteriye demo hazırlamam lazım.' },
  { label: 'Özelliği adımlara böl', prompt: 'Yeni bir özellik fikrim var, birlikte adımlara bölelim mi?' },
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
  const [renamingBusy, setRenamingBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [sendingSuggestion, setSendingSuggestion] = useState(false);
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

  async function sendSuggestion(text: string) {
    if (sendingSuggestion) return;
    setSendingSuggestion(true);
    try {
      await send(text);
    } finally {
      setSendingSuggestion(false);
    }
  }

  async function rename() {
    if (!id || !title.trim() || renamingBusy) return;
    setRenamingBusy(true);
    try {
      const { error } = await supabase.from('conversations').update({ title: title.trim() }).eq('id', id);
      if (error) toast(errText(error), 'error');
      else { setRenaming(false); reloadConversations(); }
    } finally {
      setRenamingBusy(false);
    }
  }
  async function remove() {
    if (!id || deletingBusy) return;
    setDeletingBusy(true);
    try {
      const { error } = await supabase.from('conversations').delete().eq('id', id);
      if (error) { toast(errText(error), 'error'); return; }
      setDeleting(false);
      toast('Sohbet silindi'); reloadConversations(); nav('/ai');
    } finally {
      setDeletingBusy(false);
    }
  }

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => ({
    id: m.id, authorId: m.role === 'user' ? uid : null, name: m.role === 'user' ? me?.display_name ?? 'Sen' : 'DerinAI',
    color: me?.avatar_color, ai: m.role === 'assistant', mine: m.role === 'user', content: m.content, meta: m.meta ?? {}, created_at: m.created_at,
  })), [msgs, uid, me]);

  const thinking = jobs.length > 0;
  const notFound = Boolean(id && conversationsReady && !conv && msgs !== null && msgs.length === 0);
  const isEmptyNewChat = !id && msgs !== null && chat.length === 0;
  const firstName = me?.display_name?.trim().split(/\s+/)[0] || '';

  return (
    <>
      <PageHeader
        title={notFound ? 'Sohbet bulunamadı' : conv?.title ?? 'DerinAI'}
        icon={<Sparkles className="size-[18px]" />}
        actions={id && !notFound && (
          <Menu trigger={(open, isOpen) => (
            <IconButton label="Sohbet seçenekleri" onClick={open} aria-haspopup="menu" aria-expanded={isOpen}>
              <MoreHorizontal className="size-[18px]" />
            </IconButton>
          )}>
            {close => (<>
              <MenuItem onClick={() => { close(); setTitle(conv?.title ?? ''); setRenaming(true); }}><Pencil className="size-4" />Yeniden adlandır</MenuItem>
              <MenuItem danger onClick={() => { close(); setDeleting(true); }}><Trash2 className="size-4" />Sohbeti sil</MenuItem>
            </>)}
          </Menu>
        )}
      />
      <OfflineBanner />
      {msgs === null ? <MessageListSkeleton /> : notFound ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState icon={<Sparkles className="size-6" />} title="Sohbet bulunamadı"
            action={<Button onClick={() => nav('/ai')}>Yeni sohbet başlat</Button>}>
            Bu sohbet bulunamadı veya yalnızca oluşturan kişiye özel.
          </EmptyState>
        </div>
      ) : isEmptyNewChat ? (
        <div className="scroll-thin flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10 md:px-6">
          <div className="fade-in mx-auto flex w-full max-w-[720px] flex-col items-center text-center">
            <Avatar name="DerinAI" ai size={48} />
            <h2 className="mt-4 text-[22px] font-bold tracking-[-0.02em] text-ink sm:text-[26px]">
              {firstName ? `Merhaba ${firstName}, bugün neye odaklanalım?` : 'Merhaba, bugün neye odaklanalım?'}
            </h2>
            <p className="mt-2 max-w-lg text-[14.5px] text-muted">
              Aklındakini yaz; yapılacak iş geçerse otomatik görev listene ekleyeyim.
            </p>
            <div className="mt-7 w-full">
              <Composer
                centered
                onSend={send}
                placeholder="Aklındaki işi veya soruyu yaz…"
                voiceContext="ai_chat"
                autoFocus
              />
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map(s => (
                <button
                  key={s.label}
                  type="button"
                  disabled={sendingSuggestion}
                  onClick={() => sendSuggestion(s.prompt)}
                  className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-ink active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 sm:min-h-9"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <MessageList messages={chat} highlightId={highlightId} resetKey={id ?? 'new'} footer={thinking ? <Typing /> : null} />
      )}
      {!notFound && !isEmptyNewChat && (
        <Composer onSend={send} placeholder="DerinAI'a yaz…" voiceContext="ai_chat" autoFocus />
      )}
      <Modal open={renaming} onClose={() => !renamingBusy && setRenaming(false)} title="Sohbeti yeniden adlandır"
        footer={<>
          <Button variant="secondary" disabled={renamingBusy} onClick={() => setRenaming(false)}>Vazgeç</Button>
          <Button loading={renamingBusy} disabled={!title.trim() || renamingBusy} onClick={rename}>Kaydet</Button>
        </>}>
        <Field label="Sohbet başlığı">
          <Input name="conversation-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} autoFocus disabled={renamingBusy}
            onKeyDown={e => { if (e.key === 'Enter' && !renamingBusy) rename(); }} />
        </Field>
      </Modal>
      <Modal open={deleting} onClose={() => !deletingBusy && setDeleting(false)} title="Sohbeti sil"
        footer={<>
          <Button variant="secondary" disabled={deletingBusy} onClick={() => setDeleting(false)}>Vazgeç</Button>
          <Button variant="danger" loading={deletingBusy} onClick={remove}>Sohbeti sil</Button>
        </>}>
        <p className="text-sm text-muted">Bu sohbet kalıcı olarak silinecek. Bu işlem geri alınamaz.</p>
      </Modal>
    </>
  );
}
