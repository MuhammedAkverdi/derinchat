// Çevrimdışı durum bandı ve ağ/önplan dönüşünde otomatik yenileme kancası
import { useEffect, useRef } from 'react';
import { AppState, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkState, type NetworkState } from 'expo-network';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../lib/theme';

const RECONNECT_COOLDOWN_MS = 3000;

function isOfflineState(net: NetworkState): boolean {
  return net.isConnected === false || net.isInternetReachable === false;
}

/** İnternet bağlantısı kesildiğinde üst kısımda yüzen bilgilendirme bandı gösterir. */
export function OfflineBanner() {
  const net = useNetworkState();
  const insets = useSafeAreaInsets();
  const c = useColors();

  if (!isOfflineState(net)) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={{
        position: 'absolute',
        top: insets.top + 8,
        left: 16,
        right: 16,
        zIndex: 999,
        backgroundColor: c.warnSoft,
        borderWidth: 1,
        borderColor: c.warn,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Ionicons name="cloud-offline-outline" size={16} color={c.warn} />
      <Text style={{ color: c.warn, fontSize: 12.5, fontWeight: '600', flex: 1 }}>
        İnternet bağlantısı yok. Bağlandığında otomatik yenilenecek.
      </Text>
    </View>
  );
}

/**
 * Ağ tekrar bağlandığında veya uygulama ön plana döndüğünde `onReconnect` çağrısını
 * en az 3 saniye aralıkla tetikler.
 */
export function useOnlineReconnect(onReconnect: () => void, enabled = true): void {
  const net = useNetworkState();
  const offline = isOfflineState(net);

  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const offlineRef = useRef(offline);
  offlineRef.current = offline;

  const lastRunRef = useRef(0);
  const wasOfflineRef = useRef<boolean | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const triggerDebounced = () => {
    const now = Date.now();
    if (now - lastRunRef.current < RECONNECT_COOLDOWN_MS) return;
    lastRunRef.current = now;
    onReconnectRef.current();
  };

  useEffect(() => {
    if (net.isConnected === undefined) return;
    if (offline) {
      wasOfflineRef.current = true;
      return;
    }
    if (!enabled) return;
    if (wasOfflineRef.current === true) {
      triggerDebounced();
    }
    wasOfflineRef.current = false;
  }, [net.isConnected, offline, enabled]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      const cameToForeground =
        (prevState === 'background' || prevState === 'inactive') && nextState === 'active';
      if (cameToForeground && !offlineRef.current && enabledRef.current) {
        triggerDebounced();
      }
    });
    return () => sub.remove();
  }, []);
}
