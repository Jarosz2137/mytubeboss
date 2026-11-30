// Launch sequence like Boss: big emblem + wordmark, shown at least 1.3 s and until Home is ready
// (8 s at most), then fades out. Runs once per launch.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import { Emblem } from './Emblem';
import { C } from './theme';
import { Wordmark } from './Wordmark';

export function Splash({ ready }: { ready: boolean }) {
  const [gone, setGone] = useState(false);
  const [min, setMin] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const intro = useRef(new Animated.Value(0)).current;
  const hidden = useRef(false);
  const hide = () => {
    if (hidden.current) return; hidden.current = true;
    Animated.timing(fade, { toValue: 0, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setGone(true));
  };
  useEffect(() => {
    Animated.timing(intro, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
    const a = setTimeout(() => setMin(true), 1300), b = setTimeout(hide, 8000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  useEffect(() => { if (min && ready) hide(); }, [min, ready]);
  if (gone) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', gap: 18, opacity: fade,
      transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }] }}>
      <Animated.View style={{ opacity: intro, transform: [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [.6, 1] }) }, { rotate: intro.interpolate({ inputRange: [0, 1], outputRange: ['-25deg', '0deg'] }) }] }}>
        <Emblem size={250} />
      </Animated.View>
      <Animated.View style={{ opacity: intro, transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
        <View><Wordmark size={54} /></View>
      </Animated.View>
    </Animated.View>
  );
}
