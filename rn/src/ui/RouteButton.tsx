// Audio output picker. iOS: the native AVRoutePickerView (AirPlay / Bluetooth) from modules/drip-audio.
// Android: the same-looking button opening the system "Media output" panel (Bluetooth settings as a
// fallback on phones without it).
import { requireNativeView } from 'expo';
import { Linking, Platform, Pressable, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const Native = Platform.OS === 'ios' ? (() => { try { return requireNativeView<{ tint?: string; style?: ViewStyle }>('DripAudio'); } catch { return null; } })() : null;

const openOutput = () => {
  Linking.sendIntent('android.settings.panel.action.MEDIA_OUTPUT')
    .catch(() => Linking.sendIntent('com.android.settings.panel.action.MEDIA_OUTPUT'))
    .catch(() => Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS'))
    .catch(() => {});
};

export function RouteButton({ size = 36, tint = '#fff' }: { size?: number; tint?: string }) {
  if (Platform.OS === 'android') {
    return (
      <Pressable onPress={openOutput} hitSlop={6} accessibilityRole="button" accessibilityLabel="Wybierz urządzenie audio"
        style={({ pressed }) => ({ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .6 : 1 })}>
        <Svg width={size * .72} height={size * .72} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M6.3 16.2a8 8 0 1 1 11.4 0" /><Path d="M8.8 13.8a4.5 4.5 0 1 1 6.4 0" /><Path d="M12 15.5 16.5 21h-9z" fill={tint} />
        </Svg>
      </Pressable>
    );
  }
  if (!Native) return null;
  return <View accessibilityLabel="Wybierz urządzenie audio" style={{ width: size, height: size }}><Native tint={tint} style={{ width: size, height: size }} /></View>;
}
