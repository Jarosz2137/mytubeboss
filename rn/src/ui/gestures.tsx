// Gestures without native libraries (OTA-safe): swipe down to close a sheet, swipe from the left
// edge to go back, like iOS. Movement is transform-only on the native driver.
import { useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Dimensions, PanResponder, type ViewStyle } from 'react-native';

export function SwipeDown({ onClose, children, style, both, capture }: { onClose: () => void; children: React.ReactNode; style?: ViewStyle; both?: boolean; capture?: boolean }) {
  const y = useRef(new Animated.Value(0)).current;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => (both ? Math.abs(g.dy) : g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    // Sheets: take a clear downward drag even when it starts on a list inside (lists there are short).
    onMoveShouldSetPanResponderCapture: (_, g) => !!capture && (both ? Math.abs(g.dy) : g.dy) > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => y.setValue(both ? g.dy : Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      const up = both && (g.dy < -130 || g.vy < -1.1);
      if (up || g.dy > 130 || g.vy > 1.1) {
        Animated.timing(y, { toValue: (up ? -1 : 1) * Dimensions.get('window').height, duration: 200, useNativeDriver: true }).start(() => onClose());
      } else Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: true }).start(),
  }), [onClose, y, both, capture]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  return <Animated.View {...pan.panHandlers} style={[{ flex: 1, transform: [{ translateY: y }] }, style]}>{children}</Animated.View>;
}

export function SwipeBack({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const w = Dimensions.get('window').width;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => g.x0 < 32 && g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx > w * .33 || g.vx > .8) Animated.timing(x, { toValue: w, duration: 180, useNativeDriver: true }).start(() => onBack());
      else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 2 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  }), [onBack, x, w]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);
  return (
    <Animated.View {...pan.panHandlers} style={{ position: 'absolute', inset: 0, transform: [{ translateX: x }], shadowColor: '#000', shadowOpacity: .5, shadowRadius: 16 }}>
      {children}
    </Animated.View>
  );
}
