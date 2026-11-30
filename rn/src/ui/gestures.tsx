// Gestures without native libraries (OTA-safe): swipe down to close a sheet, swipe from the left
// edge to go back, like iOS. Movement is transform-only on the native driver.
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Dimensions, PanResponder, type ViewStyle } from 'react-native';

// Lets buttons inside (e.g. the player's chevron) close with the same slide.
const CloseCtx = createContext<() => void>(() => {});
export const useSlideClose = () => useContext(CloseCtx);

/** Sheet that slides in itself and closes by dragging (down, or both ways). Use inside a Modal
 *  with animationType="none" when `slide` is set, so the system animation can't run afterwards. */
export function SwipeDown({ onClose, children, style, both, capture, slide, card }: { onClose: () => void; children: React.ReactNode; style?: ViewStyle; both?: boolean; capture?: boolean; slide?: boolean; card?: boolean }) {
  const H = Dimensions.get('window').height;
  const y = useRef(new Animated.Value(slide ? H : 0)).current;
  const closing = useRef(false);
  const out = (dir: number) => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(y, { toValue: dir * H, duration: 220, useNativeDriver: true }).start(() => onClose());
  };
  useEffect(() => { if (slide) Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 220, mass: .9 }).start(); }, []);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => (both ? Math.abs(g.dy) : g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    // Take a clear vertical drag even when it starts on something inside (buttons, short lists).
    // Axis lock like Boss: after 8 px the dominant direction wins; vertical goes to the sheet, before any child.
    onMoveShouldSetPanResponderCapture: (_, g) => !!capture && (both ? Math.abs(g.dy) : g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => y.setValue(both ? g.dy : Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      // Boss thresholds: past 120 px, or a 30 px flick faster than .5 px/ms.
      const far = (d: number, v: number) => d > 120 || (d > 30 && v > .5);
      if (both && far(-g.dy, -g.vy)) out(-1);
      else if (far(g.dy, g.vy)) out(1);
      else Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: true }).start(),
  }), [onClose, y, both, capture]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { out(1); return true; });
    return () => sub.remove();
  }, [onClose]);
  return (
    <CloseCtx.Provider value={() => out(1)}>
      <Animated.View {...pan.panHandlers} style={[{ flex: 1, transform: [{ translateY: y },
        // Boss: the sheet shrinks a little (to 94%) and rounds while you drag it.
        ...(card ? [{ scale: y.interpolate({ inputRange: [-H, 0, H], outputRange: [.94, 1, .94], extrapolate: 'clamp' }) }] : [])] },
        card ? { borderRadius: 36, overflow: 'hidden' } : null, style]}>{children}</Animated.View>
    </CloseCtx.Provider>
  );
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
