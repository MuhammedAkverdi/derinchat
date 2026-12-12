import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AppProvider, useApp } from '../state/app';
import { ThemeProvider, useColors, useIsDark, useThemeHydrated } from '../lib/theme';
import { subscribeNotificationResponses } from '../lib/notifications';
import { canCheckOtaUpdates, checkAndFetchOtaUpdate } from '../lib/updates';
import { OfflineBanner } from '../components/OfflineBanner';

const OTA_CHECK_THROTTLE_MS = 5 * 60 * 1000;

if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch(() => {});
}

function RootStack() {
  const c = useColors();
  const dark = useIsDark();
  const { ready, session } = useApp();
  const themeHydrated = useThemeHydrated();
  const [layoutReady, setLayoutReady] = useState(Platform.OS === 'web');
  const splashHiddenRef = useRef(false);

  const hideSplash = useCallback(() => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    if (Platform.OS !== 'web') {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (ready && themeHydrated && layoutReady) hideSplash();
  }, [ready, themeHydrated, layoutReady, hideSplash]);

  useEffect(() => {
    const t = setTimeout(hideSplash, 3500);
    return () => clearTimeout(t);
  }, [hideSplash]);

  useEffect(() => {
    if (!ready || !session) return;
    return subscribeNotificationResponses();
  }, [ready, session]);

  const lastOtaCheckRef = useRef(0);
  useEffect(() => {
    if (!canCheckOtaUpdates()) return;
    const maybeCheck = () => {
      const now = Date.now();
      if (now - lastOtaCheckRef.current < OTA_CHECK_THROTTLE_MS) return;
      lastOtaCheckRef.current = now;
      void checkAndFetchOtaUpdate().catch(() => {});
    };
    maybeCheck();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') maybeCheck();
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1 }} onLayout={() => setLayoutReady(true)}>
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
      <OfflineBanner />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <ThemeProvider>
          <AppProvider>
            <RootStack />
          </AppProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
