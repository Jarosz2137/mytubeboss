// Dripring player: a queue of Tracks played through the native engine (DripAudio).
// Sources only resolve audio to a local file; this file decides what plays when.
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { downloadTrack } from '../engine/download';
import { noteDownload } from '../store/downloads';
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
  repeat: 'off' | 'one';
};

let state: PlayerState = { queue: [], index: -1, playing: false, loading: false, position: 0, duration: 0, progress: 0, error: '', repeat: 'off' };
const subs = new Set<(s: PlayerState) => void>();
const set = (patch: Partial<PlayerState>) => { state = { ...state, ...patch }; subs.forEach((f) => f(state)); };
export const getState = () => state;
export const subscribe = (f: (s: PlayerState) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const current = () => state.queue[state.index];

let loadSeq = 0;

async function loadIndex(i: number, autoplay = true) {
  const t = state.queue[i];
  if (!t) return;
  const seq = ++loadSeq;
  set({ index: i, loading: true, playing: false, position: 0, duration: t.durationSec || 0, progress: 0, error: '' });
  try {
    const { file } = await downloadTrack(t.id, (b) => { if (seq === loadSeq) set({ progress: b }); });
    noteDownload(t, file);
    if (seq !== loadSeq) return; // user skipped meanwhile
    const duration = await DripAudio.load(file, { title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl });
    if (seq !== loadSeq) return;
    set({ duration, loading: false });
    if (autoplay) await DripAudio.play();
    prefetch(i + 1);
  } catch (e: any) {
    if (seq === loadSeq) set({ loading: false, error: e?.message || String(e) });
  }
}

// Download the next track in the background so the switch is instant.
function prefetch(i: number) {
  const t = state.queue[i];
  if (t) downloadTrack(t.id).then((d) => noteDownload(t, d.file)).catch(() => {});
}

export function playQueue(queue: Track[], start = 0) {
  set({ queue });
  return loadIndex(start);
}
export const toggle = () => (state.playing ? DripAudio.pause() : DripAudio.play());
export const next = () => (state.index + 1 < state.queue.length ? loadIndex(state.index + 1) : undefined);
export const previous = () => {
  if (state.position > 3 || state.index <= 0) return DripAudio.seek(0);
  return loadIndex(state.index - 1);
};
export const seek = (s: number) => DripAudio.seek(s);
export const toggleRepeat = () => set({ repeat: state.repeat === 'off' ? 'one' : 'off' });
/** Play this right after the current track. */
export function addNext(t: Track) {
  const q = state.queue.filter((x, i) => i <= state.index || x.id !== t.id);
  q.splice(state.index + 1, 0, t);
  set({ queue: q });
  prefetch(state.index + 1);
}
/** Add at the end of the queue. */
export function addLast(t: Track) {
  if (state.index < 0) { void playQueue([t], 0); return; }
  set({ queue: [...state.queue.filter((x, i) => i <= state.index || x.id !== t.id), t] });
}
/** Shuffle what's left after the current track. */
export function shuffleRest() {
  const head = state.queue.slice(0, state.index + 1), rest = state.queue.slice(state.index + 1);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  set({ queue: [...head, ...rest] });
  prefetch(state.index + 1);
}

DripAudio.addListener('onState', (e) => {
  if (e.state === 'playing') set({ playing: true, position: e.position, duration: e.duration || state.duration });
  else if (e.state === 'paused' || e.state === 'stopped') set({ playing: false, position: e.position });
  else if (e.state === 'ended') {
    if (state.repeat === 'one') { void DripAudio.seek(0).then(() => DripAudio.play()); return; }
    set({ playing: false, position: e.duration }); void next();
  }
});
DripAudio.addListener('onRemote', (e) => {
  if (e.command === 'next') void next();
  else if (e.command === 'previous') void previous();
});

// Position ticks for the UI (cheap sync call, only while playing).
setInterval(() => {
  if (!state.playing) return;
  try { const p = DripAudio.getPosition(); set({ position: p.position }); } catch { /* module missing */ }
}, 500);
