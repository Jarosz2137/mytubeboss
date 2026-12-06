// Play/pause that turns into the other instead of swapping: the outgoing icon shrinks, turns and
// fades while the incoming one grows in. Native driver, 180 ms, only when the state changes.
import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';

import { PauseIcon, PlayIcon } from './icons';

export function PlayPause({ playing, color, size }: { playing: boolean; color: string; size: number }) {
  const p = useRef(new Animated.Value(playing ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(p, { toValue: playing ? 1 : 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [playing]);
  const layer = (show: Animated.AnimatedInterpolation<number>, turn: Animated.AnimatedInterpolation<string>, scale: Animated.AnimatedInterpolation<number>) =>
    ({ position: 'absolute' as const, opacity: show, transform: [{ rotate: turn }, { scale }] });
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={layer(p.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-90deg'] }), p.interpolate({ inputRange: [0, 1], outputRange: [1, .55] }))}>
        <PlayIcon color={color} size={size} />
      </Animated.View>
      <Animated.View style={layer(p, p.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '0deg'] }), p.interpolate({ inputRange: [0, 1], outputRange: [.55, 1] }))}>
        <PauseIcon color={color} size={size} />
      </Animated.View>
    </View>
  );
}
