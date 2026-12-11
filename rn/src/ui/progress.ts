// Playback progress 0..1 as a native-driver value. The position ticks twice a second; bars driven by
// this value move on the native side with no React render (on Android every React commit in the player
// was a layout pass on the UI thread and a dropped frame).
import { Animated } from 'react-native';

import * as player from '../player/player';

export const progress = new Animated.Value(0);
let last = -1;
const push = (s: player.PlayerState) => {
  const p = s.duration > 0 ? Math.max(0, Math.min(1, s.position / s.duration)) : 0;
  if (Math.abs(p - last) < .0005) return;
  last = p;
  progress.setValue(p);
};
push(player.getState());
player.subscribe(push);
