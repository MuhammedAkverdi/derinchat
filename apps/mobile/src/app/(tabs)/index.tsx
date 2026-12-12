// DerinAI sekmesi: sohbet listesi + yeni sohbet
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp, type Conversation } from '../../state/app';
import { dayLabel, groupConversationsByDate, timeOf, useColors } from '../../lib/theme';
import { Empty } from '../../components/ui';

export default function AiList() {
  const c = useColors();
  const { conversations, aiStatus, reloadConversations, refreshAi } = useApp();
  const [refreshing, setRefreshing] = useState(false);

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
            {online ? (aiStatus?.main?.label || 'Çevrimiçi') : 'Bağlı değil (mesajlar sıraya alınır)'}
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
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Pressable>
          );
        }}
      />
    </View>
  );
}
