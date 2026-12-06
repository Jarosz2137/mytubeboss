// The beat on the UI thread. The pulse of the covers and the band levels of the scenes used to be
// computed in JS 30 times a second and sent over: at best 30 steps a second, late by the JS timer and
// the bridge, and on a busy Android the steps came unevenly (the beat looked slow and stuttering).
// Now JS only tells this loop where playback is (every 250 ms) and hands over the track's BEAT curves
// once; the UI thread reads the curves at the exact position on every display frame.
// Without an analysis the live engine levels still come from JS (30/s) and are smoothed here.
import { useEffect } from 'react';
import { makeMutable, useFrameCallback } from 'react-native-reanimated';

import { visualFrameMs } from './skiaStats';

/** Playback clock from JS: position (s) at wall time `at` (ms), advancing at `rate` (0 = paused). */
export const beatPos = makeMutable({ pos: 0, at: 0, rate: 0 });
/** The current track's BEAT curves (50 Hz): bass-hit envelope and 8 bands, 0..255. */
export const beatCurves = makeMutable<{ env: number[]; bands: number[][] } | null>(null);
/** Live levels and hit value from JS when there are no curves. */
export const beatLive = makeMutable({ v: 0, levels: [0, 0, 0, 0, 0, 0, 0, 0] });
/** Beat on (covers pulse) and the loop running at all. */
export const beatFlags = makeMutable({ beat: false, run: false });
/** Outputs, read by animated styles and the Skia scenes. */
export const beatPulse = makeMutable(1);
export const beatKick = makeMutable(0);
export const beatLevels = makeMutable([0, 0, 0, 0, 0, 0, 0, 0]);

let setRun: ((on: boolean) => void) | null = null;
export function runBeatClock(on: boolean) { beatFlags.value = { ...beatFlags.value, run: on }; setRun?.(on); }

export function BeatClock() {
  const state = makeState();
  const cb = useFrameCallback(() => {
    'worklet';
    const now = Date.now();
    // Same budget as the scenes (src/store/frameRate.ts): 60 updates a second normally, 30-40 when hot
    // or overloaded. That 30 Hz cap was the iPhone heat fix; it now follows the measured profile.
    if (state.value.last && now - state.value.last < visualFrameMs.value - 1) return;
    const dt = state.value.last ? Math.min(250, now - state.value.last) : 16;
    const fk = dt / 33;
    const p = beatPos.value;
    // A small lead covers the time from this frame to the light leaving the screen.
    const pos = p.pos + ((now - p.at) / 1000) * p.rate + .03;
    const c = beatCurves.value;
    let v = 0;
    const L = [0, 0, 0, 0, 0, 0, 0, 0];
    if (c && c.env.length) {
      const x = pos * 50, i = Math.floor(x), f = x - i;
      const at = (a: number[]) => (((a[i] || 0) * (1 - f) + (a[i + 1] || 0) * f) / 255);
      v = at(c.env);
      for (let b = 0; b < 8; b++) L[b] = c.bands[b] ? at(c.bands[b]) : 0;
    } else {
      const live = beatLive.value;
      v = live.v;
      for (let b = 0; b < 8; b++) L[b] = live.levels[b] || 0;
    }
    if (p.rate === 0) { v = 0; for (let b = 0; b < 8; b++) L[b] = 0; }
    const s = state.value;
    s.cur = Math.max(1 + v * .11, 1 + (s.cur - 1) * Math.pow(.86, fk));
    s.k = Math.max(v, s.k * Math.pow(.82, fk));
    s.last = now;
    state.value = s;
    const on = beatFlags.value.beat;
    beatPulse.value = on ? s.cur : 1;
    beatKick.value = on ? s.k : 0;
    beatLevels.value = L;
  }, false);
  useEffect(() => {
    setRun = (on) => cb.setActive(on);
    cb.setActive(beatFlags.value.run);
    return () => { setRun = null; };
  }, [cb]);
  return null;
}
// Module-level state for the single loop (no React state, nothing re-renders).
const st = makeMutable({ cur: 1, k: 0, last: 0 });
const makeState = () => st;
