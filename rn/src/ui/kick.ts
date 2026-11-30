// One shared beat pulse for covers and the home emblem: native band levels -> bass "kick" 0..1,
// polled ~30x/s only while something listens and music plays. Feeds Animated values (native driver).
import { Animated } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';

export const kick = new Animated.Value(0);
let users = 0, timer: ReturnType<typeof setInterval> | null = null, k = 0, avg = 0;
function tick() {
  let L: number[] = [];
  try { L = DripAudio.getLevels(); } catch { return; }
  const b = ((L[0] || 0) + (L[1] || 0)) / 2;
  avg = avg * .92 + b * .08;                        // slow average: a kick is bass above it
  const hit = Math.max(0, Math.min(1, (b - avg * 1.05) * 4));
  k = Math.max(hit, k * .8);
  kick.setValue(k);
}
function sync() {
  const on = users > 0 && player.getState().playing;
  if (on && !timer) timer = setInterval(tick, 33);
  if (!on && timer) { clearInterval(timer); timer = null; k = 0; kick.setValue(0); }
}
player.subscribe(sync);
export function useKick() {
  // ref-count listeners (mount/unmount)
  return { start() { users++; sync(); }, stop() { users = Math.max(0, users - 1); sync(); } };
}
