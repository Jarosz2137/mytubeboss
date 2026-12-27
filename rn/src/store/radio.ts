// Radio Dripring. A station is a programme of songs running by the clock (lib/station.ts): turning it on drops you
// into the middle of what is on. "Moje radio" is made on the phone from the listening history and songs YouTube puts
// next to it; the others play a genre (store/genres.ts), with your own songs of it among them. Mixed by the ordinary
// transitions.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { engine } from '../engine/engine';
import { fits, MINE, airs, stationOf } from '../lib/genres';
import { listens, mainArtist, songKey } from '../lib/listens';
import { fold } from '../lib/sound';
import { draw, onAir, reshuffle, weave } from '../lib/station';
import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { beatInfo, energyOf } from './beat';
import { V as RULES, artistKey, genreOfSong, poolOf } from './genres';
import { getFx, toggleSaved } from './fx';
import { readHistory, type HistoryRow } from './history';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { arrange, type Shape } from './set';

type Programme = { started: number; tracks: Track[] };
type Saved = { rules?: number; on?: Record<string, Programme>; past?: Record<string, string[]> | string[]; pairs?: string[]; ty?: Programme; heard?: Record<string, Track[]> };
const store = jsonFile<Saved>('radio.json', {});
// The first version had one station, "Radio Ty": its programme and memory go on as "Moje radio".
if (store.get().ty || Array.isArray(store.get().past)) { const { ty, past, pairs } = store.get(); store.set({ on: ty ? { [MINE]: ty } : {}, past: { [MINE]: (past as string[]) || [] }, pairs }); }
// Programmes made by older rules do not go on; yours is made of your own songs.
if (store.get().rules !== RULES) { const m = store.get().on?.[MINE]; store.set({ ...store.get(), on: m ? { [MINE]: m } : {}, rules: RULES }); }
for (const [id, p] of Object.entries(store.get().on || {})) if (p.tracks.some((t) => !fits(id, t.title))) { const on = { ...store.get().on }; delete on[id]; store.set({ ...store.get(), on }); }
const saved = (id: string) => store.get().on?.[id];
const keep = (id: string, p: Programme, now = false) => store.set({ ...store.get(), on: { ...store.get().on, [id]: p } }, now);
const pastOf = (id: string) => (store.get().past as Record<string, string[]> | undefined)?.[id] || [];
/** What went out is remembered, per station: neither the songs soon again nor the same pairs ever. */
function aired(id: string, tracks: Track[]) {
  store.set({ ...store.get(), past: { ...(store.get().past as Record<string, string[]>), [id]: [...pastOf(id), ...tracks.map((t) => t.id)].slice(-200) },
    pairs: [...(store.get().pairs || []), ...tracks.slice(1).map((t, i) => `${tracks[i].id}>${t.id}`)].slice(-900) });
}
/** The last songs really played on a station: they outlive its programme, so "previous" does too. */
const heardOn = (id: string) => (store.get().heard?.[id] || []).filter((t) => fits(id, t.title));
const NEED = 8, KNOWN = 24;
const LAST = 30; // s; a song this close to its end is not worth tuning in to, the next one starts
const len = (t: Track) => t.durationSec || beatInfo(t.id)?.structure?.duration || 200;

type Bank = { track: Track; key: string; plays: number; last: number; bpm: number | null; en: number | null }[];
function bank(rows: HistoryRow[]): Bank {
  const m = new Map<string, Bank[0]>();
  for (const r of listens(rows)) {
    if (!r.qualified || !r.thumb) continue;
    const key = songKey(r), e = m.get(key);
    const track: Track = { id: r.id, title: r.title, artist: r.subtitle, artworkUrl: r.thumb, durationSec: r.dur || e?.track.durationSec, source: 'youtube', kind: 'song' };
    m.set(key, { track, key, plays: (e?.plays || 0) + 1, last: r.at, bpm: r.bpm ?? beatInfo(r.id)?.bpm ?? null, en: r.en ?? energyOf(r.id) });
  }
  return [...m.values()];
}
const shapeAt = (h: number): Shape => (h >= 22 || h < 5 ? 'calm' : h < 11 ? 'rise' : 'waves');

/** The next two hours or so. Made anew every time, without what went out lately and never in an order that already was. */
async function mine(skip: Set<string>): Promise<Track[]> {
  const b = bank(readHistory()), now = Date.now(), past = new Set(pastOf(MINE).slice(-Math.min(80, Math.floor(b.length * .6))));
  // Often played = likelier, played in the last hours = unlikely, not heard for long = worth a return.
  const pool = b.filter((x) => !skip.has(x.track.id)).map((x) => {
    const h = (now - x.last) / 36e5;
    return { x, w: Math.sqrt(x.plays) * (h < 6 ? .1 : h < 24 ? .5 : h > 24 * 14 ? 1.4 : 1) * (past.has(x.track.id) ? .02 : 1) };
  });
  const picked = draw(pool, KNOWN);
  // New songs: what stands next to a few of the picked ones, by artists of any fame, not heard here yet.
  const heard = new Set(b.map((x) => x.key)), fresh: Track[] = [], per = new Map<string, number>();
  const lists = await Promise.all(picked.slice(0, 4).map((p) => engine.call<any[]>('upNext', p.track.id).catch(() => [])));
  const near = lists.map((l) => (l || []).filter(isPlayable).map(toTrack));
  for (let i = 1; i < 25 && fresh.length < Math.floor(KNOWN / 3); i++) for (const l of near) {
    const t = l[i];
    if (!t || heard.has(songKey({ id: t.id, title: t.title, subtitle: t.artist })) || skip.has(t.id) || past.has(t.id) || (t.durationSec || 200) > 600) continue;
    const a = mainArtist(t.artist).toLowerCase();
    if ((per.get(a) || 0) >= 2) continue;
    per.set(a, (per.get(a) || 0) + 1);
    heard.add(songKey({ id: t.id, title: t.title, subtitle: t.artist })); fresh.push(t);
  }
  const by = new Map(picked.map((p) => [p.track.id, p]));
  const order = await arrange(picked.map((p) => ({ id: p.track.id, bpm: p.bpm, energy: p.en })), shapeAt(new Date().getHours()));
  const tracks = reshuffle(weave(order.map((id) => by.get(id)!.track), fresh), new Set(store.get().pairs));
  aired(MINE, tracks);
  record(`[radio] ${tracks.length} songs, ${fresh.length} new: ${order.map((id) => { const p = by.get(id)!; return p.bpm ? Math.round(fold(p.bpm)) : '?'; }).join(' ')}`);
  return tracks;
}

/** A genre: its pool, with what you play of it coming up more often. Two songs per artist at most. */
async function genre(id: string, skip: Set<string>): Promise<Track[]> {
  const pool = (await poolOf(id)).filter((t) => fits(id, t.title));
  const own = bank(readHistory()).filter((b) => genreOfSong(b.track.title, b.track.artist) === id && fits(id, b.track.title) && airs(b.track)), heard = new Map(own.map((b) => [b.key, b]));
  const past = new Set(pastOf(id).slice(-Math.min(120, Math.floor((pool.length + own.length) * .6))));
  const all = new Map<string, { t: Track; w: number }>();
  for (const t of pool) all.set(songKey({ id: t.id, title: t.title, subtitle: t.artist }), { t, w: 1 });
  for (const b of own) all.set(b.key, { t: b.track, w: 1.5 + Math.min(2, Math.sqrt(b.plays) / 2) });
  const per = new Map<string, number>(), picked: Track[] = [];
  const items = [...all.values()].filter((x) => !skip.has(x.t.id)).map((x) => ({ x: x.t, w: x.w * (past.has(x.t.id) ? .02 : 1) }));
  for (const t of draw(items, items.length)) {
    const a = artistKey(t.artist);
    if (picked.length >= 32 || (per.get(a) || 0) >= 2) continue;
    per.set(a, (per.get(a) || 0) + 1); picked.push(t);
  }
  const by = new Map(picked.map((t) => [t.id, t]));
  const order = await arrange(picked.map((t) => ({ id: t.id, bpm: beatInfo(t.id)?.bpm ?? null, energy: energyOf(t.id) })), 'waves');
  const tracks = reshuffle(order.map((x) => by.get(x)!), new Set(store.get().pairs));
  aired(id, tracks);
  record(`[radio] ${id}: ${tracks.length} songs of ${all.size}, ${tracks.filter((t) => heard.has(songKey({ id: t.id, title: t.title, subtitle: t.artist }))).length} yours`);
  return tracks;
}
const programme = (id: string, skip: Set<string>) => (id === MINE ? mine(skip) : genre(id, skip));
const now = (id: string) => { const p = saved(id); const on = p && onAir(p.tracks.map(len), p.started); return p && on ? { p, on } : null; };

type Status = { id: string; busy: boolean; error: string };
let status: Status = { id: '', busy: false, error: '' };
const subs = new Set<() => void>();
const show = (s: Status) => { status = s; subs.forEach((f) => f()); };
export const useRadioStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => status);
/** What is on right now, without starting anything. */
export function onNow(id: string = MINE): Track | null { const n = now(id); return n ? n.p.tracks[n.on.index] : null; }
export const radioReady = (rows: HistoryRow[]) => { let n = 0; const seen = new Set<string>(); for (const r of rows) if (r.qualified && r.thumb && !seen.has(r.id)) { seen.add(r.id); if (++n >= NEED) return NEED; } return n; };
export const RADIO_NEEDS = NEED;

let asked = 0;
export async function tuneIn(id: string = MINE): Promise<boolean> {
  if (status.busy && status.id === id) return true;
  const st = stationOf(id), me = ++asked; // another station chosen meanwhile: that one plays
  if (!st) return false;
  show({ id, busy: true, error: '' });
  try {
    let n = now(id);
    // A programme about to end is followed by a new one, which starts now.
    if (!n || n.on.index >= n.p.tracks.length - 2) {
      // What went out last stays in front of the new programme, so there is always a "previous".
      const old = saved(id)?.tracks || [], tail = n ? old.slice(Math.max(0, n.on.index - 3), n.on.index + 1) : heardOn(id).length ? heardOn(id).slice(-4) : old.slice(-4);
      const fresh = await programme(id, new Set((n ? old : tail).map((t) => t.id))), tracks = [...tail, ...fresh];
      if (fresh.length < 3) throw new Error(id === MINE ? 'Za mało muzyki w historii. Posłuchaj jeszcze trochę.' : 'Nie udało się zebrać numerów. Spróbuj za chwilę.');
      // It has been on for a while already: that is what a radio is.
      const gone = tail.reduce((k, t) => k + len(t), 0) + (.25 + Math.random() * .3) * len(fresh[0]);
      const p = { started: Date.now() - Math.round(gone * 1000), tracks };
      keep(id, p, true);
      n = { p, on: onAir(tracks.map(len), p.started)! };
    }
    if (me !== asked) return true;
    if (n.on.index + 1 < n.p.tracks.length && len(n.p.tracks[n.on.index]) - n.on.at < LAST) n = { p: n.p, on: { index: n.on.index + 1, at: 0 } };
    if (!getFx().cross) toggleSaved('cross');
    show({ id, busy: false, error: '' });
    // With the songs before it: "previous" is not blank after a restart.
    const from = Math.max(0, n.on.index - 10);
    await player.playQueue(n.p.tracks.slice(from), n.on.index - from, { station: st.name, at: n.on.at });
    return true;
  } catch (e: any) { if (me === asked) show({ id, busy: false, error: e?.message || String(e) }); return me !== asked; }
}
// A paused station goes on without you: playing again means what is on now: further in the same song,
// or another one. From the app's button before anything is heard; from the lock screen, headphones or after a call as soon
// as the engine reports that it plays.
const AWAY = 1500;
let left = 0; // when the station was paused, 0 = it is on
function back(): Promise<boolean> | null {
  const id = stationOf(player.getState().station)?.id;
  if (!id || !left || Date.now() - left < AWAY) return null;
  record(`[radio] ${id}: back after ${Math.round((Date.now() - left) / 1000)} s`);
  left = 0;
  const n = now(id), t = player.current(), on = n && n.p.tracks[n.on.index];
  if (n && t && on?.id === t.id && len(on) - n.on.at >= LAST) return player.catchUp(n.on.at).then((ok) => ok || tuneIn(id), () => tuneIn(id));
  return tuneIn(id);
}
player.setStationBack(back);
let was = false;
player.subscribe(() => {
  const s = player.getState();
  if (!s.station) { left = 0; was = false; return; }
  if (s.loading) { if (!left) was = false; return; }
  const before = was;
  was = s.playing; // before back(): what that loads comes through here again
  if (s.playing) { if (!before && left) void back(); left = 0; } else if (before) { left = Date.now(); sync(true); }
});
// The clock follows what is really heard. Transitions end each song a few seconds early (and slowed ones run longer),
// so after a while the clock was behind, and starting the app again went back to a song that had already been.
let synced = '';
function sync(force = false) {
  const s = player.getState(), t = s.queue[s.index], id = s.station && stationOf(s.station)?.id;
  if (!id) { synced = ''; return; }
  if (status.busy) return;
  const p = saved(id);
  if (!p || !t || s.loading || (!s.playing && !force) || !(s.duration > 0) || (!force && synced === id + t.id)) return;
  const i = p.tracks.findIndex((x) => x.id === t.id);
  if (i < 0) return;
  const first = synced !== id + t.id;
  synced = id + t.id;
  let pos = s.position;
  if (force) try { pos = player.position(); } catch { /* */ }
  const tracks = p.tracks.map((x, j) => (j === i ? { ...x, durationSec: Math.round(s.duration) } : x));
  const before = tracks.slice(0, i).reduce((n, x) => n + len(x), 0);
  if (first) { const h = (store.get().heard?.[id] || []).filter((x) => x.id !== t.id); store.set({ ...store.get(), heard: { ...store.get().heard, [id]: [...h, tracks[i]].slice(-6) } }); }
  keep(id, { tracks, started: Date.now() - Math.round((before + pos) * 1000) }, true);
}
// (Before the pause watcher's tuneIn has loaded the new song, the old one must not pull the clock back.)
player.subscribe(() => sync());
AppState.addEventListener('change', (a) => { if (a !== 'active' && player.getState().playing) sync(true); });

player.setStationMore(async (have) => {
  const id = stationOf(player.getState().station)?.id;
  if (!id) return [];
  const more = await programme(id, have), p = saved(id);
  if (p) keep(id, { ...p, tracks: [...p.tracks, ...more] });
  return more;
});
