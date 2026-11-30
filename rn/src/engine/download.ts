// Downloads a whole track into a local file. youtubei.js (in Hermes) resolves the direct googlevideo
// URL; the bytes go straight from the network to disk in native code (expo-file-system), never through JS.
// One download per track at a time, and the player cancels everything except the current track on skip.
import { File, Paths } from 'expo-file-system';

import { profJob } from '../store/prof';
import { audioSource } from '../yt/yt.js';

export type Downloaded = { file: string; mime: string; bytes: number };

type Job = { ctrl: AbortController; promise: Promise<Downloaded>; progress: Set<(b: number) => void> };
const inflight = new Map<string, Job>();

function cached(id: string): Downloaded | null {
  for (const ext of ['m4a', 'webm']) {
    const f = new File(Paths.cache, `audio-${id}.${ext}`);
    if (f.exists && (f.size ?? 0) > 10000) return { file: f.uri, mime: ext === 'webm' ? 'audio/webm' : 'audio/mp4', bytes: f.size ?? 0 };
  }
  return null;
}

export function downloadTrack(id: string, onProgress?: (bytes: number) => void): Promise<Downloaded> {
  const hit = cached(id);
  if (hit) return Promise.resolve(hit);
  const running = inflight.get(id);
  if (running) { if (onProgress) running.progress.add(onProgress); return running.promise; }
  const ctrl = new AbortController();
  const progress = new Set<(b: number) => void>(onProgress ? [onProgress] : []);
  const promise = (async () => {
    const done = profJob('download');
    const src = await audioSource(id, ctrl.signal);
    const part = new File(Paths.cache, `audio-${id}.part`);
    if (part.exists) part.delete();
    let last = 0;
    try {
      await File.downloadFileAsync(src.url, part, {
        headers: src.headers,
        idempotent: true,
        signal: ctrl.signal,
        // Progress at most ~4x/s: the UI only shows megabytes.
        onProgress: ({ bytesWritten }) => { const now = Date.now(); if (now - last < 250) return; last = now; progress.forEach((f) => f(bytesWritten)); },
      });
    } catch (e) { try { if (part.exists) part.delete(); } catch { /* */ } throw e; }
    const size = part.size ?? 0;
    if (size < 10000) { part.delete(); throw new Error(`audio: za mały plik (${size} B, ${src.client})`); }
    const file = new File(Paths.cache, `audio-${id}.m4a`);
    if (file.exists) file.delete();
    part.move(file);
    done(size);
    console.info('[download]', id, size, 'B', src.client);
    return { file: file.uri, mime: src.mime, bytes: size };
  })().finally(() => { if (inflight.get(id)?.ctrl === ctrl) inflight.delete(id); });
  inflight.set(id, { ctrl, promise, progress });
  return promise;
}

/** Stop every download except the given tracks (called on each skip). */
export function cancelOthers(keep: string[]) {
  for (const [id, j] of inflight) {
    if (keep.includes(id)) continue;
    inflight.delete(id);
    j.ctrl.abort();
    console.info('[download] cancelled', id);
  }
}
