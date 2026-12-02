// Tracks whose audio is saved on the phone (played or prefetched), for the "Pobrane" tile.
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';

import type { Track } from '../sources/MusicSource';
import { jsonFile } from './jsonFile';

type Entry = { t: Track; file: string; at: number; pinned?: boolean };
const store = jsonFile<Entry[]>('downloads.json', []);
const LIMIT = 300 * 1024 * 1024; // played/prefetched audio kept on the phone, newest first
// pinned = the user tapped Pobierz: kept for good, shown in Pobrane, outside the cache limit.
// Everything else is cache (played or prefetched audio), trimmed to LIMIT and not shown.
export function noteDownload(t: Track, file: string, keep: string[] = [], pin = false) {
  const was = store.get().find((e) => e.t.id === t.id);
  const rows: Entry[] = [{ t, file, at: Date.now(), pinned: pin || !!was?.pinned }, ...store.get().filter((e) => e.t.id !== t.id)];
  // Over the limit: delete the oldest files, never the current/next tracks.
  let used = 0;
  const out: Entry[] = [];
  for (const e of rows) {
    if (e.pinned) { out.push(e); continue; }
    let size = 0;
    try { const f = new File(e.file); if (!f.exists) continue; size = f.size || 0; } catch { continue; }
    if (used + size > LIMIT && e.t.id !== t.id && !keep.includes(e.t.id)) { try { new File(e.file).delete(); } catch { /* */ } continue; }
    used += size;
    out.push(e);
  }
  store.set(out);
}
const alive = (e: Entry) => { try { return new File(e.file).exists; } catch { return false; } };
export function useDownloads() {
  const [v, setV] = useState(() => store.get().filter((e) => e.pinned && alive(e)));
  useEffect(() => store.subscribe((rows) => setV(rows.filter((e) => e.pinned && alive(e)))), []);
  return v;
}
export function removeDownload(id: string) {
  const e = store.get().find((x) => x.t.id === id);
  try { if (e) new File(e.file).delete(); } catch { /* */ }
  store.set(store.get().filter((x) => x.t.id !== id), true);
}

export const isDownloaded = (id: string) => store.get().some((e) => e.t.id === id && e.pinned && alive(e));
export const pinDownload = (t: Track, file: string) => noteDownload(t, file, [], true);
export function downloadInfo(id: string) {
  const e = store.get().find((x) => x.t.id === id);
  if (!e || !alive(e)) return null;
  try { const f = new File(e.file); return { size: f.size || 0, ext: e.file.split('.').pop() || '' }; } catch { return null; }
}
