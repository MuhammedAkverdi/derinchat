import { ActivityIndicator, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';

export default function TabsLayout() {
  const c = useColors();
  const { ready, session, team, todos } = useApp();
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}><ActivityIndicator color={c.brand} /></View>;
  if (!session) return <Redirect href="/giris" />;
  if (!team) return <Redirect href="/baslangic" />;
  const open = todos.filter(t => !t.done).length;

  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: c.header }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: '700' },
      tabBarActiveTintColor: c.brand, tabBarInactiveTintColor: c.muted,
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
      sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: 'DerinAI', tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" color={color as string} size={size} /> }} />
      <Tabs.Screen name="takim" options={{ title: 'Takım', tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" color={color as string} size={size} /> }} />
      <Tabs.Screen name="todo" options={{ title: 'Todo', tabBarBadge: open || undefined, tabBarIcon: ({ color, size }) => <Ionicons name="checkbox-outline" color={color as string} size={size} /> }} />
      <Tabs.Screen name="ayarlar" options={{ title: 'Ayarlar', tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
