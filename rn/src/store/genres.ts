// Songs of each genre (from YouTube's playlists of it, refreshed weekly) and what they teach: which artist plays what.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { engine } from '../engine/engine';
import { MINE, STATIONS, airs, learn, stationOf, unpack } from '../lib/genres';
import { mainArtist, noArtist, songKey } from '../lib/listens';
import type { Track } from '../sources/MusicSource';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { jsonFile } from './jsonFile';
import { record } from './log';

type Pool = { at: number; tracks: Track[] };
const WEEK = 7 * 864e5, MOST = 160;
const files = new Map<string, ReturnType<typeof jsonFile<Pool>>>();
const file = (id: string) => { let f = files.get(id); if (!f) files.set(id, f = jsonFile<Pool>(`genre_${id}.json`, { at: 0, tracks: [] })); return f; };
// Small and always at hand: artists of every pool. The pools themselves are read only by the station that plays.
const known = jsonFile<{ artists: Record<string, string[]>; at: Record<string, number> }>('genres.json', { artists: {}, at: {} });
export const artistKey = (s: string) => mainArtist(s).toLocaleLowerCase();
let map: Record<string, string> | null = null;
export const genreOf = (subtitle: string): string | null => (map ||= learn(known.get().artists))[artistKey(subtitle)] || null;

const slim = (t: Track): Track => ({ id: t.id, title: t.title, artist: t.artist, artworkUrl: t.artworkUrl, durationSec: t.durationSec, artistId: t.artistId, source: 'youtube', kind: 'song' });
async function fetchPool(id: string): Promise<Track[]> {
  const st = stationOf(id)!, lists: { id: string; ours: boolean }[] = (st.lists || []).map((x) => ({ id: x, ours: true })), loose: Track[] = [];
  for (const q of st.ask) {
    const secs = await engine.call<{ title: string; items: any[] }[]>('search', q).catch(() => []);
    for (const s of secs || []) for (const x of s.items || []) {
      if (st.only && !st.only.test(String(x.title || ''))) continue;
      if (isPlayable(x)) loose.push(toTrack(x));
      else if (/^(VL)?(RDCLAK|PL)/.test(String(x.id || ''))) lists.push({ id: x.id, ours: /RDCLAK/.test(x.id) });
    }
  }
  // YouTube's own playlists first: people's have anything in them.
  const seen = new Set<string>(), pick = lists.sort((a, b) => Number(b.ours) - Number(a.ours)).filter((l) => !seen.has(l.id) && seen.add(l.id)).slice(0, 4);
  const got = await Promise.all(pick.map((l) => engine.call<{ tracks: any[] }>('playlist', l.id).catch(() => null)));
  const all = got.map((p) => (p?.tracks || []).filter(isPlayable).map(toTrack));
  const keys = new Set<string>(), per = new Map<string, number>(), out: Track[] = [];
  const add = (raw?: Track) => {
    const t = raw && unpack(raw);
    if (!t || out.length >= MOST || !airs(t) || noArtist(t.artist)) return;
    const k = songKey({ id: t.id, title: t.title, subtitle: t.artist }), a = artistKey(t.artist);
    if (keys.has(k) || (per.get(a) || 0) >= 8) return;
    keys.add(k); per.set(a, (per.get(a) || 0) + 1); out.push(slim(t));
  };
  // One from each in turn, so no playlist fills the pool alone.
  for (let i = 0; i < 120; i++) for (const l of all) add(l[i]);
  if (out.length < 30) loose.forEach(add);
  record(`[genre] ${id}: ${pick.length} playlists (${pick.filter((p) => p.ours).length} by YouTube), ${out.length} songs`);
  return out;
}
const jobs = new Map<string, Promise<Track[]>>();
/** The songs of a genre; an old pool is used at once and renewed behind. */
export function poolOf(id: string): Promise<Track[]> {
  const f = file(id), have = f.get(), fresh = Date.now() - have.at < WEEK;
  if (have.tracks.length >= 20 && fresh) return Promise.resolve(have.tracks);
  let job = jobs.get(id);
  if (!job) {
    job = fetchPool(id).then((tracks) => {
      if (tracks.length < 12) return have.tracks;
      f.set({ at: Date.now(), tracks });
      const k = known.get();
      known.set({ artists: { ...k.artists, [id]: tracks.map((t) => artistKey(t.artist)) }, at: { ...k.at, [id]: Date.now() } });
      map = null; tell();
      return tracks;
    }).finally(() => { jobs.delete(id); });
    jobs.set(id, job);
  }
  return have.tracks.length >= 20 ? Promise.resolve(have.tracks) : job;
}

const ALL = STATIONS.filter((s) => s.id !== MINE);
let state = { done: ALL.filter((s) => known.get().at[s.id]).length, of: ALL.length, busy: false };
const subs = new Set<() => void>();
function tell(busy = state.busy) { state = { done: ALL.filter((s) => known.get().at[s.id]).length, of: ALL.length, busy }; subs.forEach((f) => f()); }
export const useGenres = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
/** Goes through the genres not known yet (or a week old), one at a time, while the app is on the screen. */
export async function learnGenres() {
  if (state.busy) return;
  const todo = ALL.filter((s) => Date.now() - (known.get().at[s.id] || 0) > WEEK);
  if (!todo.length) return;
  tell(true);
  try {
    for (const s of todo) {
      if (AppState.currentState !== 'active') break;
      await poolOf(s.id).catch(() => []);
      await new Promise((r) => setTimeout(r, 1200));
    }
  } finally { tell(false); }
}
