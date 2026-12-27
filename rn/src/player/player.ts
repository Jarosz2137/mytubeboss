// Dripring player: a queue of Tracks played through the native engine (DripAudio).
// Sources only resolve audio to a local file; this file decides what plays when.
import { AppState, LayoutAnimation, Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { cancelOthers, downloadTrack, dropHeads, sofar, takeHead } from '../engine/download';
import { engine } from '../engine/engine';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { noteDownload } from '../store/downloads';
import { record } from '../store/log';
import { noArtist } from '../lib/listens';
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
  station: string; // name of the radio station this queue is, '' = an ordinary queue
  joined: string; // id of the track the radio was entered in the middle of
  sliding: boolean; // a transition is about to hand the screen over to the next track: the covers slide
};

// Beat starts switched off every time, on purpose (25.12.2026): should it freeze an old phone, a restart gets out of it.
let state: PlayerState = { queue: [], index: -1, playing: false, loading: false, position: 0, duration: 0, progress: 0, error: '', repeat: 'off', shuffle: false, sleep: 0, radio: false, rate: 1, beat: false, mode: 'audio', station: '', joined: '', sliding: false };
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
  aim.until = 0;
  dropHold();
  if (partial) { partial = null; dropHeads(); }
  set({ index: i, loading: true, playing: false, position: 0, duration: t.durationSec || 0, progress: 0, error: '' });
  void (DripAudio.hold ? DripAudio.hold() : DripAudio.pause()).catch(() => {});
  if (loadTimer) clearTimeout(loadTimer);
  return new Promise((resolve) => {
    if (!delay) { void run(t, i, seq, autoplay).finally(resolve); return; }
    loadTimer = setTimeout(() => { loadTimer = null; void run(t, i, seq, autoplay).finally(resolve); }, delay);
  });
}

async function run(t: Track, i: number, seq: number, autoplay: boolean, again = false): Promise<void> {
  if (seq !== loadSeq) return;
  cancelOthers([t.id]);
  if (noArtist(t.artist)) fillArtist(t);
  try {
    const whole = downloadTrack(t.id, (b) => { if (seq === loadSeq) set({ progress: b }); });
    if (await startHead(t, i, seq, autoplay, whole)) return;
    const { file } = await whole;
    if (seq !== loadSeq) return;
    noteDownload(t, file, state.queue.slice(Math.max(0, i - 1), i + 3).map((x) => x.id));
    if (seq !== loadSeq) return; // user skipped meanwhile
    const duration = await DripAudio.load(file, metaOf(t));
    if (seq !== loadSeq) return;
    // Tuning in to the radio: the song is already playing somewhere in its middle.
    const at = enter?.id === t.id && duration - enter.at > 10 ? enter.at : 0;
    enter = null; failed = 0;
    if (at) { await DripAudio.seek(at); if (seq !== loadSeq) return; }
    set({ duration, loading: false, position: at, joined: at ? t.id : '' });
    if (autoplay) await DripAudio.play();
    // The next track downloads once this one has played 5 s (or is near its end): a track you stay on
    // has its successor ready long before the switch; one skipped within 5 s starts nothing.
  } catch (e: any) {
    if (seq !== loadSeq) return;
    record(`[player] error ${t.id}: ${e?.message || e}`, true);
    // A lost connection or a refused session is often gone a moment later: one more try before giving up.
    if (!again) { await new Promise((r) => setTimeout(r, 2000)); if (seq === loadSeq) return run(t, i, seq, autoplay, true); return; }
    set({ loading: false, error: e?.message || String(e) });
    // Nobody can skip on the radio: a song that won't play is passed over by itself, a few in a row at most.
    if (live() && ++failed <= 4) { await new Promise((r) => setTimeout(r, 800)); if (seq === loadSeq && live()) void next(true); }
  }
}

// A long mix (over 10 min) is played from its first minute and a half, while the rest downloads. The engine plays
// files, so it gets a longer copy each time the one it has runs short, and the whole one as soon as that is there:
// a crossfade of the song into itself at the same second, too short to hear.
let partial: { t: Track; seq: number; end: number; total: number; whole: string; err: any; busy: boolean } | null = null;
const HEAD = 90; // s
const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Clips have their covers made on the phone (store/covers.ts). */
let coverOf = (uri?: string): string | undefined => uri;
export const setCoverOf = (f: typeof coverOf) => { coverOf = f; };
export const metaOf = (t: Track) => ({ title: t.title, artist: byline(t), album: t.album, artwork: coverOf(t.artworkUrl) });
/** True when the song has been started (or skipped meanwhile); false = it is to be waited for as usual. */
async function startHead(t: Track, i: number, seq: number, autoplay: boolean, whole: Promise<{ file: string }>): Promise<boolean> {
  if (enter?.id === t.id && enter.at > 5) return false; // the radio enters in the middle: only the whole file has it
  let done = false;
  whole.then(() => { done = true; }, () => { done = true; });
  await nap(0);
  while (!done && seq === loadSeq && (sofar(t.id)?.until || 0) < HEAD) await nap(120);
  if (seq !== loadSeq) return true;
  const total = sofar(t.id)?.total || 0, head = done ? null : takeHead(t.id);
  if (!head) return false;
  let d = 0;
  try { d = await DripAudio.load(head.file, metaOf(t)); } catch (e: any) { record(`[player] head ${t.id}: ${e?.message || e}`, true); return false; }
  if (seq !== loadSeq) return true;
  // The engine sees another length than what was cut: not to be trusted, wait for the whole one.
  if (Math.abs(d - head.until) > 6) { record(`[player] head ${t.id}: ${d.toFixed(0)} s instead of ${head.until.toFixed(0)}`, true); return false; }
  const p = partial = { t, seq, end: d, total, whole: '', err: null as any, busy: false };
  record(`[player] ${t.id} starts with ${d.toFixed(0)} of ${total.toFixed(0)} s`);
  enter = null; failed = 0;
  set({ duration: total, loading: false, position: 0, joined: '' });
  whole.then(async ({ file }) => {
    noteDownload(t, file, state.queue.slice(Math.max(0, i - 1), i + 3).map((x) => x.id));
    await (DripAudio as any).prepare(file).catch(() => {});
    p.whole = file;
  }).catch((e) => { p.err = e; });
  if (autoplay) await DripAudio.play();
  return true;
}
/** Asked twice a second: is there a longer copy to go over to? */
async function grow(pos: number) {
  const p = partial;
  if (!p || p.busy || p.seq !== loadSeq || !state.playing || state.loading || !DripAudio.crossTo || p.end - pos < 1.5) return;
  const more = !p.whole && p.end - pos < 20 && (sofar(p.t.id)?.until || 0) > p.end + 30;
  if (!(p.whole && pos > 2) && !more) return;
  p.busy = true;
  try {
    const cut = p.whole ? null : takeHead(p.t.id), file = p.whole || cut?.file;
    if (!file) return;
    if (cut) await (DripAudio as any).prepare(file);
    if (partial !== p || p.seq !== loadSeq || !state.playing) return;
    const at = DripAudio.getPosition().position + .6;
    if (at > p.end - .3) return; // too late: its end takes care of it
    const d = await DripAudio.crossTo(file, metaOf(p.t), { at, startAt: at, seconds: .06, tempo: 1, glide: 0, swapBass: 0 });
    if (!d || partial !== p) return; // paused or moved in that moment: asked again
    if (cut) p.end = d; else { partial = null; set({ duration: d }); }
    record(`[player] ${p.t.id} goes on with ${cut ? `${d.toFixed(0)} s` : 'the whole file'}`);
    setTimeout(() => dropHeads(cut ? file : ''), 1500);
  } catch (e: any) { record(`[player] longer copy: ${e?.message || e}`, true); } finally { p.busy = false; }
}
/** To a place that may not be there yet: waits for it, then goes on from it. */
async function reach(s: number, play: boolean) {
  const p = partial, seq = loadSeq;
  if (!p) return;
  p.busy = true;
  set({ loading: true, playing: false, position: s });
  void (DripAudio.hold ? DripAudio.hold() : DripAudio.pause()).catch(() => {});
  const gone = () => partial !== p || seq !== loadSeq;
  try {
    while (!gone() && !p.whole && !p.err && (sofar(p.t.id)?.until || 0) < Math.min(s + 30, p.total - 5)) await nap(150);
    if (gone()) return;
    let cut = p.whole || p.err ? null : takeHead(p.t.id);
    while (!cut && !gone() && !p.whole && !p.err) { await nap(150); }
    if (gone()) return;
    if (!cut && !p.whole) throw p.err;
    const d = await DripAudio.load(cut?.file || p.whole, metaOf(p.t));
    if (gone()) return;
    const to = Math.min(s, d - 1);
    await DripAudio.seek(to);
    if (gone()) return;
    if (cut) p.end = d; else partial = null;
    set({ loading: false, position: to, duration: cut ? p.total : d });
    if (play) await DripAudio.play();
    dropHeads(cut?.file || '');
  } catch (e: any) {
    if (gone()) return;
    partial = null;
    record(`[player] rest of ${p.t.id}: ${e?.message || e}`, true);
    set({ loading: false, error: e?.message || String(e) });
    if (live()) void next(true);
  } finally { p.busy = false; }
}

// Tracks from some radio/related lists come without an artist: look it up once and fill it in.
function fillArtist(t: Track) {
  authorOf(t.id).then((artist: string) => {
    if (!artist) return;
    const queue = state.queue.map((x) => (x.id === t.id && noArtist(x.artist) ? { ...x, artist } : x));
    set({ queue });
  }).catch(() => {});
}

// Download the next track in the background so the switch is instant.
let prefetchedAfter = '';
let ready = { id: '', file: '' }; // the next track, downloaded and prepared
function maybePrefetch(pos: number) {
  const t = current();
  if (!t || prefetchedAfter === t.id || state.loading || partial) return;
  if (pos >= 5 || (state.duration > 0 && state.duration - pos < 25)) { prefetchedAfter = t.id; prefetch(state.index + 1); }
}
function prefetch(i: number, tries = 0) {
  const t = state.queue[i], now = current()?.id;
  if (!t) return;
  coverOf(t.artworkUrl);
  downloadTrack(t.id).then((d) => {
    noteDownload(t, d.file);
    // and get it ready to play (newer IPAs re-wrap SABR's fragmented MP4 here, not at the switch)
    const got = () => { ready = { id: t.id, file: d.file }; };
    if (typeof (DripAudio as any).prepare === 'function') void (DripAudio as any).prepare(d.file).then(got, () => {}); else got();
  }).catch(() => {
    // One failed try left the whole download for the moment of the switch. Again, while the same song plays.
    if (tries < 3) setTimeout(() => { if (current()?.id === now && state.queue[i]?.id === t.id) prefetch(i, tries + 1); }, 8000 * (tries + 1));
  });
}

// Transitions: shortly before the current track's end the engine is told to fade into the next one (store/mix.ts
// says when and how). If anything is not ready, nothing is planned and the switch goes the ordinary way.
type Plan = import('../../modules/drip-audio/src/DripAudio.types').CrossPlan & { speed: number; how: string };
let mixer: ((cur: Track, next: Track, duration: number, position: number) => Plan | null) | null = null;
export const setMixer = (f: typeof mixer) => { mixer = f; };
let crossing: { id: string; from: string; at: number; seconds: number; speed: number; how: string } | null = null;
let crossFailed = -1; // loadSeq of the track whose fade broke: not asked again and again
function maybeCross(pos: number) {
  const cur = current();
  const i = state.index + 1 < state.queue.length ? state.index + 1 : state.repeat === 'all' ? 0 : -1;
  const next = state.queue[i];
  if (partial || !mixer || !DripAudio.crossTo || crossing || hold || crossFailed === loadSeq || !cur || !next || next.id === cur.id) return;
  if (state.loading || !state.playing || state.mode !== 'audio' || state.repeat === 'one' || state.sleep === 'track') return;
  if (ready.id !== next.id) return;
  const plan = mixer(cur, next, state.duration, pos);
  // Asked for in the last 1.5 s, so a change of the queue a moment earlier still counts. A seek into the last
  // seconds leaves less than half a fade: then the ordinary switch.
  if (!plan) return;
  const left = (plan.at - pos) / plan.speed;
  if (left > 1.5 || left < -plan.seconds / 2) return;
  const { speed, how, ...o } = plan, seq = loadSeq;
  if (left < 0) o.seconds += left * 2; // starting late: the middle of the fade stays at the end of the song
  crossing = { id: next.id, from: cur.id, at: Math.max(plan.at, pos), seconds: o.seconds, speed, how };
  DripAudio.crossTo(ready.file, metaOf(next), o)
    .catch(() => { crossFailed = seq; }) // 0 = paused or moved in the last moment: may be asked again
    .finally(() => { setTimeout(() => { crossing = null; }, 300); });
}
// While two tracks sound at once the screen stays with the old one: its time runs on, then halfway through the
// fade the covers slide and the new one takes over. (Switching at the start of the fade looked like the song was
// cut off 10 s early and the next one had skipped its beginning.) The engine is on the new track all along.
let hold: { id: string; pos: number; at: number; speed: number; timers: ReturnType<typeof setTimeout>[] } | null = null;
const SLIDE = 520;
function dropHold() { hold?.timers.forEach(clearTimeout); hold = null; if (state.sliding) set({ sliding: false }); }
/** The track being played by the engine (during a transition: already the next one). */
export const sounding = () => (hold ? state.queue.find((x) => x.id === hold!.id) : undefined) || current();
const enginePos = () => (hold ? Math.min(state.duration, hold.pos + (Date.now() - hold.at) / 1000 * hold.speed) : DripAudio.getPosition().position);
/** Where the song on the screen is right now, asked from the engine. */
export const position = () => enginePos();
function takeOver() {
  const h = hold;
  if (!h) return;
  h.timers.forEach(clearTimeout);
  hold = null;
  let i = state.queue.findIndex((x, j) => j > state.index && x.id === h.id);
  if (i < 0) i = state.queue.findIndex((x) => x.id === h.id);
  if (i < 0) { set({ sliding: false }); return; }
  let g = { position: 0, duration: 0, playing: 1 };
  try { g = DripAudio.getPosition(); } catch { /* */ }
  set({ index: i, playing: !!g.playing, loading: false, position: g.position, duration: g.duration || state.queue[i].durationSec || 0, error: '', sliding: false });
  if (noArtist(state.queue[i].artist)) fillArtist(state.queue[i]);
}
function crossed(position: number) {
  const c = crossing;
  if (!c || state.loading) return;
  loadSeq++;
  aim.until = 0;
  dropHold();
  const half = c.seconds * 500, slideAt = Math.max(0, half - SLIDE);
  hold = { id: c.id, pos: c.at, at: Date.now(), speed: c.speed, timers: [setTimeout(() => set({ sliding: true }), slideAt), setTimeout(takeOver, slideAt + SLIDE)] };
  record(`[player] mix ${c.from} -> ${c.id} ${c.how} ${c.seconds.toFixed(1)} s, starts at ${position.toFixed(1)}`);
}

let failed = 0;
/** Second line on the lock screen: on the radio with the station, which is why skipping does nothing there. */
const byline = (t: Track) => [noArtist(t.artist) ? '' : t.artist, state.station].filter(Boolean).join(' · ');
let enter: { id: string; at: number } | null = null;
/** The song tapped is the one already on (or on its way in): it goes on where it is, only resumed when paused.
 *  Loading it again threw it back to its start, and with a few taps in a row made it wait as well. */
function alreadyOn(id: string) {
  if (hold?.id === id) takeOver();
  if (current()?.id !== id || hold || state.error) return false;
  return state.loading || state.duration > 0;
}
function goOn(): Promise<void> {
  if (state.loading || state.playing) return Promise.resolve();
  const over = state.duration > 0 && state.position >= state.duration - 1;
  return (async () => { if (over) await DripAudio.seek(0); await DripAudio.play(); })().catch(() => {});
}
export function playQueue(queue: Track[], start = 0, radio?: { station: string; at: number }) {
  if (!radio && queue[start] && alreadyOn(queue[start].id)) {
    // A transition about to start brings in the next song of the old queue: it stays next.
    const inc = crossing && state.queue[state.index + 1];
    const q = inc && queue[start + 1]?.id !== inc.id ? [...queue.slice(0, start + 1), inc, ...queue.slice(start + 1).filter((t) => t.id !== inc.id)] : queue;
    const was = state.queue[state.index + 1]?.id;
    set({ queue: q, index: start, station: '', joined: '' });
    if (!state.loading && q[start + 1] && q[start + 1].id !== was) prefetch(start + 1);
    return goOn();
  }
  enter = radio && queue[start] ? { id: queue[start].id, at: radio.at } : null;
  state = { ...state, station: radio?.station || '', ...(radio ? { shuffle: false, repeat: 'off' as const } : null) };
  if (!queue[start]) { set({ queue }); return loadIndex(start); }
  // The queue and its index reach subscribers together (in loadIndex). Announced apart, they saw the new
  // queue at the old index as an already loaded track: with the same index (a song from Home after another
  // one) Beat analysed it before its file existed and then never again, so the song had no beat.
  state = { ...state, queue };
  return loadIndex(start);
}
/** The radio went on while it was paused: true = store/radio.ts tuned in to what is on now. */
let stationBack: (() => Promise<boolean> | null) | null = null;
export const setStationBack = (f: typeof stationBack) => { stationBack = f; };
/** The station is still on the same song: go to where it is by now. False when that can't be done on the spot. */
export async function catchUp(at: number): Promise<boolean> {
  if (!live() || hold || partial || state.error || !(at < state.duration - 1)) return false;
  aimAt(at);
  await DripAudio.seek(at);
  await DripAudio.play();
  return true;
}
let tuning = false;
export const toggle = (): Promise<unknown> => {
  if (tuning) return Promise.resolve();
  if (state.playing) return DripAudio.pause();
  const back = live() && !state.loading && !state.error ? stationBack?.() : null;
  if (!back) return DripAudio.play();
  const seq = loadSeq;
  tuning = true;
  set({ loading: true }); // a new programme can take a few seconds to put together
  // It could not (no network): the song that was paused goes on.
  return back.catch(() => false).then((ok) => { tuning = false; if (seq !== loadSeq) return; set({ loading: false }); if (!ok) return DripAudio.play(); });
};
/** The radio plays what it plays: no skipping, no choosing, no winding, wherever the command comes from. */
export const live = () => !!state.station;
export const next = async (natural = false) => {
  if (live() && !natural) return;
  if (hold) return takeOver(); // the next one is already playing
  if (state.index + 1 < state.queue.length) return loadIndex(state.index + 1, true, natural);
  if (state.repeat === 'all' && state.queue.length) return loadIndex(0, true, natural);
  await extendRadio();
  if (state.index + 1 < state.queue.length) return loadIndex(state.index + 1, true, natural);
};
export const jump = (i: number) => (state.queue[i] && (i === state.index || hold?.id === state.queue[i].id) && alreadyOn(state.queue[i].id) ? goOn() : live() ? Promise.resolve() : loadIndex(i));
export const previous = (): Promise<void> => {
  if (live()) return Promise.resolve();
  if (hold) { takeOver(); return seek(0); }
  if (state.position > 3 || state.index <= 0) return seek(0);
  return loadIndex(state.index - 1);
};
// A seek shows at once: the target is the position until the engine reports one near it. Before, the bar went
// back to the old place on release and jumped to the new one half a second later.
let aim = { to: 0, until: 0 };
const settled = (p: number) => {
  if (Date.now() > aim.until) return p;
  if (Math.abs(p - aim.to) < 1.5) { aim.until = 0; return p; }
  return aim.to;
};
const aimAt = (s: number) => {
  aim = { to: Math.max(0, state.duration > 0 ? Math.min(s, state.duration) : s), until: Date.now() + 800 };
  set({ position: aim.to });
  // The lock screen gets its time in the moment of the seek, when the engine may still report the old place:
  // written once more after it settled (setRate rewrites the time and play state).
  if (Platform.OS === 'ios') setTimeout(() => { void DripAudio.setRate?.(state.rate || 1)?.catch?.(() => {}); }, 350);
};
/** Leaves the radio for the song that is on, from its start. */
export const fromStart = () => { set({ joined: '', station: '' }); return seek(0); };
export const seek = (s: number): Promise<void> => {
  if (live()) return Promise.resolve();
  if (hold) { takeOver(); return Promise.resolve(); }
  if (state.loading || !current()) return Promise.resolve(); // the engine still holds the previous track
  if (partial && s > partial.end - 2) { if (!partial.busy) void reach(Math.min(s, partial.total - 1), state.playing); return Promise.resolve(); }
  aimAt(s);
  return DripAudio.seek(aim.to);
};
export const toggleRepeat = () => live() ? undefined : set({ repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off' });
/** Play this right after the current track. */
// Queue edits made by the user spring into place in the open queue list (one layout animation, no timer).
const spring = () => { try { LayoutAnimation.configureNext({ ...LayoutAnimation.Presets.spring, duration: 380 }); } catch { /* */ } };
export function addNext(t: Track) {
  spring();
  if (live()) set({ station: '', joined: '' }); // a song of your own choice: an ordinary queue from here
  const q = state.queue.filter((x, i) => i <= state.index || x.id !== t.id);
  q.splice(state.index + 1, 0, t);
  set({ queue: q });
  prefetch(state.index + 1);
}
/** Add at the end of the queue. */
export function addLast(t: Track) {
  spring();
  if (state.index < 0) { void playQueue([t], 0); return; }
  if (live()) set({ station: '', joined: '' });
  set({ queue: [...state.queue.filter((x, i) => i <= state.index || x.id !== t.id), t] });
}
// Songs ahead can be moved and thrown out; not the ones played already, nor the one a transition is bringing in.
const ahead = (i: number, id: string) => !live() && i > state.index && state.queue[i]?.id === id && id !== hold?.id && !(crossing && i === state.index + 1);
function changeRest(q: Track[]) {
  const was = state.queue[state.index + 1]?.id;
  set({ queue: q });
  if (q[state.index + 1]?.id !== was) prefetch(state.index + 1);
}
export function removeFromQueue(i: number, id: string) {
  if (!ahead(i, id)) return false;
  changeRest(state.queue.filter((_, j) => j !== i));
  return true;
}
export function moveInQueue(i: number, to: number, id: string) {
  if (i === to || !ahead(i, id) || !state.queue[to] || !ahead(to, state.queue[to].id)) return false;
  const q = [...state.queue];
  q.splice(to, 0, ...q.splice(i, 1));
  changeRest(q);
  return true;
}
// Shuffle toggle like Boss: on = shuffle what's after the current track, off = original order back.
let unshuffled: Track[] | null = null;
export function toggleShuffle() {
  if (live()) return;
  spring();
  if (state.shuffle) {
    const cur = state.queue[state.index];
    // The old order, without what was thrown out since and with what was added.
    const has = (l: Track[], t: Track) => l.some((x) => x.id === t.id), was = unshuffled || state.queue;
    const q = [...was.filter((t) => has(state.queue, t)), ...state.queue.filter((t) => !has(was, t))];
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

export const setSleep = (sleep: number | 'track') => set({ sleep });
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
/** What a station plays when its queue runs out (store/radio.ts). */
let stationMore: ((have: Set<string>) => Promise<Track[]>) | null = null;
export const setStationMore = (f: typeof stationMore) => { stationMore = f; };
export async function extendRadio(asked = false) {
  const last = state.queue[state.queue.length - 1];
  if (!last || radioFor === last.id || (state.repeat !== 'off' && !asked)) return;
  radioFor = last.id;
  set({ radio: true });
  try {
    const have = new Set(state.queue.map((t) => t.id)), was = state.station;
    let items = was && stationMore ? await stationMore(have).catch(() => [] as Track[]) : [];
    if (!items.length) items = ((await engine.call<any[]>('upNext', last.id)) || []).filter(isPlayable).map(toTrack);
    if (state.queue[state.queue.length - 1]?.id !== last.id) { radioFor = ''; return; } // another queue meanwhile
    const add = items.filter((t) => !have.has(t.id)).slice(0, 20);
    if (add.length) set({ queue: [...state.queue, ...add] });
  } catch { radioFor = ''; } finally { set({ radio: false }); }
}

/** Put these tracks (by id) right after the current one, in this order; anything else ahead follows as it was. */
export function reorderRest(ids: string[]) {
  spring();
  const head = state.queue.slice(0, state.index + 1), rest = state.queue.slice(state.index + 1);
  const first: Track[] = [];
  for (const id of ids) { const i = rest.findIndex((t) => t.id === id); if (i >= 0) first.push(rest.splice(i, 1)[0]); }
  set({ queue: [...head, ...first, ...rest] });
  prefetch(state.index + 1);
}
/** Shuffle what's left after the current track. */
export function shuffleRest() {
  spring();
  const head = state.queue.slice(0, state.index + 1), rest = state.queue.slice(state.index + 1);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  set({ queue: [...head, ...rest] });
  prefetch(state.index + 1);
}

/** Write the track, time and play state to the lock screen again (setRate carries the time and state). */
export function restoreLockScreen() {
  const t = sounding();
  if (!t || state.loading) return;
  DripAudio.setNowPlaying(metaOf(t))
    .then(() => DripAudio.setRate?.(state.rate || 1)).catch(() => {});
}
// WORKAROUND(lock-paused): the native side rewrites the lock screen only while music plays, so one lost
// while paused stayed lost. Rewritten on every return to the app; remove once the ipa-next build (which
// does it natively, also in the background) is the one in use.
if (Platform.OS === 'ios') AppState.addEventListener('change', (s) => { if (s === 'active') setTimeout(restoreLockScreen, 300); });
// A call or another app's sound pauses us; when iOS says we may go on and we were playing, go on.
let pausedAtMs = 0, resumeAfterCall = false;

DripAudio.addListener('onState', (e) => {
  // Play, pause or a jump in the middle of a transition: the engine drops the old track, so does the screen.
  if (hold && (e.state === 'playing' || e.state === 'paused' || e.state === 'ended')) takeOver();
  if (e.state === 'playing') set({ playing: true, position: settled(e.position), duration: partial ? partial.total : e.duration || state.duration });
  else if (e.state === 'paused' || e.state === 'stopped') { pausedAtMs = Date.now(); set({ playing: false, position: settled(e.position) }); }
  else if (e.state === 'crossed') crossed(e.position);
  else if (e.state === 'ended') {
    if (partial) { void reach(e.duration, true); return; } // only the end of the copy: the rest is on its way
    if (state.sleep === 'track') { set({ sleep: 0, playing: false }); return; }
    if (state.repeat === 'one') { void DripAudio.seek(0).then(() => DripAudio.play()); return; }
    set({ playing: false, position: e.duration }); void next(true);
  }
});
DripAudio.addListener('onRemote', (e) => {
  if (e.command === 'next') void next();
  else if (e.command === 'previous') void previous();
  else if (e.command === 'seek') aimAt(e.position ?? state.position);
  else if (e.command === 'interrupted') resumeAfterCall = Date.now() - pausedAtMs < 700; // the pause it caused, not an older one
  else if (e.command === 'resumeAllowed' && resumeAfterCall) { resumeAfterCall = false; if (!state.playing && !state.loading) void DripAudio.play().catch(() => {}); }
});

// Position ticks for the UI (cheap sync call, only while playing).
let bgCount = 0, off = 0;
// The engine is the truth: play or pause from headphones or the lock screen can happen while JS sleeps, and a
// missed event left the app showing the opposite until the next tap (nothing asked while it thought "paused").
function syncPlaying() {
  if (AppState.currentState !== 'active' || !current() || state.loading) { off = 0; return; }
  let real = state.playing;
  try { real = !!DripAudio.getPosition().playing; } catch { return; }
  off = real === state.playing ? 0 : off + 1;
  if (off >= 2) { off = 0; record(`[player] state corrected: ${real ? 'playing' : 'paused'}`); set({ playing: real }); } // twice in a row (1 s): not a seek or a start in progress
}
setInterval(() => {
  syncPlaying();
  if (!state.playing) return;
  // In the background nothing is on screen (lock screen time comes from the native side): skip the UI update,
  // but read the position every 5 s for the listening history (it used to miss all background listening).
  if (AppState.currentState === 'active') { try { const p = hold ? enginePos() : settled(enginePos()); set({ position: p }); maybePrefetch(p); maybeCross(p); if (partial) void grow(p); } catch { /* module missing */ } }
  // The position is kept without telling anyone (nothing is drawn): left at its old value, the next change of anything
  // else handed out a time from the start of the song, and the history took it for a new play.
  else if (++bgCount % 10 === 0 || (mixer && DripAudio.crossTo && ready.id) || partial) {
    try { const p = enginePos(); maybeCross(p); if (partial) void grow(p); if (bgCount % 10 === 0) { state = { ...state, position: p }; maybePrefetch(p); bgSubs.forEach((f) => f(p)); } } catch { /* module missing */ }
  }
  if (typeof state.sleep === 'number' && state.sleep && Date.now() >= state.sleep) { set({ sleep: 0 }); void DripAudio.pause(); }
  if (state.index >= state.queue.length - 2 && state.repeat === 'off') void extendRadio();
}, 500);

// The lock screen drops its skip buttons and the bar while the radio is on (needs the next IPA).
let toldLive = false;
subscribe((s) => { const on = !!s.station; if (on !== toldLive) { toldLive = on; try { DripAudio.setLive?.(on); } catch { /* */ } } });
