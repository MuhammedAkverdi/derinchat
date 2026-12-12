import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../state/app';
import { useColors } from '../lib/theme';
import { subscribeNotificationResponses } from '../lib/notifications';

function RootStack() {
  const c = useColors();
  const { ready, session } = useApp();

  useEffect(() => {
    if (!ready || !session) return;
    return subscribeNotificationResponses();
  }, [ready, session]);

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: c.header }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: c.bg },
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="giris" options={{ headerShown: false }} />
        <Stack.Screen name="baslangic" options={{ title: 'Takım' }} />
        <Stack.Screen name="sohbet/[id]" options={{ title: 'DerinAI' }} />
        <Stack.Screen name="geri-bildirim" options={{ title: 'Geri Bildirim' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootStack />
      </AppProvider>
    </SafeAreaProvider>
  );
}
