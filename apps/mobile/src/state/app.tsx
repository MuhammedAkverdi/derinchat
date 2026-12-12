// Mobil uygulama durumu: web'deki AppProvider'ın sade karşılığı (aynı tablolar, aynı kurallar)
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { registerPushToken, unregisterPushToken } from '../lib/notifications';

export interface Profile { id: string; display_name: string; avatar_color: string }
export interface Team { id: string; name: string; invite_code: string }
export interface Member { team_id: string; user_id: string; role: 'captain' | 'member' }
export interface Channel { id: string; name: string; topic: string }
export interface Conversation { id: string; title: string; updated_at: string }
export interface Todo { id: string; text: string; raw_text: string | null; source: string; assignee_id: string | null; due_date: string | null; done: boolean; created_at: string; source_ref: any }
export interface AiStatus { online: boolean; main: { label: string } | null }

type Listener = (p: { eventType: string; new: any; old: any }) => void;

interface State {
  ready: boolean; session: Session | null; me: Profile | null; team: Team | null; role: 'captain' | 'member' | null; isAppAdmin: boolean;
  members: Member[]; profiles: Record<string, Profile>; channels: Channel[]; conversations: Conversation[];
  todos: Todo[]; authors: Record<string, string>; aiStatus: AiStatus | null;
  reloadTeam: () => Promise<void>; reloadTodos: () => Promise<void>; reloadConversations: () => Promise<void>; refreshAi: () => Promise<void>; on: (table: string, cb: Listener) => () => void;
  signOut: () => Promise<void>;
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
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const listeners = useRef(new Map<string, Set<Listener>>());
  const uid = session?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadTeam = useCallback(async () => {
    if (!uid) return;
    const { data: prof } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    setMe(prof);
    const { data: mine } = await supabase.from('team_members').select('*').eq('user_id', uid).order('joined_at').limit(1);
    const m = mine?.[0];
    if (!m) { setTeam(null); setRole(null); setReady(true); return; }
    const [{ data: t }, { data: ms }, { data: chs }] = await Promise.all([
      supabase.from('teams').select('*').eq('id', m.team_id).single(),
      supabase.from('team_members').select('*').eq('team_id', m.team_id),
      supabase.from('channels').select('*').eq('team_id', m.team_id).order('created_at'),
    ]);
    const ids = (ms ?? []).map((x: Member) => x.user_id);
    const { data: ps } = await supabase.from('profiles').select('*').in('id', ids.length ? ids : [uid]);
    setTeam(t); setRole(m.role); setMembers(ms ?? []); setChannels(chs ?? []);
    setProfiles(Object.fromEntries((ps ?? []).map((p: Profile) => [p.id, p])));
    setReady(true);
  }, [uid]);

  const reloadTodos = useCallback(async () => {
    if (!team) return;
    const [{ data: ts }, { data: as }] = await Promise.all([
      supabase.from('todos').select('*').eq('team_id', team.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('todo_authors').select('*').eq('team_id', team.id),
    ]);
    setTodos(ts ?? []);
    setAuthors(Object.fromEntries((as ?? []).map((a: any) => [a.todo_id, a.user_id])));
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

  useEffect(() => { if (uid) { reloadTeam(); registerPushToken(uid); } else { setTeam(null); setMe(null); } }, [uid, reloadTeam]);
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
  useEffect(() => { if (!team) return; const t = setInterval(refreshAi, 30_000); return () => clearInterval(t); }, [team, refreshAi]);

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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `user_id=eq.${uid}` }, () => reloadConversations())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channel_messages', filter: `team_id=eq.${team.id}` }, p => emit('channel_messages')(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_messages', filter: `user_id=eq.${uid}` }, p => emit('ai_messages')(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_jobs', filter: `requested_by=eq.${uid}` }, p => emit('ai_jobs')(p))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [team, uid, reloadTeam, reloadConversations]);

  const on = useCallback((table: string, cb: Listener) => {
    if (!listeners.current.has(table)) listeners.current.set(table, new Set());
    listeners.current.get(table)!.add(cb);
    return () => { listeners.current.get(table)?.delete(cb); };
  }, []);

  const signOut = useCallback(async () => {
    await unregisterPushToken();
    await supabase.auth.signOut();
    setIsAppAdmin(false);
  }, []);

  const value = useMemo(() => ({ ready, session, me, team, role, isAppAdmin, members, profiles, channels, conversations, todos, authors, aiStatus, reloadTeam, reloadTodos, reloadConversations, refreshAi, on, signOut }),
    [ready, session, me, team, role, isAppAdmin, members, profiles, channels, conversations, todos, authors, aiStatus, reloadTeam, reloadTodos, reloadConversations, refreshAi, on, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
