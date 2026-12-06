// Boss .eq: three bars bouncing while playing, flat when paused. One shared 12 Hz clock for every Eq on
// screen, driven by the live music levels: a continuous native loop per bar made Android redraw the whole
// window at the full 120 Hz just for these few pixels (RenderThread ~66% on the home screen with music).
// 12 steps a second look like a real level meter and let the screen rest between them.
import { useEffect, useRef } from 'react';
import { Animated, AppState, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { loopOn } from '../store/prof';

const sets = new Set<Animated.Value[]>();
let timer: ReturnType<typeof setInterval> | null = null, off: (() => void) | null = null, t = 0;
function step() {
  t++;
  let L: number[] = [];
  try { L = DripAudio.getLevels(); } catch { /* older binary */ }
  sets.forEach((bars) => bars.forEach((b, i) => {
    const lv = L.length ? Math.max(L[i * 2] || 0, L[i * 2 + 1] || 0) : 0;
    // Real level when there is one, a gentle fake bounce otherwise (levels not available).
    const v = L.length ? .25 + Math.min(1, lv * 1.6) * .75 : .3 + .7 * Math.abs(Math.sin(t * (.9 + i * .37)));
    b.setValue(v);
  }));
}
function sync() {
  const on = sets.size > 0 && AppState.currentState === 'active';
  if (on && !timer) { timer = setInterval(step, 83); off = loopOn('eq.12Hz'); }
  else if (!on && timer) { clearInterval(timer); timer = null; off?.(); off = null; }
}
AppState.addEventListener('change', sync);

export function Eq({ on, color, size = 14 }: { on: boolean; color: string; size?: number }) {
  const bars = useRef([0, 1, 2].map(() => new Animated.Value(.3))).current;
  // Hand the values to the native driver once: after that setValue goes straight to the native
  // animated module. As plain JS values each step was a React commit with a layout pass of the whole
  // tree (the player's frames grew to 90 ms in the 6.12 evening log).
  useEffect(() => { bars.forEach((b) => Animated.timing(b, { toValue: .3, duration: 0, useNativeDriver: true }).start()); }, [bars]);
  useEffect(() => {
    if (!on) { bars.forEach((b) => b.setValue(.3)); return; }
    sets.add(bars); sync();
    return () => { sets.delete(bars); sync(); bars.forEach((b) => b.setValue(.3)); };
  }, [on, bars]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: size }}>
      {bars.map((b, i) => <Animated.View key={i} style={{ width: 3, height: size, borderRadius: 1, backgroundColor: color, transform: [{ translateY: size / 2 }, { scaleY: b }, { translateY: -size / 2 }] }} />)}
    </View>
  );
}
