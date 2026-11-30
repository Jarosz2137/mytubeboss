// Tracks whose audio is saved on the phone (played or prefetched), for the "Pobrane" tile.
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';

import type { Track } from '../sources/MusicSource';
import { jsonFile } from './jsonFile';

type Entry = { t: Track; file: string; at: number };
const store = jsonFile<Entry[]>('downloads.json', []);
export function noteDownload(t: Track, file: string) {
  const rows = store.get().filter((e) => e.t.id !== t.id);
  store.set([{ t, file, at: Date.now() }, ...rows].slice(0, 2000));
}
const alive = (e: Entry) => { try { return new File(e.file).exists; } catch { return false; } };
export function useDownloads() {
  const [v, setV] = useState(() => store.get().filter(alive));
  useEffect(() => store.subscribe((rows) => setV(rows.filter(alive))), []);
  return v;
}
export function removeDownload(id: string) {
  const e = store.get().find((x) => x.t.id === id);
  try { if (e) new File(e.file).delete(); } catch { /* */ }
  store.set(store.get().filter((x) => x.t.id !== id), true);
}

export const isDownloaded = (id: string) => store.get().some((e) => e.t.id === id && alive(e));
export function downloadInfo(id: string) {
  const e = store.get().find((x) => x.t.id === id);
  if (!e || !alive(e)) return null;
  try { const f = new File(e.file); return { size: f.size || 0, ext: e.file.split('.').pop() || '' }; } catch { return null; }
}
