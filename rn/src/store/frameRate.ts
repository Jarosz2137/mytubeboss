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
const profileSubs = new Set<() => void>();
/** Notified when the render profile changes (the player's blobs stand still on 'low'). */
export const onProfile = (f: () => void) => { profileSubs.add(f); return () => { profileSubs.delete(f); }; };
const ORDER: Profile[] = ['low', 'normal', 'high'];
let profile: Profile = 'normal', changedAt = 0, good = 0, lastHz = 60, maxHz = 60;
// 'low' visuals: every 3rd frame on a 120 Hz screen (40 fps, even cadence), every 2nd at 60 Hz (30 fps).
const lowMs = () => (lock60 || lastHz <= 75 ? 33 : 25);

// Screen refresh lock: 'normal' and 'low' hold the screen at 60 Hz, 'high' lets it run at its maximum.
// Measured on the Galaxy S20 (Exynos 990), 6.12 evening: with the player open at the system 120 Hz the
// frames took ~100 ms (16 fps; texture sync 15 ms, UI thread delay 45 ms), locked to 60 Hz the same
// screen took ~18 ms. A 2020 benchmark said that GPU slows down at 60 Hz; for this app the measurement
// wins. The Diagnostics switch stays for the A/B check on other phones.
let lock60 = true;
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
  visualFrameMs.value = p === 'low' ? lowMs() : 16;
  profileSubs.forEach((f) => f());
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
  if (o.hz > 0) { lastHz = o.hz; maxHz = Math.max(maxHz, o.hz); }
  const metrics = Platform.OS === 'android' && o.frames > 60;
  // Judged against 60 fps, the rate our visuals aim for. On a 120 Hz screen a 10 ms frame misses its
  // 8.3 ms slot but still runs above 60 fps: counting those as late sent the player to the 30 fps
  // profile within the first half minute, and the background lines visibly started to stutter.
  const target = 1000 / 60;
  const fast = o.hz > 75;
  const late = metrics ? o.slow / o.frames : 0;
  const budget = target;
  const tight = metrics && (o.meanMs > target * .85 || (!fast && late > .15));
  const easy = (!metrics || (o.meanMs < target * .5 && (fast || late < .03))) && o.thermal === 0 && !o.lowPower;
  // The screen's own maximum, not its current rate (while locked to 60 Hz it reads 60).
  const canHigh = (Platform.OS === 'android' && maxHz > 75) || profile === 'high';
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
