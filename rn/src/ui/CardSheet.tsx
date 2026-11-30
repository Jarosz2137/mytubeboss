// Player card gesture on the native UI thread (react-native-gesture-handler + Reanimated), so the card
// follows the finger exactly, whatever JS is doing. Grabs a vertical drag anywhere on the card
// (axis lock after 8 pt like Boss; sideways moves are left to the cover strip and the scrubber),
// closes past 120 pt or on a flick (> 500 pt/s after 30 pt), up or down; shrinks to 94% while dragged.
import { createContext, useContext, useEffect } from 'react';
import { BackHandler, Dimensions } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

const Ctx = createContext<() => void>(() => {});
export const useCardClose = () => useContext(Ctx);

export function CardSheet({ onClose, enabled, children }: { onClose: () => void; enabled: boolean; children: React.ReactNode }) {
  const H = Dimensions.get('window').height;
  const y = useSharedValue(H);
  const closing = useSharedValue(false);
  useEffect(() => { y.value = withSpring(0, { damping: 22, stiffness: 220, mass: .9 }); }, []);
  const out = (dir: number) => {
    'worklet';
    if (closing.value) return;
    closing.value = true;
    y.value = withTiming(dir * H, { duration: 220 }, (done) => { if (done) runOnJS(onClose)(); });
  };
  const pan = usePanGesture({
    enabled,
    activeOffsetY: [-8, 8],
    failOffsetX: [-10, 10],
    onUpdate: (e) => { 'worklet'; if (!closing.value) y.value = e.translationY; },
    onDeactivate: (e) => {
      'worklet';
      const far = (d: number, v: number) => d > 120 || (d > 30 && v > 500);
      if (far(-e.translationY, -e.velocityY)) out(-1);
      else if (far(e.translationY, e.velocityY)) out(1);
      else y.value = withSpring(0, { damping: 18, stiffness: 260 });
    },
  });
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: interpolate(Math.abs(y.value), [0, H], [1, .94], Extrapolation.CLAMP) }],
    borderRadius: interpolate(Math.abs(y.value), [0, H * .5], [0, 36], Extrapolation.CLAMP),
  }));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { out(1); return true; });
    return () => sub.remove();
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Ctx.Provider value={() => out(1)}>
        <GestureDetector gesture={pan}>
          <Animated.View style={[{ flex: 1, overflow: 'hidden' }, style]}>{children}</Animated.View>
        </GestureDetector>
      </Ctx.Provider>
    </GestureHandlerRootView>
  );
}
