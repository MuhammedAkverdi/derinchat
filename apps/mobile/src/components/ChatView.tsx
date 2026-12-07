// Sohbet ekranı gövdesi: ters akan liste, AI todo çipleri, yazıyor göstergesi, mesaj kutusu
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { timeOf, useColors } from '../lib/theme';
import { Avatar } from './ui';

export interface ChatMsg { id: string; name: string; color?: string; ai: boolean; mine: boolean; content: string; meta: any; created_at: string; forName?: string }

export function ChatView({ messages, typing, onSend, placeholder, empty, offline }: {
  messages: ChatMsg[]; typing?: boolean; onSend: (t: string) => Promise<boolean>; placeholder: string; empty?: React.ReactNode; offline?: boolean;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const data = [...messages].reverse();

  async function send() {
    const v = text.trim(); if (!v || busy) return;
    setBusy(true); setText('');
    const ok = await onSend(v);
    if (!ok) setText(v);
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      {offline && (
        <View style={{ margin: 12, marginBottom: 0, padding: 10, borderRadius: 12, backgroundColor: c.warnSoft, flexDirection: 'row', gap: 8 }}>
          <Ionicons name="cloud-offline-outline" size={16} color={c.warn} />
          <Text style={{ color: c.warn, fontSize: 13, flex: 1 }}>DerinAI çevrimdışı; mesajın sıraya alınır, köprü açılınca cevaplanır.</Text>
        </View>
      )}
      {messages.length === 0 && !typing ? <View style={{ flex: 1, justifyContent: 'center' }}>{empty}</View> : (
        <FlatList inverted data={data} keyExtractor={m => m.id} contentContainerStyle={{ padding: 12, gap: 14 }}
          ListHeaderComponent={typing ? <Typing /> : undefined}
          renderItem={({ item: m }) => (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Avatar name={m.name} color={m.color} ai={m.ai} size={34} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>{m.mine ? 'Sen' : m.name}</Text>
                  {m.forName && <Text style={{ color: c.muted, fontSize: 12 }}>→ {m.forName}</Text>}
                  <Text style={{ color: c.muted, fontSize: 11.5 }}>{timeOf(m.created_at)}</Text>
                </View>
                <View style={m.ai ? { backgroundColor: m.meta?.error ? c.warnSoft : c.ai, borderRadius: 14, borderTopLeftRadius: 4, padding: 10, marginTop: 4 } : { marginTop: 2 }}>
                  <Text selectable style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{m.content}</Text>
                  {!!m.meta?.added?.length && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {m.meta.added.map((t: any) => (
                        <Pressable key={t.id} onPress={() => router.push('/todo')}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.okSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, maxWidth: '100%' }}>
                          <Ionicons name="checkmark-circle" size={14} color={c.ok} />
                          <Text style={{ color: c.ok, fontSize: 12.5, fontWeight: '600', flexShrink: 1 }}>{t.text}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            </View>
          )} />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <TextInput value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={c.muted} multiline maxLength={8000}
          accessibilityLabel="Mesaj"
          style={{ flex: 1, minHeight: 42, maxHeight: 140, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, fontSize: 16, color: c.text, backgroundColor: c.bg }} />
        <Pressable onPress={send} disabled={!text.trim() || busy} accessibilityLabel="Gönder"
          style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() || busy ? 0.4 : 1 }}>
          <Ionicons name="arrow-up" size={20} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Typing() {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <Avatar name="DerinAI" ai size={34} />
      <View style={{ backgroundColor: c.ai, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Text style={{ color: c.muted, fontSize: 13 }}>DerinAI düşünüyor…</Text>
      </View>
    </View>
  );
}
