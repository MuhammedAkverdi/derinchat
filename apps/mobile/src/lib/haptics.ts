// Dokunsal geri bildirim (haptics): Reduce Motion tercihine saygılı güvenli yardımcılar
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Platform } from 'react-native';

let reduceMotion = false;

if (Platform.OS !== 'web') {
  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      reduceMotion = Boolean(enabled);
    })
    .catch(() => {});

  try {
    AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotion = Boolean(enabled);
    });
  } catch {
    // Erişilebilirlik dinleyicisi desteklenmiyorsa sessizce atla
  }
}

function canTrigger(): boolean {
  return Platform.OS !== 'web' && !reduceMotion;
}

function trigger(fn: () => Promise<void>): void {
  if (!canTrigger()) return;
  try {
    fn().catch(() => {});
  } catch {
    // Desteklenmeyen cihaz/emülatörlerde sessizce atla
  }
}

/** Hafif dokunuş geri bildirimi tetikler. */
export function hapticLight(): void {
  trigger(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Başarı geri bildirimi tetikler. */
export function hapticSuccess(): void {
  trigger(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** Uyarı geri bildirimi tetikler. */
export function hapticWarning(): void {
  trigger(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}
