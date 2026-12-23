// Sound effects (iOS, drip-audio 3+): slowed/nightcore per track, "through the wall", 8D, vinyl pause,
// bass in the hand. The native engine does the sound; this decides what it should be for the current track.
import { useSyncExternalStore } from 'react';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';

export const hasFx = typeof DripAudio.setFx === 'function';

type Saved = { slow: Record<string, number>; vinyl: boolean; hand: boolean; cross: boolean };
const store = jsonFile<Saved>('fx.json', { slow: {}, vinyl: false, hand: false, cross: false });
/** slow: -1 (deep slowed) .. 0 .. 1 (nightcore), of the current track. Wall and 8D last until turned off or the app closes. */
export type FxState = { slow: number; wall: boolean; spin: boolean; vinyl: boolean; hand: boolean; cross: boolean };
let state: FxState = { slow: 0, wall: false, spin: false, vinyl: store.get().vinyl, hand: store.get().hand, cross: store.get().cross };
const subs = new Set<() => void>();
export const getFx = () => state;
export const useFx = <T,>(pick: (s: FxState) => T) => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pick(state));

export const speedOf = (slow: number) => 1 + slow * (slow < 0 ? .4 : .35);
export function slowLabel(slow: number) {
  if (!slow) return '1×';
  return `${slow < 0 ? 'SLOWED' : 'NIGHTCORE'} ${speedOf(slow).toFixed(2).replace('.', ',')}×`;
}

function apply(glide = .3) {
  if (!hasFx) return;
  const deep = Math.max(0, -state.slow);
  void DripAudio.setFx?.({
    speed: speedOf(state.slow), reverb: Math.max(deep * .75, state.wall ? .3 : 0, state.spin ? .25 : 0), bass: deep * .6,
    muffle: state.wall ? 1 : 0, spin: state.spin ? 1 : 0, glide, vinyl: state.vinyl ? 1 : 0,
  })?.catch?.(() => {});
}
function set(patch: Partial<FxState>, glide?: number) { state = { ...state, ...patch }; subs.forEach((f) => f()); apply(glide); }

/** Live while the finger drags the cover; `keep` when it lets go: remembered for this track. */
export function setSlow(v: number, keep = false, glide = .12) {
  const slow = Math.abs(v) < .04 ? 0 : Math.max(-1, Math.min(1, v));
  if (slow !== state.slow) set({ slow }, glide);
  const id = player.current()?.id;
  if (!keep || !id) return;
  const all = { ...store.get().slow };
  delete all[id];
  if (slow) all[id] = Math.round(slow * 100) / 100;
  const ids = Object.keys(all);
  ids.slice(0, Math.max(0, ids.length - 1000)).forEach((k) => delete all[k]);
  store.set({ ...store.get(), slow: all });
}
export const toggleWall = () => set({ wall: !state.wall }, .9);
export const toggleSpin = () => set({ spin: !state.spin }, .9);
export function toggleSaved(k: 'vinyl' | 'hand' | 'cross') {
  set({ [k]: !state[k] });
  store.set({ ...store.get(), [k]: state[k] });
}

// Every track comes with its own speed. While another one is still sounding (a crossfade) it glides over.
let last = '';
player.subscribe((s) => {
  const id = s.queue[s.index]?.id || '';
  if (id === last) return;
  last = id;
  set({ slow: store.get().slow[id] || 0 }, s.playing ? 2.5 : .3);
});
apply();
