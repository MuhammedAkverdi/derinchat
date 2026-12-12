// Sohbet ekranı gövdesi: ters akan liste, gün ayracı, AI todo çipleri, yazıyor göstergesi, mesaj kutusu
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  FlatList,
  Platform,
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mergeTranscriptIntoInput, type TranscribeContext } from '@derinchat/core';
import { dayLabel, sameDay, timeOf, useColors } from '../lib/theme';
import { hapticLight, hapticWarning } from '../lib/haptics';
import { useMobileVoiceRecorder } from '../lib/voice';
import { useApp } from '../state/app';
import { Avatar, Skeleton } from './ui';
import { VoiceBar, VoiceMicButton } from './VoiceBar';

export interface ChatMsg { id: string; name: string; color?: string; ai: boolean; mine: boolean; content: string; meta: any; created_at: string; forName?: string }
export interface ChatMention { id?: string; key: string; label: string; ai?: boolean; color?: string }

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
  mentions,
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
  mentions?: ChatMention[];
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

  const mentionQuery = useMemo(() => {
    if (!mentions?.length) return null;
    const m = text.match(/(?:^|\s)@([\p{L}\p{N}_-]*)$/u);
    return m ? m[1] : null;
  }, [text, mentions]);

  const mentionOptions = useMemo(() => {
    if (mentionQuery === null || !mentions?.length) return [];
    const qTr = mentionQuery.toLocaleLowerCase('tr');
    const qEn = mentionQuery.toLowerCase();
    return mentions
      .filter(o => {
        const keyTr = o.key.toLocaleLowerCase('tr');
        const keyEn = o.key.toLowerCase();
        const labelTr = o.label.toLocaleLowerCase('tr');
        const labelEn = o.label.toLowerCase();
        return (
          keyTr.startsWith(qTr) ||
          keyEn.startsWith(qEn) ||
          labelTr.startsWith(qTr) ||
          labelEn.startsWith(qEn)
        );
      })
      .slice(0, 6);
  }, [mentionQuery, mentions]);

  function pickMention(key: string) {
    hapticLight();
    setText(t => t.replace(/@([\p{L}\p{N}_-]*)$/u, `@${key} `));
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function send() {
    const v = text.trim();
    if (!v || busy) return;
    hapticLight();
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
      behavior="padding"
      automaticOffset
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
                    <Text style={{ color: c.muted, fontSize: 11.5, fontWeight: '600' }}>{dayLabel(m.created_at)}</Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
                  </View>
                )}
                {m.mine ? (
                  <View style={{ alignSelf: 'flex-end', maxWidth: '84%', alignItems: 'flex-end' }}>
                    <View
                      style={{
                        backgroundColor: c.surface2,
                        borderRadius: 18,
                        borderBottomRightRadius: 4,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                      }}
                    >
                      <Text selectable style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{m.content}</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: c.muted, marginTop: 4 }}>{timeOf(m.created_at)}</Text>
                  </View>
                ) : m.ai ? (
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Avatar name="DerinAI" ai size={24} />
                      <Text style={{ fontSize: 13, fontWeight: '600', color: c.text }}>DerinAI</Text>
                      {!!m.forName && <Text style={{ fontSize: 12, color: c.muted }}>→ {m.forName}</Text>}
                      <Text style={{ fontSize: 11.5, color: c.muted }}>{timeOf(m.created_at)}</Text>
                    </View>
                    {!!m.meta?.error && (
                      <View
                        style={{
                          borderLeftWidth: 3,
                          borderLeftColor: c.warn,
                          backgroundColor: c.warnSoft,
                          borderRadius: 10,
                          padding: 10,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Ionicons name="warning-outline" size={15} color={c.warn} />
                        <Text style={{ color: c.warn, fontSize: 12.5, fontWeight: '600' }}>Yanıt oluşturulamadı</Text>
                      </View>
                    )}
                    {!!m.content && (
                      <Text selectable style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>{m.content}</Text>
                    )}
                    {!!m.meta?.added?.length && (
                      <View style={{ gap: 8, marginTop: 2 }}>
                        {m.meta.added.map((t: any) => (
                          <Pressable
                            key={t.id}
                            onPress={() => router.push({ pathname: '/todo', params: { id: t.id } })}
                            accessibilityRole="button"
                            accessibilityLabel={`Görev eklendi: ${t.text}. Aç`}
                            style={({ pressed }) => ({
                              minHeight: 44,
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: c.border,
                              borderLeftWidth: 3,
                              borderLeftColor: c.brandSolid,
                              backgroundColor: pressed ? c.surface2 : c.surface,
                              paddingHorizontal: 12,
                              paddingVertical: 10,
                              gap: 4,
                            })}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Ionicons name="checkmark-circle" size={14} color={c.ok} />
                              <Text style={{ fontSize: 11.5, fontWeight: '600', color: c.brand }}>DerinAI · Görev eklendi</Text>
                              <View style={{ flex: 1 }} />
                              <Text style={{ fontSize: 12, fontWeight: '600', color: c.brand }}>Aç</Text>
                              <Ionicons name="chevron-forward" size={13} color={c.brand} />
                            </View>
                            <Text style={{ fontSize: 14.5, fontWeight: '500', color: c.text, lineHeight: 20 }}>{t.text}</Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                    <Avatar name={m.name} color={m.color} size={30} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 13.5 }}>{m.name}</Text>
                        {!!m.forName && <Text style={{ color: c.muted, fontSize: 12 }}>→ {m.forName}</Text>}
                        <Text style={{ color: c.muted, fontSize: 11.5 }}>{timeOf(m.created_at)}</Text>
                      </View>
                      <Text selectable style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{m.content}</Text>
                    </View>
                  </View>
                )}
              </View>
            );
          }}
        />
      )}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: c.border,
          backgroundColor: c.surface,
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: hasTabBar ? 10 : Math.max(10, insets.bottom),
        }}
      >
        {voice.state === 'idle' && mentionOptions.length > 0 && (
          <View
            accessibilityLabel="Etiket önerileri"
            style={{
              marginBottom: 8,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.bg,
              overflow: 'hidden',
            }}
          >
            {mentionOptions.map((o, idx) => (
              <Pressable
                key={o.id ?? `${o.key}-${idx}`}
                onPress={() => pickMention(o.key)}
                accessibilityRole="button"
                accessibilityLabel={`${o.label} (@${o.key}) etiketle`}
                style={({ pressed }) => ({
                  minHeight: 44,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: c.border,
                  backgroundColor: pressed ? c.surface2 : 'transparent',
                })}
              >
                <Avatar name={o.label} color={o.color} ai={o.ai} size={26} />
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 14, flex: 1 }} numberOfLines={1}>
                  {o.label}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12.5 }} numberOfLines={1}>
                  @{o.key}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {voice.state !== 'idle' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <VoiceBar
              state={voice.state}
              elapsedMs={voice.elapsedMs}
              onStop={() => { hapticLight(); void voice.stop(); }}
              onCancel={() => { hapticWarning(); voice.cancel(); }}
            />
          </View>
        ) : (
          <View
            style={{
              borderRadius: 22,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.bg,
              paddingLeft: 14,
              paddingRight: 4,
              paddingVertical: 4,
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: 2,
            }}
          >
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder={placeholder}
              placeholderTextColor={c.muted}
              multiline
              maxLength={8000}
              accessibilityLabel="Mesaj"
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 140,
                paddingTop: 9,
                paddingBottom: 9,
                paddingRight: 4,
                fontSize: 16,
                color: c.text,
              }}
            />
            <VoiceMicButton
              state={voice.state}
              disabled={busy}
              aiOffline={aiOffline}
              onStart={() => { hapticLight(); void voice.start(); }}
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
                borderRadius: 18,
                backgroundColor: c.brandSolid,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: sendDisabled ? 0.4 : 1,
              }}
            >
              {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="arrow-up" size={20} color="#fff" />}
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function ChatSkeleton() {
  return (
    <View accessibilityLabel="Mesajlar yükleniyor" style={{ flex: 1, justifyContent: 'flex-end', padding: 12, gap: 18 }}>
      {SKELETON_ROWS.map((row, idx) =>
        row.ai ? (
          <View key={idx} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Skeleton width={24} height={24} radius={7} />
              <Skeleton width={row.headerW} height={13} radius={6} />
              <Skeleton width={32} height={11} radius={5} />
            </View>
            <View style={{ gap: 7 }}>
              <Skeleton width={row.lines[0]} height={14} radius={6} />
              <Skeleton width={row.lines[1]} height={14} radius={6} />
            </View>
          </View>
        ) : (
          <View key={idx} style={{ alignSelf: 'flex-end', alignItems: 'flex-end', gap: 5, width: '74%' }}>
            <Skeleton width={row.lines[0]} height={48} radius={18} style={{ borderBottomRightRadius: 4 }} />
            <Skeleton width={34} height={10} radius={5} />
          </View>
        ),
      )}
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
      style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 4 }}
    >
      <Avatar name="DerinAI" ai size={24} />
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
  );
}
