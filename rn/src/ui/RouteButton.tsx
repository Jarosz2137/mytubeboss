// AirPlay / Bluetooth output picker (native AVRoutePickerView from modules/drip-audio).
import { requireNativeView } from 'expo';
import { Platform, View, type ViewStyle } from 'react-native';

const Native = Platform.OS === 'ios' ? (() => { try { return requireNativeView<{ tint?: string; style?: ViewStyle }>('DripAudio'); } catch { return null; } })() : null;

export function RouteButton({ size = 36, tint = '#fff' }: { size?: number; tint?: string }) {
  if (!Native) return null;
  return <View accessibilityLabel="Wybierz urządzenie audio" style={{ width: size, height: size }}><Native tint={tint} style={{ width: size, height: size }} /></View>;
}
