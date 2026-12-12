// Mobil arayüz parçaları
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Platform, Pressable, Text, TextInput, useColorScheme, View, type DimensionValue, type TextInputProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { initials, useColors } from '../lib/theme';

export const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#be185d', '#c2410c', '#15803d', '#0e7490', '#a16207', '#4338ca', '#475569'] as const;

export function Button({ title, onPress, loading, variant = 'primary', disabled, style }: {
  title: string; onPress: () => void; loading?: boolean; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const c = useColors();
  const bg = variant === 'primary' ? c.brandSolid : variant === 'danger' ? c.dangerSolid : c.surface;
  const fg = variant === 'secondary' ? c.text : '#fff';
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }} onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{
        minHeight: 46, borderRadius: 12, paddingHorizontal: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
        borderWidth: variant === 'secondary' ? 1 : 0, borderColor: c.border,
        opacity: disabled ? 0.5 : pressed && !loading ? 0.85 : 1,
        transform: [{ scale: pressed && !disabled && !loading ? 0.98 : 1 }],
      }, style]}>
      {loading && <ActivityIndicator color={fg} />}
      <Text style={{ color: fg, fontWeight: '600', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Input(p: TextInputProps & { label?: string; rightElement?: React.ReactNode }) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const { label, rightElement, style, onFocus, onBlur, accessibilityLabel, editable, ...rest } = p;
  const disabled = editable === false;
  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>}
      <View style={{
        minHeight: 46, borderWidth: 1, borderColor: focused ? c.brand : c.border, borderRadius: 12, paddingHorizontal: 14,
        flexDirection: 'row', alignItems: 'center', gap: 8,
        backgroundColor: disabled ? c.surface2 : c.surface, opacity: disabled ? 0.65 : 1,
      }}>
        <TextInput
          placeholderTextColor={c.muted}
          {...rest}
          editable={editable}
          accessibilityLabel={accessibilityLabel ?? label}
          onFocus={e => { setFocused(true); onFocus?.(e); }}
          onBlur={e => { setFocused(false); onBlur?.(e); }}
          style={[{ flex: 1, minHeight: 44, paddingVertical: 10, fontSize: 16, color: disabled ? c.muted : c.text }, style]}
        />
        {rightElement}
      </View>
    </View>
  );
}

export function Avatar({ name, color, size = 34, ai }: { name: string; color?: string; size?: number; ai?: boolean }) {
  if (ai) return (
    <View style={{
      width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#0f2b66',
      borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center',
    }}>
      <Ionicons name="sparkles" size={size * 0.5} color="#fff" />
    </View>
  );
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: color || '#64748b', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

type BadgeTone = 'neutral' | 'brand' | 'ok' | 'warn' | 'danger';

export function Badge({ tone = 'neutral', label, style }: { tone?: BadgeTone; label: string; style?: ViewStyle }) {
  const c = useColors();
  const map: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: c.surface2, fg: c.muted },
    brand: { bg: c.brandSoft, fg: c.brand },
    ok: { bg: c.okSoft, fg: c.ok },
    warn: { bg: c.warnSoft, fg: c.warn },
    danger: { bg: c.dangerSoft, fg: c.danger },
  };
  const { bg, fg } = map[tone];
  return (
    <View style={[{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ color: fg, fontSize: 11.5, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function Skeleton({ width = '100%', height, radius = 8, style }: { width?: DimensionValue; height: number; radius?: number; style?: ViewStyle }) {
  const c = useColors();
  const opacity = useRef(new Animated.Value(0.6)).current;
  const native = Platform.OS !== 'web';

  useEffect(() => {
    let mounted = true;
    let animation: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!mounted || reduceMotion) {
        opacity.setValue(0.6);
        return;
      }
      opacity.setValue(0.45);
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.85, duration: 750, useNativeDriver: native }),
          Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver: native }),
        ]),
      );
      animation.start();
    }).catch(() => {
      opacity.setValue(0.6);
    });

    return () => {
      mounted = false;
      animation?.stop();
    };
  }, [native, opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: c.surface2, opacity }, style]}
    />
  );
}

export function Empty({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text?: string }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 8 }}>
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={26} color={c.brand} />
      </View>
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {text && <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>{text}</Text>}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const shadow = dark ? undefined : { shadowColor: '#0f172a', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 1 };
  return <View style={[{ backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12 }, shadow, style]}>{children}</View>;
}
