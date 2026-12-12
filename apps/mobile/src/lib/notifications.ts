// Anlık bildirimler: izin, Expo push jetonu kaydı/silme ve deep link yönlendirmesi
import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { supabase } from './supabase';

const TOKEN_STORAGE_KEY = 'derinchat_push_token';
let currentToken: string | null = null;
let lastHandledNotificationId: string | null = null;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function readStoredToken(): string | null {
  if (currentToken) return currentToken;
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  currentToken = token;
  try {
    if (typeof localStorage === 'undefined') return;
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Depolama erişilemiyorsa sessizce atla
  }
}

export async function registerPushToken(userId: string): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'DerinChat',
        importance: Notifications.AndroidImportance.DEFAULT,
        lightColor: '#2563eb',
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') return null;

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId;

    const { data: token } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    if (!token) return null;

    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    const { error } = await supabase.from('push_tokens').upsert(
      { user_id: userId, token, platform, updated_at: new Date().toISOString() },
      { onConflict: 'token' },
    );
    if (error) return null;

    writeStoredToken(token);
    return token;
  } catch {
    // Emülatör, eksik EAS projectId veya izin reddi durumlarında sessizce atla
    return null;
  }
}

export async function unregisterPushToken(): Promise<void> {
  if (Platform.OS === 'web') return;
  const token = readStoredToken();
  writeStoredToken(null);
  if (!token) return;
  try {
    await supabase.from('push_tokens').delete().eq('token', token);
  } catch {
    // Çevrimdışıysa çıkışı engelleme
  }
}

export function resolveNotificationRoute(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;

  if (typeof data.url === 'string') {
    const raw = data.url.trim();
    if (raw.startsWith('derinchat://')) {
      const path = raw.slice('derinchat://'.length).replace(/^\/+/, '');
      if (path) return `/${path}`;
    } else if (raw.startsWith('/')) {
      return raw;
    }
  }

  if (typeof data.conversation_id === 'string' && data.conversation_id) {
    return `/sohbet/${data.conversation_id}`;
  }
  if (typeof data.todo_id === 'string' && data.todo_id) {
    return `/todo?id=${encodeURIComponent(data.todo_id)}`;
  }
  if (typeof data.channel_id === 'string' && data.channel_id) {
    return `/takim?channel=${encodeURIComponent(data.channel_id)}`;
  }
  return null;
}

function handleNotificationResponse(response: Notifications.NotificationResponse | null): void {
  if (!response) return;
  const id = response.notification.request.identifier;
  if (id && id === lastHandledNotificationId) return;

  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  const route = resolveNotificationRoute(data);
  if (!route) return;

  if (id) lastHandledNotificationId = id;
  router.push(route as never);
}

export type PushPermState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

function mapPermissionStatus(status: Notifications.PermissionStatus): PushPermState {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

/** Mevcut anlık bildirim izni durumunu döndürür. */
export async function getPushPermissionState(): Promise<PushPermState> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return mapPermissionStatus(status);
  } catch {
    return 'undetermined';
  }
}

/**
 * Anlık bildirim izni ister; daha önce kalıcı olarak reddedildiyse sistem ayarlarını açar.
 * İzin verildiğinde `userId` verilmişse push jetonunu kaydeder.
 */
export async function enableNotificationsOrOpenSettings(userId?: string): Promise<PushPermState> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      if (userId) await registerPushToken(userId);
      await Linking.openSettings();
      return 'granted';
    }

    if (existing.canAskAgain !== false) {
      const req = await Notifications.requestPermissionsAsync();
      if (req.status === 'granted') {
        if (userId) await registerPushToken(userId);
        return 'granted';
      }
      return req.status === 'denied' ? 'denied' : 'undetermined';
    }

    await Linking.openSettings();
    return 'denied';
  } catch {
    return 'undetermined';
  }
}

export function subscribeNotificationResponses(): () => void {
  if (Platform.OS === 'web') return () => {};

  Notifications.getLastNotificationResponseAsync()
    .then(handleNotificationResponse)
    .catch(() => {});

  const sub = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
  return () => sub.remove();
}
