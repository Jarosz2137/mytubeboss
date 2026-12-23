// Sound effects (iOS, drip-audio 3+): slowed/nightcore per track, "through the wall", 8D, vinyl pause,
// bass in the hand. The native engine does the sound; this decides what it should be for the current track.
import { useSyncExternalStore } from 'react';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';
import { getModes } from './modes';
import { setQuiet } from './prof';

export const hasFx = typeof DripAudio.setFx === 'function';

type Saved = { slow: Record<string, number>; vinyl: boolean; hand: boolean; cross: boolean };
const store = jsonFile<Saved>('fx.json', { slow: {}, vinyl: false, hand: false, cross: false });
/** wall: the party is next door; inside: the door flew open on the drop, until the next track.
 *  slow: -1 (deep slowed) .. 0 .. 1 (nightcore), of the current track. Wall and 8D last until turned off or the app closes. */
export type FxState = { slow: number; wall: boolean; inside: boolean; spin: boolean; vinyl: boolean; hand: boolean; cross: boolean; mode: '' | 'over'; spanko: boolean };
let state: FxState = { mode: '', spanko: false, slow: 0, wall: false, inside: false, spin: false, vinyl: store.get().vinyl, hand: store.get().hand, cross: store.get().cross };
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
  const deep = Math.max(0, -state.slow), out = state.wall && !state.inside;
  void DripAudio.setFx?.({
    speed: speedOf(state.slow), reverb: Math.max(deep * .75, out ? .3 : 0, state.spin ? .25 : 0), bass: Math.max(deep * .6, out ? .7 : 0), // a wall lets the bass through and hums with it
    muffle: out ? 1 : 0, spin: state.spin ? 1 : 0, glide, vinyl: state.vinyl ? 1 : 0,
  })?.catch?.(() => {});
}
function set(patch: Partial<FxState>, glide?: number) { state = { ...state, ...patch }; subs.forEach((f) => f()); apply(glide); }

/** Live while the finger drags the cover; `keep` when it lets go: remembered for this track. */
export function setSlow(v: number, keep = false, glide = .12) {
  const slow = Math.abs(v) < .04 ? 0 : Math.max(-1, Math.min(1, v));
  if (slow !== state.slow) set({ slow }, glide);
  const id = player.current()?.id;
  if (!keep || !id || state.mode) return; // a mode's speed isn't the track's own
  const all = { ...store.get().slow };
  delete all[id];
  if (slow) all[id] = Math.round(slow * 100) / 100;
  const ids = Object.keys(all);
  ids.slice(0, Math.max(0, ids.length - 1000)).forEach((k) => delete all[k]);
  store.set({ ...store.get(), slow: all });
}
export const toggleWall = () => set({ wall: !state.wall, inside: false }, .9);
/** The door is kicked in: full sound at once. */
export const openDoor = () => { if (state.wall && !state.inside) set({ inside: true }, .06); };
export const toggleSpin = () => set({ spin: !state.spin }, .9);
export function toggleSaved(k: 'vinyl' | 'hand' | 'cross') {
  set({ [k]: !state[k] });
  if (!state.mode && !(state.spanko && k === 'hand')) store.set({ ...store.get(), [k]: state[k] });
}

// OVERSTIMULATED: everything at once (which things: Ustawienia, store/modes.ts). Leaving it puts back what was set before; nothing it does is remembered.
const setBeat = (on: boolean) => { if (player.getState().beat !== on) player.toggleBeat(); };
let before: { fx: Pick<FxState, 'wall' | 'spin' | 'vinyl' | 'hand' | 'cross'>; beat: boolean } | null = null;
export function toggleOver() {
  if (state.spanko) toggleSpanko();
  if (state.mode) {
    set({ mode: '', inside: false, slow: store.get().slow[player.current()?.id || ''] || 0, ...before?.fx }, .9);
    if (before) setBeat(before.beat);
    before = null;
    return;
  }
  const { wall, spin, vinyl, hand, cross } = state;
  before = { fx: { wall, spin, vinyl, hand, cross }, beat: player.getState().beat };
  const { beat, ...all } = getModes().over;
  set({ mode: 'over', inside: false, ...all }, .5);
  setBeat(beat);
}

// Spanko: the whole app dark and still (setQuiet). The sound stays exactly as it was set; only the beat visuals and
// the vibration go, and come back afterwards.
let awake = { hand: false, beat: false, timer: 0 as number | 'track' };
export function toggleSpanko() {
  if (state.spanko) {
    setQuiet(false);
    if (awake.timer && player.getState().sleep === awake.timer) player.setSleep(0); // the timer it started, unless changed since
    set({ spanko: false, hand: awake.hand });
    setBeat(awake.beat);
    return;
  }
  if (state.mode) toggleOver();
  awake = { hand: state.hand, beat: player.getState().beat, timer: 0 };
  const min = getModes().spanko.timer;
  if (min && !player.getState().sleep) { awake.timer = Date.now() + min * 60000; player.setSleep(awake.timer); }
  setQuiet(true);
  set({ spanko: true, hand: false });
  setBeat(false);
}

// Every track comes with its own speed. While another one is still sounding (a crossfade) it glides over.
let last = '';
player.subscribe((s) => {
  const id = s.queue[s.index]?.id || '';
  if (id === last) return;
  last = id;
  set({ slow: state.mode ? state.slow : store.get().slow[id] || 0, inside: false }, s.playing ? 2.5 : .3);
});
apply();

/** What is on, for the energy log: "slow -0.4,spin,hand". */
export const fxOn = () => [state.mode, state.spanko ? 'spanko' : '', state.slow ? `slow ${state.slow.toFixed(2)}` : '', ...(['wall', 'spin', 'vinyl', 'hand', 'cross'] as const).filter((k) => state[k])].filter(Boolean).join(',') || '-';
