// Listening history for Dripped and Music DNA, same rows as Boss (history_v2): seconds actually
// listened per play session, qualified after 30 s. Counted from native position ticks, so seeks
// forward and skipped parts don't count.
import { useEffect, useState } from 'react';

import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { noArtist } from '../lib/listens';
import { beatInfo, energyOf } from './beat';
import { getFx, speedOf } from './fx';
import { jsonFile } from './jsonFile';

export type HistoryRow = { id: string; title: string; subtitle: string; thumb: string; sec: number; at: number; session: string; qualified: boolean; dur?: number; bpm?: number; en?: number };
const store = jsonFile<HistoryRow[]>('history_v2.json', []);
export const readHistory = () => store.get();
/** Songs really listened to (30 s+) on this phone, newest first, each once, without the given ids. */
export function recentTracks(limit: number, skip: Iterable<string> = []): Track[] {
  const seen = new Set(skip), rows = store.get(), out: Track[] = [];
  for (let i = rows.length - 1; i >= 0 && out.length < limit; i--) {
    const r = rows[i];
    if (!r.qualified || !r.thumb || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, title: r.title, artist: r.subtitle, artworkUrl: r.thumb, source: 'youtube', kind: 'song' });
  }
  return out;
}
export function useHistory() {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return v;
}

let cur: { row: HistoryRow; last: number; wall: number; saved: number; was: boolean } | null = null;
function flush() {
  if (!cur || cur.row.sec < 1 || cur.row.sec - cur.saved < .5) return;
  cur.saved = cur.row.sec;
  const row = { ...cur.row, sec: Math.round(cur.row.sec * 10) / 10, qualified: cur.row.sec >= 30 };
  // Tempo and energy stay with the row: the analysis results are kept for the last 400 songs only.
  const bpm = row.bpm || beatInfo(row.id)?.bpm;
  if (bpm) { row.bpm = Math.round(bpm); const en = energyOf(row.id); if (en != null) row.en = en; }
  const rows = store.get();
  const i = rows.findIndex((x) => x.session === row.session);
  store.set(i >= 0 ? rows.map((x, j) => (j === i ? row : x)) : [...rows, row].slice(-20000));
}

// A stretch counts when the player was playing at its start: so the stretch that ends a track (the
// 'ended' update already says not playing) counts too. Up to 2x speed allowed; bigger jumps are seeks.
function update(s: player.PlayerState) {
  const t = s.queue[s.index];
  if (!t) return;
  const now = Date.now();
  const playing = s.playing && !s.loading;
  if (!cur || cur.row.id !== t.id || s.position < cur.last - 5 && s.position < 2) {
    flush();
    cur = { row: { id: t.id, title: t.title, subtitle: t.artist, thumb: t.artworkUrl || '', sec: 0, at: now, session: now.toString(36) + t.id, qualified: false }, last: s.position, wall: now, saved: 0, was: playing };
    return;
  }
  if (noArtist(cur.row.subtitle) && !noArtist(t.artist)) cur.row.subtitle = t.artist; // the artist was looked up after the start
  if (s.duration > 0) cur.row.dur = Math.round(s.duration);
  if (cur.was) {
    const d = s.position - cur.last, elapsed = (now - cur.wall) / 1000;
    // Something else changed (the queue, a download): the time since the last known position is not lost.
    if (playing && Math.abs(d) < .01) return;
    // Minutes of listening, not of the song: slowed down it lasts longer.
    if (d > 0 && d <= elapsed * 2 + .75) cur.row.sec += Math.min(d, elapsed * 2 + .25) / (speedOf(getFx().slow) * (s.rate || 1));
  }
  if (!playing || cur.row.sec - cur.saved >= 30) flush();
  cur.last = s.position; cur.wall = now; cur.was = playing;
}
player.subscribe(update);
player.onBackgroundTick((position) => update({ ...player.getState(), position }));
