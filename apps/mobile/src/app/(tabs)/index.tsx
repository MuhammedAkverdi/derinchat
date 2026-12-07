// DerinAI sekmesi: sohbet listesi + yeni sohbet
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';
import { Avatar, Empty } from '../../components/ui';

export default function AiList() {
  const c = useColors();
  const { conversations, me, aiStatus } = useApp();
  return (
    <View style={{ flex: 1 }}>
      <Pressable onPress={() => router.push('/sohbet/yeni')}
        style={({ pressed }) => ({ margin: 16, marginBottom: 8, padding: 16, borderRadius: 16, backgroundColor: c.brand, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.9 : 1 })}>
        <Avatar name="DerinAI" ai size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Yeni sohbet</Text>
          <Text style={{ color: '#dbe7ff', fontSize: 13 }}>Merhaba {me?.display_name?.split(' ')[0]}, aklındakini yaz; işleri listeye eklerim.</Text>
        </View>
        <Ionicons name="add-circle" size={26} color="#fff" />
      </Pressable>
      <Text style={{ color: c.muted, fontSize: 12.5, marginHorizontal: 18, marginBottom: 4 }}>
        {aiStatus?.online ? `● Çevrimiçi${aiStatus.main ? ` · ${aiStatus.main.label}` : ''}` : '○ DerinAI çevrimdışı (mesajlar sıraya alınır)'}
      </Text>
      <FlatList data={conversations} keyExtractor={x => x.id} contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 8 }}
        ListEmptyComponent={<Empty icon="chatbubble-ellipses-outline" title="Henüz sohbet yok" text="Yeni bir sohbet başlat; yapılacak işlerini söylediğinde todo listesine eklenir." />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: '/sohbet/[id]', params: { id: item.id, title: item.title } })}
            style={({ pressed }) => ({ padding: 14, borderRadius: 14, backgroundColor: pressed ? c.surface2 : c.surface, borderWidth: 1, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 })}>
            <Ionicons name="chatbubble-outline" size={18} color={c.muted} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>{item.title}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{new Date(item.updated_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Pressable>
        )} />
    </View>
  );
}
