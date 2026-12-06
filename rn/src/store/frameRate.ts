// Adaptive display rate (Android; iOS manages ProMotion itself and drops to 60 Hz in Low Power Mode).
// By default the app gets the phone's maximum (120 Hz on strong phones). It drops to 60 Hz when frames
// measurably miss their budget (over 15% of frames late in a 30 s window), the phone is warm or in
// battery saver, and goes back to the maximum after 2 minutes cool and smooth at 60.
import { Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { record } from './log';

let capped = false, since = Date.now();

function set(cap: boolean, why: string) {
  if (cap === capped) return;
  capped = cap; since = Date.now();
  try { DripAudio.setFrameRate?.(cap ? 60 : 0); } catch { /* older binary */ }
  record(`[fps] ${cap ? '60 Hz' : 'max Hz'} (${why})`, true);
}

/** Called with each 30 s [perf] window. */
export function adaptFrameRate(o: { thermal: number; lowPower: boolean; frames: number; slow: number; hz: number }) {
  if (Platform.OS !== 'android') return;
  const lateShare = o.frames > 60 ? o.slow / o.frames : 0;
  if (o.thermal >= 1) return set(true, 'heat');
  if (o.lowPower) return set(true, 'battery saver');
  if (!capped && o.hz > 75 && lateShare > .15) return set(true, `${Math.round(lateShare * 100)}% late frames at ${Math.round(o.hz)} Hz`);
  if (capped && Date.now() - since > 120000 && lateShare < .03) set(false, 'cool and smooth');
}

export const frameRateCapped = () => capped;
