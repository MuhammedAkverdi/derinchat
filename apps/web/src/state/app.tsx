// Uygulama durumu: oturum, profil, takım, üyeler, kanallar, todo'lar, AI durumu ve canlı güncellemeler.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { AiStatus, Channel, Conversation, Member, Profile, Team, Todo, TodoAuthor, Unit, UnitMember } from '../lib/types';

type Listener = (payload: { eventType: string; new: any; old: any }) => void;

interface AppState {
  ready: boolean;
  session: Session | null;
  me: Profile | null;
  team: Team | null;
  role: 'captain' | 'member' | null;
  isAppAdmin: boolean;
  members: Member[];
  units: Unit[];
  unitMembers: UnitMember[];
  profiles: Record<string, Profile>;
  channels: Channel[];
  conversations: Conversation[];
  conversationsReady: boolean;
  todos: Todo[];
  authors: Record<string, string>;     // todo_id → user_id (yalnızca görebildiklerin)
  aiStatus: AiStatus | null;
  unread: Record<string, number>;      // channel_id → okunmamış
  reloadTeam: () => Promise<void>;
  reloadTodos: () => Promise<void>;
  reloadConversations: () => Promise<void>;
  refreshAiStatus: () => Promise<void>;
  setProfile: (p: Profile) => void;
  on: (table: string, cb: Listener) => () => void;
  /** Kanalı aktif say ve okundu işaretle; null = hiçbir kanal açık değil */
  markRead: (channelId: string | null) => void;
}

const Ctx = createContext<AppState>(null as any);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [role, setRole] = useState<'captain' | 'member' | null>(null);
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitMembers, setUnitMembers] = useState<UnitMember[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [channels, setChannels] = useState<Channel[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsReady, setConversationsReady] = useState(false);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const listeners = useRef(new Map<string, Set<Listener>>());
  const activeChannel = useRef<string | null>(null);
  const uid = session?.user.id;
  const oauthFullName = typeof session?.user.user_metadata?.full_name === 'string'
    ? session.user.user_metadata.full_name.trim().slice(0, 60)
    : '';

  // Oturum
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadTeam = useCallback(async () => {
    if (!uid) return;
    let { data: prof } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (oauthFullName && (!prof || !prof.display_name?.trim())) {
      if (prof) {
        const { data: updated } = await supabase
          .from('profiles')
          .update({ display_name: oauthFullName })
          .eq('id', uid)
          .select()
          .maybeSingle();
        prof = updated ?? { ...prof, display_name: oauthFullName };
      } else {
        const { data: created } = await supabase
          .from('profiles')
          .upsert({ id: uid, display_name: oauthFullName })
          .select()
          .maybeSingle();
        if (created) prof = created;
      }
    }
    setMe(prof);
    const { data: mine } = await supabase.from('team_members').select('*').eq('user_id', uid).order('joined_at').limit(1);
    const m = mine?.[0];
    if (!m) { setTeam(null); setRole(null); setUnits([]); setUnitMembers([]); setConversations([]); setConversationsReady(false); setReady(true); return; }
    const [{ data: t }, { data: ms }, { data: chs }, { data: us, error: usErr }, { data: ums, error: umsErr }] = await Promise.all([
      supabase.from('teams').select('*').eq('id', m.team_id).single(),
      supabase.from('team_members').select('*').eq('team_id', m.team_id),
      supabase.from('channels').select('*').eq('team_id', m.team_id).order('created_at'),
      supabase.from('units').select('*').eq('team_id', m.team_id).order('created_at'),
      supabase.from('unit_members').select('*').eq('team_id', m.team_id),
    ]);
    const ids = (ms ?? []).map(x => x.user_id);
    const { data: ps } = await supabase.from('profiles').select('*').in('id', ids.length ? ids : [uid]);
    setTeam(t); setRole(m.role); setMembers(ms ?? []); setChannels(chs ?? []);
    if (!usErr && us) setUnits(us);
    if (!umsErr && ums) setUnitMembers(ums);
    setProfiles(Object.fromEntries((ps ?? []).map(p => [p.id, p])));
    setReady(true);
  }, [uid, oauthFullName]);

  const reloadTodos = useCallback(async () => {
    if (!team) return;
    const [{ data: ts }, { data: as }] = await Promise.all([
      supabase.from('todos').select('*').eq('team_id', team.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('todo_authors').select('*').eq('team_id', team.id),
    ]);
    setTodos(ts ?? []);
    setAuthors(Object.fromEntries(((as ?? []) as TodoAuthor[]).map(a => [a.todo_id, a.user_id])));
  }, [team]);

  const reloadConversations = useCallback(async () => {
    if (!team || !uid) { setConversations([]); setConversationsReady(false); return; }
    const { data } = await supabase.from('conversations').select('*').eq('team_id', team.id).eq('user_id', uid).order('updated_at', { ascending: false });
    setConversations(data ?? []);
    setConversationsReady(true);
  }, [team, uid]);

  const refreshAiStatus = useCallback(async () => {
    if (!team) return;
    const { data } = await supabase.rpc('team_ai_status', { t: team.id });
    if (data) setAiStatus(data);
  }, [team]);

  const loadUnread = useCallback(async () => {
    if (!team || !uid) return;
    const { data: reads } = await supabase.from('channel_reads').select('*').eq('user_id', uid);
    const lastRead = Object.fromEntries((reads ?? []).map(r => [r.channel_id, r.last_read_at]));
    const out: Record<string, number> = {};
    await Promise.all(channels.map(async c => {
      let q = supabase.from('channel_messages').select('id', { count: 'exact', head: true }).eq('channel_id', c.id).neq('user_id', uid);
      if (lastRead[c.id]) q = q.gt('created_at', lastRead[c.id]);
      const { count } = await q;
      out[c.id] = count ?? 0;
    }));
    setUnread(out);
  }, [team, uid, channels]);

  useEffect(() => { if (uid) reloadTeam(); else { setTeam(null); setMe(null); setConversations([]); setConversationsReady(false); } }, [uid, reloadTeam]);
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
  useEffect(() => { setConversationsReady(false); reloadTodos(); reloadConversations(); refreshAiStatus(); }, [reloadTodos, reloadConversations, refreshAiStatus]);
  useEffect(() => { loadUnread(); }, [loadUnread]);
  useEffect(() => {
    if (!team) return;
    const t = setInterval(refreshAiStatus, 20_000);
    return () => clearInterval(t);
  }, [team, refreshAiStatus]);

  // Canlı güncellemeler: tek kanal, olaylar abonelere dağıtılır
  useEffect(() => {
    if (!team || !uid) return;
    const emit = (table: string) => (p: any) => listeners.current.get(table)?.forEach(cb => cb(p));
    const ch = supabase.channel(`team-${team.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'todos', filter: `team_id=eq.${team.id}` }, p => {
        emit('todos')(p);
        setTodos(list => {
          if (p.eventType === 'DELETE') return list.filter(t => t.id !== (p.old as any).id);
          const row = p.new as Todo;
          const i = list.findIndex(t => t.id === row.id);
          return i === -1 ? [row, ...list] : list.map(t => (t.id === row.id ? row : t));
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'todo_authors', filter: `team_id=eq.${team.id}` }, p => {
        const a = p.new as TodoAuthor; setAuthors(x => ({ ...x, [a.todo_id]: a.user_id }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channels', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'units', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'unit_members', filter: `team_id=eq.${team.id}` }, () => reloadTeam())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_accounts', filter: `team_id=eq.${team.id}` }, p => { emit('ai_accounts')(p); refreshAiStatus(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `user_id=eq.${uid}` }, () => reloadConversations())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channel_messages', filter: `team_id=eq.${team.id}` }, p => {
        emit('channel_messages')(p);
        const m = p.new as any;
        if (p.eventType === 'INSERT' && m.user_id !== uid && m.channel_id !== activeChannel.current)
          setUnread(u => ({ ...u, [m.channel_id]: (u[m.channel_id] ?? 0) + 1 }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_messages', filter: `user_id=eq.${uid}` }, p => emit('ai_messages')(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_jobs', filter: `requested_by=eq.${uid}` }, p => emit('ai_jobs')(p))
      .subscribe(status => { if (status === 'SUBSCRIBED') { reloadTodos(); } });
    return () => { supabase.removeChannel(ch); };
  }, [team, uid, reloadTeam, reloadTodos, reloadConversations, refreshAiStatus]);

  const on = useCallback((table: string, cb: Listener) => {
    if (!listeners.current.has(table)) listeners.current.set(table, new Set());
    listeners.current.get(table)!.add(cb);
    return () => { listeners.current.get(table)?.delete(cb); };
  }, []);

  const markRead = useCallback((channelId: string | null) => {
    activeChannel.current = channelId;
    if (!channelId) return;
    setUnread(u => ({ ...u, [channelId]: 0 }));
    if (uid) supabase.from('channel_reads').upsert({ channel_id: channelId, user_id: uid, last_read_at: new Date().toISOString() }).then(() => {});
  }, [uid]);

  const value = useMemo<AppState>(() => ({
    ready, session, me, team, role, isAppAdmin, members, units, unitMembers, profiles, channels, conversations, conversationsReady, todos, authors, aiStatus, unread,
    reloadTeam, reloadTodos, reloadConversations, refreshAiStatus, setProfile: setMe, on, markRead,
  }), [ready, session, me, team, role, isAppAdmin, members, units, unitMembers, profiles, channels, conversations, conversationsReady, todos, authors, aiStatus, unread,
       reloadTeam, reloadTodos, reloadConversations, refreshAiStatus, on, markRead]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
