// Dripring player: a queue of Tracks played through the native engine (DripAudio).
// Sources only resolve audio to a local file; this file decides what plays when.
import { AppState, LayoutAnimation } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { cancelOthers, downloadTrack } from '../engine/download';
import { engine } from '../engine/engine';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { noteDownload } from '../store/downloads';
import { record } from '../store/log';
import { authorOf } from '../yt/yt.js';
import type { Track } from '../sources/MusicSource';

export type PlayerState = {
  queue: Track[];
  index: number;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  progress: number; // download progress in bytes while loading
  error: string;
  repeat: 'off' | 'all' | 'one';
  shuffle: boolean;
  /** Sleep timer: epoch ms to stop at, 'track' = at the end of this track, 0 = off. */
  sleep: number | 'track';
  radio: boolean; // fetching more tracks for the end of the queue
  rate: number;
  beat: boolean; // scenes pulse to the music
  mode: 'audio' | 'video';
};

let state: PlayerState = { queue: [], index: -1, playing: false, loading: false, position: 0, duration: 0, progress: 0, error: '', repeat: 'off', shuffle: false, sleep: 0, radio: false, rate: 1, beat: false, mode: 'audio' };
const subs = new Set<(s: PlayerState) => void>();
const set = (patch: Partial<PlayerState>) => { state = { ...state, ...patch }; subs.forEach((f) => f(state)); };
export const getState = () => state;
export const subscribe = (f: (s: PlayerState) => void) => { subs.add(f); return () => { subs.delete(f); }; };
// Background position reads for listening history only (no UI state update, nothing re-renders).
const bgSubs = new Set<(position: number) => void>();
export const onBackgroundTick = (f: (position: number) => void) => { bgSubs.add(f); return () => { bgSubs.delete(f); }; };
export const current = () => state.queue[state.index];

let loadSeq = 0;

let loadTimer: ReturnType<typeof setTimeout> | null = null;
// Delay before a switch starts downloading, from what the user is doing (not a fixed property):
// natural end 0 ms; a single skip or skipping every ~10 s 0 ms (nothing to wait for); a few quick
// skips 600 ms; spamming next 1.5 s, heavy spam 3 s. Only the track you stop on loads.
const skips: number[] = [];
function switchDelay(natural: boolean) {
  if (natural) return 0;
  const now = Date.now();
  skips.push(now);
  while (skips.length && now - skips[0] > 5000) skips.shift();
  const n = skips.length; // manual switches in the last 5 s, this one included
  return n <= 1 ? 0 : n <= 3 ? 600 : n <= 6 ? 1500 : 3000;
}
function loadIndex(i: number, autoplay = true, natural = false): Promise<void> {
  const t = state.queue[i];
  if (!t) return Promise.resolve();
  const seq = ++loadSeq;
  const delay = switchDelay(natural);
  known = null; loadAt = Date.now();
  set({ index: i, loading: true, playing: false, position: 0, duration: t.durationSec || 0, progress: 0, error: '' });
  void DripAudio.pause().catch(() => {});
  if (loadTimer) clearTimeout(loadTimer);
  return new Promise((resolve) => {
    if (!delay) { void run(t, i, seq, autoplay).finally(resolve); return; }
    loadTimer = setTimeout(() => { loadTimer = null; void run(t, i, seq, autoplay).finally(resolve); }, delay);
  });
}

async function run(t: Track, i: number, seq: number, autoplay: boolean) {
  if (seq !== loadSeq) return;
  cancelOthers([t.id]);
  if (!t.artist) fillArtist(t);
  try {
    const { file } = await downloadTrack(t.id, (b) => { if (seq === loadSeq) set({ progress: b }); });
    noteDownload(t, file, state.queue.slice(Math.max(0, i - 1), i + 3).map((x) => x.id));
    if (seq !== loadSeq) return; // user skipped meanwhile
    const duration = await DripAudio.load(file, { title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl });
    known = null; loadAt = Date.now(); // a fresh track starts from its own 0:00
    if (seq !== loadSeq) return;
    set({ duration, loading: false });
    if (autoplay) await DripAudio.play();
    // The next track downloads once this one has really played for a while (20 s, or near its end),
    // not on every track that's only skipped past.
  } catch (e: any) {
    if (seq === loadSeq) set({ loading: false, error: e?.message || String(e) });
  }
}

// Tracks from some radio/related lists come without an artist: look it up once and fill it in.
function fillArtist(t: Track) {
  authorOf(t.id).then((artist: string) => {
    if (!artist) return;
    const queue = state.queue.map((x) => (x.id === t.id && !x.artist ? { ...x, artist } : x));
    set({ queue });
  }).catch(() => {});
}

// Download the next track in the background so the switch is instant.
let prefetchedAfter = '';
function maybePrefetch(pos: number) {
  const t = current();
  if (!t || prefetchedAfter === t.id || state.loading) return;
  if (pos >= 20 || (state.duration > 0 && state.duration - pos < 25)) { prefetchedAfter = t.id; prefetch(state.index + 1); }
}
function prefetch(i: number) {
  const t = state.queue[i];
  if (!t) return;
  downloadTrack(t.id).then((d) => {
    noteDownload(t, d.file);
    // and get it ready to play (newer IPAs re-wrap SABR's fragmented MP4 here, not at the switch)
    if (typeof (DripAudio as any).prepare === 'function') void (DripAudio as any).prepare(d.file).catch(() => {});
  }).catch(() => {});
}

export function playQueue(queue: Track[], start = 0) {
  set({ queue });
  return loadIndex(start);
}
export const toggle = () => (state.playing ? DripAudio.pause() : DripAudio.play());
export const next = async (natural = false) => {
  if (state.index + 1 < state.queue.length) return loadIndex(state.index + 1, true, natural);
  if (state.repeat === 'all' && state.queue.length) return loadIndex(0, true, natural);
  await extendRadio();
  if (state.index + 1 < state.queue.length) return loadIndex(state.index + 1, true, natural);
};
export const jump = (i: number) => loadIndex(i);
export const previous = () => {
  if (state.position > 3 || state.index <= 0) { markSeek(0); return DripAudio.seek(0); }
  return loadIndex(state.index - 1);
};
export const seek = (s: number) => { markSeek(s); return DripAudio.seek(s); };
export const toggleRepeat = () => set({ repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off' });
/** Play this right after the current track. */
// Queue edits made by the user spring into place in the open queue list (one layout animation, no timer).
const spring = () => { try { LayoutAnimation.configureNext({ ...LayoutAnimation.Presets.spring, duration: 380 }); } catch { /* */ } };
export function addNext(t: Track) {
  spring();
  const q = state.queue.filter((x, i) => i <= state.index || x.id !== t.id);
  q.splice(state.index + 1, 0, t);
  set({ queue: q });
  prefetch(state.index + 1);
}
/** Add at the end of the queue. */
export function addLast(t: Track) {
  spring();
  if (state.index < 0) { void playQueue([t], 0); return; }
  set({ queue: [...state.queue.filter((x, i) => i <= state.index || x.id !== t.id), t] });
}
// Shuffle toggle like Boss: on = shuffle what's after the current track, off = original order back.
let unshuffled: Track[] | null = null;
export function toggleShuffle() {
  spring();
  if (state.shuffle) {
    const cur = state.queue[state.index];
    const q = unshuffled || state.queue;
    unshuffled = null;
    set({ queue: q, index: Math.max(0, q.findIndex((x) => x.id === cur?.id)), shuffle: false });
  } else { unshuffled = state.queue; shuffleRest(); set({ shuffle: true }); }
}

export const RATES = [0.8, 0.9, 1, 1.15, 1.25];
export function cycleRate() {
  const r = RATES[(RATES.indexOf(state.rate) + 1) % RATES.length];
  set({ rate: r });
  DripAudio.setRate?.(r)?.catch?.(() => {});
}
export const toggleBeat = () => set({ beat: !state.beat });
export const setMode = (mode: 'audio' | 'video') => set({ mode });
// The Teledysk tab plays the clip's own audio file in the engine. Its end is the clip's real end, so the
// false-end check (made for the song's file and position) must not hold it back.
let clipAudio = false;
export const setClipAudio = (on: boolean) => { clipAudio = on; };

// Sleep timer cycle like Boss: off -> 15 -> 30 -> 45 -> 60 min -> end of track -> off.
export function cycleSleep() {
  const cur = state.sleep;
  if (cur === 'track') return set({ sleep: 0 });
  if (!cur) return set({ sleep: Date.now() + 15 * 60000 });
  const mins = Math.round((cur - Date.now()) / 60000);
  set({ sleep: mins < 15 ? Date.now() + 30 * 60000 : mins < 30 ? Date.now() + 45 * 60000 : mins < 45 ? Date.now() + 60 * 60000 : 'track' });
}

// Radio: when the queue is about to run out, append YouTube's Up Next for the last track.
let radioFor = '';
async function extendRadio() {
  const last = state.queue[state.queue.length - 1];
  if (!last || radioFor === last.id || state.repeat !== 'off') return;
  radioFor = last.id;
  set({ radio: true });
  try {
    const items = ((await engine.call<any[]>('upNext', last.id)) || []).filter(isPlayable).map(toTrack);
    const have = new Set(state.queue.map((t) => t.id));
    const add = items.filter((t) => !have.has(t.id)).slice(0, 20);
    if (add.length) set({ queue: [...state.queue, ...add] });
  } catch { radioFor = ''; } finally { set({ radio: false }); }
}

/** Shuffle what's left after the current track. */
export function shuffleRest() {
  spring();
  const head = state.queue.slice(0, state.index + 1), rest = state.queue.slice(state.index + 1);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  set({ queue: [...head, ...rest] });
  prefetch(state.index + 1);
}

// WORKAROUND(position-guard) — docs/WORKAROUNDS.md
// Position guard. When the audio route changes (AirPods out/in, CarPlay, speaker) iOS stops the
// engine before the native side reads the position, so it pauses/resumes from a stale spot, often
// 0:00. JS keeps the last good position and puts the track back there. Real seeks are marked.
let known: { id: string; pos: number; at: number; playing: boolean } | null = null;
let seekAt = 0, loadAt = 0;
function markSeek(pos: number) { seekAt = Date.now(); const t = current(); if (t) known = { id: t.id, pos, at: Date.now(), playing: state.playing }; }
function expected() {
  const t = current();
  if (!known || !t || known.id !== t.id) return -1;
  return known.pos + (known.playing ? ((Date.now() - known.at) / 1000) * (state.rate || 1) : 0);
}
// Nothing is remembered while a track is loading or just loaded: the pause/play events then belong to the
// switch (the old track's pause arrived after the index had moved, and the new track jumped to the old time).
function note(pos: number, playing: boolean) { if (state.loading || Date.now() - loadAt < 2500) { known = null; return; } const t = current(); if (t) known = { id: t.id, pos, at: Date.now(), playing }; }
/** Returns the position to use: the native one, or the remembered one if the native side lost it. */
function guard(pos: number): number {
  const exp = expected();
  if (exp > 5 && pos < exp - 4 && Date.now() - seekAt > 2000 && Date.now() - loadAt > 2500 && !state.loading) {
    record(`[player] position lost ${pos.toFixed(1)} s, back to ${exp.toFixed(1)} s`);
    void DripAudio.seek(exp).catch(() => {});
    return exp;
  }
  return pos;
}

DripAudio.addListener('onState', (e) => {
  if (e.state === 'playing') { const pos = guard(e.position); note(pos, true); set({ playing: true, position: pos, duration: e.duration || state.duration }); setTimeout(syncLock, 400); }
  else if (e.state === 'paused' || e.state === 'stopped') { const pos = guard(e.position); note(pos, false); set({ playing: false, position: pos }); }
  else if (e.state === 'ended') {
    // WORKAROUND(false-end) — docs/WORKAROUNDS.md
    // A real end is near the track's end. iOS also fires the "played back" callback when it stops the
    // engine (route change, session reset, app coming back): treated as an end, that skipped through
    // the queue on its own (bursts of downloads, BEAT analyses and CPU) and restarted tracks at 0:00.
    const exp = expected(), dur = e.duration || state.duration;
    if (!clipAudio && exp >= 0 && dur > 0 && exp < dur - 5) {
      record(`[player] false end at ${exp.toFixed(1)}/${dur.toFixed(0)} s, resuming`);
      const wasPlaying = !!known?.playing;
      void DripAudio.seek(exp).then(() => (wasPlaying ? DripAudio.play() : undefined)).catch(() => {});
      set({ position: exp });
      return;
    }
    if (state.sleep === 'track') { set({ sleep: 0, playing: false }); return; }
    if (state.repeat === 'one') { markSeek(0); void DripAudio.seek(0).then(() => DripAudio.play()); return; }
    set({ playing: false, position: e.duration }); void next(true);
  }
});
DripAudio.addListener('onRemote', (e) => {
  if (e.command === 'next') void next();
  else if (e.command === 'previous') void previous();
  else if (e.command === 'seek' && typeof e.position === 'number') markSeek(e.position);
});

// Position ticks for the UI (cheap sync call, only while playing).
let bgCount = 0, lockCount = 0;
// WORKAROUND(lock-sync) — docs/WORKAROUNDS.md
function syncLock() { try { DripAudio.setRate?.(state.rate)?.catch?.(() => {}); } catch { /* module missing */ } }
AppState.addEventListener('change', (st) => { if (st !== 'active' && state.playing) syncLock(); });
setInterval(() => {
  if (!state.playing) return;
  // In the background nothing is on screen (lock screen time comes from the native side): skip the UI update,
  // but read the position every 5 s for the listening history (it used to miss all background listening).
  if (AppState.currentState === 'active') { try { const p = guard(DripAudio.getPosition().position); note(p, true); set({ position: p }); maybePrefetch(p); } catch { /* module missing */ } }
  else if (++bgCount % 4 === 0) {
    try {
      const p = guard(DripAudio.getPosition().position); note(p, true); maybePrefetch(p);
      if (bgCount % 10 === 0) bgSubs.forEach((f) => f(p));
    } catch { /* module missing */ }
  }
  // Lock screen guard: something resets Now Playing to paused at a stale time while audio plays.
  // setRate with the same rate makes the native side rewrite elapsed time and rate (no audible change).
  if (++lockCount % 20 === 0) syncLock();
  if (typeof state.sleep === 'number' && state.sleep && Date.now() >= state.sleep) { set({ sleep: 0 }); void DripAudio.pause(); }
  if (state.index >= state.queue.length - 2 && state.repeat === 'off') void extendRadio();
}, 500);
