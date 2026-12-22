// Render budget. Three profiles, chosen from measurements, never faster than the screen can show:
//   high   - screen at its maximum (120 Hz on strong phones), visualisations at 60 fps
//   normal - screen at 60 Hz, visualisations at 60 fps
//   low    - screen at 60 Hz (the UI stays responsive), visualisations (Skia scene, wave) at 30 fps
// Inputs per 30 s window: share of late frames and mean frame time against the current frame budget
// (Android frame metrics), thermal state and battery saver (both platforms).
// Hysteresis: one step down at once on a bad window (heat goes straight to low), but at most one step
// per minute; one step up only after 4 good windows in a row (2 min) and 2 min since the last change.
// iOS has no window frame metrics here and manages ProMotion itself; heat/Low Power still move the
// visualisations between 60 and 30 fps there.
import { Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { visualFrameMs } from '../ui/skiaStats';
import { record } from './log';
import { onQuality, quality } from './quality';

type Profile = 'high' | 'normal' | 'low';
const ORDER: Profile[] = ['low', 'normal', 'high'];
let profile: Profile = 'normal', changedAt = 0, good = 0;

// Screen refresh lock: 60 Hz on the normal and low profiles on Android; only the high profile
// (a strong phone with measured headroom) runs at the screen's maximum. Measured in the app on the S20
// (6.12): player at 120 Hz 100 ms frames, at 60 Hz 18 ms. (The earlier "system rate" default came from
// a GFXBench figure, not from the app.) The Diagnostics switch still flips it for an A/B check.
// Android only: the iOS module has no setFrameRate (the lock did nothing there but read as on), iOS runs
// ProMotion itself up to the screen's maximum.
let lock60 = Platform.OS === 'android';
const lockSubs = new Set<() => void>();
export const screenLock60 = () => lock60;
export const onScreenLock = (f: () => void) => { lockSubs.add(f); return () => { lockSubs.delete(f); }; };
const pushScreen = () => { try { DripAudio.setFrameRate?.(lock60 && profile !== 'high' ? 60 : 0); } catch { /* older binary */ } };
export function toggleScreenLock60() {
  lock60 = !lock60; changedAt = Date.now(); good = 0;
  pushScreen();
  record(`[fps] screen ${lock60 ? 'locked 60 Hz' : 'system rate'} (diagnostics)`, true);
  lockSubs.forEach((f) => f());
}

function apply(p: Profile, why: string) {
  if (p === profile) return;
  profile = p; changedAt = Date.now(); good = 0;
  pushScreen();
  // iOS keeps the old fixed 30 fps for the visualisations (the iPhone heat fix); only Android follows the profile.
  visualFrameMs.value = Platform.OS === 'ios' || p === 'low' ? 33 : 16;
  record(`[fps] ${p} (${why}; screen ${lock60 ? 'locked 60 Hz' : 'system rate'})`, true);
}
// The graphics quality (device class or the user's choice) is the ceiling; measurements only go below it.
const ceiling = (): Profile => ({ high: 'high', medium: 'normal', low: 'low' } as const)[quality()];
apply(ceiling(), 'start');
pushScreen();
onQuality(() => apply(ceiling(), 'graphics setting'));

/** Called with each 30 s [perf] window. frames/slow/meanMs/hz are 0 where the platform has no metrics. */
export function adaptFrameRate(o: { thermal: number; lowPower: boolean; frames: number; slow: number; meanMs: number; hz: number }) {
  const now = Date.now();
  const metrics = Platform.OS === 'android' && o.frames > 60;
  const budget = o.hz > 0 ? 1000 / o.hz : 16.7;
  const late = metrics ? o.slow / o.frames : 0;
  const tight = metrics && (late > .15 || o.meanMs > budget * .85);
  const easy = (!metrics || (late < .03 && o.meanMs < budget * .5)) && o.thermal === 0 && !o.lowPower;
  const canHigh = (Platform.OS === 'android' && o.hz > 75) || profile === 'high';
  const top = ORDER.indexOf(ceiling());
  const idx = ORDER.indexOf(profile);
  const sinceChange = now - changedAt;

  if (o.thermal >= 2) return apply('low', 'heat');
  if ((o.thermal === 1 || o.lowPower) && profile === 'high') return apply('normal', o.lowPower ? 'battery saver' : 'warm');
  if (tight && idx > 0 && sinceChange > 60000) return apply(ORDER[idx - 1], `${Math.round(late * 100)}% late, ${o.meanMs.toFixed(1)}/${budget.toFixed(1)} ms`);
  good = easy ? good + 1 : 0;
  if (idx > top) return apply(ceiling(), 'graphics setting');
  if (good >= 4 && sinceChange > 120000 && idx < top) {
    const up = ORDER[idx + 1];
    if (up === 'high' && !canHigh) return;
    apply(up, 'headroom back');
  }
}

export const renderProfile = () => profile;
