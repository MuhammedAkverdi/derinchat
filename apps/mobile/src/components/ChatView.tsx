// Sohbet ekranı gövdesi: ters akan liste, gün ayracı, AI todo çipleri, yazıyor göstergesi, mesaj kutusu
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mergeTranscriptIntoInput, type TranscribeContext } from '@derinchat/core';
import { dayLabel, sameDay, timeOf, useColors } from '../lib/theme';
import { useMobileVoiceRecorder } from '../lib/voice';
import { useApp } from '../state/app';
import { Avatar, Skeleton } from './ui';
import { VoiceBar, VoiceMicButton } from './VoiceBar';

export interface ChatMsg { id: string; name: string; color?: string; ai: boolean; mine: boolean; content: string; meta: any; created_at: string; forName?: string }

const SKELETON_ROWS = [
  { ai: false, headerW: 96, lines: ['82%', '54%'] as const },
  { ai: true, headerW: 112, lines: ['92%', '68%'] as const },
  { ai: false, headerW: 84, lines: ['74%', '42%'] as const },
];

export function ChatView({
  messages,
  typing,
  onSend,
  placeholder,
  empty,
  offline,
  hasTabBar,
  loading,
  voiceContext = 'ai_chat',
}: {
  messages: ChatMsg[];
  typing?: boolean;
  onSend: (t: string) => Promise<boolean>;
  placeholder: string;
  empty?: React.ReactNode;
  offline?: boolean;
  hasTabBar?: boolean;
  loading?: boolean;
  voiceContext?: TranscribeContext;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { aiStatus } = useApp();
  const aiOffline = Boolean(aiStatus && !aiStatus.online);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  const voice = useMobileVoiceRecorder({
    context: voiceContext,
    disabled: busy,
    onResult: (transcript: string) => {
      setText(prev => mergeTranscriptIntoInput(prev, transcript, 8000));
      requestAnimationFrame(() => inputRef.current?.focus());
    },
  });
  const data = [...messages].reverse();
  const sendDisabled = !text.trim() || busy;

  async function send() {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    setText('');
    try {
      const ok = await onSend(v);
      if (!ok) setText(v);
    } catch {
      setText(v);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
    >
      {offline && (
        <View style={{ margin: 12, marginBottom: 0, padding: 10, borderRadius: 12, backgroundColor: c.warnSoft, flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <Ionicons name="cloud-offline-outline" size={16} color={c.warn} style={{ marginTop: 1 }} />
          <Text style={{ color: c.warn, fontSize: 13, lineHeight: 18, flex: 1 }}>
            DerinAI henüz bağlı değil. Kaptanın web Ayarlar → Bağlayıcılar'dan Vertex AI bağlaması gerekir.
          </Text>
        </View>
      )}
      {loading && messages.length === 0 ? (
        <ChatSkeleton />
      ) : messages.length === 0 && !typing ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>{empty}</View>
      ) : (
        <FlatList
          inverted
          data={data}
          keyExtractor={m => m.id}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 12, gap: 14 }}
          ListHeaderComponent={typing ? <Typing /> : undefined}
          renderItem={({ item: m, index }) => {
            const showDay = index === data.length - 1 || !sameDay(data[index + 1]!.created_at, m.created_at);
            return (
              <View>
                {showDay && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 14 }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
                    <View style={{ borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3 }}>
                      <Text style={{ color: c.muted, fontSize: 11.5, fontWeight: '600' }}>{dayLabel(m.created_at)}</Text>
                    </View>
                    <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Avatar name={m.name} color={m.color} ai={m.ai} size={34} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>{m.mine ? 'Sen' : m.name}</Text>
                      {m.forName && <Text style={{ color: c.muted, fontSize: 12 }}>→ {m.forName}</Text>}
                      <Text style={{ color: c.muted, fontSize: 11.5 }}>{timeOf(m.created_at)}</Text>
                    </View>
                    <View
                      style={
                        m.ai
                          ? {
                              borderWidth: 1,
                              borderColor: m.meta?.error ? c.warn : c.border,
                              backgroundColor: m.meta?.error ? c.warnSoft : c.ai,
                              borderRadius: 16,
                              borderTopLeftRadius: 4,
                              padding: 11,
                              marginTop: 4,
                            }
                          : { marginTop: 2 }
                      }
                    >
                      {!!m.meta?.error && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                          <Ionicons name="warning-outline" size={14} color={c.warn} />
                          <Text style={{ color: c.warn, fontSize: 12, fontWeight: '600' }}>Yanıt oluşturulamadı</Text>
                        </View>
                      )}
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
              </View>
            );
          }}
        />
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          padding: 10,
          paddingBottom: hasTabBar ? 10 : Math.max(10, insets.bottom),
          borderTopWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface,
        }}
      >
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
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder={placeholder}
              placeholderTextColor={c.muted}
              multiline
              maxLength={8000}
              accessibilityLabel="Mesaj"
              style={{ flex: 1, minHeight: 42, maxHeight: 140, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, fontSize: 16, color: c.text, backgroundColor: c.bg }}
            />
            <VoiceMicButton
              state={voice.state}
              disabled={busy}
              aiOffline={aiOffline}
              onStart={() => { void voice.start(); }}
            />
            <Pressable
              onPress={send}
              disabled={sendDisabled}
              accessibilityRole="button"
              accessibilityLabel="Gönder"
              accessibilityState={{ disabled: sendDisabled, busy }}
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                backgroundColor: c.brandSolid,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: sendDisabled ? 0.4 : 1,
              }}
            >
              {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="arrow-up" size={20} color="#fff" />}
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function ChatSkeleton() {
  const c = useColors();
  return (
    <View accessibilityLabel="Mesajlar yükleniyor" style={{ flex: 1, justifyContent: 'flex-end', padding: 12, gap: 16 }}>
      {SKELETON_ROWS.map((row, idx) => (
        <View key={idx} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <Skeleton width={34} height={34} radius={10} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Skeleton width={row.headerW} height={13} radius={6} />
              <Skeleton width={34} height={11} radius={5} />
            </View>
            <View
              style={
                row.ai
                  ? {
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.ai,
                      borderRadius: 16,
                      borderTopLeftRadius: 4,
                      padding: 11,
                      gap: 7,
                    }
                  : { gap: 7, marginTop: 2 }
              }
            >
              <Skeleton width={row.lines[0]} height={14} radius={6} />
              <Skeleton width={row.lines[1]} height={14} radius={6} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function Typing() {
  const c = useColors();
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const native = Platform.OS !== 'web';

  useEffect(() => {
    let active = true;
    let loop: Animated.CompositeAnimation | null = null;

    const startLoop = () => {
      loop = Animated.loop(
        Animated.stagger(
          160,
          dots.map(d =>
            Animated.sequence([
              Animated.timing(d, { toValue: 1, duration: 420, useNativeDriver: native }),
              Animated.timing(d, { toValue: 0, duration: 420, useNativeDriver: native }),
              Animated.delay(240),
            ])
          )
        )
      );
      loop.start();
    };

    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduced => {
        if (!active) return;
        if (reduced) {
          dots.forEach(d => d.setValue(0.6));
          return;
        }
        startLoop();
      })
      .catch(() => {
        if (active) startLoop();
      });

    return () => {
      active = false;
      loop?.stop();
    };
  }, [dots, native]);

  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityLabel="DerinAI düşünüyor"
      style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
    >
      <Avatar name="DerinAI" ai size={34} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: c.ai,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: 16,
          borderTopLeftRadius: 4,
          paddingHorizontal: 12,
          paddingVertical: 10,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {dots.map((d, i) => (
            <Animated.View
              key={i}
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: c.brandSolid,
                opacity: d.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                transform: [{ scale: d.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.1] }) }],
              }}
            />
          ))}
        </View>
        <Text style={{ color: c.muted, fontSize: 13 }}>DerinAI düşünüyor…</Text>
      </View>
    </View>
  );
}
