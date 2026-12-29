// Opened screens (collection, artist, downloads…) as an iOS-style stack: a screen slides in from the right,
// the one under it moves 30% left (parallax) and stays mounted, so the edge swipe shows it under your
// finger and going back keeps its scroll and data. Back (button, edge swipe, Android back) slides out first.
// Transform-only on the native driver; only the top screen and the one under it are laid out.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Dimensions, Easing, PanResponder, View } from 'react-native';

import { Layer, setStackDepth } from './Marquee';
import { nav, setPopAnim, type Screen } from './nav';
import { C } from './theme';

const PARALLAX = .3;

export function StackView({ base, stack, render }: { base: React.ReactNode; stack: Screen[]; render: (s: Screen) => React.ReactNode }) {
  const w = Dimensions.get('window').width;
  const xs = useRef(new Map<string, Animated.Value>()).current;
  // Always an animated node, never a plain 0: on Android, swapping a native-driven transform for a plain
  // number leaves the last native value on the view (home stayed shifted 30% left after going back).
  const rest = useRef(new Animated.Value(0)).current;
  // The first screen always moves on this one value, and the base is tied to it for good. With a value per screen the
  // base was handed over to `rest` when the screens went at once (a tab pressed in the tab bar, no slide out), and
  // iOS left it where it stood: 30% to the left, with nothing on top (29.12).
  const first = useRef(new Animated.Value(w)).current;
  const base0 = useMemo(() => ({
    shift: first.interpolate({ inputRange: [0, w], outputRange: [-w * PARALLAX, 0], extrapolate: 'clamp' }),
    dim: first.interpolate({ inputRange: [0, w], outputRange: [.35, 0], extrapolate: 'clamp' }),
  }), [first, w]);
  const keyOf = (s: Screen, i: number) => `${i}:${s.type}:${s.id}`;
  const keys = stack.map(keyOf);
  // Values for new screens start off screen; values of popped screens are dropped.
  keys.forEach((k, i) => { if (!xs.has(k)) xs.set(k, i ? new Animated.Value(w) : first); });
  [...xs.keys()].forEach((k) => { if (!keys.includes(k)) xs.delete(k); });
  const depth = stack.length;
  useEffect(() => { setStackDepth(depth); }, [depth]);
  useLayoutEffect(() => { if (!depth) { first.stopAnimation(); first.setValue(w); } }, [depth, first, w]);

  const topX = depth ? xs.get(keys[depth - 1])! : null;
  const busy = useRef(false);
  useEffect(() => {
    if (!topX) { setPopAnim(null); return; }
    busy.current = false;
    const pop = () => {
      if (busy.current) return;
      busy.current = true;
      Animated.timing(topX, { toValue: w, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => nav.pop());
    };
    setPopAnim(pop);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { pop(); return true; });
    return () => { sub.remove(); setPopAnim(null); };
  }, [topX]);

  // Parallax of whatever is under screen i (the base for i = 0), driven by screen i's own x.
  const under = (i: number) => {
    const above = i + 1 < depth ? xs.get(keys[i + 1]) : null;
    return above ? above.interpolate({ inputRange: [0, w], outputRange: [-w * PARALLAX, 0], extrapolate: 'clamp' }) : rest;
  };
  // The screen underneath darkens a little while the one above covers it (iOS), instead of a costly shadow.
  const dimOf = (i: number) => {
    const above = i + 1 < depth ? xs.get(keys[i + 1]) : null;
    return above ? above.interpolate({ inputRange: [0, w], outputRange: [.35, 0], extrapolate: 'clamp' }) : 0;
  };
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={{ flex: 1, display: depth <= 1 ? 'flex' : 'none', transform: [{ translateX: base0.shift }] }}>
        {base}
        {depth > 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: '#000', opacity: base0.dim }} />}
      </Animated.View>
      {stack.map((s, i) => (
        <StackLayer key={keys[i]} x={xs.get(keys[i])!} shift={under(i)} dim={dimOf(i)} top={i === depth - 1} visible={i >= depth - 2} level={i + 1}>
          {render(s)}
        </StackLayer>
      ))}
    </View>
  );
}

function StackLayer({ x, shift, dim, top, visible, level, children }: { x: Animated.Value; shift: Animated.AnimatedInterpolation<number> | 0; dim: Animated.AnimatedInterpolation<number> | 0; top: boolean; visible: boolean; level: number; children: React.ReactNode }) {
  const w = Dimensions.get('window').width;
  useEffect(() => { Animated.timing(x, { toValue: 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, []);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => top && g.x0 < 32 && g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx > w * .33 || g.vx > .8) Animated.timing(x, { toValue: w, duration: 180, useNativeDriver: true }).start(() => nav.pop());
      else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 2 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  }), [top, x, w]);
  return (
    <Animated.View {...pan.panHandlers} pointerEvents={top ? 'auto' : 'none'}
      style={{ position: 'absolute', inset: 0, display: visible ? 'flex' : 'none', backgroundColor: C.bg, transform: [{ translateX: Animated.add(x, shift as any) }] }}>
      <Layer level={level}>{children}</Layer>
      {!top && <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: '#000', opacity: dim }} />}
    </Animated.View>
  );
}
