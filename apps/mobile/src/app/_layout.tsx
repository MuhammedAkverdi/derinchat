import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from '../state/app';
import { useColors } from '../lib/theme';

function RootStack() {
  const c = useColors();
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
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return <AppProvider><RootStack /></AppProvider>;
}
