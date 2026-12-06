// Tracks whose audio is saved on the phone (played or prefetched), for the "Pobrane" tile.
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';

import { downloadTrack, keepDownloading } from '../engine/download';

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

// "Pobierz" on a playlist or album: one track at a time, kept for good (pinned). Skips what's already
// downloaded, keeps going after a failed track and reports progress to the screen that started it.
type Q = { key: string; total: number; done: number; failed: number };
let queue: { key: string; tracks: Track[] }[] = [];
let state: Q | null = null;
const qsubs = new Set<(q: Q | null) => void>();
const qset = (q: Q | null) => { state = q; qsubs.forEach((f) => f(q)); };
let running = false;
async function runQueue() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue[0];
      const todo = job.tracks.filter((t) => !isDownloaded(t.id));
      qset({ key: job.key, total: job.tracks.length, done: job.tracks.length - todo.length, failed: 0 });
      let failed = 0;
      for (const t of todo) {
        if (!queue.includes(job)) break; // cancelled
        keepDownloading.add(t.id);
        try { const d = await downloadTrack(t.id); pinDownload(t, d.file); } catch { failed++; }
        finally { keepDownloading.delete(t.id); }
        if (state) qset({ ...state, done: state.done + 1, failed });
      }
      queue = queue.filter((j) => j !== job);
    }
  } finally { running = false; qset(null); }
}
export function downloadAll(key: string, tracks: Track[]) {
  if (queue.some((j) => j.key === key)) return;
  queue.push({ key, tracks: tracks.filter((t) => !t.kind || t.kind === 'song' || t.kind === 'video') });
  void runQueue();
}
export function cancelDownloadAll(key: string) { queue = queue.filter((j) => j.key !== key); if (state?.key === key) qset(null); }
export function useDownloadQueue(key: string) {
  const [q, setQ] = useState<Q | null>(state?.key === key ? state : null);
  useEffect(() => { const f = (x: Q | null) => setQ(x?.key === key ? x : null); qsubs.add(f); return () => { qsubs.delete(f); }; }, [key]);
  return { progress: q, queued: queue.some((j) => j.key === key) };
}
