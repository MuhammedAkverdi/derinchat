// DerinAI sekmesi: sohbet listesi + yeni sohbet
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp, type Conversation } from '../../state/app';
import { dayLabel, groupConversationsByDate, timeOf, useColors } from '../../lib/theme';
import { Avatar, Badge, Empty } from '../../components/ui';

export default function AiList() {
  const c = useColors();
  const { conversations, me, aiStatus, reloadConversations, refreshAi } = useApp();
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

  return (
    <View style={{ flex: 1 }}>
      <Pressable
        onPress={() => router.push('/sohbet/yeni')}
        style={({ pressed }) => ({
          margin: 16,
          marginBottom: 8,
          padding: 16,
          borderRadius: 16,
          backgroundColor: c.brandSolid,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <Avatar name="DerinAI" ai size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Yeni sohbet</Text>
          <Text style={{ color: '#eff6ff', fontSize: 13 }}>Merhaba {me?.display_name?.split(' ')[0]}, aklındakini yaz; işleri listeye eklerim.</Text>
        </View>
        <Ionicons name="add-circle" size={26} color="#fff" />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 18, marginBottom: 4, flexWrap: 'wrap' }}>
        <Badge tone={aiStatus?.online ? 'ok' : 'warn'} label={aiStatus?.online ? 'Çevrimiçi' : 'Bağlı değil'} />
        {aiStatus?.main?.label ? (
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12.5, flexShrink: 1 }}>
            {aiStatus.main.label}
          </Text>
        ) : !aiStatus?.online ? (
          <Text style={{ color: c.muted, fontSize: 12.5, flexShrink: 1 }}>
            DerinAI çevrimdışı (mesajlar sıraya alınır)
          </Text>
        ) : null}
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
                padding: 14,
                borderRadius: 14,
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
