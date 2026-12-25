// Radio Dripring. A station is a programme of songs running by the clock (lib/station.ts): turning it on drops you
// into the middle of what is on. The first one is Radio Ty, made on the phone from the listening history and songs
// YouTube puts next to it. Mixed by the ordinary transitions.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { engine } from '../engine/engine';
import { listens, mainArtist, songKey } from '../lib/listens';
import { fold } from '../lib/sound';
import { draw, onAir, reshuffle, weave } from '../lib/station';
import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { isPlayable, toTrack } from '../sources/YouTubeSource';
import { beatInfo, energyOf } from './beat';
import { getFx, toggleSaved } from './fx';
import { readHistory, type HistoryRow } from './history';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { arrange, type Shape } from './set';

export const RADIO_TY = 'Radio Ty';
type Programme = { started: number; tracks: Track[] };
const store = jsonFile<{ ty?: Programme; past?: string[]; pairs?: string[] }>('radio.json', {});
const NEED = 8, KNOWN = 24;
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
async function programme(skip: Set<string>): Promise<Track[]> {
  const b = bank(readHistory()), now = Date.now(), past = new Set((store.get().past || []).slice(-Math.min(80, Math.floor(b.length * .6))));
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
  store.set({ ...store.get(), past: [...(store.get().past || []), ...tracks.map((t) => t.id)].slice(-200),
    pairs: [...(store.get().pairs || []), ...tracks.slice(1).map((t, i) => `${tracks[i].id}>${t.id}`)].slice(-600) });
  record(`[radio] ${tracks.length} songs, ${fresh.length} new: ${order.map((id) => { const p = by.get(id)!; return p.bpm ? Math.round(fold(p.bpm)) : '?'; }).join(' ')}`);
  return tracks;
}
const now = () => { const p = store.get().ty; const on = p && onAir(p.tracks.map(len), p.started); return p && on ? { p, on } : null; };

type Status = { busy: boolean; error: string };
let status: Status = { busy: false, error: '' };
const subs = new Set<() => void>();
const show = (s: Status) => { status = s; subs.forEach((f) => f()); };
export const useRadioStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => status);
/** What is on right now, without starting anything. */
export function onNow(): Track | null { const n = now(); return n ? n.p.tracks[n.on.index] : null; }
export const radioReady = (rows: HistoryRow[]) => { let n = 0; const seen = new Set<string>(); for (const r of rows) if (r.qualified && r.thumb && !seen.has(r.id)) { seen.add(r.id); if (++n >= NEED) return NEED; } return n; };
export const RADIO_NEEDS = NEED;

export async function tuneIn() {
  if (status.busy) return;
  show({ busy: true, error: '' });
  try {
    let n = now();
    // A programme about to end is followed by a new one, which starts now.
    if (!n || n.on.index >= n.p.tracks.length - 2) {
      // What went out last stays in front of the new programme, so there is always a "previous".
      const old = store.get().ty?.tracks || [], tail = n ? old.slice(Math.max(0, n.on.index - 3), n.on.index + 1) : old.slice(-4);
      const fresh = await programme(new Set((n ? old : tail).map((t) => t.id))), tracks = [...tail, ...fresh];
      if (fresh.length < 3) throw new Error('Za mało muzyki w historii. Posłuchaj jeszcze trochę.');
      // It has been on for a while already: that is what a radio is.
      const gone = tail.reduce((k, t) => k + len(t), 0) + (.25 + Math.random() * .3) * len(fresh[0]);
      const p = { started: Date.now() - Math.round(gone * 1000), tracks };
      store.set({ ...store.get(), ty: p }, true);
      n = { p, on: onAir(tracks.map(len), p.started)! };
    }
    if (!getFx().cross) toggleSaved('cross');
    show({ busy: false, error: '' });
    // With the songs before it: "previous" is not blank after a restart.
    const from = Math.max(0, n.on.index - 10);
    await player.playQueue(n.p.tracks.slice(from), n.on.index - from, { station: RADIO_TY, at: n.on.at });
  } catch (e: any) { show({ busy: false, error: e?.message || String(e) }); }
}
// The clock follows what is really heard. Transitions end each song a few seconds early (and slowed ones run longer),
// so after a while the clock was behind, and starting the app again went back to a song that had already been.
let synced = '';
function sync(force = false) {
  const s = player.getState(), t = s.queue[s.index], p = store.get().ty;
  if (s.station !== RADIO_TY) { synced = ''; return; }
  if (!p || !t || s.loading || !s.playing || !(s.duration > 0) || (!force && synced === t.id)) return;
  const i = p.tracks.findIndex((x) => x.id === t.id);
  if (i < 0) return;
  synced = t.id;
  let pos = s.position;
  if (force) try { pos = player.position(); } catch { /* */ }
  const tracks = p.tracks.map((x, j) => (j === i ? { ...x, durationSec: Math.round(s.duration) } : x));
  const before = tracks.slice(0, i).reduce((n, x) => n + len(x), 0);
  store.set({ ...store.get(), ty: { tracks, started: Date.now() - Math.round((before + pos) * 1000) } }, true);
}
player.subscribe(() => sync());
AppState.addEventListener('change', (a) => { if (a !== 'active') sync(true); });

player.setStationMore(async (have) => {
  const more = await programme(have);
  const p = store.get().ty;
  if (p) store.set({ ...store.get(), ty: { ...p, tracks: [...p.tracks, ...more] } });
  return more;
});
