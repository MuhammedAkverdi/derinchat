import { ActivityIndicator, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/app';
import { useColors } from '../../lib/theme';

export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { ready, session, team, todos, unread } = useApp();
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}><ActivityIndicator color={c.brand} /></View>;
  if (!session) return <Redirect href="/giris" />;
  if (!team) return <Redirect href="/baslangic" />;
  const open = todos.filter(t => !t.done).length;
  const totalUnread = Object.values(unread).reduce((sum, n) => sum + n, 0);

  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border, elevation: 0, shadowOpacity: 0 },
      headerTintColor: c.text,
      headerTitleStyle: { fontWeight: '700', fontSize: 17, color: c.text },
      tabBarHideOnKeyboard: true,
      tabBarActiveTintColor: c.brand,
      tabBarInactiveTintColor: c.muted,
      tabBarLabelStyle: { fontSize: 11.5, fontWeight: '600' },
      tabBarStyle: {
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.border,
        elevation: 0,
        height: 58 + insets.bottom,
        paddingBottom: Math.max(insets.bottom, 6),
        paddingTop: 6,
      },
      sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: 'DerinAI', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'sparkles' : 'sparkles-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="takim" options={{ title: 'Takım', tabBarBadge: totalUnread || undefined, tabBarBadgeStyle: { backgroundColor: c.brandSolid, color: '#fff', fontSize: 11, fontWeight: '700' }, tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="todo" options={{ title: 'Görevler', tabBarBadge: open || undefined, tabBarBadgeStyle: { backgroundColor: c.brandSolid, color: '#fff', fontSize: 11, fontWeight: '700' }, tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'checkbox' : 'checkbox-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="ayarlar" options={{ title: 'Ayarlar', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'settings' : 'settings-outline'} color={color as string} size={size} /> }} />
    </Tabs>
  );
}
