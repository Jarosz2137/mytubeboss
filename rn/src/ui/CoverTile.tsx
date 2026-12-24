// One cover of the strip. Its size, tilt and shade follow only from how far it is from the middle, on the UI thread,
// so the side cover grows into the main one without a swap.
import { Pressable, View } from 'react-native';
import Reanimated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Cover } from './bits';
import { Reflection } from './Reflection';
import { sh } from './theme';

export function CoverTile({ uri, slot, at, size, step, near, glow, dark, onPress }: {
  uri?: string; slot: number; at: SharedValue<number>; size: number; step: number;
  /** in the middle or next to it: only these get a reflection */ near: boolean;
  glow?: string; /** Spanko */ dark: boolean; onPress?: () => void;
}) {
  const place = useAnimatedStyle(() => {
    const d = slot - at.value, a = Math.min(1, Math.abs(d));
    return {
      zIndex: 100 - Math.round(Math.min(9, Math.abs(d)) * 10),
      transform: [{ perspective: 700 }, { translateX: d * step }, { rotateY: `${-28 * Math.max(-1, Math.min(1, d))}deg` }, { scale: 1 - .46 * a }],
    };
  });
  // Black on top, not opacity: covers overlap, and a see-through one shows the one behind it.
  const shade = useAnimatedStyle(() => ({ opacity: 1 - (dark ? .5 : 1) * (1 - .45 * Math.min(1, Math.abs(slot - at.value))) }));
  const mirror = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(slot - at.value) * 1.6) }));
  return (
    <Reanimated.View style={[{ position: 'absolute' }, place]}>
      <Pressable disabled={!onPress} onPress={onPress} style={glow ? sh(glow, .55, 40, 0) : undefined}>
        <View style={{ ...sh('#000', .7, 30, 30), borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
          <Cover uri={uri} size={size} radius={12} />
          <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, shade]} />
        </View>
      </Pressable>
      {near && <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: size, left: 0 }, mirror]}><Reflection uri={uri} size={size} /></Reanimated.View>}
    </Reanimated.View>
  );
}
