// DerinAI sekmesi: sohbet listesi + yeni sohbet + sohbet düzenle/sil
import { useCallback, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, SectionList, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase, errText } from '../../lib/supabase';
import { useApp, type Conversation } from '../../state/app';
import { dayLabel, groupConversationsByDate, timeOf, useColors } from '../../lib/theme';
import { Button, Empty, Input } from '../../components/ui';

export default function AiList() {
  const c = useColors();
  const { conversations, aiStatus, reloadConversations, refreshAi } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [targetConv, setTargetConv] = useState<Conversation | null>(null);
  const [convTitle, setConvTitle] = useState('');
  const [convBusy, setConvBusy] = useState(false);

  function openOptions(conv: Conversation) {
    setTargetConv(conv);
    setConvTitle(conv.title);
  }

  function closeOptions() {
    if (convBusy) return;
    setTargetConv(null);
  }

  async function saveTitle() {
    if (!targetConv || convBusy) return;
    const trimmed = convTitle.trim();
    if (!trimmed) return;
    setConvBusy(true);
    try {
      const { error } = await supabase
        .from('conversations')
        .update({ title: trimmed })
        .eq('id', targetConv.id);
      if (error) {
        Alert.alert('Hata', errText(error));
        return;
      }
      await reloadConversations();
      setTargetConv(null);
    } finally {
      setConvBusy(false);
    }
  }

  function confirmDelete() {
    if (!targetConv || convBusy) return;
    const conv = targetConv;
    Alert.alert('Sohbet silinsin mi?', `"${conv.title}" kalıcı olarak silinecek.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          setConvBusy(true);
          try {
            const { error } = await supabase.from('conversations').delete().eq('id', conv.id);
            if (error) {
              Alert.alert('Hata', errText(error));
              return;
            }
            await reloadConversations();
            setTargetConv(null);
          } finally {
            setConvBusy(false);
          }
        },
      },
    ]);
  }

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([reloadConversations(), refreshAi()]);
    } catch {
      // Ağ yenileme hatasında refreshing durumu temizlenir
    } finally {
      setRefreshing(false);
    }
  }, [reloadConversations, refreshAi]);

  const sections = useMemo(
    () =>
      groupConversationsByDate(conversations).map(group => ({
        title: group.title,
        data: group.items,
      })),
    [conversations],
  );

  const online = Boolean(aiStatus?.online);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: online ? c.okSolid : c.warn,
            }}
          />
          <Text style={{ fontWeight: '600', fontSize: 13.5, color: c.text }}>DerinAI</Text>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, flexShrink: 1 }}>
            {online ? 'Çevrimiçi' : 'Bağlı değil (mesajlar sıraya alınır)'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/sohbet/yeni')}
          style={({ pressed }) => ({
            minHeight: 46,
            borderRadius: 12,
            backgroundColor: c.brandSolid,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingHorizontal: 16,
            opacity: pressed ? 0.88 : 1,
            transform: [{ scale: pressed ? 0.99 : 1 }],
          })}
        >
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '600', fontSize: 15 }}>Yeni sohbet başlat</Text>
        </Pressable>
      </View>
      <SectionList<Conversation, { title: 'Bugün' | 'Dün' | 'Önceki'; data: Conversation[] }>
        sections={sections}
        keyExtractor={x => x.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 8 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brandSolid]} />
        }
        ListEmptyComponent={
          <Empty
            icon="chatbubble-ellipses-outline"
            title="Henüz sohbet yok"
            text="Yeni bir sohbet başlat; yapılacak işlerini söylediğinde todo listesine eklenir."
          />
        }
        renderSectionHeader={({ section }) => (
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, marginTop: 6, marginBottom: 2, marginHorizontal: 2 }}>
            {section.title}
          </Text>
        )}
        renderItem={({ item, section }) => {
          const when =
            section.title === 'Önceki'
              ? `${dayLabel(item.updated_at)} · ${timeOf(item.updated_at)}`
              : timeOf(item.updated_at);
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/sohbet/[id]', params: { id: item.id, title: item.title } })}
              onLongPress={() => openOptions(item)}
              delayLongPress={400}
              style={({ pressed }) => ({
                minHeight: 54,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: pressed ? c.surface2 : c.surface,
                borderWidth: 1,
                borderColor: c.border,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              })}
            >
              <Ionicons name="chatbubble-outline" size={18} color={c.muted} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>
                  {item.title}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{when}</Text>
              </View>
              <Pressable
                onPress={() => openOptions(item)}
                accessibilityRole="button"
                accessibilityLabel="Sohbet seçenekleri"
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: -6,
                  backgroundColor: pressed ? c.surface2 : 'transparent',
                })}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color={c.muted} />
              </Pressable>
            </Pressable>
          );
        }}
      />

      <Modal visible={Boolean(targetConv)} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={closeOptions}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" automaticOffset>
          <Pressable
            onPress={closeOptions}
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
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Sohbet seçenekleri</Text>
                <Pressable
                  onPress={closeOptions}
                  disabled={convBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
                >
                  <Ionicons name="close" size={20} color={c.muted} />
                </Pressable>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ padding: 16, gap: 14 }}>
                <Input
                  label="Sohbet başlığı"
                  value={convTitle}
                  onChangeText={setConvTitle}
                  maxLength={120}
                  editable={!convBusy}
                  returnKeyType="done"
                  onSubmitEditing={saveTitle}
                />

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button
                    title="Vazgeç"
                    variant="secondary"
                    disabled={convBusy}
                    onPress={closeOptions}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Kaydet"
                    loading={convBusy}
                    disabled={convBusy || !convTitle.trim()}
                    onPress={saveTitle}
                    style={{ flex: 1 }}
                  />
                </View>

                <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12 }}>
                  <Button
                    title="Sohbeti sil"
                    variant="danger"
                    disabled={convBusy}
                    onPress={confirmDelete}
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
