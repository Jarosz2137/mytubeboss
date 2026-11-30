// Downloads a whole track through the engine (SABR) into a local file. Same path for playback,
// offline and cache. Bytes arrive as base64 'audio' events while downloading.
// One download per track at a time (a prefetch and a play of the same track share it), and the
// player cancels everything except the current track when you skip.
import { File, Paths } from 'expo-file-system';

import { profJob } from '../store/prof';
import { b64ToBytes } from './base64';
import { engine } from './engine';

export type Downloaded = { file: string; mime: string; bytes: number };

let jobSeq = 0;
const extFor = (mime: string) => (mime.includes('webm') ? 'webm' : 'm4a');
type Job = { jobId: string; promise: Promise<Downloaded>; progress: Set<(b: number) => void> };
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
  const jobId = 'dl' + (++jobSeq);
  const progress = new Set<(b: number) => void>(onProgress ? [onProgress] : []);
  const promise = (async () => {
    const done = profJob('download');
    const parts: Uint8Array[] = [];
    let got = 0;
    const off = engine.on('audio', (d) => {
      if (d?.jobId !== jobId || !d.b64) return;
      const u8 = b64ToBytes(d.b64);
      parts[d.seq] = u8;
      got += u8.length;
      progress.forEach((f) => f(got));
    });
    try {
      const r = await engine.call<{ mime: string; bytes: number; chunks: number }>('download', jobId, id);
      await new Promise((res) => setTimeout(res, 0)); // last events arrive before the reply
      if (parts.filter(Boolean).length !== r.chunks) throw new Error(`download: ${parts.length}/${r.chunks} części`);
      const all = new Uint8Array(got);
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      parts.length = 0;
      const file = new File(Paths.cache, `audio-${id}.${extFor(r.mime)}`);
      if (file.exists) file.delete();
      file.create();
      file.write(all);
      done(all.length);
      console.info('[download]', id, all.length, 'B', r.mime);
      return { file: file.uri, mime: r.mime, bytes: all.length };
    } finally {
      off();
      if (inflight.get(id)?.jobId === jobId) inflight.delete(id);
    }
  })();
  inflight.set(id, { jobId, promise, progress });
  return promise;
}

/** Stop every download except the given tracks (called on each skip). */
export function cancelOthers(keep: string[]) {
  for (const [id, j] of inflight) {
    if (keep.includes(id)) continue;
    inflight.delete(id); // coming back to this track starts a fresh download, not the cancelled one
    engine.call('cancel', j.jobId).catch(() => {});
    console.info('[download] cancelled', id);
  }
}
export const cancelDownload = (jobId: string) => engine.call('cancel', jobId);
