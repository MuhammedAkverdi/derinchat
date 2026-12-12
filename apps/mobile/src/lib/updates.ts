// EAS Update (OTA) yardımcıları: arka plan indirme, elle güncelleme kontrolü ve sürüm etiketi
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type OtaCheckResult = 'updated' | 'up-to-date' | 'unavailable';

let inFlightCheck: Promise<OtaCheckResult> | null = null;
let hasPendingUpdate = false;

/** Yerel geliştirme veya web dışında, kurulu mobil uygulamada OTA güncellemelerinin etkin olup olmadığını döndürür. */
export function canCheckOtaUpdates(): boolean {
  return !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled;
}

/** Ekranda gösterilecek uygulama sürümü (varsa aktif OTA güncelleme kimliğiyle birlikte) */
export function getAppVersionLabel(): string {
  const baseVersion = Constants.expoConfig?.version?.trim() || '1.0.0';
  if (
    canCheckOtaUpdates() &&
    !Updates.isEmbeddedLaunch &&
    typeof Updates.updateId === 'string' &&
    Updates.updateId.length > 0
  ) {
    return `v${baseVersion} · OTA ${Updates.updateId.slice(0, 7)}`;
  }
  return `v${baseVersion}`;
}

/** Sunucudan yeni OTA güncellemesi varsa indirir; eşzamanlı çağrıları tek istekte birleştirir. */
export async function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  if (!canCheckOtaUpdates()) return 'unavailable';
  if (inFlightCheck) return inFlightCheck;

  inFlightCheck = (async () => {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable && !check.isRollBackToEmbedded) {
      return hasPendingUpdate ? 'updated' : 'up-to-date';
    }
    const fetched = await Updates.fetchUpdateAsync();
    const ready = fetched.isNew || fetched.isRollBackToEmbedded;
    if (ready) hasPendingUpdate = true;
    return ready || hasPendingUpdate ? 'updated' : 'up-to-date';
  })();

  try {
    return await inFlightCheck;
  } finally {
    inFlightCheck = null;
  }
}

/** İndirilmiş OTA güncellemesini hemen uygulamak için uygulamayı yeniden yükler. */
export async function reloadForOtaUpdate(): Promise<void> {
  if (!canCheckOtaUpdates()) return;
  await Updates.reloadAsync();
}
