// One cover of the strip. Its size, tilt and shade follow only from how far it is from the middle, on the UI thread,
// so the side cover grows into the main one without a swap.
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Reanimated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Cover } from './bits';
import { Reflection } from './Reflection';
import { sh } from './theme';

/** The player's own movements of a cover (native driver). The middle one sways, pulses, shrinks on pause and follows the
 *  hold; the side ones only float. */
export type Motion = { sway: Animated.Value; bob: Animated.Value; big: Animated.Value; held: Animated.Value; pull: Animated.Value; pulse: Animated.Value | null };

export function CoverTile({ uri, slot, at, swing, main, motion, size, step, near, glow, dark, onPress }: {
  uri?: string; slot: number; at: SharedValue<number>; /** px sideways, only for the one in the middle */ swing: SharedValue<number>; main: boolean; motion: Motion; size: number; step: number;
  /** in the middle or next to it: only these get a reflection */ near: boolean;
  glow?: string; /** Spanko */ dark: boolean; onPress?: () => void;
}) {
  const place = useAnimatedStyle(() => {
    const d = slot - at.value, a = Math.min(1, Math.abs(d));
    return {
      zIndex: 100 - Math.round(Math.min(9, Math.abs(d)) * 10),
      // The move sideways stands outside the perspective: with one vanishing point for the whole strip a cover grew wider the
      // further out it stood (1.15 : 1 on a Mac), instead of narrowing with its turn.
      transform: [{ translateX: d * step + (a < 1 ? swing.value * (1 - a) : 0) }, { perspective: 700 }, { rotateY: `${-28 * Math.max(-1, Math.min(1, d))}deg` }, { scale: 1 - .46 * a }],
    };
  });
  // Black on top, not opacity: covers overlap, and a see-through one shows the one behind it.
  const shade = useAnimatedStyle(() => ({ opacity: 1 - (dark ? .5 : 1) * (1 - .45 * Math.min(1, Math.abs(slot - at.value))) }));
  const mirror = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(slot - at.value) * 1.6) }));
  // How much of the middle's movement this cover has: eased in and out, so the sway never jumps from one to the next.
  const w = useRef(new Animated.Value(main ? 1 : 0)).current;
  useEffect(() => { Animated.timing(w, { toValue: main ? 1 : 0, duration: 550, easing: Easing.inOut(Easing.sin), useNativeDriver: true }).start(); }, [main, w]);
  const { sway, bob, big, held, pull, pulse } = motion;
  const move = useMemo(() => {
    const part = (v: Animated.AnimatedInterpolation<number>) => Animated.multiply(w, v);
    const scale = (v: Animated.AnimatedInterpolation<number>) => Animated.add(1, part(v)); // v: change from 1
    return [
      { translateY: part(sway.interpolate({ inputRange: [-1, 0, 1], outputRange: [-6, -10, -6] })) },
      { translateY: Animated.multiply(w.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), bob.interpolate({ inputRange: [0, 1], outputRange: [0, -12] })) },
      { rotate: part(sway).interpolate({ inputRange: [-1, 1], outputRange: ['-2.5deg', '2.5deg'] }) },
      { scale: scale(big.interpolate({ inputRange: [0, 1], outputRange: [70 / 82 - 1, 0] })) },
      { translateY: part(Animated.multiply(held, pull.interpolate({ inputRange: [-1, 1], outputRange: [-46, 46] }))) },
      { scale: scale(held.interpolate({ inputRange: [0, 1], outputRange: [0, -.07] })) },
      { scale: pulse ? scale(Animated.subtract(pulse, 1)) : 1 },
    ];
  }, [w, sway, bob, big, held, pull, pulse]);
  return (
    <Reanimated.View style={[{ position: 'absolute' }, place]}>
      <Animated.View renderToHardwareTextureAndroid style={{ transform: move }}>
      <Pressable disabled={!onPress} onPress={onPress} style={glow ? sh(glow, .55, 40, 0) : undefined}>
        <View style={{ ...sh('#000', .7, 30, 30), borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
          <Cover uri={uri} size={size} radius={12} />
          <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, shade]} />
        </View>
      </Pressable>
      {near && <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: size, left: 0 }, mirror]}><Reflection uri={uri} size={size} /></Reanimated.View>}
      </Animated.View>
    </Reanimated.View>
  );
}
