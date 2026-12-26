// Songs of each genre (from YouTube's playlists of it, refreshed weekly) and what they teach: which artist plays what.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { engine } from '../engine/engine';
import { byTitle, fits, sift, KNOWN, MINE, OTHER, STATIONS, airs, learn, saidIn, slowedIn, stationOf, unpack, vote } from '../lib/genres';
import { listens, mainArtist, noArtist, songKey } from '../lib/listens';
import type { Track } from '../sources/MusicSource';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { readHistory } from './history';
import { jsonFile } from './jsonFile';
import { record } from './log';

type Pool = { at: number; tracks: Track[]; v?: number };
export { OTHER };
export const V = 10; // 5: only playlists that prove their genre; 4: Vaper126 and Casual whole; 3: Inicjał D by the title only; 2: artists learned from whole playlists, not only from the songs kept
const WEEK = 7 * 864e5, MOST = 160;
const files = new Map<string, ReturnType<typeof jsonFile<Pool>>>();
const file = (id: string) => { let f = files.get(id); if (!f) files.set(id, f = jsonFile<Pool>(`genre_${id}.json`, { at: 0, tracks: [] })); return f; };
// Small and always at hand: artists of every pool. The pools themselves are read only by the station that plays.
// `near`: artists of yours that no playlist had, placed by the songs around theirs ('' = asked, no answer).
const known = jsonFile<{ artists: Record<string, string[]>; at: Record<string, number>; v?: number; near?: Record<string, { g: string; at: number }>; told?: Record<string, string> }>('genres.json', { artists: {}, at: {} });
export const artistKey = (s: string) => mainArtist(s).toLocaleLowerCase();
let map: Record<string, string> | null = null, guess: Record<string, string> | null = null;
// The dictionary shared by everybody (shared/genres.json in the repo): an artist named once is known on every phone.
const SHARED = 'https://raw.githubusercontent.com/Jarosz2137/mytubeboss/main/shared/genres.json';
const shared = jsonFile<{ at: number; artists: Record<string, string> }>('genres_shared.json', { at: 0, artists: {} });
const VALID = new Set([...STATIONS.map((s) => s.id).filter((x) => x !== MINE && !byTitle(x)), OTHER]);
export async function syncShared(force = false) {
  if (!force && Date.now() - shared.get().at < 864e5) return;
  try {
    const r = await fetch(`${SHARED}?t=${Math.floor(Date.now() / 6e5)}`);
    const j = r.ok ? await r.json() : null;
    if (j?.v !== 1 || !j.artists || typeof j.artists !== 'object') return;
    shared.set({ at: Date.now(), artists: Object.fromEntries(Object.entries(j.artists as Record<string, string>).filter(([a, g]) => a && VALID.has(g))) });
    tell();
  } catch { /* no network: the copy on the phone stays */ }
}
setTimeout(() => void syncShared(), 9000);

/** You said so, then the shared dictionary and well-known names, then the playlists. */
const direct = (a: string) => known.get().told?.[a] || shared.get().artists[a] || KNOWN[a] || (map ||= learn(known.get().artists))[a] || null;
const rough = (a: string) => (guess ||= learn(known.get().artists, false))[a] || null;
const everyone = (s: string) => s.split(/\s*(?:,|•|·|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i).map((x) => x.trim().toLocaleLowerCase()).filter(Boolean);
export const genreOf = (subtitle: string): string | null => {
  const a = artistKey(subtitle);
  // The main artist first, then whoever else is credited.
  return direct(a) || known.get().near?.[a]?.g || everyone(subtitle).map((x) => direct(x) || known.get().near?.[x]?.g).find(Boolean)
    // On several genres' playlists and its neighbours did not settle it: where it is most.
    || (known.get().near?.[a] ? rough(a) : null);
};
/** Your word on an artist: stays, and is stronger than anything learned. */
export function tellGenre(artist: string, id: string) { const k = known.get(); known.set({ ...k, told: { ...k.told, [artistKey(artist)]: id } }, true); tell(); }
/** The genre under any slowing: your word, the title, who plays it. This is what the neighbours vote with. */
const kindOf = (title: string, subtitle: string): string | null => known.get().told?.[artistKey(subtitle)] || saidIn(title) || genreOf(subtitle);
/** What a song is. "(slowed)" in the title settles it, before anything else. */
export const genreOfSong = (title: string, subtitle: string): string | null => (slowedIn(title) ? 'slowed' : kindOf(title, subtitle));

const slim = (t: Track): Track => ({ id: t.id, title: t.title, artist: t.artist, artworkUrl: t.artworkUrl, durationSec: t.durationSec, artistId: t.artistId, source: 'youtube', kind: 'song' });
async function fetchPool(id: string): Promise<{ tracks: Track[]; artists: string[] }> {
  const st = stationOf(id)!, lists: { id: string; ours: boolean; name?: string }[] = (st.lists || []).map((x) => ({ id: x, ours: true })), loose: Track[] = [];
  // The channels of a station are found by the songs they put up; their id is on the raw row only.
  const channels = new Map<string, string>(), who = (x: any): string[] => [...(x?.artists || []).map((a: any) => String(a?.name || '')), ...String(x?.subtitle || '').split(' • ')].map((s) => s.trim());
  const theirs = (x: any) => !!st.by && who(x).some((n) => st.by!.test(n));
  const spot = (x: any) => {
    if (!st.by) return;
    for (const a of x?.artists || []) { const c = String(a?.channel_id || a?.id || ''); if (st.by.test(String(a?.name || '').trim()) && c.startsWith('UC')) channels.set(c, a.name); }
    if (theirs(x) && String(x.artistId || '').startsWith('UC') && !(x.artists?.length > 1)) channels.set(x.artistId, who(x).find((n) => st.by!.test(n))!);
  };
  // Theirs without the words in the title get them: everything later goes by the title.
  const read = (x: any, sure = false): Track => toTrack((sure || theirs(x)) && !fits(id, x.title) ? { ...x, title: `${x.title} (Inicjał D)` } : x);
  for (const q of st.ask) {
    const secs = await engine.call<{ title: string; items: any[] }[]>('search', q).catch(() => []);
    for (const s of secs || []) for (const x of s.items || []) {
      if (isPlayable(x)) spot(x);
      if (st.only && !st.only.test(String(x.title || '')) && !(isPlayable(x) && theirs(x))) continue;
      if (isPlayable(x)) loose.push(read(x));
      else if (/^(VL)?(RDCLAK|PL)/.test(String(x.id || ''))) lists.push({ id: x.id, ours: /RDCLAK/.test(x.id), name: String(x.title || '') });
    }
  }
  // YouTube's own playlists first: people's have anything in them.
  const seen = new Set<string>(), pick = lists.sort((a, b) => Number(b.ours) - Number(a.ours)).filter((l) => !seen.has(l.id) && seen.add(l.id)).slice(0, st.only ? 6 : 9);
  const got = await Promise.all(pick.map((l) => engine.call<{ tracks: any[] }>('playlist', l.id).catch(() => null)));
  for (const p of got) (p?.tracks || []).forEach(spot);
  let all = got.map((p) => (p?.tracks || []).filter(isPlayable).map((x: any) => read(x)));
  // UU + the rest of a channel's id is the list of all it ever put up.
  for (const [c, name] of [...channels].slice(0, 4)) {
    const p = await engine.call<{ tracks: any[] }>('playlist', `UU${c.slice(2)}`).catch(() => null), t = (p?.tracks || []).filter(isPlayable).map((x: any) => read(x, true));
    record(`[genre] ${id}: channel ${name}, ${t.length} songs`);
    all.unshift(t);
  }
  if (!st.only) {
    const s = sift(id, all, (a) => known.get().told?.[a] || shared.get().artists[a]);
    record(`[genre] ${id}: ${pick.map((l, i) => `${(l.name || l.id).slice(0, 34)} ${Math.round(s.trust[i] * 100)}% ${s.lists[i].length}/${all[i].length}`).join(' | ')}`);
    all = s.lists;
    const found = sift(id, [loose], (a) => known.get().told?.[a] || shared.get().artists[a]).lists[0];
    loose.length = 0; loose.push(...found);
    // Too little left: straight to the names known for it.
    const names = (st.who || '').replace('tyler, the creator', 'tyler').split(',').sort(() => Math.random() - .5);
    for (let i = 0; i < Math.min(names.length, 20) && new Set([...all.flat(), ...loose].map((t) => t.id)).size < 90; i += 5) {
      await Promise.all(names.slice(i, i + 5).map(async (n) => {
        const secs = await engine.call<{ items: any[] }[]>('search', n).catch(() => []);
        loose.push(...(secs || []).flatMap((x) => x.items || []).filter(isPlayable).map((x: any) => toTrack(x)).filter((t: Track) => artistKey(t.artist) === n.trim() && !slowedIn(t.title)).slice(0, 8));
      }));
    }
  }
  const keys = new Set<string>(), per = new Map<string, number>(), out: Track[] = [];
  const add = (raw?: Track) => {
    const t = raw && unpack(raw);
    if (!t || !fits(id, t.title) || out.length >= (st.by ? 400 : MOST) || !airs(t) || noArtist(t.artist)) return;
    const k = songKey({ id: t.id, title: t.title, subtitle: t.artist }), a = artistKey(t.artist);
    if (keys.has(k) || (per.get(a) || 0) >= 8) return;
    keys.add(k); per.set(a, (per.get(a) || 0) + 1); out.push(slim(t));
  };
  // One from each in turn, so no playlist fills the pool alone.
  for (let i = 0; i < (st.by ? 400 : 120); i++) for (const l of all) add(l[i]);
  if (out.length < 90 || st.by) loose.forEach(add);
  record(`[genre] ${id}: ${pick.length} playlists (${pick.filter((p) => p.ours).length} by YouTube), ${out.length} songs`);
  const artists = all.flat().map((t) => artistKey(unpack(t).artist)).filter((a) => !noArtist(a)).slice(0, 900);
  return { tracks: out, artists: artists.length ? artists : out.map((t) => artistKey(t.artist)) };
}
const jobs = new Map<string, Promise<Track[]>>();
/** The songs of a genre; an old pool is used at once and renewed behind. */
export function poolOf(id: string): Promise<Track[]> {
  const f = file(id), have = f.get(), fresh = have.v === V && Date.now() - have.at < WEEK;
  const usable = have.v === V && have.tracks.length >= 20; // a pool made by older rules is not played while waiting
  if (usable && fresh) return Promise.resolve(have.tracks);
  let job = jobs.get(id);
  if (!job) {
    job = fetchPool(id).then(({ tracks, artists }) => {
      if (tracks.length < 12) return tracks.length >= 3 ? tracks : have.v === V ? have.tracks : [];
      f.set({ at: Date.now(), tracks, v: V });
      const k = known.get();
      known.set({ ...k, artists: { ...k.artists, [id]: artists }, at: { ...k.at, [id]: Date.now() } });
      map = guess = null; tell();
      return tracks;
    }).finally(() => { jobs.delete(id); });
    jobs.set(id, job);
  }
  return usable ? Promise.resolve(have.tracks) : job;
}

const ALL = STATIONS.filter((s) => s.id !== MINE);
// Learned from playlists nobody checked: learned again. What you named yourself stays.
if (known.get().v !== V) known.set({ ...known.get(), at: {}, artists: {}, near: {}, v: V });
if (Object.values(known.get().near || {}).some((x) => byTitle(x.g))) known.set({ ...known.get(), near: Object.fromEntries(Object.entries(known.get().near!).filter(([, x]) => !byTitle(x.g))) });
let state = { done: ALL.filter((s) => known.get().at[s.id]).length, of: ALL.length, busy: false };
const subs = new Set<() => void>();
function tell(busy = state.busy) { state = { done: ALL.filter((s) => known.get().at[s.id]).length, of: ALL.length, busy }; subs.forEach((f) => f()); }
export const useGenres = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
/** Goes through the genres not known yet (or a week old), one at a time, while the app is on the screen. */
export async function learnGenres() {
  if (state.busy) return;
  const todo = ALL.filter((s) => Date.now() - (known.get().at[s.id] || 0) > WEEK);
  tell(true);
  try {
    await syncShared(true);
    for (const s of todo) {
      if (AppState.currentState !== 'active') break;
      await poolOf(s.id).catch(() => []);
      await new Promise((r) => setTimeout(r, 900));
    }
    await learnMine();
  } finally { tell(false); }
}

/** Your artists that no playlist knows, the most played first: YouTube puts songs of a kind next to each other, so
 *  the ones around theirs tell. Two rounds: the first places artists that then help to place others. */
async function learnMine() {
  const around = new Map<string, { title: string; artist: string }[]>(); // asked once, voted on in every round
  for (let round = 0; round < 2; round++) {
    const sec = new Map<string, { n: number; id: string }>(), near = known.get().near || {};
    for (const r of listens(readHistory())) {
      const a = artistKey(r.subtitle);
      if (!r.qualified || noArtist(a) || slowedIn(r.title) || genreOf(r.subtitle)) continue;
      const t = near[a];
      if (round ? !around.has(a) : t && Date.now() - t.at < 2 * 864e5) continue; // asked not long ago
      sec.set(a, { n: (sec.get(a)?.n || 0) + r.sec, id: r.id });
    }
    const todo = [...sec].sort((x, y) => y[1].n - x[1].n).slice(0, 90);
    let placed = 0;
    for (let i = 0; i < todo.length; i += 3) {
      if (AppState.currentState !== 'active') return;
      const got = await Promise.all(todo.slice(i, i + 3).map(async ([a, { id }]) => {
        if (!around.has(a)) {
          const l = await engine.call<any[]>('upNext', id).catch(() => null);
          if (!l) return null; // no network: asked again next time
          around.set(a, l.filter(isPlayable).map(toTrack).filter((t) => t.id !== id).map((t) => ({ title: t.title, artist: t.artist })));
        }
        const g = vote(around.get(a)!.map((t) => kindOf(t.title, t.artist)).map((x) => (byTitle(x) ? null : x)));
        return [a, g || ''] as const;
      }));
      const k = known.get(), add = { ...k.near };
      for (const x of got) if (x) { add[x[0]] = { g: x[1], at: Date.now() }; if (x[1]) placed++; }
      known.set({ ...k, near: add });
      tell();
      if (!round) await new Promise((r) => setTimeout(r, 500));
    }
    record(`[genre] yours, round ${round + 1}: ${placed} of ${todo.length} artists placed by their neighbours`);
    if (!placed) return;
  }
}

/** Artists still without a genre, the most played first, and what you named yourself: a text to be named in one go. */
export function unknownList(): { count: number; text: string } {
  const m = new Map<string, { name: string; sec: number; titles: string[] }>();
  for (const r of listens(readHistory())) {
    if (!r.qualified || noArtist(r.subtitle) || genreOfSong(r.title, r.subtitle)) continue;
    const a = artistKey(r.subtitle), e = m.get(a) || { name: mainArtist(r.subtitle), sec: 0, titles: [] };
    e.sec += r.sec;
    if (e.titles.length < 2 && !e.titles.includes(r.title)) e.titles.push(r.title);
    m.set(a, e);
  }
  const l = [...m.values()].sort((a, b) => b.sec - a.sec).slice(0, 500), told = Object.entries(known.get().told || {});
  return { count: l.length, text: ['DRIPRING GATUNKI', `Nieznani (${l.length}): wykonawca | tytuły | minuty`, ...l.map((x) => `${x.name} | ${x.titles.join(' / ')} | ${Math.round(x.sec / 60)}`),
    ...(told.length ? ['', `Nazwani ręcznie (${told.length}):`, ...told.map(([a, g]) => `${a} = ${g}`)] : [])].join('\n') };
}
