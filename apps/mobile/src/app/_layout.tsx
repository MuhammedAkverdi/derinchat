import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../state/app';
import { ThemeProvider, useColors, useIsDark } from '../lib/theme';
import { subscribeNotificationResponses } from '../lib/notifications';

function RootStack() {
  const c = useColors();
  const dark = useIsDark();
  const { ready, session } = useApp();

  useEffect(() => {
    if (!ready || !session) return;
    return subscribeNotificationResponses();
  }, [ready, session]);

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: '700', fontSize: 17, color: c.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: c.bg },
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="giris" options={{ headerShown: false }} />
        <Stack.Screen name="baslangic" options={{ title: 'Takım' }} />
        <Stack.Screen name="sohbet/[id]" options={{ title: 'DerinAI' }} />
        <Stack.Screen name="geri-bildirim" options={{ title: 'Geri Bildirim' }} />
        <Stack.Screen name="katil/[code]" options={{ title: 'Takıma Katıl' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppProvider>
          <RootStack />
        </AppProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
