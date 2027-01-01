// Beat pulse like Boss's frame loop: the BEAT analysis of the track (50 Hz bass-hit envelope and
// band curves) is read at the exact playback position, so covers hit on the beat. Light: 30 reads
// a second, only while music plays and a cover/emblem/scene is on screen; motion is transform-only
// on the native driver. Without an analysis it falls back to the live engine levels.
import { Animated, AppState } from 'react-native';

import { makeMutable } from 'react-native-reanimated';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { curves } from '../store/beat';
import { strikeAt, strikesOf, type Strikes } from '../lib/strikes';
import { firstFrom, thudsOf, type Thuds } from '../lib/thuds';
import { getFx, speedOf } from '../store/fx';
import { isQuiet, loopOn, onProf } from '../store/prof';

export const pulse = new Animated.Value(1);   // cover scale, 1..~1.11
export const kick = new Animated.Value(0);    // fast flash on each bass hit, 0..1
// Short flash of the whole scene when the music drops (energy jumps well above the last few seconds).
export const dropFlash = new Animated.Value(0);
let fastE = 0, slowE = 0, lastDrop = 0;
const levels: number[] = [0, 0, 0, 0, 0, 0, 0, 0]; // bands now
/** The same on the UI thread, for the scene and the wave: sent once per tick (each had its own 30 Hz timer and copy). */
export const levelsSV = makeMutable<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);

/** The strike of the last bass hit, dying away (0..1): for what has to move on a distorted bass too. */
export const strikeSV = makeMutable(0);
let struck: { of: object; hits: Strikes } | null = null;

let armed = true, lastThump = 0;
// Thuds of an analysed song are known ahead: each tick hands the ones due before the next tick to a timer of their own.
let plan: { id: string; env: Uint8Array; t: Thuds } | null = null, due = 0, seen = -1;
const waiting = new Set<ReturnType<typeof setTimeout>>();
const drop = () => { waiting.forEach(clearTimeout); waiting.clear(); if (seen >= 0) try { DripAudio.thumps?.([]); } catch { /* */ } seen = -1; };
const planOf = (id: string, env: Uint8Array, low: Uint8Array | undefined) => {
  if (plan?.id !== id || plan.env !== env) { drop(); plan = { id, env, t: thudsOf(env, low) }; }
  return plan.t;
};
const AHEAD = 75; // ms: two ticks, so a late tick skips nothing
function thuds(id: string, env: Uint8Array, low: Uint8Array | undefined, pos: number) {
  const { at, power, soft } = planOf(id, env, low), speed = speedOf(getFx().slow) * (player.getState().rate || 1);
  if (seen < 0 || pos < seen - .05 || pos > seen + .4) { drop(); due = firstFrom(at, pos); } // start, seek, another song
  seen = pos;
  if (DripAudio.thumps) { // the phone keeps the time itself, to the millisecond
    const hits: number[][] = [];
    for (; due < at.length && (at[due] - pos) / speed * 1000 < AHEAD; due++) { const w = (at[due] - pos) / speed; if (w > -.04) hits.push([Math.max(0, w), power[due], soft[due] ? .1 : .32]); }
    if (hits.length) try { DripAudio.thumps(hits); } catch { /* */ }
    return;
  }
  for (; due < at.length && (at[due] - pos) / speed * 1000 < AHEAD; due++) {
    const wait = (at[due] - pos) / speed * 1000, i = due;
    if (wait < -40) continue; // too late to be felt as this hit
    const h = setTimeout(() => { waiting.delete(h); try { DripAudio.thump?.(power[i], soft[i] ? .1 : .32); } catch { /* */ } }, Math.max(0, wait));
    waiting.add(h);
  }
}
let kickOff: (() => void) | null = null;
let users = 0, timer: ReturnType<typeof setInterval> | null = null, cur = 1, k = 0, last = 0, bassAvg = -1;
const at = (a: Uint8Array, x: number) => { const i = Math.floor(x), f = x - i; return ((a[i] || 0) * (1 - f) + (a[i + 1] || 0) * f) / 255; };

function tick() {
  const now = Date.now(), fk = Math.min(4, Math.max(.25, (now - (last || now - 33)) / 33)); last = now;
  const t = player.sounding();
  let pos = 0;
  // On Bluetooth the sound is heard ~0.2 s after it is rendered: the pulse waits for it.
  try { const g = DripAudio.getPosition(); pos = Math.max(0, g.position + .03 - (g.latency || 0)); } catch { return; }
  const c = curves(t?.id);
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
    } catch { /* */ }
  }
  levelsSV.value = levels.slice();
  if (c && struck?.of !== c) struck = { of: c, hits: strikesOf(c) };
  strikeSV.value = c && struck ? strikeAt(struck.hits, pos) : v;
  // Bass in the hand: one thud per hit, on its rising edge.
  if (!getFx().hand) { if (seen >= 0) drop(); }
  else if (c && t) thuds(t.id, c.env, c.bands[0], Math.max(0, pos - .03)); // without the lead the pictures need
  else if (armed && v > .42 && now - lastThump > 130) { lastThump = now; armed = false; try { DripAudio.thump?.(.45 + v * .55, .25); } catch { /* */ } }
  if (v < .25) armed = true;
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
  const on = player.getState().beat;
  pulse.setValue(on ? cur : 1);
  kick.setValue(on ? k : 0);
}
function sync() {
  const on = users > 0 && !isQuiet() && player.getState().playing && AppState.currentState === 'active';
  if (on && !timer) { last = 0; bassAvg = -1; fastE = 0; slowE = 0; timer = setInterval(tick, 33); kickOff = loopOn('kick.30Hz'); }
  if (!on && timer) {
    clearInterval(timer); timer = null; drop(); kickOff?.(); kickOff = null; cur = 1; k = 0; levels.fill(0); levelsSV.value = levels.slice(); strikeSV.value = 0;
    Animated.spring(pulse, { toValue: 1, useNativeDriver: true }).start(); kick.setValue(0);
  }
}
player.subscribe(sync);
AppState.addEventListener('change', sync);
onProf(sync);
export function useKick() {
  return { start() { users++; sync(); }, stop() { users = Math.max(0, users - 1); sync(); } };
}
