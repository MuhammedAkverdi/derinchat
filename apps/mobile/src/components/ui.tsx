// Mobil arayüz parçaları
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { initials, useColors } from '../lib/theme';

export function Button({ title, onPress, loading, variant = 'primary', disabled, style }: {
  title: string; onPress: () => void; loading?: boolean; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const c = useColors();
  const bg = variant === 'primary' ? c.brand : variant === 'danger' ? c.danger : c.surface;
  const fg = variant === 'secondary' ? c.text : '#fff';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{ height: 46, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
        borderWidth: variant === 'secondary' ? 1 : 0, borderColor: c.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {loading && <ActivityIndicator color={fg} />}
      <Text style={{ color: fg, fontWeight: '600', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Input(p: TextInputProps & { label?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {p.label && <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{p.label}</Text>}
      <TextInput placeholderTextColor={c.muted} {...p}
        style={[{ height: 46, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: c.text, backgroundColor: c.surface }, p.style]} />
    </View>
  );
}

export function Avatar({ name, color, size = 34, ai }: { name: string; color?: string; size?: number; ai?: boolean }) {
  if (ai) return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="sparkles" size={size * 0.5} color="#fff" />
    </View>
  );
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: color || '#64748b', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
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
  return <View style={[{ backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12 }, style]}>{children}</View>;
}
