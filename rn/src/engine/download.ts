// Downloads a whole track into a local file. youtubei.js (in Hermes) resolves the direct googlevideo
// URL; the bytes go straight from the network to disk in native code (expo-file-system), never through JS.
// One download per track at a time, and the player cancels everything except the current track on skip.
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { noteSpeed } from '../store/clipPrefs';
import { profJob } from '../store/prof';
import { audioSource, sabrAudioChunks } from '../yt/yt.js';
import { mp4Parts } from './mp4Parts';

// Whole-track PCM copies from older builds (~30 MB each): playback now re-wraps instead, so they go.
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
if (typeof (DripAudio as any).prepare === 'function') try { for (const f of new Directory(Paths.cache).list()) if (f instanceof File && f.name.endsWith('.pcm.caf')) f.delete(); } catch { /* */ }

export type Downloaded = { file: string; mime: string; bytes: number };

// Long ones (a two-hour mix is 100 MB) are played while they download: `head` tells how much of one is there.
const LONG = 600; // s
const HEADS = Platform.OS === 'ios' && typeof (DripAudio as any).crossTo === 'function' && typeof (DripAudio as any).prepare === 'function';
type Head = { until: number; total: number; part: File; parts: ReturnType<typeof mp4Parts> };
type Job = { ctrl: AbortController; promise: Promise<Downloaded>; progress: Set<(b: number) => void>; head?: Head };
/** Seconds of a long track that could be played now, and its whole length; null = it is not one of those. */
export function sofar(id: string) { const h = inflight.get(id)?.head; return h ? { until: h.until, total: h.total } : null; }
let cuts = 0;
/** A copy of what is there so far, playable on its own (instant: the disk shares the blocks). */
export function takeHead(id: string): { file: string; until: number } | null {
  const h = inflight.get(id)?.head;
  if (!h?.until) return null;
  const c = new File(Paths.cache, `audio-${id}.head${cuts++}.m4a`), until = h.until;
  try { if (c.exists) c.delete(); h.part.copySync(c); } catch { return null; } // just finished: the whole one is there in a moment
  if (h.parts.mehdAt >= 0) { const f = c.open(); f.offset = h.parts.mehdAt + 4; f.writeBytesSync(new Uint8Array([102, 114, 101, 101])); f.close(); } // "free"
  return { file: c.uri, until };
}
/** Copies nobody plays any more (all but `keep`). */
export function dropHeads(keep = '') {
  try { for (const f of new Directory(Paths.cache).list()) if (f instanceof File && /^audio-.*\.head\d+\./.test(f.name) && !(keep && keep.includes(f.name.replace(/\.(plain\.m4a|pcm\.caf|m4a)$/, '') + '.'))) f.delete(); } catch { /* */ }
}
setTimeout(() => { if (!inflight.size) dropHeads(); }, 0); // left by an earlier run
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
  const job: Partial<Job> = { ctrl, progress };
  let done = (_b = 0) => {};
  const promise = (async () => {
    const end = profJob('download');
    let ended = false;
    done = (b = 0) => { if (!ended) { ended = true; end(b); } };
    const t0 = Date.now();
    const part = new File(Paths.cache, `audio-${id}.part`);
    let last = 0, how = '', mime = 'audio/mp4';
    const tell = (b: number) => { const now = Date.now(); if (now - last < 250) return; last = now; progress.forEach((f) => f(b)); };
    const clean = () => { try { if (part.exists) part.delete(); } catch { /* */ } };
    const errs: string[] = [];
    // 1) SABR like Boss (account + PO token): chunks go straight to the file as they arrive.
    for (const client of ['WEB', 'MWEB'] as const) {
      if (how) break;
      clean(); part.create();
      const h = part.open();
      try {
        let parts: Head['parts'] | null = null;
        const r = await sabrAudioChunks(id, {
          onMeta: (m: any) => {
            const total = Number(m?.durationMs) / 1000 || 0;
            if (!HEADS || total < LONG || !/mp4/.test(String(m?.mime))) return;
            parts = mp4Parts((u8) => h.writeBytesSync(u8));
            job.head = { until: 0, total, part, parts };
          },
          onChunk: (u8: Uint8Array) => { if (!parts) return h.writeBytes(u8); parts.push(u8); job.head!.until = parts.until; },
          onProgress: tell,
        }, client, ctrl.signal);
        const p = parts as Head['parts'] | null;
        if (p) { p.end(); if (p.sidxAt >= 0) { h.offset = p.sidxAt + 4; h.writeBytesSync(new Uint8Array([115, 105, 100, 120])); } } // the index back in its place
        mime = r.mime || mime; how = 'SABR ' + client; noteSpeed(r.bytes, r.netMs);
      } catch (e: any) {
        if (ctrl.signal.aborted) { try { h.close(); } catch { /* */ } clean(); throw e; }
        errs.push(client + ': ' + String(e?.message || e).slice(0, 100));
        console.warn('[download]', id, 'SABR', client, 'odrzucony:', String(e?.message || e).slice(0, 140));
      } finally { if (!how) job.head = undefined; try { h.close(); } catch { /* */ } }
    }
    // 2) Direct URL from the clients that still give one; native download into the file.
    if (!how) {
      clean();
      try {
        const src = await audioSource(id, ctrl.signal);
        await File.downloadFileAsync(src.url, part, { headers: src.headers, idempotent: true, signal: ctrl.signal, onProgress: ({ bytesWritten }) => tell(bytesWritten) });
        mime = String(src.mime); how = String(src.client);
      } catch (e: any) { clean(); if (ctrl.signal.aborted) throw e; throw new Error([...errs, String(e?.message || e)].join(' | ')); }
    }
    const size = part.size ?? 0;
    if (size < 10000) { clean(); throw new Error(`audio: za mały plik (${size} B, ${how})`); }
    const file = new File(Paths.cache, `audio-${id}.m4a`);
    if (file.exists) file.delete();
    part.move(file);
    done(size);
    console.info('[download]', id, size, 'B', how, Date.now() - t0, 'ms');
    return { file: file.uri, mime, bytes: size };
  })().finally(() => { done(); if (inflight.get(id)?.ctrl === ctrl) inflight.delete(id); });
  job.promise = promise;
  inflight.set(id, job as Job);
  return promise;
}

/** Tracks a "download playlist" is fetching: a skip in the player doesn't cancel them. */
export const keepDownloading = new Set<string>();

/** Stop every download except the given tracks (called on each skip). */
export function cancelOthers(keep: string[]) {
  for (const [id, j] of inflight) {
    if (keep.includes(id) || keepDownloading.has(id)) continue;
    inflight.delete(id);
    j.ctrl.abort();
    console.info('[download] cancelled', id);
  }
}
