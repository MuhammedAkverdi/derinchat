// Todo sekmesi: açık/bitti, herkes/benimkiler, arama, ekle, işaretle, düzenle, sil
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, type TextInputInstance, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mergeTranscriptIntoInput } from '@derinchat/core';
import { supabase, errText } from '../../lib/supabase';
import { useApp, type Todo } from '../../state/app';
import { dueLabel, localDate, useColors } from '../../lib/theme';
import { hapticLight, hapticSuccess } from '../../lib/haptics';
import { useMobileVoiceRecorder } from '../../lib/voice';
import { Avatar, Badge, Button, Empty, Input } from '../../components/ui';
import { VoiceBar, VoiceMicButton } from '../../components/VoiceBar';

function offsetDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}

function isValidYmd(ymd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export default function TodoScreen() {
  const c = useColors();
  const { todos, authors, session, role, profiles, members, team, aiStatus, patchTodoLocal, removeTodoLocal, reloadTodos } = useApp();
  const aiOffline = Boolean(aiStatus && !aiStatus.online);
  const uid = session?.user.id;
  const { id: highlightId } = useLocalSearchParams<{ id?: string }>();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [justTickedId, setJustTickedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [editText, setEditText] = useState('');
  const [editDue, setEditDue] = useState('');
  const [editAssignee, setEditAssignee] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const addInputRef = useRef<TextInputInstance>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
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
      if (error) {
        Alert.alert('Hata', errText(error));
      } else {
        setText('');
        hapticLight();
        await reloadTodos();
      }
    } finally {
      setAdding(false);
    }
  }

  async function toggle(t: Todo) {
    if (togglingId === t.id || deletingId === t.id) return;
    const nextDone = !t.done;
    setTogglingId(t.id);
    if (nextDone) {
      setJustTickedId(t.id);
      hapticSuccess();
    } else {
      hapticLight();
    }
    try {
      const { data, error } = await supabase
        .from('todos')
        .update({ done: nextDone })
        .eq('id', t.id)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        setJustTickedId(prev => (prev === t.id ? null : prev));
        Alert.alert('Hata', error ? errText(error) : 'Bu görev güncellenemedi.');
        await reloadTodos();
        return;
      }
      if (nextDone) {
        await new Promise<void>(resolve => {
          setTimeout(resolve, 220);
        });
        if (!mountedRef.current) return;
        setJustTickedId(prev => (prev === t.id ? null : prev));
      }
      patchTodoLocal(t.id, { done: nextDone });
      void reloadTodos();
    } finally {
      if (mountedRef.current) {
        setTogglingId(prev => (prev === t.id ? null : prev));
      }
    }
  }

  function remove(t: Todo) {
    if (deletingId === t.id) return;
    Alert.alert('Todo silinsin mi?', t.text, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          setDeletingId(t.id);
          removeTodoLocal(t.id);
          try {
            const { data, error } = await supabase.from('todos').delete().eq('id', t.id).select('id');
            if (error || !data?.length) {
              await reloadTodos();
              Alert.alert('Hata', error ? errText(error) : 'Bu görev silinemedi (yalnızca ekleyen kişi silebilir).');
              return;
            }
            hapticLight();
            await reloadTodos();
          } finally {
            setDeletingId(prev => (prev === t.id ? null : prev));
          }
        },
      },
    ]);
  }

  function openEdit(t: Todo) {
    setEditingTodo(t);
    setEditText(t.text);
    setEditDue(t.due_date ?? '');
    setEditAssignee(t.assignee_id ?? null);
  }

  function closeEdit() {
    if (savingEdit) return;
    setEditingTodo(null);
  }

  async function saveEdit() {
    if (!editingTodo || savingEdit) return;
    const editMine = authors[editingTodo.id] === uid;
    const editCanToggle = editMine || editingTodo.assignee_id === uid;
    const patch: Partial<Todo> = {};

    if (editMine) {
      const trimmedText = editText.trim();
      if (!trimmedText) {
        Alert.alert('Geçersiz görev', 'Görev metni boş olamaz.');
        return;
      }
      patch.text = trimmedText;
      patch.assignee_id = editAssignee;
    }

    if (editCanToggle) {
      const trimmedDue = editDue.trim();
      if (trimmedDue && !isValidYmd(trimmedDue)) {
        Alert.alert('Geçersiz tarih', 'Tarihi YYYY-AA-GG biçiminde girin (ör. 2026-12-20).');
        return;
      }
      patch.due_date = trimmedDue || null;
    }

    if (Object.keys(patch).length === 0) {
      setEditingTodo(null);
      return;
    }

    setSavingEdit(true);
    try {
      const { data, error } = await supabase.from('todos').update(patch).eq('id', editingTodo.id).select('id').maybeSingle();
      if (error || !data) {
        Alert.alert('Hata', error ? errText(error) : 'Bu görev güncellenemedi.');
        return;
      }
      await reloadTodos();
      setEditingTodo(null);
    } finally {
      setSavingEdit(false);
    }
  }

  function goSource(t: Todo) {
    const r = t.source_ref;
    const targetMine = authors[t.id] === uid;
    setEditingTodo(null);
    if (r?.channel_id) {
      router.push(`/takim?channel=${r.channel_id}`);
    } else if (r?.conversation_id && targetMine) {
      router.push(`/sohbet/${r.conversation_id}`);
    }
  }

  const editMine = editingTodo ? authors[editingTodo.id] === uid : false;
  const editCanToggle = editingTodo ? (editMine || editingTodo.assignee_id === uid) : false;
  const editCanGoSource = editingTodo
    ? Boolean(editingTodo.source_ref?.channel_id || (editingTodo.source_ref?.conversation_id && editMine))
    : false;
  const visibleMembers = useMemo(() => members.filter(m => Boolean(profiles[m.user_id])), [members, profiles]);
  const dueChips = [
    { label: 'Bugün', value: offsetDate(0) },
    { label: 'Yarın', value: offsetDate(1) },
    { label: '+7 gün', value: offsetDate(7) },
  ];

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
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: on ? c.brandSolid : 'transparent',
  });
  const scopePill = (on: boolean) => ({
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: on ? c.brandSoft : 'transparent',
  });
  const dueTone = (tone: 'late' | 'soon' | 'normal') =>
    tone === 'late' ? 'danger' : tone === 'soon' ? 'warn' : 'neutral';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 10, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text style={{ fontWeight: '700', fontSize: 13.5, color: c.text, fontVariant: ['tabular-nums'] }}>
            {stats.open} açık
          </Text>
          <Text style={{ color: c.muted }}>·</Text>
          <Text
            style={{
              fontWeight: stats.late > 0 ? '700' : '500',
              fontSize: 13.5,
              color: stats.late > 0 ? c.danger : c.muted,
              fontVariant: ['tabular-nums'],
            }}
          >
            {stats.late} geciken
          </Text>
          <Text style={{ color: c.muted }}>·</Text>
          <Text style={{ fontSize: 13.5, color: c.muted, fontVariant: ['tabular-nums'] }}>
            {stats.done} bitti
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ backgroundColor: c.sidebar, borderRadius: 10, padding: 3, flexDirection: 'row', gap: 2 }}>
            {(['open', 'done'] as const).map(x => (
              <Pressable
                key={x}
                onPress={() => setTab(x)}
                accessibilityRole="button"
                accessibilityState={{ selected: tab === x }}
                style={seg(tab === x)}
              >
                <Text style={{ color: tab === x ? '#fff' : c.muted, fontWeight: '600', fontSize: 14 }}>
                  {x === 'open' ? 'Açık' : 'Bitti'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            {(['all', 'mine'] as const).map(x => (
              <Pressable
                key={x}
                onPress={() => setScope(x)}
                accessibilityRole="button"
                accessibilityState={{ selected: scope === x }}
                style={scopePill(scope === x)}
              >
                <Text style={{ color: scope === x ? c.brand : c.muted, fontWeight: '600', fontSize: 14 }}>
                  {x === 'all' ? 'Herkes' : 'Benim'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.bg, paddingLeft: 12, minHeight: 44 }}>
          <Ionicons name="search-outline" size={18} color={c.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Görev ara"
            placeholderTextColor={c.muted}
            accessibilityLabel="Görev ara"
            returnKeyType="search"
            style={{ flex: 1, minHeight: 44, fontSize: 15, color: c.text, paddingRight: q ? 0 : 12 }}
          />
          {!!q && (
            <Pressable
              onPress={() => setQ('')}
              accessibilityRole="button"
              accessibilityLabel="Aramayı temizle"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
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
                  placeholder="Görev ekle…"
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
            ? <Empty icon="search-outline" title="Eşleşen görev yok" text="Aramayı temizleyip tekrar deneyebilirsin." />
            : <Empty icon="checkbox-outline" title={tab === 'open' ? 'Açık görev yok' : 'Henüz biten görev yok'} text="DerinAI ile konuşurken bir görev söylediğinde burada görünür." />
        }
        renderItem={({ item: t }) => {
          const mine = authors[t.id] === uid;
          const canToggle = mine || t.assignee_id === uid;
          const canGoSource = Boolean(t.source_ref?.channel_id || (t.source_ref?.conversation_id && mine));
          const canOpenSheet = canToggle || mine || canGoSource;
          const author = authors[t.id] ? profiles[authors[t.id]] : null;
          const assignee = t.assignee_id ? profiles[t.assignee_id] : null;
          const due = !t.done ? dueLabel(t.due_date, today) : null;
          const focused = !!highlightId && t.id === highlightId;
          const toggling = togglingId === t.id;
          const checked = t.done || justTickedId === t.id;
          return (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingVertical: 8,
                paddingHorizontal: 6,
                borderRadius: 12,
                borderWidth: focused ? 2 : 1,
                borderColor: focused ? c.brand : c.border,
                backgroundColor: focused ? c.brandSoft : c.surface,
              }}
            >
              <Pressable
                onPress={() => (canToggle ? toggle(t) : Alert.alert('İşaretlenemez', 'Yalnızca ekleyen ya da atanan kişi işaretleyebilir.'))}
                disabled={toggling || deletingId === t.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: !canToggle }}
                accessibilityLabel={t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı'}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{
                  width: 22, height: 22, borderRadius: 7, borderWidth: 2,
                  borderColor: checked ? c.okSolid : c.border,
                  backgroundColor: checked ? c.okSolid : 'transparent',
                  alignItems: 'center', justifyContent: 'center',
                  opacity: canToggle && !toggling ? 1 : 0.5,
                }}>
                  {checked && <Ionicons name="checkmark" size={15} color="#fff" />}
                </View>
              </Pressable>
              <Pressable
                disabled={!canOpenSheet}
                onPress={() => canOpenSheet && openEdit(t)}
                onLongPress={() => mine && remove(t)}
                delayLongPress={400}
                accessibilityRole={canOpenSheet ? 'button' : undefined}
                accessibilityLabel={canOpenSheet ? 'Görevi düzenle' : undefined}
                style={{ flex: 1, paddingHorizontal: 4, paddingVertical: 4, gap: 4 }}
              >
                <Text style={{ color: checked ? c.muted : c.text, fontSize: 15, lineHeight: 21, textDecorationLine: checked ? 'line-through' : 'none' }}>{t.text}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ color: c.muted, fontSize: 12 }}>
                    {(role === 'captain' || mine) && author ? (mine ? 'Sen' : author.display_name) : 'Takım'}
                    {t.source === 'ai_chat' ? ' · DerinAI' : t.source === 'team_chat' ? ' · @derinai' : ''}
                  </Text>
                  {due && <Badge tone={dueTone(due.tone)} label={due.text} />}
                  {assignee && (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        backgroundColor: c.surface2,
                        borderRadius: 999,
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        maxWidth: 140,
                      }}
                    >
                      <Avatar name={assignee.display_name} color={assignee.avatar_color} size={16} />
                      <Text numberOfLines={1} style={{ color: c.text, fontSize: 11.5, fontWeight: '500', flexShrink: 1 }}>
                        {assignee.display_name}
                      </Text>
                    </View>
                  )}
                </View>
              </Pressable>
              {canOpenSheet && (
                <Pressable
                  onPress={() => openEdit(t)}
                  accessibilityRole="button"
                  accessibilityLabel="Görev seçenekleri"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="ellipsis-horizontal" size={18} color={c.muted} />
                </Pressable>
              )}
              {mine && (
                <Pressable
                  onPress={() => remove(t)}
                  disabled={deletingId === t.id}
                  accessibilityRole="button"
                  accessibilityLabel="Sil"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: deletingId === t.id ? 0.45 : 1 }}
                >
                  <Ionicons name="trash-outline" size={18} color={c.muted} />
                </Pressable>
              )}
            </View>
          );
        }}
      />

      <Modal visible={Boolean(editingTodo)} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={closeEdit}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" automaticOffset>
          <Pressable
            onPress={closeEdit}
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}
          >
            <Pressable
              onPress={() => {}}
              style={{
                backgroundColor: c.surface,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: c.border,
                maxHeight: '88%',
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
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Görevi düzenle</Text>
                <Pressable
                  onPress={closeEdit}
                  disabled={savingEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
                >
                  <Ionicons name="close" size={20} color={c.muted} />
                </Pressable>
              </View>

              {editingTodo && (
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
                  {editMine ? (
                    <Input
                      label="Görev metni"
                      value={editText}
                      onChangeText={setEditText}
                      maxLength={300}
                      multiline
                      editable={!savingEdit}
                      style={{ minHeight: 72, textAlignVertical: 'top' }}
                    />
                  ) : (
                    <View style={{ gap: 6 }}>
                      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Görev metni</Text>
                      <View
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: c.surface2,
                        }}
                      >
                        <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{editingTodo.text}</Text>
                      </View>
                    </View>
                  )}

                  {editCanToggle && (
                    <View style={{ gap: 8 }}>
                      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Son tarih</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {dueChips.map(chip => {
                          const active = editDue.trim() === chip.value;
                          return (
                            <Pressable
                              key={chip.label}
                              disabled={savingEdit}
                              onPress={() => setEditDue(chip.value)}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              style={{
                                minHeight: 44,
                                paddingHorizontal: 12,
                                borderRadius: 10,
                                borderWidth: 1,
                                borderColor: active ? c.brand : c.border,
                                backgroundColor: active ? c.brandSoft : c.bg,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Text style={{ color: active ? c.brand : c.text, fontSize: 13.5, fontWeight: '600' }}>
                                {chip.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                        <Pressable
                          disabled={savingEdit}
                          onPress={() => setEditDue('')}
                          accessibilityRole="button"
                          accessibilityState={{ selected: !editDue.trim() }}
                          style={{
                            minHeight: 44,
                            paddingHorizontal: 12,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: !editDue.trim() ? c.brand : c.border,
                            backgroundColor: !editDue.trim() ? c.brandSoft : c.bg,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text style={{ color: !editDue.trim() ? c.brand : c.muted, fontSize: 13.5, fontWeight: '600' }}>
                            Kaldır
                          </Text>
                        </Pressable>
                      </View>
                      <Input
                        label="Tarih (YYYY-AA-GG)"
                        value={editDue}
                        onChangeText={setEditDue}
                        placeholder="Ör. 2026-12-20"
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!savingEdit}
                      />
                    </View>
                  )}

                  {editMine && (
                    <View style={{ gap: 8 }}>
                      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Atanan kişi</Text>
                      <View style={{ gap: 6 }}>
                        <Pressable
                          disabled={savingEdit}
                          onPress={() => setEditAssignee(null)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: editAssignee === null }}
                          style={{
                            minHeight: 44,
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: editAssignee === null ? c.brand : c.border,
                            backgroundColor: editAssignee === null ? c.brandSoft : c.bg,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <View
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 7,
                              backgroundColor: c.surface2,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="person-outline" size={14} color={c.muted} />
                          </View>
                          <Text style={{ flex: 1, color: editAssignee === null ? c.brand : c.text, fontSize: 14, fontWeight: '600' }}>
                            Kimse
                          </Text>
                          {editAssignee === null && <Ionicons name="checkmark" size={18} color={c.brand} />}
                        </Pressable>
                        {visibleMembers.map(m => {
                          const p = profiles[m.user_id];
                          const active = editAssignee === m.user_id;
                          return (
                            <Pressable
                              key={m.user_id}
                              disabled={savingEdit}
                              onPress={() => setEditAssignee(m.user_id)}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              style={{
                                minHeight: 44,
                                paddingHorizontal: 12,
                                paddingVertical: 8,
                                borderRadius: 10,
                                borderWidth: 1,
                                borderColor: active ? c.brand : c.border,
                                backgroundColor: active ? c.brandSoft : c.bg,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 10,
                              }}
                            >
                              <Avatar name={p.display_name} color={p.avatar_color} size={24} />
                              <Text numberOfLines={1} style={{ flex: 1, color: active ? c.brand : c.text, fontSize: 14, fontWeight: '600' }}>
                                {p.display_name}
                              </Text>
                              {active && <Ionicons name="checkmark" size={18} color={c.brand} />}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {editCanGoSource && (
                    <Button
                      title="Kaynak mesaja git"
                      variant="secondary"
                      disabled={savingEdit}
                      onPress={() => goSource(editingTodo)}
                    />
                  )}
                </ScrollView>
              )}

              <View
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  padding: 14,
                  borderTopWidth: 1,
                  borderTopColor: c.border,
                  backgroundColor: c.surface,
                }}
              >
                <Button
                  title="Vazgeç"
                  variant="secondary"
                  disabled={savingEdit}
                  onPress={closeEdit}
                  style={{ flex: 1 }}
                />
                {(editMine || editCanToggle) && (
                  <Button
                    title="Kaydet"
                    loading={savingEdit}
                    disabled={savingEdit || (editMine && !editText.trim())}
                    onPress={saveEdit}
                    style={{ flex: 1 }}
                  />
                )}
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
