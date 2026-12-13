// Takım sohbeti: kanal seçici + okunmamış rozet + yeni kanal + mesajlar; @derinai ile AI çağrılır
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { ChatView, type ChatMention, type ChatMsg } from '../../components/ChatView';
import { Button, Empty, Input } from '../../components/ui';

const CHANNEL_NAME_RE = /^[a-z0-9ğüşıöç-]{1,32}$/;
const mentionHandle = (name: string) =>
  name.toLocaleLowerCase('tr').replace(/\s+/g, '').replace(/[^\p{L}\p{N}_-]/gu, '');
const HAS_DERINAI_MENTION_RE = /(^|[^\p{L}\p{N}_])@derinai([^\p{L}\p{N}_]|$)/iu;

export default function Takim() {
  const c = useColors();
  const { channels, team, role, session, members, profiles, unitMembers, on, aiStatus, unread, markChannelRead, reloadTeam } = useApp();
  const uid = session?.user.id;
  const { channel: paramChannelId } = useLocalSearchParams<{ channel?: string }>();
  const [chId, setChId] = useState<string | null>(paramChannelId ?? null);
  useEffect(() => {
    if (paramChannelId) setChId(paramChannelId);
  }, [paramChannelId]);
  const channel = channels.find(x => x.id === chId) ?? channels[0];
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [pending, setPending] = useState(false);
  const [newChOpen, setNewChOpen] = useState(false);
  const [chName, setChName] = useState('');
  const [chTopic, setChTopic] = useState('');
  const [chErr, setChErr] = useState('');
  const [creatingCh, setCreatingCh] = useState(false);
  const tmpSeqRef = useRef(0);
  const isFocusedRef = useRef(false);

  const fgSeqRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      isFocusedRef.current = true;
      if (channel?.id) markChannelRead(channel.id);
      const sub = AppState.addEventListener('change', state => {
        if (state !== 'active' || !channel?.id) return;
        const channelId = channel.id;
        const seq = ++fgSeqRef.current;
        void Promise.all([
          supabase.from('channel_messages').select('*').eq('channel_id', channelId).order('created_at', { ascending: false }).limit(200),
          supabase.from('ai_jobs').select('id').eq('channel_id', channelId).in('status', ['queued', 'running']),
        ]).then(([{ data: latest, error: msgErr }, { data: jobs }]) => {
          if (!focused || seq !== fgSeqRef.current) return;
          if (!msgErr && latest) {
            const ordered = [...latest].reverse();
            setMsgs(l => {
              const prevList = l ?? [];
              const pendingTmp = prevList.filter(
                x => String(x.id).startsWith('tmp-') && !ordered.some(m => m.user_id === uid && m.content === x.content),
              );
              return [...ordered, ...pendingTmp];
            });
          }
          setPending(Boolean(jobs?.length));
          markChannelRead(channelId);
        }).catch(() => {});
      });
      return () => {
        focused = false;
        isFocusedRef.current = false;
        markChannelRead(null);
        sub.remove();
      };
    }, [channel?.id, markChannelRead, uid]),
  );

  useEffect(() => {
    if (!channel) return;
    let cancelled = false;
    setMsgs(null);
    setPending(false);
    supabase.from('channel_messages').select('*').eq('channel_id', channel.id).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { if (!cancelled) setMsgs((data ?? []).reverse()); });
    supabase.from('ai_jobs').select('id').eq('channel_id', channel.id).in('status', ['queued', 'running'])
      .then(({ data }) => { if (!cancelled) setPending(!!data?.length); });
    return () => { cancelled = true; };
  }, [channel?.id]);

  useEffect(() => {
    if (!channel) return;
    const a = on('channel_messages', p => {
      if (p.eventType === 'DELETE') {
        setMsgs(l => (l ? l.filter(m => m.id !== p.old.id) : null));
        return;
      }
      if (p.new.channel_id !== channel.id) return;
      setMsgs(l => {
        const list = l ?? [];
        return list.some(x => x.id === p.new.id)
          ? list
          : [
              ...list.filter(
                x => !(String(x.id).startsWith('tmp-') && p.new.user_id === uid && x.content === p.new.content),
              ),
              p.new,
            ];
      });
      if (p.new.user_id === null) setPending(false);
      if (isFocusedRef.current) markChannelRead(channel.id);
    });
    const b = on('ai_jobs', p => { if (p.new.channel_id === channel.id) setPending(p.new.status === 'queued' || p.new.status === 'running'); });
    return () => { a(); b(); };
  }, [on, channel, uid, markChannelRead]);

  // Android arka plan / WebSocket gecikmesinde DerinAI yanıtının kaybolmaması için yalnızca pending iken yokla
  useEffect(() => {
    if (!pending || !channel?.id) return;
    const channelId = channel.id;
    let cancelled = false;
    const tick = async () => {
      try {
        const [{ data: latest }, { data: jobs }] = await Promise.all([
          supabase.from('channel_messages').select('*').eq('channel_id', channelId).order('created_at', { ascending: false }).limit(50),
          supabase.from('ai_jobs').select('id').eq('channel_id', channelId).in('status', ['queued', 'running']),
        ]);
        if (cancelled) return;
        if (latest?.length) {
          const ordered = [...latest].reverse();
          setMsgs(l => {
            const list = l ?? [];
            const seen = new Set(list.map(x => x.id));
            const additions = ordered.filter(x => !seen.has(x.id));
            if (!additions.length) return list;
            const filtered = list.filter(
              x => !(String(x.id).startsWith('tmp-') && additions.some(m => m.user_id === uid && m.content === x.content)),
            );
            return [...filtered, ...additions].sort(
              (m1, m2) => new Date(m1.created_at).getTime() - new Date(m2.created_at).getTime(),
            );
          });
        }
        setPending(Boolean(jobs?.length));
      } catch {
        // Ağ hatasında bir sonraki aralıkta tekrar dene
      }
    };
    const timer = setInterval(() => { void tick(); }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pending, channel?.id, uid]);

  const unitId = channel?.unit_id ?? null;
  const mentions: ChatMention[] = useMemo(() => {
    const usedKeys = new Set<string>(['derinai']);
    const out: ChatMention[] = [{ id: 'ai:derinai', key: 'derinai', label: 'DerinAI', ai: true }];
    const unitMemberIds = unitId
      ? new Set(unitMembers.filter(um => um.unit_id === unitId).map(um => um.user_id))
      : null;
    for (const m of members) {
      if (m.user_id === uid) continue;
      if (unitMemberIds && m.role !== 'captain' && !unitMemberIds.has(m.user_id)) continue;
      const p = profiles[m.user_id];
      if (!p) continue;
      const base = mentionHandle(p.display_name);
      if (!base || usedKeys.has(base)) continue;
      usedKeys.add(base);
      out.push({
        id: m.user_id,
        key: base,
        label: p.display_name,
        color: p.avatar_color,
      });
    }
    return out;
  }, [members, profiles, uid, unitId, unitMembers]);

  const chat: ChatMsg[] = useMemo(() => (msgs ?? []).map(m => {
    const p = m.user_id ? profiles[m.user_id] : null;
    return {
      id: m.id,
      name: m.user_id ? p?.display_name ?? 'Eski üye' : 'DerinAI',
      color: p?.avatar_color,
      ai: !m.user_id,
      mine: m.user_id === uid,
      content: m.content,
      meta: m.meta ?? {},
      created_at: m.created_at,
      forName: m.meta?.for,
    };
  }), [msgs, profiles, uid]);

  if (!channel || !team) return null;

  async function send(text: string) {
    if (!channel || !team) return false;
    const tmpId = `tmp-${Date.now()}-${++tmpSeqRef.current}`;
    setMsgs(l => [...(l ?? []), { id: tmpId, user_id: uid, content: text, meta: {}, created_at: new Date().toISOString() }]);
    try {
      const { error } = await supabase.from('channel_messages').insert({ channel_id: channel.id, team_id: team.id, user_id: uid, content: text });
      if (error) {
        setMsgs(l => (l ? l.filter(x => x.id !== tmpId) : []));
        Alert.alert('Hata', errText(error));
        return false;
      }
      if (HAS_DERINAI_MENTION_RE.test(text)) {
        setPending(true);
      }
      return true;
    } catch (e) {
      setMsgs(l => (l ? l.filter(x => x.id !== tmpId) : []));
      Alert.alert('Hata', errText(e));
      return false;
    }
  }

  function openNewChannel() {
    setChName('');
    setChTopic('');
    setChErr('');
    setNewChOpen(true);
  }

  function closeNewChannel() {
    if (creatingCh) return;
    setNewChOpen(false);
  }

  async function createChannel() {
    if (!team || creatingCh) return;
    const normalized = chName.trim().toLocaleLowerCase('tr').replace(/\s+/g, '-');
    if (!CHANNEL_NAME_RE.test(normalized)) {
      setChErr('Kanal adı 1–32 karakter olmalı; yalnızca küçük harf, rakam veya tire (-) içerebilir.');
      return;
    }
    setCreatingCh(true);
    setChErr('');
    try {
      const { data, error } = await supabase
        .from('channels')
        .insert({ team_id: team.id, name: normalized, topic: chTopic.trim() })
        .select('id')
        .single();
      if (error || !data) {
        setChErr(
          error && /duplicate|unique/i.test(error.message)
            ? 'Bu adda bir kanal zaten var.'
            : error
              ? errText(error)
              : 'Kanal oluşturulamadı.',
        );
        return;
      }
      await reloadTeam();
      setChId(data.id);
      setNewChOpen(false);
      setChName('');
      setChTopic('');
    } finally {
      setCreatingCh(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {(channels.length > 1 || role === 'captain') && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}
          contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 6, gap: 6, alignItems: 'center' }}
        >
          {channels.map(x => {
            const selected = x.id === channel.id;
            const unreadCount = unread[x.id] ?? 0;
            return (
              <Pressable
                key={x.id}
                onPress={() => { if (!selected) setChId(x.id); }}
                accessibilityRole="button"
                accessibilityLabel={x.unit_id ? `${x.name} özel birim kanalı` : `#${x.name} kanalı`}
                accessibilityState={{ selected }}
                style={({ pressed }) => ({
                  minHeight: 44,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                  borderWidth: 0,
                  backgroundColor: selected ? c.brandSoft : pressed ? c.surface2 : 'transparent',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                })}
              >
                {x.unit_id ? (
                  <Ionicons name="lock-closed-outline" size={14} color={selected ? c.brand : c.muted} />
                ) : (
                  <Text style={{ color: selected ? c.brand : c.muted, fontWeight: '700', fontSize: 14 }}>#</Text>
                )}
                <Text style={{ color: selected ? c.brand : c.muted, fontWeight: selected ? '700' : '600', fontSize: 14 }}>{x.name}</Text>
                {!selected && unreadCount > 0 && (
                  <View
                    style={{
                      backgroundColor: c.brandSolid,
                      borderRadius: 999,
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      marginLeft: 3,
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
          {role === 'captain' && (
            <Pressable
              onPress={openNewChannel}
              accessibilityRole="button"
              accessibilityLabel="Yeni kanal oluştur"
              style={({ pressed }) => ({
                minHeight: 44,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: pressed ? c.surface2 : 'transparent',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              })}
            >
              <Ionicons name="add" size={16} color={c.text} />
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 13.5 }}>Yeni</Text>
            </Pressable>
          )}
        </ScrollView>
      )}
      <ChatView
        messages={chat}
        typing={pending}
        onSend={send}
        placeholder={`#${channel.name} · AI için @derinai`}
        offline={aiStatus ? !aiStatus.online : false}
        hasTabBar={true}
        loading={msgs === null}
        mentions={mentions}
        empty={<Empty icon="chatbubbles-outline" title={`#${channel.name}`} text="Takımınla burada yazış. DerinAI'dan yardım için mesajına @derinai yaz." />}
        voiceContext="channel"
      />

      <Modal visible={newChOpen} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={closeNewChannel}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" automaticOffset>
          <Pressable
            onPress={closeNewChannel}
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}
          >
            <Pressable
              onPress={() => {}}
              style={{
                backgroundColor: c.surface,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: c.border,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingLeft: 16,
                  paddingRight: 8,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                }}
              >
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Yeni kanal</Text>
                <Pressable
                  onPress={closeNewChannel}
                  disabled={creatingCh}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
                >
                  <Ionicons name="close" size={20} color={c.muted} />
                </Pressable>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ padding: 16, gap: 12 }}>
                <View style={{ gap: 4 }}>
                  <Input
                    label="Kanal adı"
                    value={chName}
                    onChangeText={v => {
                      setChName(v.toLocaleLowerCase('tr').replace(/\s+/g, '-'));
                      if (chErr) setChErr('');
                    }}
                    placeholder="ör. tasarim"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={32}
                    editable={!creatingCh}
                  />
                  <Text style={{ color: c.muted, fontSize: 12 }}>Küçük harf, rakam veya tire (-)</Text>
                </View>

                <Input
                  label="Açıklama (isteğe bağlı)"
                  value={chTopic}
                  onChangeText={setChTopic}
                  placeholder="Bu kanal ne için?"
                  maxLength={200}
                  editable={!creatingCh}
                />

                {!!chErr && <Text style={{ color: c.danger, fontSize: 13 }}>{chErr}</Text>}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <Button
                    title="Vazgeç"
                    variant="secondary"
                    disabled={creatingCh}
                    onPress={closeNewChannel}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Oluştur"
                    loading={creatingCh}
                    disabled={creatingCh || !chName.trim()}
                    onPress={createChannel}
                    style={{ flex: 1 }}
                  />
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
