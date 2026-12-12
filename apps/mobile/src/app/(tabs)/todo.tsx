// Todo sekmesi: açık/bitti, herkes/benimkiler, arama, ekle, işaretle, sil
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, Text, TextInput, type TextInputInstance, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mergeTranscriptIntoInput } from '@derinchat/core';
import { supabase, errText } from '../../lib/supabase';
import { useApp, type Todo } from '../../state/app';
import { dueLabel, localDate, useColors } from '../../lib/theme';
import { useMobileVoiceRecorder } from '../../lib/voice';
import { Badge, Empty } from '../../components/ui';
import { VoiceBar, VoiceMicButton } from '../../components/VoiceBar';

export default function TodoScreen() {
  const c = useColors();
  const { todos, authors, session, role, profiles, team, aiStatus, reloadTodos } = useApp();
  const aiOffline = Boolean(aiStatus && !aiStatus.online);
  const uid = session?.user.id;
  const { id: highlightId } = useLocalSearchParams<{ id?: string }>();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const addInputRef = useRef<TextInputInstance>(null);
  const voice = useMobileVoiceRecorder({
    context: 'todo',
    disabled: adding,
    onResult: (transcript: string) => {
      setText(prev => mergeTranscriptIntoInput(prev, transcript, 300));
      requestAnimationFrame(() => addInputRef.current?.focus());
    },
  });

  useEffect(() => {
    if (tab !== 'open' && voice.state !== 'idle') {
      voice.cancel();
    }
  }, [tab, voice.state, voice.cancel]);

  useEffect(() => {
    if (!highlightId) return;
    const found = todos.find(t => t.id === highlightId);
    if (found) setTab(found.done ? 'done' : 'open');
  }, [highlightId, todos]);

  const today = localDate();

  const stats = useMemo(() => {
    let open = 0;
    let late = 0;
    let done = 0;
    for (const t of todos) {
      if (t.done) {
        done++;
      } else {
        open++;
        if (t.due_date && t.due_date < today) late++;
      }
    }
    return { open, late, done };
  }, [todos, today]);

  // Gizlilik: arama yalnızca görünür todo metni (t.text) üzerinde yapılır, t.raw_text asla taranmaz.
  const list = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr');
    return todos.filter(t =>
      (tab === 'open' ? !t.done : t.done) &&
      (scope === 'all' || authors[t.id] === uid || t.assignee_id === uid) &&
      (!needle || t.text.toLocaleLowerCase('tr').includes(needle)),
    );
  }, [todos, tab, scope, q, authors, uid]);

  async function add() {
    const trimmed = text.trim();
    if (!team || !trimmed || adding) return;
    setAdding(true);
    try {
      const { error } = await supabase.rpc('add_todo', { t: team.id, todo_text: trimmed });
      if (error) Alert.alert('Hata', errText(error));
      else setText('');
    } finally {
      setAdding(false);
    }
  }

  async function toggle(t: Todo) {
    if (togglingId === t.id) return;
    setTogglingId(t.id);
    try {
      const { error } = await supabase.from('todos').update({ done: !t.done }).eq('id', t.id);
      if (error) Alert.alert('Hata', errText(error));
    } finally {
      setTogglingId(prev => (prev === t.id ? null : prev));
    }
  }

  function remove(t: Todo) {
    Alert.alert('Todo silinsin mi?', t.text, [{ text: 'Vazgeç', style: 'cancel' }, {
      text: 'Sil', style: 'destructive', onPress: async () => { const { error } = await supabase.from('todos').delete().eq('id', t.id); if (error) Alert.alert('Hata', errText(error)); },
    }]);
  }

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reloadTodos();
    } finally {
      setRefreshing(false);
    }
  }, [reloadTodos]);

  const seg = (on: boolean) => ({
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    justifyContent: 'center' as const,
    backgroundColor: on ? c.brandSolid : 'transparent',
  });
  const dueTone = (tone: 'late' | 'soon' | 'normal') =>
    tone === 'late' ? 'danger' : tone === 'soon' ? 'warn' : 'neutral';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 10, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => setTab('open')} style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{stats.open}</Text>
            <Text style={{ color: c.muted, fontSize: 11.5, fontWeight: '600' }}>Açık</Text>
          </Pressable>
          <Pressable onPress={() => setTab('open')} style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: stats.late > 0 ? c.danger : c.border, backgroundColor: stats.late > 0 ? c.dangerSoft : c.bg, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: stats.late > 0 ? c.danger : c.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{stats.late}</Text>
            <Text style={{ color: stats.late > 0 ? c.danger : c.muted, fontSize: 11.5, fontWeight: '600' }}>Geciken</Text>
          </Pressable>
          <Pressable onPress={() => setTab('done')} style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: c.ok, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{stats.done}</Text>
            <Text style={{ color: c.muted, fontSize: 11.5, fontWeight: '600' }}>Bitti</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {(['open', 'done'] as const).map(x => (
            <Pressable
              key={x}
              onPress={() => setTab(x)}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === x }}
              style={seg(tab === x)}
            >
              <Text style={{ color: tab === x ? '#fff' : c.muted, fontWeight: '600' }}>{x === 'open' ? `Açık (${stats.open})` : `Bitti (${stats.done})`}</Text>
            </Pressable>
          ))}
          <View style={{ width: 8 }} />
          {(['all', 'mine'] as const).map(x => (
            <Pressable
              key={x}
              onPress={() => setScope(x)}
              accessibilityRole="button"
              accessibilityState={{ selected: scope === x }}
              style={{ ...seg(false), backgroundColor: scope === x ? c.brandSoft : 'transparent' }}
            >
              <Text style={{ color: scope === x ? c.brand : c.muted, fontWeight: '600' }}>{x === 'all' ? 'Herkes' : 'Benimkiler'}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.border, borderRadius: 12, backgroundColor: c.bg, paddingLeft: 12, minHeight: 44 }}>
          <Ionicons name="search-outline" size={18} color={c.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Todo ara"
            placeholderTextColor={c.muted}
            accessibilityLabel="Todo ara"
            returnKeyType="search"
            style={{ flex: 1, minHeight: 44, fontSize: 15, color: c.text, paddingRight: q ? 0 : 12 }}
          />
          {!!q && (
            <Pressable
              onPress={() => setQ('')}
              accessibilityRole="button"
              accessibilityLabel="Aramayı temizle"
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="close-circle" size={18} color={c.muted} />
            </Pressable>
          )}
        </View>

        {tab === 'open' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {voice.state !== 'idle' ? (
              <VoiceBar
                state={voice.state}
                elapsedMs={voice.elapsedMs}
                onStop={() => { void voice.stop(); }}
                onCancel={voice.cancel}
              />
            ) : (
              <>
                <TextInput
                  ref={addInputRef}
                  value={text}
                  onChangeText={setText}
                  onSubmitEditing={() => { if (voice.state === 'idle') add(); }}
                  placeholder="Todo ekle"
                  placeholderTextColor={c.muted}
                  returnKeyType="done"
                  editable={!adding}
                  style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: c.text, backgroundColor: c.bg }}
                />
                <VoiceMicButton
                  state={voice.state}
                  disabled={adding}
                  aiOffline={aiOffline}
                  onStart={() => { void voice.start(); }}
                />
                <Pressable
                  onPress={add}
                  disabled={!text.trim() || adding}
                  accessibilityRole="button"
                  accessibilityLabel="Ekle"
                  accessibilityState={{ disabled: !text.trim() || adding, busy: adding }}
                  style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandSolid, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() || adding ? 0.5 : 1 }}
                >
                  {adding ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="add" size={22} color="#fff" />}
                </Pressable>
              </>
            )}
          </View>
        )}
      </View>

      <FlatList
        data={list}
        keyExtractor={t => t.id}
        contentContainerStyle={{ padding: 12, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brandSolid]} />}
        ListEmptyComponent={
          q.trim()
            ? <Empty icon="search-outline" title="Eşleşen todo yok" text="Aramayı temizleyip tekrar deneyebilirsin." />
            : <Empty icon="checkbox-outline" title={tab === 'open' ? 'Açık todo yok' : 'Henüz biten yok'} text="DerinAI ile konuşurken bir iş söylediğinde burada görünür." />
        }
        renderItem={({ item: t }) => {
          const mine = authors[t.id] === uid;
          const canToggle = mine || t.assignee_id === uid;
          const author = authors[t.id] ? profiles[authors[t.id]] : null;
          const due = !t.done ? dueLabel(t.due_date, today) : null;
          const focused = !!highlightId && t.id === highlightId;
          const toggling = togglingId === t.id;
          return (
            <Pressable onLongPress={() => mine && remove(t)} delayLongPress={400}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 14, borderWidth: focused ? 2 : 1, borderColor: focused ? c.brand : c.border, backgroundColor: focused ? c.brandSoft : c.surface }}>
              <Pressable
                onPress={() => (canToggle ? toggle(t) : Alert.alert('İşaretlenemez', 'Yalnızca ekleyen ya da atanan kişi işaretleyebilir.'))}
                disabled={toggling}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: t.done, disabled: !canToggle }}
                accessibilityLabel={t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı'}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginVertical: -9 }}
              >
                <View style={{
                  width: 22, height: 22, borderRadius: 7, borderWidth: 2,
                  borderColor: t.done ? c.okSolid : c.border,
                  backgroundColor: t.done ? c.okSolid : 'transparent',
                  alignItems: 'center', justifyContent: 'center',
                  opacity: canToggle && !toggling ? 1 : 0.5,
                }}>
                  {t.done && <Ionicons name="checkmark" size={15} color="#fff" />}
                </View>
              </Pressable>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: t.done ? c.muted : c.text, fontSize: 15, textDecorationLine: t.done ? 'line-through' : 'none' }}>{t.text}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ color: c.muted, fontSize: 12 }}>
                    {(role === 'captain' || mine) && author ? (mine ? 'Sen' : author.display_name) : 'Takım'}
                    {t.source === 'ai_chat' ? ' · DerinAI' : t.source === 'team_chat' ? ' · @derinai' : ''}
                  </Text>
                  {due && <Badge tone={dueTone(due.tone)} label={due.text} />}
                </View>
              </View>
              {mine && (
                <Pressable
                  onPress={() => remove(t)}
                  accessibilityRole="button"
                  accessibilityLabel="Sil"
                  style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10, marginVertical: -9 }}
                >
                  <Ionicons name="trash-outline" size={18} color={c.muted} />
                </Pressable>
              )}
            </Pressable>
          );
        }}
      />
    </View>
  );
}
