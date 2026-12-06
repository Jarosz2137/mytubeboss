// Beat pulse like Boss's frame loop: the BEAT analysis of the track (50 Hz bass-hit envelope and
// band curves) is read at the exact playback position, so covers hit on the beat. Light: 30 reads
// a second, only while music plays and a cover/emblem/scene is on screen; motion is transform-only
// on the native driver. Without an analysis it falls back to the live engine levels.
import { Animated, AppState, Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { curves } from '../store/beat';
import { loopOn } from '../store/prof';
import { beatCurves, beatFlags, beatLive, beatPos, runBeatClock } from './beatClock';

export const pulse = new Animated.Value(1);   // cover scale, 1..~1.11
export const kick = new Animated.Value(0);    // fast flash on each bass hit, 0..1
// Short flash of the whole scene when the music drops (energy jumps well above the last few seconds).
export const dropFlash = new Animated.Value(0);
let fastE = 0, slowE = 0, lastDrop = 0, sentCurves: unknown = undefined, sentPos = 0;
export const levels: number[] = [0, 0, 0, 0, 0, 0, 0, 0]; // bands now, for scenes

let kickOff: (() => void) | null = null;
let users = 0, timer: ReturnType<typeof setInterval> | null = null, cur = 1, k = 0, last = 0, bassAvg = -1;
const at = (a: Uint8Array, x: number) => { const i = Math.floor(x), f = x - i; return ((a[i] || 0) * (1 - f) + (a[i + 1] || 0) * f) / 255; };

function tick() {
  const now = Date.now(), fk = Math.min(4, Math.max(.25, (now - (last || now - 33)) / 33)); last = now;
  const t = player.current();
  let pos = 0;
  try { pos = DripAudio.getPosition().position + .03; } catch { return; }
  const c = curves(t?.id);
  // Hand the UI-thread clock the curves once per track and the position every 250 ms.
  if (c !== sentCurves) { sentCurves = c; beatCurves.value = c ? { env: Array.from(c.env), bands: c.bands.map((b) => Array.from(b)) } : null; }
  const st = player.getState();
  if (now - sentPos > 250 || st.beat !== beatFlags.value.beat) {
    sentPos = now;
    beatPos.value = { pos: pos - .03, at: now, rate: st.playing ? (st.rate || 1) : 0 };
    if (st.beat !== beatFlags.value.beat) beatFlags.value = { ...beatFlags.value, beat: st.beat };
  }
  let v = 0;
  if (c) {
    const x = pos * 50;
    v = at(c.env, x);
    for (let b = 0; b < 8; b++) levels[b] = c.bands[b] ? at(c.bands[b], x) : 0;
  } else {
    // No analysis: hits = bass above its own running average (~1.5 s). A fixed threshold went silent
    // as soon as a track's bass level dropped below it, so the pulse died mid-song.
    try {
      const L = DripAudio.getLevels(); for (let b = 0; b < 8; b++) levels[b] = L[b] || 0;
      const bass = (L[0] + L[1]) / 2;
      bassAvg = bassAvg < 0 ? bass : bassAvg + (bass - bassAvg) * Math.min(1, .02 * fk);
      v = Math.max(0, Math.min(1, (bass - bassAvg - .02) * 7));
      beatLive.value = { v, levels: levels.slice() };
    } catch { /* */ }
  }
  fastE += (v - fastE) * Math.min(1, .25 * fk);
  slowE += (v - slowE) * Math.min(1, .012 * fk);
  if (c && player.getState().beat && pos > 5 && fastE > .5 && fastE > slowE * 1.8 && now - lastDrop > 8000) {
    lastDrop = now;
    dropFlash.setValue(1);
    Animated.timing(dropFlash, { toValue: 0, duration: 450, useNativeDriver: true }).start();
  }
  cur = Math.max(1 + v * .11, 1 + (cur - 1) * Math.pow(.86, fk));
  k = Math.max(v, k * Math.pow(.82, fk));
  // Like Boss: covers pulse only with Beat on; the levels above still feed the wave and scenes.
  // The covers' pulse and the scenes' levels are computed on the UI thread now (beatClock.tsx).
  // WORKAROUND(android-pulse-js): on Android the covers still pulse from here (native-driver Animated,
  // 30/s). Reanimated 4 without ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS commits every frame to the
  // shadow tree: the cover was re-laid out each frame (lost its rounded corners, looked like resizing).
  if (ANDROID) { const on = st.beat; pulse.setValue(on ? cur : 1); kick.setValue(on ? k : 0); }
}
const ANDROID = Platform.OS === 'android';
function sync() {
  const on = users > 0 && player.getState().playing && AppState.currentState === 'active';
  if (on && !timer) { last = 0; bassAvg = -1; fastE = 0; slowE = 0; sentPos = 0; sentCurves = undefined; timer = setInterval(tick, 33); kickOff = loopOn('kick.30Hz'); runBeatClock(true); }
  if (!on && timer) {
    clearInterval(timer); timer = null; kickOff?.(); kickOff = null; cur = 1; k = 0; levels.fill(0);
    if (ANDROID) { Animated.spring(pulse, { toValue: 1, useNativeDriver: true }).start(); kick.setValue(0); }
    beatPos.value = { ...beatPos.value, rate: 0 };
    setTimeout(() => { if (!timer) runBeatClock(false); }, 600); // let the pulse settle to rest first
  }
}
player.subscribe(sync);
AppState.addEventListener('change', sync);
export function useKick() {
  return { start() { users++; sync(); }, stop() { users = Math.max(0, users - 1); sync(); } };
}
