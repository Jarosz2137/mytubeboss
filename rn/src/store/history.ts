// Listening history for Dripped and Music DNA, same rows as Boss (history_v2): seconds actually
// listened per play session, qualified after 30 s. Counted from native position ticks, so seeks
// forward and skipped parts don't count.
import { useEffect, useState } from 'react';

import * as player from '../player/player';
import { jsonFile } from './jsonFile';

export type HistoryRow = { id: string; title: string; subtitle: string; thumb: string; sec: number; at: number; session: string; qualified: boolean };
const store = jsonFile<HistoryRow[]>('history_v2.json', []);
export const readHistory = () => store.get();
export function useHistory() {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return v;
}

let cur: { row: HistoryRow; last: number; wall: number; saved: number } | null = null;
function flush() {
  if (!cur || cur.row.sec < 1 || cur.row.sec - cur.saved < .5) return;
  cur.saved = cur.row.sec;
  const row = { ...cur.row, sec: Math.round(cur.row.sec * 10) / 10, qualified: cur.row.sec >= 30 };
  const rows = store.get();
  const i = rows.findIndex((x) => x.session === row.session);
  store.set(i >= 0 ? rows.map((x, j) => (j === i ? row : x)) : [...rows, row].slice(-20000));
}

player.subscribe((s) => {
  const t = s.queue[s.index];
  if (!t) return;
  if (!cur || cur.row.id !== t.id || s.position < cur.last - 5 && s.position < 2) {
    flush();
    const now = Date.now();
    cur = { row: { id: t.id, title: t.title, subtitle: t.artist, thumb: t.artworkUrl || '', sec: 0, at: now, session: now.toString(36) + t.id, qualified: false }, last: s.position, wall: now, saved: 0 };
    return;
  }
  const now = Date.now();
  if (s.playing && !s.loading) {
    const d = s.position - cur.last, elapsed = (now - cur.wall) / 1000;
    if (d > 0 && d <= elapsed + .75) cur.row.sec += Math.min(d, elapsed + .25);
    if (cur.row.sec - cur.saved >= 30) flush();
  } else flush();
  cur.last = s.position; cur.wall = now;
});
