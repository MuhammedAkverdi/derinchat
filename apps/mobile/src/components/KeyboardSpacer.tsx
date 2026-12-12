// Klavye yüksekliğini doğrudan native WindowInsetsAnimation değerinden alarak her Stack ve Tab ekranında sabit boşluk bırakan bileşen
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useKeyboardContext } from 'react-native-keyboard-controller';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';

function NativeKeyboardSpacer({
  closedBottom = 0,
  style,
}: {
  closedBottom?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { reanimated } = useKeyboardContext();
  const animStyle = useAnimatedStyle(
    () => ({ height: Math.max(-reanimated.height.value, closedBottom) }),
    [closedBottom],
  );
  return <Reanimated.View style={[style, animStyle]} />;
}

/** Klavye açıldığında tam IME yüksekliği kadar yükselen; kapalıyken `closedBottom` koruyan alt boşluk */
export function KeyboardSpacer({
  closedBottom = 0,
  style,
}: {
  closedBottom?: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (Platform.OS === 'web') {
    return <View style={[{ height: closedBottom }, style]} />;
  }
  return <NativeKeyboardSpacer closedBottom={closedBottom} style={style} />;
}
