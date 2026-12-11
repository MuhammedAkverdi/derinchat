// Todo sekmesi: açık/bitti, herkes/benimkiler, ekle, işaretle, sil
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp, type Todo } from '../../state/app';
import { localDate, useColors } from '../../lib/theme';
import { Empty } from '../../components/ui';

export default function TodoScreen() {
  const c = useColors();
  const { todos, authors, session, role, profiles, team } = useApp();
  const uid = session?.user.id;
  const { id: highlightId } = useLocalSearchParams<{ id?: string }>();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [text, setText] = useState('');

  useEffect(() => {
    if (!highlightId) return;
    const found = todos.find(t => t.id === highlightId);
    if (found) setTab(found.done ? 'done' : 'open');
  }, [highlightId, todos]);

  const list = useMemo(() => todos.filter(t => (tab === 'open' ? !t.done : t.done) && (scope === 'all' || authors[t.id] === uid || t.assignee_id === uid)), [todos, tab, scope, authors, uid]);

  async function add() {
    if (!team || !text.trim()) return;
    const { error } = await supabase.rpc('add_todo', { t: team.id, todo_text: text.trim() });
    if (error) Alert.alert('Hata', errText(error)); else setText('');
  }
  async function toggle(t: Todo) {
    const { error } = await supabase.from('todos').update({ done: !t.done }).eq('id', t.id);
    if (error) Alert.alert('Hata', errText(error));
  }
  function remove(t: Todo) {
    Alert.alert('Todo silinsin mi?', t.text, [{ text: 'Vazgeç', style: 'cancel' }, {
      text: 'Sil', style: 'destructive', onPress: async () => { const { error } = await supabase.from('todos').delete().eq('id', t.id); if (error) Alert.alert('Hata', errText(error)); },
    }]);
  }

  const seg = (on: boolean) => ({ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: on ? c.brand : 'transparent' });
  const today = localDate();

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 10, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {(['open', 'done'] as const).map(x => (
            <Pressable key={x} onPress={() => setTab(x)} style={seg(tab === x)}>
              <Text style={{ color: tab === x ? '#fff' : c.muted, fontWeight: '600' }}>{x === 'open' ? `Açık (${todos.filter(t => !t.done).length})` : 'Bitti'}</Text>
            </Pressable>
          ))}
          <View style={{ width: 8 }} />
          {(['all', 'mine'] as const).map(x => (
            <Pressable key={x} onPress={() => setScope(x)} style={{ ...seg(false), backgroundColor: scope === x ? c.brandSoft : 'transparent' }}>
              <Text style={{ color: scope === x ? c.brand : c.muted, fontWeight: '600' }}>{x === 'all' ? 'Herkes' : 'Benimkiler'}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'open' && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={text} onChangeText={setText} onSubmitEditing={add} placeholder="Todo ekle" placeholderTextColor={c.muted} returnKeyType="done"
              style={{ flex: 1, height: 42, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: c.text, backgroundColor: c.bg }} />
            <Pressable onPress={add} accessibilityLabel="Ekle" style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={22} color="#fff" />
            </Pressable>
          </View>
        )}
      </View>
      <FlatList data={list} keyExtractor={t => t.id} contentContainerStyle={{ padding: 12, gap: 8 }}
        ListEmptyComponent={<Empty icon="checkbox-outline" title={tab === 'open' ? 'Açık todo yok' : 'Henüz biten yok'} text="DerinAI ile konuşurken bir iş söylediğinde burada görünür." />}
        renderItem={({ item: t }) => {
          const mine = authors[t.id] === uid;
          const canToggle = mine || t.assignee_id === uid;
          const author = authors[t.id] ? profiles[authors[t.id]] : null;
          const late = !t.done && t.due_date && t.due_date < today;
          const focused = !!highlightId && t.id === highlightId;
          return (
            <Pressable onLongPress={() => mine && remove(t)} delayLongPress={400}
              style={{ flexDirection: 'row', gap: 12, padding: 12, borderRadius: 14, borderWidth: focused ? 2 : 1, borderColor: focused ? c.brand : c.border, backgroundColor: focused ? c.brandSoft : c.surface }}>
              <Pressable onPress={() => canToggle ? toggle(t) : Alert.alert('İşaretlenemez', 'Yalnızca ekleyen ya da atanan kişi işaretleyebilir.')} hitSlop={10} accessibilityLabel="Tamamlandı"
                style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: t.done ? c.ok : c.border, backgroundColor: t.done ? c.ok : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: canToggle ? 1 : 0.5, marginTop: 1 }}>
                {t.done && <Ionicons name="checkmark" size={15} color="#fff" />}
              </Pressable>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: t.done ? c.muted : c.text, fontSize: 15, textDecorationLine: t.done ? 'line-through' : 'none' }}>{t.text}</Text>
                <Text style={{ color: late ? c.danger : c.muted, fontSize: 12 }}>
                  {(role === 'captain' || mine) && author ? (mine ? 'Sen' : author.display_name) : 'Takım'}
                  {t.source === 'ai_chat' ? ' · DerinAI' : t.source === 'team_chat' ? ' · @derinai' : ''}
                  {t.due_date ? ` · ${late ? 'gecikti' : t.due_date}` : ''}
                </Text>
              </View>
              {mine && <Pressable onPress={() => remove(t)} hitSlop={10} accessibilityLabel="Sil"><Ionicons name="trash-outline" size={18} color={c.muted} /></Pressable>}
            </Pressable>
          );
        }} />
    </View>
  );
}
