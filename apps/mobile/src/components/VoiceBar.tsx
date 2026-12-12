// Mobil sesle yazma arayüz parçaları: mikrofon düğmesi ve canlı kayıt/çeviri çubuğu
import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MAX_RECORDING_MS, formatRecordingTime } from '@derinchat/core';
import { useColors } from '../lib/theme';
import type { MobileVoiceState } from '../lib/voice';

/** Girdi alanında sesle yazmayı başlatan 44x44 dokunma hedefli mikrofon düğmesi */
export function VoiceMicButton({
  state,
  disabled,
  aiOffline,
  onStart,
}: {
  state: MobileVoiceState;
  disabled?: boolean;
  aiOffline?: boolean;
  onStart: () => void;
}) {
  const c = useColors();
  const isDisabled = Boolean(disabled || state !== 'idle');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Sesle yaz"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={() => {
        if (aiOffline) {
          Alert.alert(
            'DerinAI bağlı değil',
            "Sesle yazmak için kaptanın web Ayarlar → Bağlayıcılar'dan Vertex AI bağlaması gerekir.",
          );
          return;
        }
        onStart();
      }}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed && !isDisabled ? c.surface2 : 'transparent',
        opacity: isDisabled ? 0.4 : pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name="mic-outline" size={22} color={c.muted} />
    </Pressable>
  );
}

/** Aktif ses kaydı veya transkripsiyon sırasında gösterilen durum ve kontrol çubuğu */
export function VoiceBar({
  state,
  elapsedMs,
  onStop,
  onCancel,
}: {
  state: MobileVoiceState;
  elapsedMs: number;
  onStop: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const dotOpacity = useRef(new Animated.Value(1)).current;
  const native = Platform.OS !== 'web';

  useEffect(() => {
    if (state !== 'recording') {
      dotOpacity.setValue(1);
      return;
    }

    let active = true;
    let loop: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (!active || reduceMotion) {
          dotOpacity.setValue(1);
          return;
        }
        dotOpacity.setValue(1);
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(dotOpacity, { toValue: 0.3, duration: 600, useNativeDriver: native }),
            Animated.timing(dotOpacity, { toValue: 1, duration: 600, useNativeDriver: native }),
          ]),
        );
        loop.start();
      })
      .catch(() => {
        dotOpacity.setValue(1);
      });

    return () => {
      active = false;
      loop?.stop();
      dotOpacity.setValue(1);
    };
  }, [dotOpacity, native, state]);

  if (state === 'idle') return null;

  if (state === 'transcribing') {
    return (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <ActivityIndicator size="small" color={c.brand} />
        <Text
          accessibilityLiveRegion="polite"
          numberOfLines={1}
          style={{ flex: 1, color: c.muted, fontSize: 14, fontWeight: '500' }}
        >
          Metne çevriliyor…
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Çeviriyi iptal et"
          onPress={onCancel}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? c.dangerSoft : 'transparent',
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Ionicons name="close" size={20} color={c.muted} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: c.dangerSolid,
          opacity: dotOpacity,
        }}
      />
      <Text
        accessibilityLiveRegion="none"
        style={{
          flex: 1,
          color: c.text,
          fontSize: 14,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
        }}
      >
        {formatRecordingTime(elapsedMs)}
        <Text style={{ color: c.muted, fontWeight: '500' }}> / {formatRecordingTime(MAX_RECORDING_MS)}</Text>
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Kaydı iptal et"
        onPress={onCancel}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.dangerSoft,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <Ionicons name="close" size={20} color={c.danger} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Kaydı bitir ve metne çevir"
        onPress={onStop}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.brandSolid,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Ionicons name="checkmark" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}
