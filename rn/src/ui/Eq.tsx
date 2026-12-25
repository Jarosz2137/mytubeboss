// Boss .eq: three bars bouncing while playing (scale only, native driver), flat when paused.
import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { isOff, loopOn, useProf } from '../store/prof';
import { useActive } from './useActive';

export function Eq({ on, color, size = 14 }: { on: boolean; color: string; size?: number }) {
  const bars = useRef([0, 1, 2].map(() => new Animated.Value(.3))).current;
  useProf();
  const active = useActive();
  const still = isOff('anim') || !active;
  useEffect(() => {
    if (!on || still) { bars.forEach((b) => b.setValue(.3)); return; }
    const loops = bars.map((b, i) => Animated.loop(Animated.sequence([
      Animated.timing(b, { toValue: 1, duration: 380 + i * 90, useNativeDriver: true }),
      Animated.timing(b, { toValue: .25, duration: 380 + i * 70, useNativeDriver: true })])));
    loops.forEach((l) => l.start());
    const off = loopOn('eq');
    return () => { loops.forEach((l) => l.stop()); off(); };
  }, [on, still, bars]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: size }}>
      {bars.map((b, i) => <Animated.View key={i} style={{ width: 3, height: size, borderRadius: 1, backgroundColor: color, transform: [{ translateY: size / 2 }, { scaleY: b }, { translateY: -size / 2 }] }} />)}
    </View>
  );
}
