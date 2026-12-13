// Mobil uygulama durumu: web'deki AppProvider'ın sade karşılığı (aynı tablolar, aynı kurallar)
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@derinchat/core';
import { errText, supabase } from '../lib/supabase';
import { registerPushToken, unregisterPushToken } from '../lib/notifications';
import { useOnlineReconnect } from '../components/OfflineBanner';

export interface Profile { id: string; display_name: string; avatar_color: string }
export interface Team { id: string; name: string; invite_code: string }
export interface Member { team_id: string; user_id: string; role: 'captain' | 'member' }
export interface Unit { id: string; team_id: string; name: string; created_at: string }
export type UnitRole = 'unit_captain' | 'member';
export interface UnitMember { unit_id: string; team_id: string; user_id: string; role?: UnitRole }
export interface Channel { id: string; name: string; topic: string; unit_id?: string | null }
export interface Conversation { id: string; title: string; updated_at: string }
export interface Todo { id: string; text: string; raw_text: string | null; source: string; assignee_id: string | null; due_date: string | null; done: boolean; created_at: string; source_ref: any }
export interface AiStatus { online: boolean; main: { label: string } | null }

type Listener = (p: { eventType: string; new: any; old: any }) => void;

interface State {
  ready: boolean; session: Session | null; me: Profile | null; team: Team | null; role: 'captain' | 'member' | null; isAppAdmin: boolean;
  members: Member[]; profiles: Record<string, Profile>; channels: Channel[]; conversations: Conversation[];
  units: Unit[]; unitMembers: UnitMember[];
  todos: Todo[]; authors: Record<string, string>; aiStatus: AiStatus | null;
  unread: Record<string, number>;
  patchTodoLocal: (id: string, patch: Partial<Todo>) => void;
  removeTodoLocal: (id: string) => void;
  reloadTeam: () => Promise<void>; reloadTodos: () => Promise<void>; reloadConversations: () => Promise<void>; refreshAi: () => Promise<void>; on: (table: string, cb: Listener) => () => void;
  markChannelRead: (channelId: string | null) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
}

const Ctx = createContext<State>(null as any);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [role, setRole] = useState<'captain' | 'member' | null>(null);
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [channels, setChannels] = useState<Channel[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitMembers, setUnitMembers] = useState<UnitMember[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const listeners = useRef(new Map<string, Set<Listener>>());
  const activeChannelRef = useRef<string | null>(null);
  const unreadSeqRef = useRef(0);
  const lastMarkAtRef = useRef<{ id: string; at: number } | null>(null);
  const uid = session?.user.id;

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); })
      .catch(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Birimler ayrı yüklenir: hata/yoksa (ör. migration henüz uygulanmadı) mevcut liste korunur
  const loadUnits = useCallback(async (teamId: string) => {
    try {
      const [{ data: us, error: usErr }, { data: ums, error: umsErr }] = await Promise.all([
        supabase.from('units').select('*').eq('team_id', teamId).order('created_at'),
        supabase.from('unit_members').select('*').eq('team_id', teamId),
      ]);
      if (!usErr && us) setUnits(us);
      if (!umsErr && ums) setUnitMembers(ums);
    } catch {
      /* offline */
    }
  }, []);

  const reloadTeam = useCallback(async () => {
    if (!uid) return;
    try {
      const { data: prof, error: profErr } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
      if (!profErr) setMe(prof);
      const { data: mine, error: mineErr } = await supabase
        .from('team_members')
        .select('*')
        .eq('user_id', uid)
        .order('joined_at')
        .limit(1);
      // Ağ hatasında mevcut takım durumunu sıfırlama
      if (mineErr) return;
      const m = mine?.[0];
      if (!m) { setTeam(null); setRole(null); setChannels([]); setMembers([]); setProfiles({}); setUnits([]); setUnitMembers([]); setUnread({}); return; }
      const [{ data: t, error: tErr }, { data: ms, error: msErr }, { data: chs, error: chsErr }] = await Promise.all([
        supabase.from('teams').select('*').eq('id', m.team_id).single(),
        supabase.from('team_members').select('*').eq('team_id', m.team_id),
        supabase.from('channels').select('*').eq('team_id', m.team_id).order('created_at'),
      ]);
      if (tErr || msErr || chsErr || !t) return;
      const ids = (ms ?? []).map((x: Member) => x.user_id);
      const { data: ps, error: psErr } = await supabase.from('profiles').select('*').in('id', ids.length ? ids : [uid]);
      setTeam(t); setRole(m.role); setMembers(ms ?? []); setChannels(chs ?? []);
      await loadUnits(m.team_id);
      if (!psErr && ps) {
        setProfiles(Object.fromEntries(ps.map((p: Profile) => [p.id, p])));
      }
    } catch {
      /* offline startup */
    } finally {
      setReady(true);
    }
  }, [uid, loadUnits]);

  const reloadTodos = useCallback(async () => {
    if (!team) return;
    try {
      const [{ data: ts, error: tsErr }, { data: as, error: asErr }] = await Promise.all([
        supabase.from('todos').select('*').eq('team_id', team.id).order('created_at', { ascending: false }).limit(500),
        supabase.from('todo_authors').select('*').eq('team_id', team.id),
      ]);
      if (tsErr || !ts) return;
      setTodos(ts);
      if (!asErr && as) {
        setAuthors(Object.fromEntries(as.map((a: any) => [a.todo_id, a.user_id])));
      }
    } catch {
      // Ağ hatasında mevcut listeyi koru
    }
  }, [team]);

  const reloadConversations = useCallback(async () => {
    if (!team || !uid) return;
    const { data } = await supabase.from('conversations').select('id,title,updated_at').eq('team_id', team.id).eq('user_id', uid).order('updated_at', { ascending: false });
    setConversations(data ?? []);
  }, [team, uid]);

  const refreshAi = useCallback(async () => {
    if (!team) return;
    const { data } = await supabase.rpc('team_ai_status', { t: team.id });
    if (data) setAiStatus(data);
  }, [team]);

  const loadUnread = useCallback(async () => {
    const seq = ++unreadSeqRef.current;
    if (!team || !uid || channels.length === 0) {
      setUnread({});
      return;
    }
    const { data: reads } = await supabase.from('channel_reads').select('*').eq('user_id', uid);
    const lastRead = Object.fromEntries((reads ?? []).map((r: any) => [r.channel_id, r.last_read_at]));
    const out: Record<string, number> = {};
    await Promise.all(channels.map(async ch => {
      // DerinAI mesajlarında user_id NULL olduğundan .neq tek başına AI mesajlarını eler
      let q = supabase
        .from('channel_messages')
        .select('id', { count: 'exact', head: true })
        .eq('channel_id', ch.id)
        .or(`user_id.is.null,user_id.neq.${uid}`);
      if (lastRead[ch.id]) q = q.gt('created_at', lastRead[ch.id]);
      const { count } = await q;
      out[ch.id] = ch.id === activeChannelRef.current ? 0 : (count ?? 0);
    }));
    if (seq !== unreadSeqRef.current) return;
    setUnread(prev => {
      const merged: Record<string, number> = {};
      for (const ch of channels) {
        merged[ch.id] = ch.id === activeChannelRef.current ? 0 : Math.max(out[ch.id] ?? 0, prev[ch.id] ?? 0);
      }
      return merged;
    });
  }, [team, uid, channels]);

  useEffect(() => {
    if (uid) {
      reloadTeam();
      registerPushToken(uid);
    } else {
      setTeam(null);
      setMe(null);
      setUnread({});
      activeChannelRef.current = null;
    }
  }, [uid, reloadTeam]);
  useEffect(() => {
    if (!uid) {
      setIsAppAdmin(false);
      return;
    }
    let cancelled = false;
    setIsAppAdmin(false);
    (async () => {
      try {
        const { data, error } = await supabase.rpc('is_app_admin');
        if (!cancelled) setIsAppAdmin(!error && Boolean(data));
      } catch {
        if (!cancelled) setIsAppAdmin(false);
      }
    })();
    return () => { cancelled = true; };
  }, [uid]);
  useEffect(() => { reloadTodos(); reloadConversations(); refreshAi(); }, [reloadTodos, reloadConversations, refreshAi]);
  useEffect(() => { loadUnread(); }, [loadUnread]);
  useEffect(() => { if (!team) return; const t = setInterval(refreshAi, 30_000); return () => clearInterval(t); }, [team, refreshAi]);

  const resyncSeqAtRef = useRef(0);
  const triggerResyncRef = useRef<() => void>(() => {});

  const patchTodoLocal = useCallback((id: string, patch: Partial<Todo>) => {
    setTodos(list => list.map(t => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const removeTodoLocal = useCallback((id: string) => {
    setTodos(list => list.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    triggerResyncRef.current = () => {
      if (!uid) return;
      const now = Date.now();
      if (now - resyncSeqAtRef.current < 5000) return;
      resyncSeqAtRef.current = now;
      void reloadTeam();
      if (team) {
        void reloadTodos();
        void reloadConversations();
        void refreshAi();
        void loadUnread();
      }
    };
  }, [uid, team, reloadTeam, reloadTodos, reloadConversations, refreshAi, loadUnread]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') triggerResyncRef.current();
    });
    return () => sub.remove();
  }, []);

  useOnlineReconnect(() => {
    void reloadTeam();
    if (uid) void registerPushToken(uid);
    if (team) {
      void reloadTodos();
      void reloadConversations();
      void refreshAi();
      void loadUnread();
    }
  }, Boolean(session));

  useEffect(() => {
    if (!team || !uid) return;
    const emit = (table: string) => (p: any) => listeners.current.get(table)?.forEach(cb => cb(p));
    const ch = supabase.channel(`m-team-${team.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'todos', filter: `team_id=eq.${team.id}` }, p => {
        setTodos(list => {
          if (p.eventType === 'DELETE') return list.filter(t => t.id !== (p.old as any).id);
          const row = p.new as Todo; const i = list.findIndex(t => t.id === row.id);
          return i === -1 ? [row, ...list] : list.map(t => (t.id === row.id ? row : t));
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'todo_authors', filter: `team_id=eq.${team.id}` }, p => {
        const a = p.new as any; setAuthors(x => ({ ...x, [a.todo_id]: a.user_id }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'units', filter: `team_id=eq.${team.id}` }, () => { void reloadTeam(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'unit_members', filter: `team_id=eq.${team.id}` }, () => { void reloadTeam(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channels', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `user_id=eq.${uid}` }, () => reloadConversations())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channel_messages', filter: `team_id=eq.${team.id}` }, p => {
        emit('channel_messages')(p);
        const m = p.new as any;
        if (p.eventType === 'INSERT' && m?.user_id !== uid && m?.channel_id !== activeChannelRef.current) {
          setUnread(u => ({ ...u, [m.channel_id]: (u[m.channel_id] ?? 0) + 1 }));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_messages', filter: `user_id=eq.${uid}` }, p => emit('ai_messages')(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_jobs', filter: `requested_by=eq.${uid}` }, p => emit('ai_jobs')(p))
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          triggerResyncRef.current();
        }
      });
    return () => { supabase.removeChannel(ch); };
  }, [team, uid, reloadTeam, reloadConversations]);

  const on = useCallback((table: string, cb: Listener) => {
    if (!listeners.current.has(table)) listeners.current.set(table, new Set());
    listeners.current.get(table)!.add(cb);
    return () => { listeners.current.get(table)?.delete(cb); };
  }, []);

  const markChannelRead = useCallback((channelId: string | null) => {
    activeChannelRef.current = channelId;
    if (!channelId) return;
    setUnread(u => (u[channelId] === 0 ? u : { ...u, [channelId]: 0 }));
    const nowMs = Date.now();
    const last = lastMarkAtRef.current;
    if (last && last.id === channelId && nowMs - last.at < 1500) return;
    lastMarkAtRef.current = { id: channelId, at: nowMs };
    if (uid) {
      supabase
        .from('channel_reads')
        .upsert({ channel_id: channelId, user_id: uid, last_read_at: new Date().toISOString() })
        .then(() => {});
    }
  }, [uid]);

  const signOut = useCallback(async () => {
    await unregisterPushToken();
    await supabase.auth.signOut();
    setIsAppAdmin(false);
    setUnread({});
    activeChannelRef.current = null;
  }, []);

  const deleteAccount = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return { ok: false, error: 'Aktif oturum bulunamadı.' };

      const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || SUPABASE_URL;
      const anonKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY;
      const res = await fetch(`${baseUrl}/functions/v1/delete-account`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || body?.ok === false) {
        return { ok: false, error: errText(body?.error || `Hesap silinemedi (${res.status})`) };
      }

      await unregisterPushToken();
      await supabase.auth.signOut().catch(() => {});
      setTeam(null);
      setMe(null);
      setIsAppAdmin(false);
      setUnread({});
      activeChannelRef.current = null;
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errText(e) };
    }
  }, []);

  const value = useMemo(() => ({ ready, session, me, team, role, isAppAdmin, members, profiles, channels, units, unitMembers, conversations, todos, authors, aiStatus, unread, patchTodoLocal, removeTodoLocal, reloadTeam, reloadTodos, reloadConversations, refreshAi, on, markChannelRead, signOut, deleteAccount }),
    [ready, session, me, team, role, isAppAdmin, members, profiles, channels, units, unitMembers, conversations, todos, authors, aiStatus, unread, patchTodoLocal, removeTodoLocal, reloadTeam, reloadTodos, reloadConversations, refreshAi, on, markChannelRead, signOut, deleteAccount]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
