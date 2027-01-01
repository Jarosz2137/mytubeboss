// The signs of the clean screen swim on one slow wave and jump with the figure. They have no loop of their own: they
// follow what the figure was last drawn with, so they stop with it on pause and take the bass exactly as it does.
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { makeMutable, useAnimatedStyle } from 'react-native-reanimated';

/** Written by ChromeScene with every frame it draws. */
export const figureSV = makeMutable({ t: 0, kick: 0 });

/** One sign, `i`-th in its row; `by`: how far up and down it swims, in points. */
export function Afloat({ i, by, style, children }: { i: number; by: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const move = useAnimatedStyle(() => {
    const { t, kick } = figureSV.value, a = t * 1.5 - i * .6;
    return { transform: [{ translateY: Math.sin(a) * by * (1 + .5 * kick) + Math.sin(t * .7 + i * 2.1) * by * .3 }, { rotate: `${Math.cos(a) * by * .9}deg` }] };
  });
  return <Animated.View style={[style, move]}>{children}</Animated.View>;
}
/** The whole row: grows with the bass, `by` at the hardest hit. */
export function Beating({ by, style, children }: { by: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const move = useAnimatedStyle(() => ({ transform: [{ scale: 1 + by * figureSV.value.kick }] }));
  return <Animated.View style={[style, move]}>{children}</Animated.View>;
}
/** Carries the title slowly up by `way` points and back down, sixteen seconds there and back, softest at both ends. */
export function Riding({ way, children }: { way: number; children: ReactNode }) {
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -way * (.5 - .5 * Math.cos(figureSV.value.t * .4)) }] }), [way]);
  return <Animated.View style={move}>{children}</Animated.View>;
}
